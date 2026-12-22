import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {firstNoteCountPlan,initialCountSchedule,firstCountDigit,skipIntroStart} from '../web/playback-clock.mjs';
const bin=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
async function score({bpm=120,offset=0,tempo=[],beats,skip,inputOffset=0}){
 const wasm=(await WebAssembly.instantiate(bin)).instance.exports;wasm.configure(bpm,offset);
 for(const row of tempo)wasm.tempo(...row);
 for(const b of beats)wasm.note(b,1,1);
 wasm.compile();if(skip!=null)wasm.skip_before(offset+skip);
 const records=beats.map((beat,index)=>({beat,time:wasm.note_time(index),index}));
 return firstNoteCountPlan(records,b=>wasm.beat_time(b),n=>wasm.note_state(n.index)===0,inputOffset);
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
 const epoch=50, clock=skipIntroStart(epoch,c.offset??0,0,true);
 const s=initialCountSchedule(clock,p,epoch);assert.equal(s.clock,clock);assert.equal(s.clock.audioStartMs,0);
 const display=s.display;assert.deepEqual(display.steps.map(x=>x.digit),[4,3,2,1]);
 assert.equal(s.cues.length,4);
 for(const [i,{digit,when}] of display.steps.entries()){
  assert.ok(Math.abs(s.cues[i]-when)<1e-9);
 }
 assert.equal(firstCountDigit(display,display.steps[0].when-.0001),0);
 for(const {digit,when} of display.steps){assert.equal(firstCountDigit(display,when),digit);assert.equal(firstCountDigit(display,when+.0001),digit)}
 assert.equal(firstCountDigit(display,display.end-.0001),1);assert.equal(firstCountDigit(display,display.end),0);
 assert.equal(firstCountDigit(display,display.end+10),0);
 assert.equal(s.clock,clock,'the count never shifts the audio timeline');
});
test('middle of window: no seek, forced delay, backfill, or phantom fourth strike',()=>{
 const clock={startAt:3.2,audioStartMs:1000,audioOrigin:2.2},p={times:[0,500,1000,1500],end:2000};
 const s=initialCountSchedule(clock,p,3.1);assert.equal(s.clock,clock);
 assert.deepEqual(s.display,{steps:[{digit:2,when:3.2},{digit:1,when:3.7}],end:4.2});
 assert.deepEqual(s.cues,[3.2,3.7]);
 assert.equal(firstCountDigit(s.display,3.1),0);
 assert.equal(initialCountSchedule(clock,p,5).display,null);
});

test('display steps follow inputOffset while count cues keep the note hit-sound lead',async()=>{
 const c={bpm:120,offset:125,beats:[4]};
 const p=await score({...c,inputOffset:-180});
 assert.deepEqual(p,{times:[-55,445,945,1445],end:1945});
 const epoch=50,clock=skipIntroStart(epoch,c.offset,0,true),origin=epoch+4-c.offset/1000;
 const s=initialCountSchedule(clock,p,epoch,{inputOffsetMs:-180,sfxLeadMs:-90});
 assert.equal(s.clock,clock);
 assert.deepEqual(s.display.steps.map(x=>x.digit),[4,3,2,1]);
 const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' != '+b);
 for(const [i,{when}] of s.display.steps.entries())near(when,origin+[-55,445,945,1445][i]/1000);
 near(s.display.end,origin+1.945);
 // Raw beat times 125/625/1125/1625 ms; the fourth count sound is 1535 ms,
 // exactly one beat before the first note's hit sound at 2035 ms.
 for(const [i,cue] of s.cues.entries())near(cue,origin+[35,535,1035,1535][i]/1000);
 near(origin+2.035-s.cues[3],0.5);
 near(origin+(2125-180)/1000-s.display.end,0);
});

test('beats before the start epoch are dropped without moving the fixed preroll clock',()=>{
 const clock={startAt:54,audioStartMs:0,audioOrigin:54,prepareMs:4000};
 const plan={times:[-6000,-4000,-2000,0],end:250};
 const s=initialCountSchedule(clock,plan,50,{sfxLeadMs:-90});
 assert.equal(s.clock,clock);
 assert.deepEqual(s.display.steps,[{digit:3,when:50},{digit:2,when:52},{digit:1,when:54}]);
 assert.ok(Math.abs(s.display.end-54.25)<1e-9);
 for(const [i,cue] of s.cues.entries())assert.ok(Math.abs(cue-(54+[-4000,-2000,0][i]/1000-0.09))<1e-9);
});
test('missing or skipped-only note set cannot produce count; no fifth beat callback',async()=>{
 assert.equal(await score({beats:[]}),null);assert.equal(await score({beats:[0,1],skip:5000}),null);
 const called=[];const p=firstNoteCountPlan([{time:1200,beat:4},{time:NaN,beat:0}],b=>(called.push(b),200*b));
 assert.deepEqual(called,[0,1,2,3]);assert.equal(p.end,1200);
});
