import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {replayChartDigest,REPLAY_JUDGE_VERSION as JUDGE} from '../../web/replay.mjs';
import {mapContentHash} from '../../web/map-hash.mjs';
import {MAP_SCORE_SCHEMA as SCHEMA,uploadMapScore} from '../../web/map-score-submission.mjs';
import {SCORE_PUBLIC_AUDIENCE as AUD} from '../../web/score-submission.mjs';
import {pinnedJudgeModule,SCORE_WRITE_SCOPE as GRANT} from '../handler.mjs';
import {createMapScoreStore} from '../map-score-store.mjs';
import {createMapScoreService,migrateLegacyScores} from '../map-score-service.mjs';
import {createScoreStore} from '../sqlite.mjs';
import {catalogPublishedRankSource} from '../catalog-source.mjs';
import {preferredOverview,snapshotOverview} from '../overview.mjs';

const base=new URL('../../../ne-hub-catalog-versions/',import.meta.url);
const source=process.env.NE_HUB_CATALOG_QA?pathToFileURL(resolve(process.env.NE_HUB_CATALOG_QA)+'/'):base;
const imports=p=>import(new URL(p,source));
const {openCatalog,catalogHandler}=await imports('catalog.mjs');
const {makeFixtureNus}=await imports('fixtures/nus.mjs');
const {writeNativeMap}=await imports('format/native-map.mjs');
const {crc32}=await imports('format/beatmap-archive.mjs');
const {readBeatmapPackage,readPackagedAudio}=await imports('format/package-formats.mjs');
const {readRustLaserMap,readScratchAudio,parseRows}=await imports('format/charts.mjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const bytes=await readFile(process.env.NELASER_SCORE_TEST_WASM??new URL('../../target/wasm32-unknown-unknown/release/rustlaser.wasm',import.meta.url));
const judge=await pinnedJudgeModule(bytes,sha(bytes));
const board='/api/v1/scoreboards', submit='/api/v1/score-submissions', hub='/api/hub/catalog';
const view=(title,author='ねこ',difficulty='HARD')=>({title,author,difficulty});
const overviewA=view('Zeta', '猫'),overviewB=view('Alpha','犬'),overviewC=view('Alpha','鳥');
const repr=(chartDigest,variant=0,good=true)=>({
  kind:'nelaser-replay',version:1,judgeVersion:JUDGE,chartDigest,
  options:{inputOffsetMs:0,skipMs:0,skipBeforeMs:null,sfxOffsetMs:0},
  frames:[[-5000+variant,0,0],[500,good?1:0,good?1:0],[700,0,0],[1000,good?2:0,good?2:0],[1300,0,0],[1600,0,0]],
  pauses:[],result:good?{score:1_000_000,rank:'AJ',counts:[2,0,0],justPercent:100}:{score:0,rank:'F',counts:[0,0,2],justPercent:0}
});
const rankPath=h=>board+'/'+h+'/entries';
function noiseWav(sample){
  const wav=Buffer.alloc(46);
  wav.write('RIFF');wav.writeUInt32LE(38,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(2,40);wav.writeInt16LE(sample,44);
  return wav;
}
// Purpose-built ZIP32 fixture; game-native writer intentionally accepts only .rlmap members.
function zipFixture(entries){
 const local=[],directory=[];let offset=0,toc=0;
 for(const [key,data] of entries){
   const name=Buffer.from(key),a=Buffer.alloc(30),b=Buffer.alloc(46),checksum=crc32(data);
   a.writeUInt32LE(0x04034b50);a.writeUInt16LE(20,4);a.writeUInt32LE(checksum,14);
   a.writeUInt32LE(data.length,18);a.writeUInt32LE(data.length,22);a.writeUInt16LE(name.length,26);
   b.writeUInt32LE(0x02014b50);b.writeUInt16LE(20,4);b.writeUInt16LE(20,6);b.writeUInt32LE(checksum,16);
   b.writeUInt32LE(data.length,20);b.writeUInt32LE(data.length,24);b.writeUInt16LE(name.length,28);b.writeUInt32LE(offset,42);
   local.push(a,name,data);directory.push(b,name);offset+=a.length+name.length+data.length;toc+=b.length+name.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
 end.writeUInt32LE(toc,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,...directory,end]);
}
let sequence=10;
async function setup(t,{browserPage=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'ne-score-v2-')), file=join(dir,'index.sqlite');
 const remote=makeFixtureNus(join(dir,'fixture-nus.sqlite'));
 let db=openCatalog(file),clock=1800000000000, scores,store,catalog, origin;
 const sessions={author:{id:'u1',displayName:'作者',roles:[],actorId:1,scopes:[GRANT]},
   alice:{id:'u2',displayName:'Alice',roles:[],actorId:2,scopes:[GRANT]},
   otherLogin:{id:'u2',displayName:'Alice',roles:[],actorId:2,scopes:[GRANT]},
   bob:{id:'u3',displayName:'Bob',roles:[],actorId:3,scopes:[GRANT]},
   reviewer:{id:'u4',displayName:'Reviewer',roles:['catalog:review'],actorId:4,scopes:['profile:read']}};
 const token=Object.fromEntries(Object.keys(sessions).map(p=>[p,randomUUID()]));
 const auth=r=>{
   const item=Object.entries(token).find(([,id])=>r.headers.get('cookie')==='qa='+id);
   return item?{...sessions[item[0]],sessionId:item[1]}:null;
 };
 const canRead=r=>r.headers.get('x-fixture-scope')!=='restricted';
 const start=()=>{
   store=createMapScoreStore(db,{isPublishedRevision:catalogPublishedRankSource(db),now:()=>clock});
   scores=createMapScoreService({authenticate:auth,authorizeRead:canRead,gameOrigin:origin,judgeModule:judge,store});
   catalog=catalogHandler({db,origin,authenticate:auth,boardState:scores.boardState,nus:remote.api,now:()=>clock});
 };
 const server=createServer(async(req,res)=>{
  try{
   const p=new URL(req.url,origin).pathname;
   if(browserPage&&p==='/qa'){res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Map score fixture</title>');return;}
   if(browserPage&&['/map-score-submission.mjs','/score-submission.mjs','/replay.mjs'].includes(p)){
    res.writeHead(200,{'content-type':'text/javascript'});
    res.end(await readFile(new URL('../../web'+p,import.meta.url)));return;
   }
   const r=new Request(origin+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:req,duplex:'half'})});
   const response=await(p.startsWith('/api/hub/')?catalog(r):scores.fetch(r));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end('Loopback fixture error');}
 }).listen(0,'127.0.0.1');
 await once(server,'listening');
 origin='http://127.0.0.1:'+server.address().port;start();
 t.after(async()=>{server.closeAllConnections();await new Promise(done=>server.close(done));db.close();remote.close();await rm(dir,{recursive:true,force:true});});
 const headers=(who,extra={})=>({...who?{cookie:'qa='+token[who]}:{},origin,...extra});
 const rq=(p,opt={},who)=>fetch(origin+p,{...opt,headers:headers(who,opt.headers)});
 const jj=async(res,expected)=>{const data=await res.json();assert.equal(res.status,expected,JSON.stringify(data));return data;};
 const json=value=>({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)});
 const review=(path,decision='publish')=>rq(path+'/review',json({decision,distributionReviewed:true,contentReviewed:true,notes:'fixture'}),'reviewer');
 const begin=(revisionId,who='author',extra={})=>scores.beginRankedPlay(new Request(origin+'/internal-start',{method:'POST',headers:headers(who,extra)}),revisionId);
 const form=(chartBlob,name,version,ext='rlmap')=>{
   const f=new FormData();
   for(const [k,v] of Object.entries({kind:'map',title:name,version,description:'synthetic map',license:'fixture',rightsConfirmed:'true'}))f.set(k,v);
   f.set('file',new File([chartBlob],name+'.'+ext));return f;
 };
 const install=async({root,baseVersion="1.0",version='1.0',title='Fixture',sample=10,speed=[],changed=false,publish=true}={})=>{
   const chart=parseRows(['#'+title+'/120/0','*HARD/5','1/1/0/1/null',(changed?'2.25':'2')+'/2/0/1/null'])[0];
   chart.speed=speed;
   const audio=noiseWav(sample), audioId=sha(audio).slice(0,32)+".wav";
   const chartBlob=await writeNativeMap({title,charts:[chart],embeddedAudio:{[chart.songRow]:audioId},files:new Map([[audioId,audio]])});
   const method={method:'POST',body:form(chartBlob,title,version)};
   if(root)method.body.set("baseVersion",baseVersion);
   const uploaded=(await jj(await rq(root?hub+'/'+root+'/versions':hub,method,'author'),201)).item;
   const itemId=root??uploaded.id, path=hub+'/'+itemId+'/versions/'+encodeURIComponent(version);
   if(publish)await jj(await review(path),200);
   const raw=publish?await (await rq(path+'/file')).arrayBuffer():await chartBlob.arrayBuffer();
   const nativeFile=new File([raw],"version.rlmap"),decoded=await readRustLaserMap(nativeFile);
   const audioMember=await readScratchAudio(nativeFile,decoded.embeddedAudio[chart.songRow]);
   assert.ok(audioMember instanceof Blob || audioMember instanceof Uint8Array || audioMember instanceof ArrayBuffer);
   const audioBytes=audioMember instanceof Blob?await audioMember.arrayBuffer():audioMember;
   const src={revisionId:'fixture-revision-'+(++sequence),itemId,itemVersion:version,ordinal:0,format:'rlmap',
     engine:'ne013',judgeVersion:JUDGE,approved:true,hasMods:false,chart:decoded.charts[0],
     assetRevision:sha(Buffer.from(raw)),audioDigest:sha(Buffer.from(audioBytes)),overview:view(title)};
   const registered=await store.registerRevision(src);
   assert.equal(registered.mapHash,await mapContentHash(decoded.charts[0]));
   return {itemId,path,src,...registered};
 };
 const data=(b,ticket,overview=overviewA,r=repr(b.chartDigest))=>({
   schema:SCHEMA,audience:AUD,mapHash:b.mapHash,revisionId:b.revisionId,playTicket:ticket.playTicket,overview,replay:r
 });
 return {origin,rq,jj,form,send:(payload,actor='author',opt)=>rq(submit,{...json(payload),...opt},actor),review,begin,install,
  data,count:()=>db.prepare('SELECT count(*) n FROM ne_rank_score_v2').get().n,db:()=>db,store:()=>store,score:()=>scores,token,
  restart(){db.close();db=openCatalog(file);start();},tick(ms){clock+=ms;}};
}

test('one Map across actual H07 versions and different metadata/audio, exact older replay, canonical overview and restart',async t=>{
 const f=await setup(t),a=await f.install({title:'Original'}),
   b=await f.install({root:a.itemId,version:'新しい曲名',title:'Different title',sample:9,speed:[[0,2]]}),
   c=await f.install({root:a.itemId,baseVersion:b.itemVersion,version:'v3',title:'Changed timing',sample:7,changed:true});
 assert.equal(a.mapHash,b.mapHash);assert.notEqual(a.audioDigest,b.audioDigest);assert.notEqual(a.chartDigest,b.chartDigest);
 assert.notEqual(a.assetRevision,b.assetRevision);assert.notEqual(a.mapHash,c.mapHash);
 const edits=(await f.jj(await f.rq(hub+'/'+a.itemId+'/versions'),200)).versions;
 assert.deepEqual(edits.map(x=>x.rankedMaps[0].mapHash),[c.mapHash,b.mapHash,a.mapHash]);
 assert.equal(edits[1].rankedMaps[0].rankingUrl,rankPath(a.mapHash));
 assert.equal((await f.jj(await f.rq(rankPath(c.mapHash)),200)).entries.length,0);

 const submitPlay=async (v,who,o,n=0)=>f.jj(await f.send(f.data(v,await f.begin(v.revisionId,who),o,repr(v.chartDigest,n)),who),201);
 const first=await submitPlay(a,'author',overviewA);
 const second=await submitPlay(b,'alice',overviewB);
 assert.equal(first.mapHash,second.mapHash);
 assert.deepEqual((await f.jj(await f.rq(rankPath(a.mapHash)),200)).overview,overviewB);
 // Three earlier votes from the same account don't defeat a different account on a tie.
 for(let n=1;n<=3;n++)await submitPlay(a,'author',overviewA,n);
 assert.deepEqual((await f.jj(await f.rq(rankPath(a.mapHash)),200)).overview,overviewB);
 await submitPlay(b,'bob',overviewC);
 const unique=[{actorId:1,submissionId:5,overview:overviewA},{actorId:2,submissionId:2,overview:overviewB},{actorId:3,submissionId:6,overview:overviewC}];
 assert.deepEqual((await f.jj(await f.rq(rankPath(a.mapHash)),200)).overview,preferredOverview(unique));
 const ticket=await f.begin(b.revisionId,'bob');
 const newer=f.data(b,ticket,overviewC,repr(b.chartDigest,4));
 const latest=await f.jj(await f.send(newer,'bob'),201);
 assert.equal((await f.jj(await f.send({...newer,overview:overviewA},'bob'),200)).submissionId,latest.submissionId);
 await submitPlay(b,'alice',overviewC,5);
 const nowWinner=await f.jj(await f.rq(rankPath(a.mapHash)+'?limit=2'),200);
 assert.deepEqual(nowWinner.overview,overviewC);
 assert.equal(nowWinner.nextOffset,2);assert.deepEqual(nowWinner.entries.map(e=>e.position),[1,2]);
 assert.deepEqual(nowWinner.entries[0].overviewDifferences,{title:'Zeta',author:'猫'});
 assert.equal(nowWinner.entries[1].overviewDifferences.author,'犬');
 assert.equal((await f.jj(await f.rq(rankPath(a.mapHash)+'?limit=2&offset=2'),200)).entries[0].position,3);
 assert.equal((await f.jj(await f.rq(board+'?limit=1'),200)).nextOffset,1);
 await f.jj(await f.rq(rankPath(c.mapHash)+'/'+first.submissionId+'/replay'),404);
 f.restart();
 const read=async id=>f.jj(await f.rq(rankPath(a.mapHash)+'/'+id+'/replay'),200);
 const old=await read(first.submissionId),exact=await read(latest.submissionId);
 assert.deepEqual(old.revision,{revisionId:a.revisionId,itemId:a.itemId,itemVersion:a.itemVersion,ordinal:0,
   assetRevision:a.assetRevision,chartDigest:a.chartDigest,audioDigest:a.audioDigest});
 assert.equal(exact.revision.audioDigest,b.audioDigest);
 assert.deepEqual(old.replay,repr(a.chartDigest));
 assert.deepEqual(exact.overviewDifferences,{});
 assert.equal(JSON.stringify(old).includes('sessionId'),false);
 assert.equal(JSON.stringify(old).includes('object_ref'),false);
 assert.equal((await f.send({...newer,overview:overviewA},'bob')).status,200);
 await f.jj(await f.review(b.path,'reject'),200);
 await f.jj(await f.rq(rankPath(a.mapHash)+'/'+latest.submissionId+'/replay'),404);
 assert.deepEqual((await f.jj(await f.rq(rankPath(a.mapHash)),200)).overview,overviewA);
 assert.equal((await read(first.submissionId)).revision.itemVersion,'1.0');
 assert.equal((await f.send(newer,'bob')).status,422);
 await f.jj(await f.review(a.path,'reject'),200);
 await f.jj(await f.rq(rankPath(a.mapHash)),404);
 assert.deepEqual((await f.jj(await f.rq(board),200)).scoreboards.map(x=>x.mapHash),[c.mapHash]);
});

test('auth/origin/live exact version and approved replay required; atomic receipt failure, duplicate and spent ticket',async t=>{
 const f=await setup(t), a=await f.install(), unpublished=await f.install({root:a.itemId,version:'draft',publish:false});
 const ticket=await f.begin(a.revisionId), value=f.data(a,ticket);
 assert.equal((await f.rq(rankPath(a.mapHash),{headers:{'x-fixture-scope':'restricted'}})).status,403);
 assert.deepEqual((await f.jj(await f.rq(a.path,{headers:{'x-fixture-scope':'restricted'}}),200)).item.rankedMaps,[]);
 assert.equal((await f.rq(unpublished.path)).status,404);
 await assert.rejects(f.begin(unpublished.revisionId),err=>err.status===404);
 await assert.rejects(f.begin(a.revisionId,'reviewer'),err=>err.status===403);
 await assert.rejects(f.begin(a.revisionId,'author',{origin:'http://other.invalid'}),err=>err.status===403);
 assert.equal((await f.send(value,'reviewer')).status,403);
 assert.equal((await f.send(value,null)).status,401);
 assert.equal((await f.send(value,'bob')).status,422);
 const a2=await f.begin(a.revisionId,'alice');
 assert.equal((await f.send(f.data(a,a2),'otherLogin')).status,422);
 for(const [change,status] of [
  [v=>delete v.replay,422],[v=>v.replay.result.score=0,422],[v=>v.replay.frames.pop(),422],
  [v=>v.replay.chartDigest='d'.repeat(64),422],[v=>v.mapHash='f'.repeat(64),422],
  [v=>v.revisionId=unpublished.revisionId,422],[v=>v.overview.author={text:'No'},422],
  [v=>v.replay.sourceVideo='not sent',422], [v=>v.schema='nelaser-score-submission/v1',422]
 ]){const bad=structuredClone(value);change(bad);assert.equal((await f.send(bad)).status,status);}
 assert.equal((await f.send(value,'author',{headers:{origin:'http://other.invalid','content-type':'application/json'}})).status,403);
 assert.equal(f.count(),0);
 f.db().exec("CREATE TRIGGER fail_receipt BEFORE UPDATE OF submission_id ON ne_rank_play_v2 BEGIN SELECT RAISE(ABORT,'fixture disk failure'); END");
 assert.equal((await f.send(value)).status,503);assert.equal(f.count(),0);
 assert.equal(f.store().checkedPlay({actorId:1,sessionId:f.token.author,...ticket}).submission_id,null);
 f.db().exec('DROP TRIGGER fail_receipt');
 const first=await f.jj(await f.send(value),201);
 assert.equal((await f.jj(await f.send(value),200)).submissionId,first.submissionId);
 assert.equal((await f.send(f.data(a,ticket,overviewB,repr(a.chartDigest,1)))).status,409);
 const duplicate=await f.begin(a.revisionId);
 assert.equal((await f.send(f.data(a,duplicate,overviewB))).status,200);
 assert.equal(f.count(),1);
 f.tick(6*60*60*1000);
 assert.equal((await f.send(value)).status,422);
 assert.ok(f.store().purgeExpiredTickets()>=3);
 assert.equal((await f.jj(await f.rq(rankPath(a.mapHash)),200)).entries.length,1);
});

test('idempotent registration; no format, unsupported Mod or asset revision aliasing',async t=>{
 const f=await setup(t),a=await f.install();
 const normalized=snapshotOverview(view('a'.repeat(179)+' z','a \u0000 b'));
 assert.equal(normalized.title.length,179);assert.equal(normalized.author,'a b');
 assert.deepEqual(snapshotOverview(normalized),normalized);
 const again=await f.store().registerRevision(a.src);
 assert.equal(again.chartDigest,a.chartDigest);
 for(const change of [
  r=>r.hasMods=true,r=>r.format='ndnt',r=>r.engine='nodenote',r=>r.approved=false,
  r=>r.chart.modReferences=['Unsupported Mod'],r=>r.assetRevision='e'.repeat(64),r=>r.revisionId='duplicate',
  r=>r.chart.notes[0].beat=1.625,r=>r.chartDigest='8'.repeat(64)
 ]){const altered=structuredClone(a.src);change(altered);await assert.rejects(f.store().registerRevision(altered));}
 const pending=await f.install({version:'withdrawn version',publish:false});
 assert.equal(f.store().visibleRevision(pending.revisionId),null);
 const readOnly=createMapScoreService({store:f.store(),authorizeRead:()=>true});
 assert.equal((await readOnly.fetch(new Request(f.origin+submit,{method:'POST'}))).status,503);
 assert.equal((await readOnly.fetch(new Request(f.origin+board,{method:'HEAD'}))).status,405);
 assert.equal((await createMapScoreService().fetch(new Request(f.origin+board))).status,503);
});

test('legacy migration is explicit, rejudged, private rows never imported, idempotent after restart',async t=>{
 const f=await setup(t),a=await f.install();
 f.db().exec('CREATE TABLE ne_verified_play_v1(id INTEGER PRIMARY KEY, replay_json TEXT)');
 const migration=()=>migrateLegacyScores(f.db(),f.store(),{judgeModule:judge,mappings:[mapping]});
 const mapping={legacyChartId:'legacy:rev1',revisionId:a.revisionId,chartDigest:a.chartDigest,audioDigest:a.audioDigest,assetRevision:a.assetRevision};
 assert.deepEqual(await migration(),{scanned:0,migrated:0,reused:0,skipped:0,nextAfterId:null});
 f.db().exec('DROP TABLE ne_verified_play_v1');
 const old=createScoreStore(f.db());
 for(const [actorId,chartId,r] of [
  [1,mapping.legacyChartId,repr(a.chartDigest)],[5,mapping.legacyChartId,repr(a.chartDigest)],
  [6,mapping.legacyChartId,repr(a.chartDigest,0,false)],[7,'legacy:unknown',repr(a.chartDigest)],
  [8,mapping.legacyChartId,repr(a.chartDigest)]
 ]){
  if(actorId===8)r.result.justPercent=0;
  const replayJson=JSON.stringify(r);
  old.putOnce({actorId,chartId,chartDigest:a.chartDigest,judgeVersion:JUDGE,replayDigest:sha(replayJson),summary:r.result,replayJson,audience:AUD});
 }
 f.db().prepare("UPDATE ne_verified_play_v1 SET audience='private' WHERE actor_id=5").run();
 f.db().prepare("UPDATE ne_verified_play_v1 SET replay_json='{}' WHERE actor_id=6").run();
 const bogus={...mapping,assetRevision:'d'.repeat(64)};
 assert.equal((await migrateLegacyScores(f.db(),f.store(),{judgeModule:judge,mappings:[bogus]})).migrated,0);
 const direct=f.data(a,await f.begin(a.revisionId),overviewB,repr(a.chartDigest,42));
 await f.jj(await f.send(direct),201);
 const run=await migration();
 assert.deepEqual(run,{scanned:4,migrated:1,reused:0,skipped:3,nextAfterId:null});
 assert.equal(f.count(),2);
 assert.equal(f.db().prepare('SELECT count(*) n FROM ne_verified_play_v1').get().n,5);
 assert.deepEqual((await f.jj(await f.rq(rankPath(a.mapHash)),200)).overview,overviewB);
 assert.equal((await f.rq(board+'/legacy:rev1/entries')).status,404);
 await assert.rejects(migrateLegacyScores(f.db(),f.store(),{judgeModule:judge,mappings:[mapping,bogus]}),/Ambiguous/);
 f.restart();
 assert.equal((await migration()).reused,1);assert.equal(f.count(),2);
});

test('same-origin start resolves the exact public archive/chart/audio with no arbitrary variant choice',async t=>{
 const f=await setup(t),a=await f.install();
 const fields={assetRevision:a.assetRevision,chartDigest:a.chartDigest,audioDigest:a.audioDigest};
 const json=body=>({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 const path='/api/v1/ranked-play';
 const initial=await f.jj(await f.rq(path,json(fields),'author'),201);
 assert.equal(initial.revision.revisionId,a.revisionId);
 assert.equal(initial.revision.assetRevision,a.assetRevision);
 assert.equal(initial.mapHash,a.mapHash);
 assert.equal(f.count(),0);
 await f.jj(await f.rq(path,json(fields)),401);
 await f.jj(await f.rq(path,json(fields),'reviewer'),403);
 await f.jj(await f.rq(path,json({...fields,revisionId:a.revisionId}),'author'),422);
 await f.jj(await f.rq(path,json({...fields,audioDigest:'b'.repeat(64)}),'author'),404);
 await f.jj(await f.rq(path,{...json(fields),headers:{'content-type':'application/json',origin:'https://unapproved.invalid'}},'author'),403);
 let dup=await f.install({root:a.itemId,version:'1.1',title:'Fixture',sample:10});
 assert.equal(a.assetRevision,dup.assetRevision);
 await f.jj(await f.rq(path,json(fields),'author'),404);
 await f.jj(await f.review(dup.path,'reject'),200);
 const unambiguous=await f.jj(await f.rq(path,json(fields),'author'),201);
 assert.equal(unambiguous.revisionId,a.revisionId);
 await f.jj(await f.review(a.path,'reject'),200);
 await f.jj(await f.rq(path,json(fields),'author'),404);
 assert.equal(f.count(),0);
});

test('one real .rlpack exposes each separately registered Map ordinal and retains exact audio',async t=>{
 const f=await setup(t);
 const maps=['fixture1.rlmap','fixture2.rlmap'],entries=[['package.json',Buffer.from(JSON.stringify({kind:'rustlaser-package',version:1,title:'Synthetic Package',maps}))]];
 for(const [ordinal,entry] of maps.entries()){
   const chart=parseRows(['#Map '+(ordinal+1)+'/120/0','*HARD/5','1/1/0/1/null',(ordinal===0?'2':'3')+'/2/0/1/null'])[0];
   const audio=noiseWav(20+ordinal), member=sha(audio).slice(0,32)+'.wav';
   const archived=await writeNativeMap({title:chart.title,charts:[chart],embeddedAudio:{[chart.songRow]:member},files:new Map([[member,audio]])});
   entries.push([entry,new Uint8Array(await archived.arrayBuffer())]);
 }
 const packed=zipFixture(entries), posted=await f.jj(await f.rq(hub,{method:'POST',body:f.form(packed,'Synthetic Package','1.0','rlpack')},'author'),201);
 const itemId=posted.item.id,path=hub+'/'+itemId+'/versions/1.0';
 await f.jj(await f.review(path),200);
 const fileBytes=await (await f.rq(path+'/file')).arrayBuffer(),file=new File([fileBytes],'version.rlpack');
 const archiveHash=sha(Buffer.from(fileBytes)), decoded=await readBeatmapPackage(file), ranks=[];
 for(const [ordinal,chart] of decoded.charts.entries()){
   const audio=await readPackagedAudio(file,decoded.maps[ordinal].media),audioDigest=sha(Buffer.from(await audio.arrayBuffer()));
   const info=await f.store().registerRevision({revisionId:'pack-'+ordinal,itemId,itemVersion:'1.0',ordinal,format:'rlpack',
     approved:true,hasMods:false,engine:'ne013',judgeVersion:JUDGE,assetRevision:archiveHash,audioDigest,chart,overview:view(chart.title)});
   ranks.push(info);
 }
 assert.notEqual(ranks[0].mapHash,ranks[1].mapHash);
 assert.notEqual(ranks[0].audioDigest,ranks[1].audioDigest);
 const publicDetail=await f.jj(await f.rq(path),200);
 assert.deepEqual(publicDetail.item.rankedMaps.map(x=>[x.ordinal,x.mapHash,x.rankingUrl]),ranks.map(x=>[x.ordinal,x.mapHash,rankPath(x.mapHash)]));
 const scores=await f.jj(await f.rq(board),200);
 assert.deepEqual(new Set(scores.scoreboards.map(x=>x.mapHash)),new Set(ranks.map(x=>x.mapHash)));
});

test('retraction between loading the pinned chart and the scoring commit leaves no record',async t=>{
 const f=await setup(t),a=await f.install();
 const ticket=await f.begin(a.revisionId),store=f.store(),original=store.visibleRevision;
 const resolver=rev=>{
  const stillPublic=original(rev);
  f.db().prepare("UPDATE items SET status='rejected' WHERE id=?").run(a.itemId);
  return stillPublic;
 };
 const gate=createMapScoreService({store:{...store,visibleRevision:resolver},gameOrigin:f.origin,judgeModule:judge,
   authorizeRead:()=>true,authenticate:()=>({actorId:1,sessionId:f.token.author,scopes:[GRANT]})});
 const response=await gate.fetch(new Request(f.origin+submit,{method:'POST',headers:{origin:f.origin,'content-type':'application/json'},body:JSON.stringify(f.data(a,ticket))}));
 await f.jj(response,422);
 assert.equal(f.count(),0);
 assert.equal(f.store().checkedPlay({actorId:1,sessionId:f.token.author,...ticket}).submission_id,null);
 assert.equal((await f.rq(rankPath(a.mapHash))).status,404);
});

for(const engine of ['Chromium','WPE WebKit'])test(engine+' sends the explicit v2 bundle and reads the same HTTP replay',
 {skip:!process.env.RELASER_BROWSER_DEPS||engine==='WPE WebKit'&&!process.env.RELASER_WEBKIT_PATH,timeout:90000},async t=>{
 const f=await setup(t,{browserPage:true}),a=await f.install(),ticket=await f.begin(a.revisionId,'author');
 const deps=process.env.RELASER_BROWSER_DEPS;
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args.filter(x=>x!=='--disable-web-security')}):
   await webkit.launch({executablePath:process.env.RELASER_WEBKIT_PATH});
 t.after(()=>browser.close());
 const context=await browser.newContext();
 await context.addCookies([{name:'qa',value:f.token.author,url:f.origin}]);
 const page=await context.newPage();
 await page.route('**/*',route=>new URL(route.request().url()).origin===f.origin?route.continue():route.abort());
 await page.goto(f.origin+'/qa');
 const result=await page.evaluate(async ({replay,options,entries})=>{
   const {uploadMapScore}=await import('/map-score-submission.mjs');
   const fetcher=(path,options)=>fetch(path,{...options,credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json'}});
   options={...options,fetcher};
   const disabled=await uploadMapScore(replay,{...options,configured:false});
   const neutral=await uploadMapScore(replay,{...options,publishReplay:false});
   const uploaded=await uploadMapScore(replay,options);
   const response=await fetch(entries+'/'+uploaded.submissionId+'/replay');
   return {disabled,neutral,uploaded,response:await response.json(),status:response.status};
 },{replay:repr(a.chartDigest),options:{...ticket,overview:overviewA,configured:true,publishReplay:true},entries:rankPath(a.mapHash)});
 assert.equal(result.disabled.code,'not_configured');assert.equal(result.neutral.code,'public_replay_not_selected');
 assert.deepEqual(result.uploaded,{ok:true,mapHash:a.mapHash,submissionId:1});
 assert.equal(result.status,200);assert.equal(result.response.revision.audioDigest,a.audioDigest);assert.deepEqual(result.response.replay,repr(a.chartDigest));
 assert.equal(f.count(),1);
});
