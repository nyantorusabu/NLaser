import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseProject} from '../web/charts.mjs';

const wasm=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
async function engine(){return (await WebAssembly.instantiate(wasm)).instance.exports;}
function configure(w,notes){
  w.configure(120,0);
  notes.forEach((n,i)=>{
    w.note(n.beat,n.lane,n.width);
    if(n.prev!=null)w.link(n.prev,i);
    if(n.head)w.mark_head(i);
  });
  w.compile();
}
const states=(w,notes)=>notes.map((_,i)=>w.note_state(i));
test('a single press accepts exact ties but not the next note on that lane',async()=>{
  const w=await engine();
  const notes=[
    {beat:2,lane:1,width:1},{beat:2,lane:1,width:1},
    {beat:2.05,lane:1.5,width:1},{beat:2.1,lane:3,width:1},
  ];
  configure(w,notes);
  w.judge_frame(1000,1,1);
  assert.deepEqual(states(w,notes),[1,1,0,0]);
  w.judge_frame(1025,1,0);
  assert.deepEqual(states(w,notes),[1,1,0,0]);
  w.judge_frame(1025,0,1);
  assert.deepEqual(states(w,notes),[1,1,1,0],'short released tap remains a note press, never a hold');
  w.reset();
  w.judge_frame(1000,7,7);
  assert.deepEqual(states(w,notes),[1,1,1,1],'later notes may use other simultaneously pressed lanes');
});
test('active moving-link lane accepts FAR as JUST and ignores presses outside that bound',async()=>{
  const w=await engine();
  const notes=[{beat:0,lane:1,width:1,head:true},
    {beat:1.232,lane:2,width:1},{beat:1.4,lane:2,width:1},
    {beat:2,lane:3,width:1,prev:0}];
  configure(w,notes);
  w.judge_frame(0,1,1);
  for(let time=50;time<500;time+=50)w.judge_frame(time,time<250?1:2,0);
  w.judge_frame(500,2,2);
  assert.deepEqual(states(w,notes),[1,0,0,0]);
  w.judge_frame(532,2,2);
  assert.deepEqual(states(w,notes),[1,1,0,0]);
  assert.equal(w.stat(1),0);
});

// The original lists keep one entry per lane, reset to Infinity at the start of
// PLAYER.updateNotesList. Scratch subtracts wall time from the note's time.
function originalJudgments(notes,t,keys){
  const pressedNotesMS={1:Infinity,2:Infinity,3:Infinity,4:Infinity};
  return notes.map(note=>{
    const ms=note.beat*500-t;
    if(ms>133)return 0;
    if(ms< -133)return 4;
    for(let lane=1;lane<=4;lane++){
      if(!keys.includes(lane))continue;
      const separation=Math.abs(note.lane-lane)-(Math.max(.12,note.width)+1)*.5;
      if(separation>=-.00001 || ms>pressedNotesMS[lane])continue;
      pressedNotesMS[lane]=ms;
      if(Math.abs(ms)>100)return 4;
      if(note.head||Math.abs(ms)<=66)return 1;
      return ms>0?2:3;
    }
    return 0;
  });
}
test('original overlapping note frames match WASM for every four-key chord', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const {charts}=parseProject(JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8')));
  const w=await engine();
  assert.equal(charts.length,29);
  let frames=0,rows=0;
  for(const chart of charts){
    const incoming=new Set(chart.edges.map(([,to])=>to));
    const starts=new Map();
    chart.notes.forEach((note,index)=>{
      if(incoming.has(index))return;
      if(!starts.has(note.beat))starts.set(note.beat,[]);
      starts.get(note.beat).push({...note,head:note.links.length>0});
    });
    for(const notes of starts.values()){
      if(notes.length<2)continue;
      configure(w,notes);
      // The source and engine share each group's exact ordered time regardless of BPM.
      const at=w.note_time(0);
      const offsets=[-108,-78,0,78,108];
      for(let mask=1;mask<=15;mask++)for(const dt of offsets){
        w.reset(); w.judge_frame(at+dt,mask,mask);
        const keys=[1,2,3,4].filter(l=>mask&(1<<(l-1)));
        const expected=originalJudgments(notes,notes[0].beat*500+dt,keys);
        assert.deepEqual(states(w,notes),expected,
          [chart.title,chart.difficulty,notes[0].beat,mask,dt].join(' / '));
        frames++;
      }
      rows+=notes.length;
    }
  }
  console.log('Authored frame comparisons:',frames,'source note rows:',rows);
  assert(frames>30000 && rows>1000);
});
