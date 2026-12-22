import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {firstNoteCountPlan,initialCountSchedule,firstCountDigit,skipIntroStart} from '../web/playback-clock.mjs';
const bin=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
async function score({bpm=120,offset=0,tempo=[],beats,skip}){
 const wasm=(await WebAssembly.instantiate(bin)).instance.exports;wasm.configure(bpm,offset);
 for(const row of tempo)wasm.tempo(...row);
 for(const b of beats)wasm.note(b,1,1);
 wasm.compile();if(skip!=null)wasm.skip_before(offset+skip);
 const records=beats.map((beat,index)=>({beat,time:wasm.note_time(index),index}));
 return firstNoteCountPlan(records,b=>wasm.beat_time(b),n=>wasm.note_state(n.index)===0);
}
for(const [name,c,expected,end] of [
 ['beat zero',{beats:[8,0,0]},[-2000,-1500,-1000,-500],0],
 ['beat one at 60 BPM',{bpm:60,beats:[1]},[-3000,-2000,-1000,0],1000],
 ['late first note',{beats:[8]},[2000,2500,3000,3500],4000],
 ['beat map and positive recording offset',{beats:[4],tempo:[[1,60],[3,240]],offset:125},[125,625,1625,2625],2875],
 ['negative offset',{bpm:240,beats:[0],offset:-350},[-1350,-1100,-850,-600],-350],
 ['skip filters earlier notes',{beats:[0,1,8],skip:3500},[2000,2500,3000,3500],4000],
])test(name+' uses independently expected real Rust/WASM times and exact digit boundaries',async()=>{
 const p=await score(c);assert.deepEqual(p,{times:expected,end});
 const epoch=50, clock=skipIntroStart(epoch,c.offset??0,0,true,Infinity,{bpm:c.bpm??120,tempo:c.tempo??[]});
 const s=initialCountSchedule(clock,p,epoch,true);assert.equal(s.clock.audioStartMs,0);
 const display=s.display;assert.deepEqual(display.steps.map(x=>x.digit),[4,3,2,1]);
 assert.equal(firstCountDigit(display,display.steps[0].when-.0001),0);
 for(const {digit,when} of display.steps){assert.equal(firstCountDigit(display,when),digit);assert.equal(firstCountDigit(display,when+.0001),digit)}
 assert.equal(firstCountDigit(display,display.end-.0001),1);assert.equal(firstCountDigit(display,display.end),0);
 assert.equal(firstCountDigit(display,display.end+10),0);
 if(name==='late first note')assert.equal(s.clock,clock,'late chart does not shift the audio timeline');
});
test('middle of window: no seek, forced delay, backfill, or phantom fourth strike',()=>{
 const clock={startAt:3.2,audioStartMs:1000,audioOrigin:2.2},p={times:[0,500,1000,1500],end:2000};
 const s=initialCountSchedule(clock,p,3.1,false);assert.equal(s.clock,clock);
 assert.deepEqual(s.display,{steps:[{digit:2,when:3.2},{digit:1,when:3.7}],end:4.2});
 assert.equal(firstCountDigit(s.display,3.1),0);
 assert.equal(initialCountSchedule(clock,p,5,false).display,null);
});
test('missing or skipped-only note set cannot produce count; no fifth beat callback',async()=>{
 assert.equal(await score({beats:[]}),null);assert.equal(await score({beats:[0,1],skip:5000}),null);
 const called=[];const p=firstNoteCountPlan([{time:1200,beat:4},{time:NaN,beat:0}],b=>(called.push(b),200*b));
 assert.deepEqual(called,[0,1,2,3]);assert.equal(p.end,1200);
});
