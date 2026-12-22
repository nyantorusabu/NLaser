import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {test} from 'node:test';
import {parseProject} from '../web/charts.mjs';
import {authoredRows} from './source-event-fixture.mjs';
import {chartColors,chartDefaults} from '../web/color-events.mjs';
import {loadCameraEvents,stepCameraEvents} from '../web/camera-events.mjs';

const expected={
 '388537072':['2.17','stage/譜面データ/charts','MUSIC',29,1611,1811,1665,76,2403,3,'15.1.1','7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68'],
 '1101359652':[null,'stage/譜面データ/charts','MUSIC',1,850,365,272,0,0,0,'11.1.0','8b1f9f149b890bdfac5fe9dc762b056bb3fe2dd941e83aa107f4b3167d326bc7'],
 '918564483':[null,'main/songsdata','main',1,5,0,39,0,0,0,'2.0.5','f68cb41898f24a13af926822f53b883ac10de8eae11445c8db00927ceb53188d'],
 '1389117141':['2.15.1','stage/譜面データ/charts','MUSIC',1,2,1,36,1,0,0,'15.1.1','a1273c6748dc34c49a14507eb4fe9a1dbf202aeda30ded4fe55803271ec99b5c'],
 '1219512272':['2.13.3','stage/譜面データ/charts','MUSIC',8,268,489,190,0,438,0,'13.7.4-svg','677c96c8f185ec7df7c05c5ce391e11f90fc4fa0aceead5f248bf89c5b7e5bb4']
};
const summary=d=>[d.scratchSource.version,d.scratchSource.schema,d.scratchSource.soundTarget,d.charts.length,
 ...['camera','colors','speed','tempo','guides','modReferences'].map(key=>d.charts.reduce((s,c)=>s+(c[key]?.length??0),0))];
const refs=process.env.RELASER_EVENT_REFERENCES;
test('public original and Studio formats preserve the listed event families without relying on internal variable/list IDs',
 {skip:!refs},async t=>{
 for(const [id,shape] of Object.entries(expected)){
  const raw=await readFile(join(refs,id+'.json')),project=JSON.parse(raw),data=parseProject(project);
  const sha=createHash('sha256').update(raw).digest('hex');
  assert.deepEqual([...summary(data),project.meta.vm,sha],shape);
  if(id==='1219512272')assert.ok(data.charts.some(c=>c.speed.some(([b,s])=>b===103&&s===999999999999)));
  assert.equal(data.scratchSource.eventWarnings.total,0);
  assert.ok(data.charts.length>0&&Object.keys(data.embeddedAudio).length>0);
  t.diagnostic(JSON.stringify({id,shape:summary(data),vm:project.meta.vm,sha}));
 }
});

test('bad event rows warn but never shift note or guide identities or inject a false blackout',async()=>{
 const chartRows=authoredRows;
 const data=parseProject({targets:[{name:'Stage',isStage:true,lists:{weirdId:['譜面データ/charts',chartRows]}},
  {name:'main',variables:{x:['%version','2.17']},lists:{shadow:['songsdata',['#Wrong/120/0','*X/1','1/1/0/1/null']]}}]});
 assert.equal(data.charts[0].title,'Fixture');assert.equal(data.scratchSource.eventWarnings.total,6);
 const chart=data.charts[0]; assert.deepEqual(chart.notes.map(x=>x.id),[1,8]);assert.deepEqual(chart.edges,[[0,1]]);
 assert.deepEqual(chart.guides.map(x=>x[0]),['err','1','2']);assert.equal(chart.camera.length,1);
 const c=chartColors({chart_beat:x=>x},chart.colors);
 assert.equal(c.sample(.9).background,chartDefaults[0]);
 assert.equal(c.sample(1).notes,chartDefaults[2]);
 assert.equal(c.sample(1.001).notes,null);
 assert.equal(c.sample(2).notes,null);
 assert.equal(c.sample(2.01).notes,chartDefaults[2]);
 const {instance:{exports:w}}=await WebAssembly.instantiate(await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url)));
 const camera=[['0','0','abs','40','130','-240','0','-15','0'],['1','2','res','','','','',''],['4','1','impossible']];
 assert.equal(loadCameraEvents(w,camera),2);
 assert.deepEqual(stepCameraEvents(w,0,1),[40,130,-240,0,-15,0]);
 assert.deepEqual(stepCameraEvents(w,1,2),[20,130,-220,0,-15,0]);
 assert.deepEqual(stepCameraEvents(w,2,3),[0,130,-200,0,-15,0]);
 assert.deepEqual(stepCameraEvents(w,3,5),[0,130,-200,0,-15,0]);
});
