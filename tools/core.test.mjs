import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseProject,parseRows,groupSongs,demo} from '../web/charts.mjs';
import {createApp} from '../worker/server.mjs';
import {studioCardMetadata,studioPage,studioProject} from '../web/studio.mjs';
const fixtures={targets:[{isStage:true,lists:{a:['譜面データ/charts',['#Test/150/140','*Hard/12','0/1/0/1/2','3/3/40/1/null','bpm/4/180','spd/6/-1','cam/1/2/abs','col/2/4/null/null/23']]}},{name:'MOD-Test',blocks:{never:'exec'}}]};
test('extracts timed notes, id links, reverse speed, and mod name as data',()=>{
 const p=parseProject(fixtures);const c=p.charts[0];
 assert.deepEqual(c.edges,[[0,1]]);
 assert.deepEqual(c.speed,[[6,-1]]);assert.equal(c.offset,140);
 assert.deepEqual(p.mods,['MOD-Test']);assert.equal(JSON.stringify(p).includes('never'),false);
 assert.equal(demo().edges.length,6);
});
test('studio only downloads one user-selected public project through Trampoline metadata',async()=>{
 const calls=[];
 const get=async(raw,limit,timeout,opts)=>{
  const u=new URL(raw);calls.push(u);
  assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');
  if(u.pathname.includes('/studios/'))return [{id:151,title:'Test'}];
  if(u.hostname==='trampoline.turbowarp.org')return {project_token:'TEST'};
  assert.equal(u.hostname,'projects.scratch.mit.edu');assert.equal(u.searchParams.get('token'),'TEST');return fixtures;
 };
 const {projects}=await studioPage(get,0);
 assert.equal(calls.length,1);
 const parsed=await studioProject(get,projects[0].id);
 assert.equal(parsed.charts[0].title,'Test');assert.equal(JSON.stringify(parsed).includes('TEST'),false);
 assert.deepEqual(calls.map(u=>u.hostname),['trampoline.turbowarp.org','trampoline.turbowarp.org','projects.scratch.mit.edu']);
 await assert.rejects(studioProject(get,'https://bad.invalid/'),/ID/);
 assert.equal(calls.length,3);
 const a=createApp({'/':['text/html','test']});
 const response=await a.fetch(new Request('https://test.invalid/'));
 assert.match(response.headers.get('content-security-policy'),/connect-src 'self' https:\/\/trampoline\.turbowarp\.org https:\/\/projects\.scratch\.mit\.edu/);
});

test('song menu preserves distinct authored headers and source difficulty order',()=>{
 const charts=parseRows([
   '#One/150/0','*Hard/12','1/1/0/1/null','*Normal/8','2/1/0/1/null',
   '#One/150/0','*Another/16','1/1/0/1/null',
   '#Two/120/0','*Empty/9',
 ]);
 const menu=groupSongs(charts);
 assert.deepEqual(menu.map(s=>[s.title,s.charts.map(c=>c.difficulty)]),
   [['One',['Hard','Normal']],['One',['Another']]]);
 assert.notEqual(menu[0].charts[0].songRow,menu[1].charts[0].songRow);
 assert.equal(groupSongs(charts.slice(0,2).map(({songRow,...c})=>c)).length,1);
});

test('studio pagination limits oversized Trampoline pages and validates the next offset',async()=>{
 const calls=[];
 const fetcher=async raw=>{
  const url=new URL(raw);calls.push(url);
  const offset=Number(url.searchParams.get('offset'));
  return offset===0?Array.from({length:40},(_,i)=>({id:1000+i,title:'first '+i})):[{id:2123,title:'later'}];
 };
 const first=await studioPage(fetcher,0);
 assert.equal(first.nextOffset,24);assert.equal(first.exhausted,false);assert.equal(first.projects.length,24);
 assert.equal(first.projects.some(x=>x.id===1024),false);
 assert.deepEqual(await studioPage(fetcher,24),{projects:[studioCardMetadata({id:2123,title:'later'})],nextOffset:null,exhausted:true});
 await assert.rejects(studioPage(fetcher,4),/ページ/);
 assert.equal(calls.length,2);
});

test('the shipped index and individual original score require no upstream network',async()=>{
 const {default:app}=await import('../dist/server/index.js');
 const path=n=>new Request('https://test.invalid/'+n);
 const rows=await (await app.fetch(path('original-index.mjs'))).text();
 const index=await import('data:text/javascript;base64,'+Buffer.from(rows).toString('base64'));
 const data=index.default;
 assert.match(index.revision,/^[a-f0-9]{64}$/);
 assert.equal(data.length,29);
 assert.ok(data.every(d=>d.originalId>=0&&!Object.hasOwn(d,'notes')));
 const score=await app.fetch(path('api/original-chart/'+data[0].originalId));
 assert.equal(score.status,200);
 const original=await score.json();
 assert.equal(original.difficulty,data[0].difficulty);
 assert.equal(original.catalogueRevision,index.revision);
 assert.equal((await app.fetch(path('api/original'))).status,404);
 assert.equal((await app.fetch(path('api/original-chart/9000'))).status,404);
});

test('legacy songsdata is supported and only the Editor-TIM marker doubles heights',()=>{
 const rows=['#Old/180/0','*Hard/12','150/3.5/25/1.8/6','cam/151/0.5/abs','line/151/3.5/13/2','bpm/151.5/180','col/151.5/2/null/null/23','152/3/-12.5/1/null'];
 const main={name:'main',lists:{a:['songsdata',rows]}};
 const legacy={...main,variables:{x:['Editor-TIM',0]}};
 const plain=parseProject({targets:[{isStage:true},main]}).charts[0];
 const converted=parseProject({targets:[{isStage:true},legacy]}).charts[0];
 assert.deepEqual(converted,{...plain, notes:plain.notes.map(n=>({...n,height:n.height*2}))});
 assert.deepEqual(converted.edges,[[0,1]]);
 const stage={isStage:true,lists:{s:['譜面データ/charts',['#Stage/130/0','*H/9','1/1/8/1/null']]}};
 assert.equal(parseProject({targets:[stage,main]}).charts[0].notes[0].height,8);
 assert.equal(parseProject({targets:[stage,legacy]}).charts[0].notes[0].height,16);
});
