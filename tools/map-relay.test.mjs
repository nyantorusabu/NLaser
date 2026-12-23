import {test} from 'node:test';
import assert from 'node:assert/strict';
import {relayMapPage,hubMapPaths,publicMapOptions,relayCoverageNotices,relayDifficultyLabel,dedupeRelayMaps,groupRelayPackages,relayDifficultySummary,relayMergedSummary,relayPackId,relayPackageName,relayPackageNames} from '../web/map-relay.mjs';
import {scratchAssetURL,scratchStudioURL} from '../web/scratch-relay.mjs';
import {fetchHubMapRelease} from '../web/hub-map-release.mjs';
import {createHash} from 'node:crypto';
import {relayMapSong,verifyRelayRevision} from '../web/map-release-proof.mjs';
import {readFile} from 'node:fs/promises';

const bytes=await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url));
const digest=b=>createHash('sha256').update(b).digest('hex');
const identity=(source,id,revision,mapKey,sourceRow,position=0)=>{
 return {source,id,revision,mapKey,sourceRow,position,key:[source,id,revision,mapKey].join(':'),parentTitle:'Fixture Pack',
  difficulties:[{ordinal:0,name:'HARD',level:'7'},{ordinal:1,name:'EXPERT',level:'11'}]};
};
const scratch={...identity('scratch',123,'a'.repeat(64),'row:4',4),game:'relaser',title:'光猫 / Scratch',author:'scratch',
 thumbnail:'/api/relay/scratch/thumbnails/123',detailUrl:'/api/relay/scratch/projects/123',rating:null,avatar:'/api/relay/scratch/avatars/987',popularity:{metric:'scratch_loves',value:19}};
const id='12345678-1234-4321-abcd-1234567890ab',version='旧 Ver. 1',paths=hubMapPaths(id,version);
const ne={...identity('ne',id,digest(bytes),'row:0',0),version,format:'rlmap',game:'nelaser',title:'光猫 / Ne:Hub',author:'ne',
 thumbnail:null,downloadUrl:paths.file,detailUrl:paths.root,rating:{average:4.35,count:21},popularity:{metric:'ne_ratings_count',value:21}};
const cursor='01234567-890a-bcde-f012-34567890abcd';
const page=(items,nextCursor=null,state='ready')=>({items,nextCursor,indexUpdatedAt:null,scratchIndex:{state,indexUpdatedAt:null}});
test('server owns query, source, game, sort, recent order, cursor and result order',async()=>{
 const calls=[];
 const get=async(url,_max,_timeout,options)=>{calls.push([new URL(url),options]);return calls.length===1?page([ne,scratch],cursor):page([scratch]);};
 const initial=await relayMapPage(get,{source:'all',game:'all',sort:'rating',q:' 光猫＆ 🎵 '});
 assert.deepEqual(initial.projects.map(p=>p.key),[ne.key,scratch.key]);
 assert.equal(initial.projects[0].rating.average,4.35);assert.equal(initial.projects[1].rating,null);
 assert.deepEqual(initial.projects[1].popularity,scratch.popularity);
 assert.equal(initial.nextCursor,cursor);assert.equal(initial.projects[0].difficulties.length,2);
 const latest=await relayMapPage(get,{source:'scratch',game:'relaser',order:'popular',cursor});
 assert.equal(latest.exhausted,true);
 assert.equal(calls[0][0].origin,'https://ne-api.nyaitter.jp');assert.equal(calls[0][0].pathname,'/api/relay/maps');
 assert.deepEqual(Object.fromEntries(calls[0][0].searchParams),{source:'all',game:'all',q:'光猫＆ 🎵',sort:'rating',limit:'24'});
 assert.equal(calls[1][0].pathname,'/api/relay/maps/recent');
 assert.deepEqual(Object.fromEntries(calls[1][0].searchParams),{source:'scratch',game:'relaser',order:'popular',limit:'24',cursor});
 assert.equal(calls[1][1].credentials,'omit');assert.equal(calls[1][1].redirect,'error');
});
test('reject untrusted source/type references, oversized or repeated cursors, pending availability and origins',async()=>{
 const out=await relayMapPage(async()=>page([
  {...scratch,thumbnail:'https://upstream.invalid/abc'}, {...ne,downloadUrl:'https://upstream.invalid/file'},
  {...ne,detailUrl:'/api/hub/catalog/'+id+'/not-the-map'}, {...ne,format:'js'}, ne,
 ]),{game:'relaser',source:'all'});
 assert.equal(out.projects.length,2);assert.equal(out.projects[0].thumbnail,null);
 // The 'nelaser'-tagged Ne:Hub row is not dropped: it is a Re:Laser chart.
 assert.equal(out.projects[1].game,'relaser');
 await assert.rejects(relayMapPage(async()=>page([],cursor),{cursor}),/応答/);
 await assert.rejects(relayMapPage(async()=>assert.fail('invalid query should not fetch'),{cursor:'https://evil.invalid'}));
 assert.equal(publicMapOptions('https://game.nyaitter.jp').credentials,'include');
 for(const origin of ['https://013.nyaitter.jp','https://game.nyaitter.jp.evil.invalid','http://127.0.0.1:5000'])assert.equal(publicMapOptions(origin).credentials,'omit');
 assert.equal(scratchAssetURL(123,'a'.repeat(32)+'.png'),'https://ne-api.nyaitter.jp/api/relay/scratch/projects/123/assets/'+'a'.repeat(32)+'.png');
 for(const value of ['https://evil.invalid/s.mp3','../file.png','a'.repeat(32)+'.svg','a'.repeat(32)+'.png\n'])assert.throws(()=>scratchAssetURL(123,value));
 assert.equal(new URL(scratchStudioURL('猫&🎵',0)).searchParams.get('q'),'猫&🎵');
});
test('Ne:Hub import rechecks immutable publication before fetching; Scratch uses a different source',async()=>{
 const calls=[],progress=[];
 const item={...ne,status:'published',kind:'map'};
 const getJson=async(url,_limit,_timeout,o)=>{calls.push([url,o.redirect]);return {item};};
 const fetcher=async(url,o)=>{calls.push([url,o.redirect]);return new Response(bytes);};
 const read=await fetchHubMapRelease(ne,{getJson,fetcher,progress:n=>progress.push(n)});
 assert.equal(read.parsed.title,ne.title);assert.ok(read.parsed.charts.length);assert.deepEqual(progress,[1,2]);
 assert.deepEqual(calls,[[new URL(paths.detail,'https://ne-api.nyaitter.jp').href,'error'],[new URL(paths.file,'https://ne-api.nyaitter.jp').href,'error']]);
 for(const altered of [{...item,version:'latest'},{...item,status:'pending'},{...item,downloadUrl:'/api/hub/catalog/'+id+'/file'}])
  await assert.rejects(fetchHubMapRelease(ne,{getJson:async()=>({item:altered}),fetcher:()=>assert.fail('unexpected binary')}),/現在/);
 await assert.rejects(fetchHubMapRelease(scratch,{getJson:()=>assert.fail('source confusion')}),/現在/);
 await assert.rejects(fetchHubMapRelease(ne,{getJson,fetcher:async()=>new Response('x',{headers:{'content-length':'10000001'}})}),/大き/);
 const unavailable={...ne,format:'ndnt'};
 await assert.rejects(fetchHubMapRelease(unavailable,{loadNodenote:()=>Promise.reject(Error('module missing'))}),/このビルド/);
 let checked;
 const launched=await fetchHubMapRelease(unavailable,{loadNodenote:async()=>({fetchNodenoteRelease(request){checked=request;return {file:new Blob([bytes]),parsed:{title:'ndnt approved'}};}})});
 assert.deepEqual(checked,{id,version});assert.equal(launched.parsed.title,'ndnt approved');
});

test('two Maps in one Scratch project retain independent keys; row match wins even with duplicate titles',async()=>{
 const second={...scratch,...identity('scratch',123,scratch.revision,'row:8',8,1)};
 const {projects}=await relayMapPage(()=>page([scratch,second]),{source:'scratch'});
 assert.equal(projects.length,2);assert.notEqual(projects[0].key,projects[1].key);
 const songs=[{title:'equal',charts:[{songRow:4}]},{title:'equal',charts:[{songRow:8},{songRow:8}]}];
 assert.equal(relayMapSong(songs,projects[1]),songs[1]);
 assert.throws(()=>relayMapSong(songs,{...second,mapKey:'row:4'}),/版が/);
 assert.throws(()=>relayMapSong(songs,{...second,format:'ndnt',source:'ne',mapKey:'ndnt:0',position:0}),/版が/);
 await verifyRelayRevision(new Blob([bytes]),ne.revision);
 await assert.rejects(verifyRelayRevision(new Blob(['changed']),ne.revision),/版が/);
 await assert.rejects(fetchHubMapRelease({...ne,revision:'0'.repeat(64)},{getJson:()=>({item:{...ne,status:'published',kind:'map'}}),fetcher:()=>new Response(bytes)}),/版が/);
});


test('null difficulty metadata keeps exact map cardinality; coverage notices do not claim full index',async()=>{
 const options={source:'all',game:'all'};
 const unknown={...scratch,difficulties:[{ordinal:0,name:null,level:null},{ordinal:1,name:'HARD',level:null}]};
 const indexed={...page([unknown,ne]),scratchIndex:{state:'stale',coverage:{total:10,analyzed:7}},
  neIndex:{total:4,indexed:1,backlog:2,unsupported:1}};
 const result=await relayMapPage(async()=>indexed,options);
 assert.deepEqual(result.projects.map(m=>m.key),[scratch.key,ne.key]);
 assert.deepEqual(result.projects[0].difficulties,unknown.difficulties);
 assert.deepEqual(unknown.difficulties.map(relayDifficultyLabel),['—','HARD —']);
 assert.equal(result.projects[0].rating,null);
 assert.deepEqual(relayCoverageNotices({...result,...options}),[
  'Scratchは前回の検索データを表示中','Scratch：未確認 3件','Ne:Hub全体：未索引 2件','Ne:Hub全体：検索対象外 1件',
 ]);
 assert.deepEqual(relayCoverageNotices({...result,source:'ne',game:'nodenote'}).map(v=>v.split('：')[1]),['未索引 2件','検索対象外 1件']);
 assert.deepEqual(relayCoverageNotices({...result,source:'scratch',game:'nelaser'}),[]);
 const malformed=await relayMapPage(async()=>({...indexed,items:[{...unknown,difficulties:[{ordinal:0,level:null}]},ne],
  scratchIndex:{state:'ready',coverage:{total:10,analyzed:11}},neIndex:{total:4,indexed:5,backlog:1,unsupported:0}}),options);
 assert.deepEqual(malformed.projects.map(m=>m.key),[ne.key]);
 assert.equal(malformed.scratchCoverage,null);assert.equal(malformed.neCoverage,null);
});

// Mirrors the live relay rows for マシンガンポエムドール (2026-12-23):
// the same note layout under one digest across different authors, one
// different layout under another digest, and one digest-less row that
// shares the title but is a different chart — title alone must never merge.
const mgd=(id,author,digest,popularity,publishedAt,title='マシンガンポエムドール')=>{
 const revision='b'.repeat(64);
 return {source:'scratch',id,revision,mapKey:'row:16',sourceRow:16,position:16,
  key:['scratch',id,revision,'row:16'].join(':'),game:'relaser',title,author,cardAuthor:author,
  parentTitle:'',popularity:{metric:'scratch_loves',value:popularity},publishedAt,rating:null,
  difficulties:[{ordinal:0,name:'HARD',level:'16',...(digest?{chartDigest:digest}:{})}]};
};
const b254='b254107870e4d172',a159='a159e64416c4ca4e';
test('chart digest passes through the card only when it is 16 lowercase hex',async()=>{
 const digestRow={...scratch,difficulties:[
  {ordinal:0,name:'HARD',level:'16',chartDigest:b254},
  {ordinal:1,name:'EXPERT',level:'11',chartDigest:'not-hex'},
  {ordinal:2,name:'MASTER',level:'33',chartDigest:'b254107870e4d17'}]};
 const out=await relayMapPage(async()=>page([digestRow]),{source:'all',game:'all'});
 assert.equal(out.projects.length,1);
 assert.equal(out.projects[0].difficulties[0].chartDigest,b254);
 assert.equal(out.projects[0].difficulties[1].chartDigest,undefined);
 assert.equal(out.projects[0].difficulties[2].chartDigest,undefined);
});
test('dedup merges rows sharing one chart digest, most popular Package first',()=>{
 const a=mgd(611841091,'OKIGUMO-K',b254,120,'2024-01-02T00:00:00Z');
 const b=mgd(621217909,'MANAPP',b254,80,'2024-01-03T00:00:00Z');
 const c=mgd(634736814,'KAMAKILID',a159,200,'2024-01-01T00:00:00Z');
 const noDigest=mgd(606324276,'SUZUSP6',null,500,'2024-01-04T00:00:00Z');
 const otherTitle=mgd(719618625,'OKIGUMO-K',b254,90,'2024-01-05T00:00:00Z','別の曲');
 const merged=dedupeRelayMaps([a,b,c,noDigest,otherTitle]);
 assert.equal(merged.length,4);
 const ab=merged.find(row=>row.key===a.key);
 assert.ok(ab);
 assert.deepEqual(ab.variants.map(row=>row.key),[b.key]);
 assert.equal(ab.difficulties.length,1);
 assert.deepEqual(ab.difficulties[0].sources,[a.key,b.key]);
 assert.equal(ab.difficulties[0].chartDigest,b254);
 assert.equal(relayMergedSummary(ab),`同じ譜面 他1件：@${a.author}、@${b.author}`);
 assert.deepEqual(relayPackageNames(ab).map(n=>n.name),[`@${a.author}`,`@${b.author}`]);
 // The other digest and the digest-less row stand alone, in order.
 assert.equal(merged.find(row=>row.key===c.key)?.variants,undefined);
 assert.equal(merged.find(row=>row.key===noDigest.key)?.variants,undefined);
 assert.equal(merged.find(row=>row.key===otherTitle.key)?.variants,undefined);
 assert.deepEqual(merged.map(row=>row.key),[a.key,c.key,noDigest.key,otherTitle.key]);
 // Idempotent: merging an already merged page changes nothing.
 assert.deepEqual(dedupeRelayMaps(merged),merged);
 // Without any digest, identical titles never merge.
 assert.equal(dedupeRelayMaps([mgd(1,'A',null,1,'2024-01-01T00:00:00Z'),mgd(2,'B',null,2,'2024-01-01T00:00:00Z')]).length,2);
 // A single row passes through unchanged.
 const single=mgd(9,'C',b254,1,'2024-01-01T00:00:00Z');
 assert.deepEqual(dedupeRelayMaps([single]),[single]);
});
test('difficulty summary counts distinct charts behind one name and level',()=>{
 assert.equal(relayDifficultySummary([{name:'HARD',level:'16',chartDigest:b254},{name:'HARD',level:'16',chartDigest:a159}]),'HARD 16（2種）');
 assert.equal(relayDifficultySummary([{name:'HARD',level:'16',chartDigest:b254},{name:'EXPERT',level:'11'}]),'HARD 16 / EXPERT 11');
 assert.equal(relayDifficultySummary([{name:'HARD',level:'16'}]),'HARD 16');
});
test('package grouping is one row per Package, in first-appearance order',()=>{
 const a=mgd(611841091,'OKIGUMO-K',b254,120,'2024-01-02T00:00:00Z');
 const a2={...a,key:a.key.replace('row:16','row:13'),mapKey:'row:13',sourceRow:13,
  difficulties:[{ordinal:0,name:'NORMAL',level:'13',chartDigest:'c'.repeat(16)}]};
 const b=mgd(621217909,'MANAPP',b254,80,'2024-01-03T00:00:00Z');
 const groups=groupRelayPackages([a,b,a2,a]);
 assert.equal(groups.length,2);
 assert.equal(groups[0].key,'scratch:611841091');
 assert.deepEqual(groups[0].rows.map(row=>row.key),[a.key,a2.key]);
 assert.equal(groups[1].rows.length,1);
 assert.equal(groups[0].name,'@OKIGUMO-K');
});
test('installed Package id and Package names',()=>{
 assert.equal(relayPackId(mgd(611841091,'OKIGUMO-K',b254,1,'2024-01-01T00:00:00Z')),'studio:611841091');
 assert.equal(relayPackId(ne),'local:hub:'+id+':'+encodeURIComponent(version));
 assert.equal(relayPackId({source:'scratch',id:'x'}),null);
 assert.equal(relayPackageName({...mgd(1,'A',null,1,'2024-01-01T00:00:00Z'),parentTitle:'Pack A'}),'Pack A');
 assert.equal(relayPackageName(mgd(1,'A',null,1,'2024-01-01T00:00:00Z')),'@A');
});
test('two Maps of one Scratch project share one relayPackId, so installed state must not key on it',()=>{
 // mgd builds rows by sourceRow; rows 0 and 4 are different Maps of the
 // same project. Importing one must not mark the other installed.
 const a=mgd(611841091,'OKIGUMO-K',b254,1,'2024-01-01T00:00:00Z');
 const b={...a,key:'scratch:611841091:'+'b'.repeat(64)+':row:4',mapKey:'row:4',sourceRow:4,position:4};
 assert.notEqual(a.key,b.key);
 assert.equal(a.mapKey,'row:16');
 assert.equal(b.mapKey,'row:4');
 assert.equal(relayPackId(a),'studio:611841091');
 assert.equal(relayPackId(b),'studio:611841091');
});
test('Ne:Laser is not a game: tagged entries normalize to Re:Laser, the option is gone',async()=>{
 const tagged={...scratch,game:'nelaser'};
 const out=await relayMapPage(async()=>page([tagged,ne]),{source:'all',game:'all'});
 assert.deepEqual(out.projects.map(p=>p.game),['relaser','relaser']);
 await assert.rejects(relayMapPage(async()=>page([]),{game:'nelaser'}),TypeError);
 assert.deepEqual(relayCoverageNotices({scratchState:'stale',scratchCoverage:{pending:1},neCoverage:{backlog:2},source:'all',game:'nelaser'}),
  ['Ne:Hub全体：未索引 2件']);
});
