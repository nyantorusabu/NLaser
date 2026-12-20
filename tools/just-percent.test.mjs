import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {
  JUST_PERCENT_MISS_MS,JUST_PERCENT_DECIMALS,JUST_PERCENT_PREF_KEY,
  justAccuracy,justAccuracyOf,summarizeJustPercent,createJustPercentTracker,
  roundJustPercent,formatJustPercent,readJustDisplayPreference,writeJustDisplayPreference,
} from '../web/just-percent.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);

test('Just% accuracy is linear from 0 ms = 100 to the Miss boundary = 0',()=>{
  assert.equal(JUST_PERCENT_MISS_MS,133);
  assert.equal(JUST_PERCENT_DECIMALS,2);
  assert.equal(justAccuracy(1,0),100);
  assert.equal(justAccuracy(2,-66.5),50);
  assert.equal(justAccuracy(3,66.5),50);
  close(justAccuracy(2,-40),100*(1-40/133));
  close(justAccuracy(3,40),100*(1-40/133));
  assert.equal(justAccuracy(1,-133),0);
  assert.equal(justAccuracy(2,133),0);
  assert.equal(justAccuracy(3,200),0);
  assert.equal(justAccuracy(1,-0),100);
  // Miss, unjudged/empty, unknown kinds and invalid numbers are zero.
  for(const kind of [0,4,5,undefined,null]) assert.equal(justAccuracy(kind,0),0);
  for(const error of [NaN,Infinity,-Infinity,'0',null,undefined]) assert.equal(justAccuracy(1,error),0);
  assert.equal(justAccuracy(1,10,0),0);
  // Negative and positive errors use the same absolute distance.
  assert.equal(justAccuracy(3,-25),justAccuracy(2,25));
});

test('Just% summaries count every judgement and map empty/miss entries to zero',()=>{
  const entries=[{kind:1,errorMs:0},{kind:2,errorMs:-66.5},{kind:3,errorMs:133},
    {kind:4,errorMs:20},null,undefined];
  const summary=summarizeJustPercent(entries);
  assert.equal(summary.count,6);
  close(summary.percent,(100+50+0+0+0+0)/6);
  assert.deepEqual(summarizeJustPercent([]),{count:0,percent:null});
  assert.deepEqual(summarizeJustPercent(null),{count:0,percent:null});
  assert.equal(justAccuracyOf({kind:1,errorMs:0}),100);
  assert.equal(justAccuracyOf(null),0);
  const tracker=createJustPercentTracker();
  tracker.add(1,0);tracker.add(3,66.5);tracker.add(4,900);
  assert.equal(tracker.count,3);
  close(tracker.percent(),50);
  tracker.reset();
  assert.equal(tracker.count,0);assert.equal(tracker.percent(),null);
});

test('Just% display rounds half-up to two decimals and persistence is its own key',()=>{
  assert.equal(roundJustPercent(50.005),50.01);
  assert.equal(roundJustPercent(66.665),66.67);
  assert.equal(roundJustPercent(33.3333),33.33);
  assert.equal(roundJustPercent(100),100);
  assert.equal(roundJustPercent(-1),0);
  assert.equal(roundJustPercent(NaN),null);
  assert.equal(formatJustPercent(99.5),'99.50%');
  assert.equal(formatJustPercent(100),'100.00%');
  assert.equal(formatJustPercent(null),'--');
  assert.equal(formatJustPercent(0),'0.00%');
  const saved=new Map([['unrelated','keep']]);
  const storage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)};
  assert.equal(readJustDisplayPreference(storage),false);
  writeJustDisplayPreference(storage,true);
  assert.equal(saved.get(JUST_PERCENT_PREF_KEY),'1');
  assert.equal(readJustDisplayPreference(storage),true);
  writeJustDisplayPreference(storage,false);
  assert.equal(saved.get(JUST_PERCENT_PREF_KEY),'0');
  assert.equal(readJustDisplayPreference(storage),false);
  assert.equal(saved.get('unrelated'),'keep');
  assert.equal(readJustDisplayPreference({getItem(){throw Error('disabled');}}),false);
  writeJustDisplayPreference({setItem(){throw Error('disabled');}},true);
});

test('WASM judgment_error_ms exposes signed press error, zero for held links and the Miss boundary',async()=>{
  const wasm=(await WebAssembly.instantiate(readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url)))).instance.exports;
  assert.equal(wasm.miss_window_ms(),JUST_PERCENT_MISS_MS);
  wasm.configure(120,100); // beat 1 = 600, beat 2 = 1100, beat 3 = 1600
  wasm.note(1,1,1);wasm.note(2,2,1);wasm.note(3,2,1);wasm.mark_head(1);wasm.link(1,2);wasm.compile();
  wasm.judge_frame(630,1,1); // manual head +30 ms late
  assert.equal(wasm.judgment_count(),1);
  assert.deepEqual([wasm.judgment_kind(0),wasm.judgment_error_ms(0)],[1,30]);
  assert.equal(justAccuracy(wasm.judgment_kind(0),wasm.judgment_error_ms(0)),100*(1-30/133));
  wasm.judge_frame(1100,2,2); // linked head exactly on time
  assert.deepEqual([wasm.judgment_kind(0),wasm.judgment_error_ms(0)],[1,0]);
  wasm.judge_frame(1595,2,0); // held link completes 5 ms before its target time
  assert.deepEqual([wasm.judgment_kind(0),wasm.judgment_error_ms(0)],[1,0]);
  wasm.reset();
  wasm.judge_frame(1700,0,0); // misses beat 1, the linked head and its unstarted link target
  assert.equal(wasm.judgment_count(),3);
  assert.deepEqual([0,1,2].map(i=>[wasm.judgment_kind(i),justAccuracy(wasm.judgment_kind(i),wasm.judgment_error_ms(i))]),
    [[4,0],[4,0],[4,0]]);
  // Early and late non-head presses report their signed dt.
  wasm.reset();wasm.configure(120,0);
  wasm.note(1,1,1);wasm.note(2,2,1);wasm.note(3,3,1);wasm.compile();
  wasm.judge_frame(420,1,1); // beat 1 at 500: -80 EARLY
  assert.deepEqual([wasm.judgment_kind(0),wasm.judgment_error_ms(0)],[2,-80]);
  wasm.judge_frame(1080,2,2); // beat 2 at 1000: +80 LATE
  assert.deepEqual([wasm.judgment_kind(0),wasm.judgment_error_ms(0)],[3,80]);
});
