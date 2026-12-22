import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createResumeCues} from '../web/sfx.mjs';
import {countInState} from '../web/pause-stage.mjs';

test('resume cues share the four display intervals; no hit at music start',()=>{
 for(const [start,end] of [[5.5,7.5],[12,15.5],[9,10],[11,19]]){
  const cues=createResumeCues();
  const scheduled=[];
  cues.start((name,time)=>{scheduled.push({name,time});return new EventTarget();},start,[0,1,2,3].map(i=>(end-start)*250*i));
  assert.equal(scheduled.length,4);
  for(const [i,hit] of scheduled.entries()){
   assert.equal(hit.name,'hitnotes');
   assert.equal(hit.time,start+(end-start)*i/4);
   assert.equal(countInState((end-hit.time)*1000,(end-start)*1000,4).remainingBeats,4-i);
  }
  assert.ok(scheduled.every(hit=>hit.time<end));
 }
});

test('replacement and cancellation stop only still-tracked sources, and silent scheduling is harmless',()=>{
 const cues=createResumeCues();
 const items=[];
 const schedule=(name,when)=>{
  const source=new EventTarget();
  source.count=0; source.stop=()=>source.count++;
  items.push({name,when,source});
  return source;
 };
 cues.start(schedule,1,[0,500,1000,1500]);
 items[0].source.dispatchEvent(new Event('ended'));
 cues.start(schedule,4,[0,1000,2000,3000]);
 assert.deepEqual(items.map(s=>s.source.count),[0,1,1,1,0,0,0,0]);
 cues.stop();
 cues.stop();
 assert.deepEqual(items.map(s=>s.source.count),[0,1,1,1,1,1,1,1]);
 assert.doesNotThrow(()=>cues.start(()=>null,10,[0,500,1000,1500]));
 assert.doesNotThrow(()=>cues.start(undefined,10,[0,500,1000,1500]));
 cues.stop();
});

test('a mixer scheduling failure cannot interrupt resume or leave a partial count queued',()=>{
 const cues=createResumeCues();
 let attempts=0,stops=0;
 const schedule=()=>{
  if(++attempts===3)throw Error('unavailable mixer');
  const s=new EventTarget();
  s.stop=()=>stops++;
  return s;
 };
 assert.doesNotThrow(()=>cues.start(schedule,3,[0,500,1000,1500]));
 assert.equal(attempts,3);assert.equal(stops,2);
 cues.stop();
 assert.equal(stops,2);
});
