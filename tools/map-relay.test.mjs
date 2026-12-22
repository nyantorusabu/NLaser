import {test} from 'node:test';
import assert from 'node:assert/strict';
import {relayMapPage,hubMapPaths,publicMapOptions,relayCoverageNotices,relayDifficultyLabel} from '../web/map-relay.mjs';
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
 assert.equal(out.projects.length,1);assert.equal(out.projects[0].thumbnail,null);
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
