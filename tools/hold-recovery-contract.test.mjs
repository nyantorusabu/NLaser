import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {createHash} from 'node:crypto';

const artifact=process.env.RELASER_HOLD_WASM??new URL('../web-dist/rustlaser.wasm',import.meta.url);
const make=async(notes,edges)=>{
 const {instance}=await WebAssembly.instantiate(await readFile(artifact));
 const w=instance.exports;w.configure(120,0);
 for(const [time,lane] of notes)w.note(time/500,lane,.12);
 for(const [from,to] of edges)w.link(from,to);
 w.compile();return w;
};
const counts=w=>[w.stat(0),w.stat(1),w.stat(2)];
const step=(w,time,held,pressed=0)=>{
 w.judge_frame(time,held,pressed);
 // Use public observations, not private queue or Note flags.
 return Array.from({length:w.judgment_count()},(_,i)=>
  [w.judgment_note(i),w.judgment_kind(i),w.judgment_source(i)]);
};
const heldRange=(w,held,from,to,observe=()=>{})=>{
 for(let t=from;t<=to;t+=10)observe(t,step(w,t,held));
};
test('holding the destination lane uninterrupted recovers the next outgoing link after a MISS',async()=>{
 for(const {notes,edges,initial,heads,broken} of [
  {notes:[[1000,1],[1500,2],[2000,2]],edges:[[0,1],[1,2]],initial:3,heads:1,broken:1},
  {notes:[[1000,1],[1000,3],[1500,2],[2000,2]],edges:[[0,2],[1,2],[2,3]],initial:7,heads:2,broken:2},
 ]){
  const w=await make(notes,edges),joint=notes.length-2,end=joint+1;
  step(w,990,0);
  const start=step(w,1000,initial,initial);
  assert.equal(start.filter(([,kind,source])=>kind===1&&source===1).length,heads);
  const trace=[];
  // Lane 2 remains physically held from the head through the end; there is
  // no new down event of any kind after 1000. Releasing outer lanes lets both
  // narrow diagonal links drop before their geometry reaches held lane 2.
  heldRange(w,2,1010,1300,(t,x)=>{if(x.length)trace.push([t,x]);});
  assert.equal(w.active_link_count(),0);
  assert.deepEqual(counts(w),[heads,0,broken]);
  assert.equal(trace.flatMap(([,records])=>records).filter(([,kind,source])=>kind===4&&source===3).length,broken);
  heldRange(w,2,1310,1500);
  assert.equal(w.note_state(joint),1);
  assert.equal(w.active_link_count(),1,'one recovered link, irrespective of incoming branch count');
  assert.deepEqual(counts(w),[heads,0,broken],'the failed links were not converted into successes');
  let tail=[];
  heldRange(w,2,1510,2000,(_t,x)=>{tail.push(...x);});
  assert.deepEqual(tail,[[end,1,2]]);
  assert.deepEqual(counts(w),[heads+1,0,broken]);
  assert.equal(w.active_link_count(),0);
 }
});
test('a missed terminal link is not awarded a second score for an existing hold',async()=>{
 const w=await make([[1000,1],[1500,2]],[[0,1]]);
 step(w,990,0);step(w,1000,3,3);heldRange(w,2,1010,1700);
 assert.deepEqual(counts(w),[1,0,1]);
 assert.equal(w.note_state(1),4);
});
test('the authored head still needs a press; SKIP-detached input is an independent existing exception',async()=>{
 const notes=[[1000,1],[1500,2],[2000,2]],edges=[[0,1],[1,2]];
 const w=await make(notes,edges);
 step(w,700,1,1);heldRange(w,1,710,1150);
 assert.deepEqual(counts(w),[0,0,2]);
 for(const freshTap of [false,true]){
  w.reset();w.skip_before(1200);
  step(w,1220,2,2);heldRange(w,2,1230,1490);
  step(w,1500,2,freshTap?2:0);heldRange(w,2,1510,2000);
  assert.deepEqual(counts(w),freshTap?[2,0,0]:[0,0,2]);
 }
});

// Verify the primary source's event split, not just the current game output.
test('pinned 2.17 scores Long joints silently, draws manual heads and broken links', {skip:!process.env.RELASER_REFERENCE},async()=>{
 const bytes=await readFile(process.env.RELASER_REFERENCE);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
 const b=JSON.parse(bytes).targets.find(t=>t.name==='main').blocks;
 const proc=id=>b[id].mutation.proccode;
 const path=id=>{
  const ids=[];
  for(;id;id=b[id].next)ids.push(id);
  return ids;
 };
 assert.equal(b.my.inputs.Uy[1][1],'linkJoint');
 assert.match(proc('my'),/^PLAYER\.score\.just/);
 assert.deepEqual(path('my'),['my','K)','@~','[a','cb,']); // score, delete link/long, no popup call
 assert.equal(b.mx.inputs.Uy[1][1],'linkHead');
 assert.match(proc(b.mx.next),/^PLAYER\.addeffect\.just/);
 assert.equal(b.pR.inputs.xu[1][1],'just');
 assert.match(proc('[g'),/^PLAYER\.score\.miss/);
 assert.match(proc(b['[g'].next),/^PLAYER\.addeffect\.miss/);
 assert.deepEqual([b['a.;'].fields.LIST[0],b['a/k'].fields.LIST[0]],['PLAYER.keys.pressed','PLAYER.keys.now']);
 assert.match(proc(b['a,*'].next),/^@PLAYER\.judge\.linkJoint/);
});
