import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {touchContactMask,sampleTouchRearm} from '../web/playfield.mjs';
import {createMenuPreview} from '../web/menu-preview.mjs';

const bytes=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
async function engine(){return (await WebAssembly.instantiate(bytes)).instance.exports;}

test('input time boundaries: every JUST/EARLY/LATE/MISS threshold on both sides',async()=>{
  const w=await engine();
  w.configure(120,0);
  w.note(2,1,1); // time 1000 ms; JUST=66, FAR=100, MISS=133
  w.compile();
  const judge=(t,pressed=1)=>{
    w.reset();
    w.judge_frame(t,pressed?pressed:0,pressed?pressed:0);
    return {count:w.judgment_count(),kind:w.judgment_count()?w.judgment_kind(0):null,
      source:w.judgment_count()?w.judgment_source(0):null,
      just:w.stat(0),far:w.stat(1),miss:w.stat(2),error:w.judgment_count()?w.judgment_error_ms(0):null};
  };
  // Early edge: before -133 no judgement is produced; -133 is a far MISS press.
  assert.equal(judge(866).count,0);
  assert.deepEqual([judge(866).just,judge(866).miss],[0,0]);
  assert.deepEqual([judge(867).kind,judge(899).kind],[4,4]);
  assert.deepEqual([judge(900).kind,judge(903).kind],[2,2]); // dt -100 / -97 EARLY
  assert.deepEqual([judge(933).kind,judge(934).kind],[2,1]); // -67 EARLY / -66 JUST
  assert.deepEqual([judge(1000).kind,judge(1000).error],[1,0]);
  assert.deepEqual([judge(1066).kind,judge(1067).kind],[1,3]); // +66 JUST / +67 LATE
  assert.deepEqual([judge(1100).kind,judge(1101).kind],[3,4]); // +100 LATE / +101 MISS
  // Signed errors keep the press direction for the timing bar and Just%.
  assert.equal(judge(934).error,-66);
  assert.equal(judge(1066).error,66);
  // A manual far press and a timeout miss are both kind 4 with source 4 (far/timeout MISS).
  assert.equal(judge(867).source,4);
  assert.equal(judge(1133,0).count,0,'at exactly +133 ms a blank frame has not timed out yet');
  const timeout=judge(1134,0);
  assert.deepEqual([timeout.count,timeout.kind,timeout.source,timeout.miss],[1,4,4,1]);
});

test('four-key simultaneous chords, wrong-lane/empty presses and multi-touch masks',async()=>{
  const w=await engine();
  w.configure(120,0);
  for(let lane=1;lane<=4;lane++)w.note(2,lane,1);
  w.compile();
  // Two fingers (left/right equal-width zones) produce bits 1|8 and hit lanes 1 and 4 together.
  const dividers=[.25,.5,.75],rect={left:0,width:480,height:360};
  const fingerA=touchContactMask(100,rect,dividers,'equal','native');
  const fingerB=touchContactMask(380,rect,dividers,'equal','native');
  assert.deepEqual([fingerA,fingerB],[1,8]);
  const multi=fingerA|fingerB;
  w.judge_frame(1000,multi,multi);
  assert.deepEqual([0,1,2,3].map(i=>w.note_state(i)),[1,0,0,1]);
  assert.deepEqual([w.stat(0),w.stat(1),w.stat(2),w.stat(3)],[2,0,0,2]);
  // State counts for two fingers include simultaneous rise/lift on separate lanes.
  assert.deepEqual(sampleTouchRearm([1,8],[0,0,0,0],0),{counts:[1,0,0,1],release:0,repress:0});
  assert.deepEqual(sampleTouchRearm([1,8,1],[1,0,0,1],0).release,1);
  // All four keys pressed simultaneously give a perfect chord.
  w.reset();
  w.judge_frame(1000,0b1111,0b1111);
  assert.deepEqual([0,1,2,3].map(i=>w.note_state(i)),[1,1,1,1]);
  assert.deepEqual([w.stat(0),w.stat(3),w.stat(4),w.score_points(false),w.score_rank(false)],[4,4,4,1000000,7]);
  // Single press on one lane of a four-lane chord leaves the others to time out individually.
  w.reset();
  w.judge_frame(1000,1,1);
  assert.deepEqual([0,1,2,3].map(i=>w.note_state(i)),[1,0,0,0]);
  w.judge_frame(1200,0,0);
  assert.deepEqual([0,1,2,3].map(i=>w.note_state(i)),[1,4,4,4]);
  assert.deepEqual([w.stat(0),w.stat(2)],[1,3]);
  // A press on an empty lane produces no judgement event, score change or combo break.
  const empty=await engine();
  empty.configure(120,0);empty.note(2,1,1);empty.compile();
  empty.judge_frame(1000,1<<3,1<<3); // lane 4, note is lane 1
  assert.deepEqual([empty.judgment_count(),empty.stat(0),empty.stat(1),empty.stat(2),empty.note_state(0)],[0,0,0,0,0]);
  empty.judge_frame(1005,0,1<<3);
  assert.equal(empty.judgment_count(),0);
  empty.judge_frame(1200,0,0);
  assert.deepEqual([empty.stat(2),empty.note_state(0)],[1,4]);
});

test('tempo change, speed stop and reverse keep authored note times and judgement windows',async()=>{
  const w=await engine();
  w.configure(120,135);
  w.tempo(4,240); // 240 BPM from beat 4 (250 ms per beat)
  w.speed(2,0);   // scroll stops between beat 2 and beat 4
  w.speed(4,-1);  // scroll runs backwards after beat 4
  w.note(5,1,1);w.note(6,2,1);
  w.compile();
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
  close(w.beat_time(0),135);
  close(w.beat_time(4),2135);
  close(w.beat_time(5),2385);
  close(w.note_time(0),2385);
  close(w.note_time(1),2635);
  // Position (scroll) is frozen while speed is 0 and moves backwards while speed is -1.
  close(w.position(2135)-w.position(1135),0);
  close(w.position(2385)-w.position(2135),-250);
  // Judgement uses authored note times, not the changed scroll speed.
  w.judge_frame(2385,1,1);
  assert.deepEqual([w.judgment_count(),w.judgment_kind(0),w.stat(0)],[1,1,1]);
  w.judge_frame(2635,2,2);
  assert.deepEqual([w.judgment_kind(0),w.stat(0),w.stat(3)],[1,2,2]);
});

test('60 fps and 5 fps produce identical judgement events; a 600 ms frame gap misses once',async()=>{
  const build=async()=>{
    const w=await engine();
    w.configure(120,0);
    // tap @1000 lane1, link head @1600 -> target @1800 lane2, tap @2200 lane3, missed tap @2600 lane4.
    w.note(2,1,1);w.note(3.2,2,1);w.note(3.6,2,1);w.note(4.4,3,1);w.note(5.2,4,1);
    w.mark_head(1);w.link(1,2);
    w.compile();
    return w;
  };
  const run=async(frames)=>{
    const w=await build(),events=[];
    const pressLane1=1000,holdLane2=[1600,1800],pressLane3=2200;
    for(const t of frames){
      let held=0,pressed=0;
      if(t===pressLane1){held|=1;pressed|=1;}
      if(t>=holdLane2[0]&&t<=holdLane2[1]){held|=2;if(t===holdLane2[0])pressed|=2;}
      if(t===pressLane3){held|=4;pressed|=4;}
      w.judge_frame(t,held,pressed);
      for(let i=0;i<w.judgment_count();i++)events.push({
        note:w.judgment_note(i),kind:w.judgment_kind(i),source:w.judgment_source(i),
      });
    }
    return {events,stats:[w.stat(0),w.stat(1),w.stat(2),w.stat(3)],score:w.score_points(false)};
  };
  const series=(step,end)=>{const out=[];for(let t=0;t<=end;t+=step)out.push(t);return out;};
  const smooth=await run(series(10,2800)); // 281 frames
  const low=await run(series(200,2800));    // 15 frames
  const gap=await run([0,200,400,600,800,1000,1200,1400,1600,1800,2000,2200,2400,3000]); // 600 ms gap
  assert.deepEqual(smooth.events,[
    {note:0,kind:1,source:1},{note:1,kind:1,source:1},{note:2,kind:1,source:2},
    {note:3,kind:1,source:1},{note:4,kind:4,source:4},
  ]);
  assert.deepEqual(low.events,smooth.events);
  assert.deepEqual(gap.events,smooth.events);
  assert.deepEqual(smooth.stats,[4,0,1,0]);
  assert.deepEqual(low.stats,smooth.stats);
  assert.equal(smooth.score,800000); // 4 JUST / 5 chart notes
});

test('score, JUST/EARLY/LATE/MISS aggregation and recommended OFFSET follow the judged samples',async()=>{
  const w=await engine();
  w.configure(120,0);
  for(let lane=1;lane<=4;lane++)w.note(lane,lane,1); // 500,1000,1500,2000 ms
  w.compile();
  // Three manual hits +25, +25, +80 ms late: average authored-chart = (-25-25-80)/3 -> delta +43.
  w.judge_frame(525,1,1);
  w.judge_frame(1025,2,2);
  w.judge_frame(1580,4,4);
  assert.deepEqual([w.stat(0),w.stat(1),w.stat(2),w.stat(3),w.recommended_offset_delta()],[2,1,0,3,43]);
  w.judge_frame(2134,0,0); // beat 4 times out at +134 ms
  assert.deepEqual([w.stat(0),w.stat(1),w.stat(2),w.stat(3),w.stat(4)],[2,1,1,0,3]);
  assert.equal(w.recommended_offset_delta(),43,'a MISS does not enter the OFFSET average');
  assert.equal(w.score_points(false),625000); // (2 + 0.5 FAR) / 4 notes
  assert.equal(w.score_rank(false),0);        // below 800000 -> F
});

test('menu preview starts one shared source per selected track and stops it once',async()=>{
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  const starts=[],stops=[];
  const gain={gain:{value:1},connect(){},disconnect(){}};
  const audio={state:'running',destination:{},
    createGain:()=>gain,
    createBufferSource:()=>({buffer:null,connect(){},disconnect(){},
      start(){starts.push(this.buffer?.duration??-1);},stop(){stops.push(this);}}),
  };
  // Minimal Rust menu-music facade: request sets the audible handle, step emits it once settled.
  let requested=0,audibleHandle=0;
  const wasm={
    menu_music_reset(){requested=0;audibleHandle=0;},
    menu_music_request(handle){requested=handle;},
    menu_music_replay(){},
    menu_music_prepare_fade(){},
    menu_music_step(){audibleHandle=requested;return requested>0?requested:-1;},
    menu_music_gain(){return .1;},
    menu_music_settled(){return true;},
  };
  let frames=new Map(),nextId=0;
  const oldRaf=globalThis.requestAnimationFrame,oldCancel=globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame=fn=>{const id=++nextId;frames.set(id,fn);return id;};
  globalThis.cancelAnimationFrame=id=>{frames.delete(id);};
  const pump=()=>{const q=[...frames.values()];frames.clear();q.forEach(fn=>fn(performance.now()));};
  try{
    let discarded=0;
    const preview=createMenuPreview({engine:()=>wasm,audio:()=>audio,volume:()=>.2,
      settings:()=>false,decode:async()=>({duration:12}),discard:()=>{discarded++;}});
    const track1={id:'t1'},track2={id:'t2'};
    preview.request(track1);pump();await tick();pump(); // decode resolves between frames
    assert.deepEqual(starts,[12]);
    // Extra wake/frame calls and requesting the same track never start a second source.
    preview.wake();pump();pump();
    preview.request(track1);pump();
    assert.deepEqual(starts,[12]);
    assert.equal(discarded,0);
    // Changing track stops the previous single source and starts exactly one new one.
    preview.request(track2);pump();await tick();pump();
    assert.deepEqual(starts,[12,12]);
    assert.equal(stops.length,1);
    assert.ok(discarded>=1);
    preview.stop();preview.stop();
    assert.equal(stops.length,2,'stop is idempotent and stops the active source once');
  }finally{
    globalThis.requestAnimationFrame=oldRaf;globalThis.cancelAnimationFrame=oldCancel;
  }
});
