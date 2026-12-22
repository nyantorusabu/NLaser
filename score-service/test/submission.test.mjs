import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {replayChartDigest,REPLAY_JUDGE_VERSION as JUDGE} from '../../web/replay.mjs';
import {uploadReplayScore,SCORE_SUBMISSION_SCHEMA as SCHEMA,SCORE_SUBMISSION_ROUTE as ROUTE,SCORE_SUBMISSION_MAX_BYTES as MAX} from '../../web/score-submission.mjs';
import {createScoreHandler,pinnedJudgeModule,SCORE_WRITE_SCOPE as GRANT} from '../handler.mjs';
import {createScoreStore} from '../sqlite.mjs';
import {createApp} from '../../worker/server.mjs';

const origin='https://game.invalid',url=origin+ROUTE,actorId=27;
const bytes=await readFile(process.env.NELASER_SCORE_TEST_WASM??new URL('../../target/wasm32-unknown-unknown/release/rustlaser.wasm',import.meta.url));
const sha=createHash('sha256').update(bytes).digest('hex'),module=await pinnedJudgeModule(bytes,sha);
const chart={bpm:120,offset:0,tempo:[],speed:[],notes:[{beat:1,lane:1,height:0,width:1,links:[]},{beat:2,lane:2,height:0,width:1,links:[]}],edges:[]};
const digest=await replayChartDigest(chart);
const entry={chartId:'synthetic:advanced:rev1',title:'Synthetic',difficulty:'Advanced',public:true,engine:'ne013',chart,judgeVersion:JUDGE,digest};
const fixture=()=>({kind:'nelaser-replay',version:1,judgeVersion:JUDGE,chartDigest:digest,
  options:{inputOffsetMs:35,skipMs:0,skipBeforeMs:null,sfxOffsetMs:40},
  frames:[[-4000,0,0],[500,1,1],[700,0,0],[1000,2,2],[1300,0,0],[1550,0,0]],
  pauses:[[3,700]],result:{score:1_000_000,rank:'AJ',counts:[2,0,0],justPercent:100}});
function setup(t,changes={}){
  const db=new DatabaseSync(':memory:');t.after(()=>db.close());
  const handler=createScoreHandler({gameOrigin:origin,authenticate:async()=>({actorId,scopes:[GRANT]}),
    lookupChart:async (id,key)=>id===entry.chartId&&key===digest?entry:null,judgeModule:module,store:createScoreStore(db),...changes});
  const request=(value,extra={})=>new Request(url,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(value),...extra});
  const send=async(value,extra)=>{const r=await handler(request(value,extra));return {status:r.status,reply:await r.json()};};
  const post=async(replay)=>send({schema:SCHEMA,audience:'public-score-and-replay',rankedChartId:entry.chartId,replay});
  const count=()=>db.prepare('SELECT count(*) AS n FROM ne_verified_play_v1').get().n;
  return {db,handler,send,post,count,request};
}

test('no config or no replay causes no fetch, local account linking does not publish a score',async()=>{
  let fetches=0;const fetcher=async()=>{fetches++;throw Error('not expected');};
  assert.equal((await uploadReplayScore(fixture(),{fetcher})).code,'not_configured');
  assert.equal((await uploadReplayScore(null,{configured:true,publishReplay:true,rankedChartId:entry.chartId,fetcher})).code,'replay_required_or_unsupported');
  assert.equal((await uploadReplayScore(fixture(),{configured:true,rankedChartId:entry.chartId,fetcher})).code,'public_replay_not_selected');
  assert.equal(fetches,0);
  const req=new Request(url,{method:'POST'});assert.equal((await createScoreHandler()(req)).status,503);
  assert.equal((await createApp({}).fetch(req)).status,405); // no route on the existing public/static worker
});
test('client → bounded HTTP handler → source-built WASM → atomic SQLite row; same submission retried once',async t=>{
  const {db,handler,count}=setup(t),r=Object.assign(fixture(),{local:{deviceKey:'do-not-send'}});
  let calls=0;
  const fetcher=async(path,opts)=>{
    assert.equal(path,ROUTE);assert.equal(opts.credentials,'same-origin');assert.equal(opts.redirect,'error');
    assert.equal(opts.body.includes('do-not-send'),false);
    const req=new Request(url,opts);req.headers.set('origin',origin);
    calls++;return handler(req);
  };
  assert.deepEqual(await uploadReplayScore(r,{configured:true,publishReplay:true,rankedChartId:entry.chartId,fetcher}),{ok:true,submissionId:1});
  assert.deepEqual(await uploadReplayScore(r,{configured:true,publishReplay:true,rankedChartId:entry.chartId,fetcher}),{ok:true,submissionId:1});
  assert.equal(calls,2);assert.equal(count(),1);
  const row=db.prepare('SELECT * FROM ne_verified_play_v1').get();
  assert.equal(row.actor_id,actorId);assert.equal(row.chart_id,entry.chartId);assert.equal(row.score,1_000_000);
  assert.equal(row.chart_digest,digest);assert.equal(row.just_percent,100);assert.deepEqual(JSON.parse(row.replay_json),fixture());
});
test('client/server reject missing replay, false result, partial playback, wrong revision or judge',async t=>{
  const {send,post,count}=setup(t);
  assert.equal((await send({score:1_000_000})).reply.code,'replay_required');
  for(const modify of [
    r=>{r.frames[1]=[500,0,0];},r=>{r.result.score=0;},r=>{r.result.counts=[0,2,0];},r=>{r.result.justPercent=99;},
    r=>r.frames.pop(),r=>{r.chartDigest='0'.repeat(64);},r=>{r.judgeVersion='other';},
    r=>{r.options.skipMs=800;r.options.skipBeforeMs=800;},r=>{r.options.skipBeforeMs=10;},
    r=>r.frames.push([1600,0,0]),r=>{r.actorId=2;},r=>{r.media='x';},r=>{r.frames[0]=[-4000,16,16];},
  ]){const r=fixture();modify(r);assert.equal((await post(r)).status,422);}
  assert.equal(count(),0);
});
test('verified genuine FAR/MISS result is accepted with the Rust rank and precise Just%',async t=>{
  const {post,db}=setup(t),r=fixture();
  r.frames[1][0]=585;r.frames[3]=[1000,0,0];
  r.result={score:250000,rank:'F',counts:[0,1,1],justPercent:((1-85/133)*100)/2};
  const result=await post(r);assert.equal(result.status,201,JSON.stringify(result));
  assert.deepEqual(JSON.parse(db.prepare('SELECT judgments FROM ne_verified_play_v1').get().judgments),[0,1,1]);
});
test('correctly resolves actor, score-specific permission, known revision; no account profile-only grants',async t=>{
  for(const [actor,expected] of [[null,401],[{actorId,scopes:['profile:read']},403]]){
    const {post,count}=setup(t,{authenticate:()=>actor});assert.equal((await post(fixture())).status,expected);assert.equal(count(),0);
  }
  const {post,count,send}=setup(t,{lookupChart:()=>({...entry,chart:{...chart,bpm:100}})});
  assert.equal((await post(fixture())).reply.code,'chart_revision_unavailable');
  assert.equal((await send({schema:SCHEMA,audience:'public-score-and-replay',rankedChartId:entry.chartId,replay:fixture()},{headers:{origin:'https://other.invalid','content-type':'application/json'}})).status,403);
  assert.equal(count(),0);
});
test('bounded streams without Content-Length; bad media/format cannot be scored',async t=>{
  const {handler,send,count}=setup(t);
  for(const headers of [{'content-type':'text/plain'},{'content-type':'application/json','content-encoding':'gzip'}])
    assert.equal((await send({}, {headers:{origin,...headers}})).status,415);
  const stream=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(MAX));controller.enqueue(new Uint8Array(1));controller.close();}});
  const a=new Request(url,{method:'POST',headers:{origin,'content-type':'application/json'},body:stream,duplex:'half'});
  assert.equal((await handler(a)).status,413);
  assert.equal((await send(null,{body:'{'})).status,400);assert.equal(count(),0);
});
test('storage rejection leaves no leaderboard-only record; build pin mismatch is refused',async t=>{
  const {post,count,db}=setup(t);
  db.exec("CREATE TRIGGER test_rollback BEFORE INSERT ON ne_verified_play_v1 BEGIN SELECT RAISE(ABORT,'quota'); END");
  assert.equal((await post(fixture())).status,503);assert.equal(count(),0);
  await assert.rejects(pinnedJudgeModule(bytes,'0'.repeat(64)),/mismatch/);
});
test('same notes do not identify the destination chart; trusted ID and digest must match together',async t=>{
  const {send,count}=setup(t,{lookupChart:()=>entry});
  const r=fixture();
  const bad=await send({schema:SCHEMA,audience:'public-score-and-replay',rankedChartId:'other:advanced:rev1',replay:r});
  assert.equal(bad.reply.code,'chart_revision_unavailable');assert.equal(count(),0);
});
test('short output-clock regression, simultaneous samples, genuine tap release and note-free skip remain replayable',async t=>{
  const {post,count}=setup(t),r=fixture();
  r.frames.splice(1,0,[100.8,0,0],[100.6,0,0],[100.6,0,0]);
  r.frames[4]=[500,0,1]; // device can release before next animation frame
  r.options={...r.options,skipMs:200,skipBeforeMs:200};r.pauses=[];
  assert.equal((await post(r)).status,201);assert.equal(count(),1);
});
test('local SQLite receipt survives closing and reopening its dedicated file',async t=>{
  const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os'),{join}=await import('node:path');
  const dir=await mkdtemp(join(tmpdir(),'nelaser-score-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'only-ranked-plays.sqlite'),db1=new DatabaseSync(file);
  try{const {post}=setup(t,{store:createScoreStore(db1)});assert.equal((await post(fixture())).status,201);}finally{db1.close();}
  const db2=new DatabaseSync(file);
  try{const {post}=setup(t,{store:createScoreStore(db2)});
   assert.equal((await post(fixture())).status,200);
   const rows=db2.prepare('SELECT id,replay_json FROM ne_verified_play_v1').all();
   assert.equal(rows.length,1);assert.deepEqual(JSON.parse(rows[0].replay_json),fixture());
  }finally{db2.close();}
});
// Optional offline browser proof: a same-origin native fetch through the real module,
// using only a local Request router. No external contacts, realistic users or account credentials.
for(const engine of ['Chromium','WPE WebKit'])test(engine+' posts the v1 score via native fetch, persists exactly one game-only replay',
 {skip:!process.env.RELASER_BROWSER_DEPS||engine==='WPE WebKit'&&!process.env.RELASER_WEBKIT_PATH,timeout:75000},async t=>{
  const {pathToFileURL}=await import('node:url'),{join}=await import('node:path');
  const deps=process.env.RELASER_BROWSER_DEPS;
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args.filter(x=>x!=='--disable-web-security')}):
     await webkit.launch({executablePath:process.env.RELASER_WEBKIT_PATH});
  t.after(()=>browser.close());const page=await browser.newPage();
  // Chromium interception can run before its network stack adds the Origin
  // header. Use a loopback HTTP fixture to test real browser-generated headers.
  const {createServer}=await import('node:http'),{once}=await import('node:events');
  let appOrigin,handler,routed=0;
  const server=createServer(async(req,res)=>{
    const p=new URL(req.url,appOrigin).pathname;
    if(p==='/'){res.writeHead(200,{'content-type':'text/html'});res.end('<!doctype html><title>Score transport fixture</title>');return;}
    if(['/score-submission.mjs','/replay.mjs'].includes(p)){
      res.writeHead(200,{'content-type':'text/javascript'});res.end(await readFile(new URL('../../web'+p,import.meta.url)));return;
    }
    if(p===ROUTE){
      routed++;
      const response=await handler(new Request(appOrigin+p,{method:req.method,headers:req.headers,body:req,duplex:'half'}));
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());return;
    }
    res.writeHead(404);res.end();
  }).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
  appOrigin='http://127.0.0.1:'+server.address().port;
  const f=setup(t,{gameOrigin:appOrigin});handler=f.handler;
  await page.route('**/*',route=>new URL(route.request().url()).origin===appOrigin?route.continue():route.abort());
  await page.goto(appOrigin);
  const reply=await page.evaluate(async({r,id})=>{
    const {uploadReplayScore}=await import('/score-submission.mjs');
    const disabled=await uploadReplayScore(r);
    const enabled=await uploadReplayScore(r,{configured:true,publishReplay:true,rankedChartId:id});
    return [disabled,enabled];
  },{r:fixture(),id:entry.chartId});
  assert.deepEqual(reply,[{ok:false,code:'not_configured'},{ok:true,submissionId:1}]);
  assert.equal(routed,1);assert.equal(f.count(),1);
});

test('Ne:Hub and game share the same scoped catalog / scores / replay; neither reader writes or publishes private history',async t=>{
  const {createBoardReader}=await import('../board-reader.mjs');
  const {post,db,count}=setup(t);
  const store=createScoreStore(db),b2={...entry,chartId:'synthetic:other:rev1'};
  const board=new Map([[entry.chartId,entry],[b2.chartId,b2]]);
  const reader=createBoardReader({authorizeRead:request=>request.headers.get('x-fixture-view')?'allowed':null,
    listPublicBoards:({limit,offset})=>[...board.values()].slice(offset,offset+limit),lookupPublicBoard:id=>board.get(id),store});
  const get=async(path,view=true)=>{const r=await reader(new Request(origin+'/api/v1/scoreboards'+path,{headers:view?{'x-fixture-view':'yes'}:{}}));return {status:r.status,data:await r.json()};};
  const path='/'+encodeURIComponent(entry.chartId)+'/entries';
  assert.equal((await get('',false)).status,403);
  assert.deepEqual((await get('?limit=1')).data,{scoreboards:[{rankedChartId:entry.chartId,title:entry.title,difficulty:entry.difficulty}],nextOffset:1});
  assert.equal((await get(path)).data.entries.length,0);
  assert.equal((await post(fixture())).status,201);
  assert.deepEqual((await get(path)).data,{entries:[{submissionId:1,rankedChartId:entry.chartId,position:1,score:1_000_000,rank:'AJ',justPercent:100,counts:[2,0,0]}],nextOffset:null});
  assert.deepEqual((await get(path+'/1/replay')).data,{submissionId:1,rankedChartId:entry.chartId,replay:fixture()});
  assert.equal((await get('/'+b2.chartId+'/entries/1/replay')).status,404);
  assert.equal((await get(path+'?limit=1000')).status,400);
  db.prepare("UPDATE ne_verified_play_v1 SET audience='private' WHERE id=1").run(); // simulates earlier private record
  assert.equal((await get(path)).data.entries.length,0);assert.equal((await get(path+'/1/replay')).status,404);
  assert.equal(count(),1);
});
test('unlisted titles, unsupported NODENOTE result boards and retracted catalog revisions are not readable or submittable',async t=>{
  const {createBoardReader}=await import('../board-reader.mjs');
  for(const flags of [{engine:'nodenote'},{public:false}]){
    const b={...entry,...flags},{post,db,count}=setup(t,{lookupChart:()=>b});assert.equal((await post(fixture())).status,422);
    const reader=createBoardReader({authorizeRead:()=>true,listPublicBoards:()=>[],lookupPublicBoard:()=>b,store:createScoreStore(db)});
    assert.equal((await reader(new Request(origin+'/api/v1/scoreboards/'+entry.chartId+'/entries'))).status,404);
    assert.equal(count(),0);
  }
});
test('ranking pages reflect score order; unpinned judge refuses service',async t=>{
  const {post,db}=setup(t),low=fixture();
  low.frames[1]=[500,0,0];low.frames[3]=[1000,0,0];low.result={score:0,rank:'F',counts:[0,0,2],justPercent:0};
  assert.equal((await post(low)).status,201);assert.equal((await post(fixture())).status,201);
  const store=createScoreStore(db),entries=store.entries(entry,1,0),next=store.entries(entry,1,1);
  assert.deepEqual(entries.map(r=>[r.submissionId,r.score,r.position]),[[2,1_000_000,1]]);
  assert.deepEqual(next.map(r=>[r.submissionId,r.score,r.position]),[[1,0,2]]);
  const unknown=setup(t,{judgeModule:await WebAssembly.compile(bytes)});
  assert.equal((await unknown.post(fixture())).status,503);assert.equal(unknown.count(),0);
});
