// Play-equivalent tap measurement for note mode (WS0).
// Drives the real JS pick (pickProjectedNote / jointTargets) and the real
// WASM judge (judge_touch_frame) on synthetic charts, tapping each target
// at early / on-time / late offsets, both on the note's airborne face
// ("on-note") and at its judgment-line face ("at-line").
// Usage: node tools/note-touch-measure.mjs [--geometry 480x360|412x915]
// Exit 0; prints a per-case table and hit-rate summary. The same script
// runs before and after the fix: the `line` argument to the pick functions
// is ignored by the old code, so the before/after delta is the fix itself.
import {readFile} from 'node:fs/promises';
import {cameraProjection,laneX,authoredNoteDepth,DEFAULT_SCROLL} from '../web/playfield.mjs';
import {NOTE_TOUCH_SLOT,indexTouchChains,jointTargets,pickProjectedNote,touchLineRescue} from '../web/note-touch.mjs';
import {loadReplayJudger} from '../web/replay.mjs';

const POSE=[-14,130,-200,0,-15,16];
const WINDOW=133;
const OFFSETS=[-133,-100,-66,-33,0,33,66,100,133];
const geometryArg=process.argv.find(a=>a.startsWith('--geometry='))?.slice(11)??'480x360';
const [GW,GH]=geometryArg.split('x').map(Number);

const note=(index,beat,lane,height=0,width=1)=>({index,beat,time:beat*500,lane,height,width});
const charts={
  independent:{bpm:120,offset:0,notes:[note(0,2,1),note(1,4,2,80),note(2,6,3),note(3,8,4,40)],edges:[]},
  chain:{bpm:120,offset:0,notes:[note(0,2,1),note(1,3,2),note(2,4,2,60),note(3,5,2)],edges:[[0,1],[1,2],[2,3]]},
  branch:{bpm:120,offset:0,notes:[note(0,2,1),note(1,3,2),note(2,4,2),note(3,4,4)],edges:[[0,1],[1,2],[1,3]]},
  reverse:{bpm:120,offset:0,notes:[note(0,4,2),note(1,3,2),note(2,5,2)],edges:[[0,1],[1,2]]},
  dense:{bpm:120,offset:0,notes:[note(0,2,1),note(1,2.2,1)],edges:[]},
};
// target, pre-roll mode: 'miss-head' (let the head time out first),
// 'hold-head' (hit the head by lane key and keep holding it), 'plain'.
const cases=[
  {chart:'independent',target:0,mode:'plain',label:'independent h0'},
  {chart:'independent',target:1,mode:'plain',label:'independent h80'},
  {chart:'independent',target:3,mode:'plain',label:'independent h40'},
  {chart:'chain',target:1,mode:'miss-head',label:'chain joint (head missed)'},
  {chart:'chain',target:2,mode:'miss-head',label:'chain joint h60 (head missed)'},
  {chart:'chain',target:1,mode:'hold-head',label:'chain joint (head held)'},
  {chart:'branch',target:1,mode:'miss-head',label:'branch joint (head missed)'},
  {chart:'reverse',target:1,mode:'plain',label:'reverse-link joint'},
  {chart:'dense',target:0,mode:'plain',label:'dense first'},
  {chart:'dense',target:1,mode:'plain',label:'dense second'},
];

async function makeWasm(chart){
  const {instance}=await WebAssembly.instantiate(await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url)));
  const wasm=instance.exports;
  loadReplayJudger(wasm,chart,null);
  return wasm;
}

function prepareRecords(wasm,chart){
  const records=chart.notes.map((n,i)=>({...n,index:i,z:wasm.note_z(i),time:wasm.note_time(i),edges:[]}));
  chart.edges.forEach(([a,b],link)=>{records[a].edges.push([b,link]);records[b].edges.push([a,link]);});
  indexTouchChains(records,chart.edges);
  const drawOrder=records.slice().sort((a,b)=>a.z-b.z);
  return {records,drawOrder,zValues:drawOrder.map(n=>n.z)};
}
function depthBound(a,x,inclusive=false){let l=0,r=a.length;while(l<r){const m=(l+r)>>>1;if(a[m]<x||inclusive&&a[m]===x)l=m+1;else r=m;}return l;}
// Mirror of app.mjs refreshNoteTouchView (same depth bounds, same rescue
// predicate, same candidate gate) so the measurement exercises the real rule.
// It shares touchLineRescue with the app; keep the rest in sync with
// refreshNoteTouchView when either changes.
function buildView(wasm,prep,at){
  const {records,drawOrder,zValues}=prep,scroll=DEFAULT_SCROLL*4/4;
  const base=wasm.position(at);
  const zOf=n=>(n.z-base)*scroll;
  const lo=depthBound(zValues,base-100/scroll),hi=depthBound(zValues,base+1000/scroll,true);
  const visible=[];
  for(let j=hi-1;j>=lo;j--){
    const n=drawOrder[j],z=authoredNoteDepth(zOf(n),n.edges.length!==0);
    if(z!==null&&!wasm.note_state(n.index))visible.push([n,z]);
    else if(touchLineRescue(n,z,at,WINDOW,wasm.touch_note_candidate))visible.push([n,0]);
  }
  // The depth slice is the draw range; scan the in-window notes directly so
  // the rescue is bounded by time, not by draw depth (mirrors app.mjs).
  const seen=new Set(visible.map(([n])=>n.index));
  for(const n of records){
    if(seen.has(n.index)||Math.abs(n.time-at)>WINDOW)continue;
    if(touchLineRescue(n,authoredNoteDepth(zOf(n),n.edges.length!==0),at,WINDOW,wasm.touch_note_candidate))visible.push([n,0]);
  }
  return {projection:cameraProjection(POSE,GW,GH),unit:Math.min(GW/480,GH/360),visible,spans:[],w:GW,h:GH};
}
const foot=(view,n,z)=>view.projection.point([laneX(n.lane),.75*n.height,z])?.slice(0,2)??null;

function stepTo(wasm,t0,t1,held=0){
  for(let t=t0;t<t1;t+=16)wasm.judge_touch_frame(t,held,0);
}

async function runCase(c,offset,tapMode){
  const chart=charts[c.chart],wasm=await makeWasm(chart),prep=prepareRecords(wasm,chart);
  const target=prep.records[c.target],tapT=target.time+offset;
  const head=chart.edges.length?prep.records[chart.edges[0][0]]:null;
  // Pre-roll: reach the tap time, resolving the head first per the mode.
  if(c.mode==='hold-head'){
    stepTo(wasm,tapT-600,head.time);
    const bit=1<<(Math.round(head.lane)-1);
    wasm.judge_touch_frame(head.time,bit,bit);
    stepTo(wasm,head.time+16,tapT,bit);
  }else{
    stepTo(wasm,tapT-600,tapT);
  }
  const view=buildView(wasm,prep,tapT);
  const zAt=authoredNoteDepth((target.z-wasm.position(tapT))*DEFAULT_SCROLL,target.edges.length!==0);
  const point=tapMode==='at-line'?foot(view,target,0):(zAt===null?null:foot(view,target,zAt));
  let picked=null,expanded=[];
  if(point){
    const reserved=new Set();
    const eligible=i=>wasm.touch_note_candidate(i);
    picked=pickProjectedNote(point,view,tapT,WINDOW,eligible,reserved,NOTE_TOUCH_SLOT,true);
    if(picked!==null){
      expanded=jointTargets(picked,point,view,prep.records,tapT,WINDOW,eligible,reserved,NOTE_TOUCH_SLOT,true);
    }
  }
  const before={just:wasm.stat(0),far:wasm.stat(1),miss:wasm.stat(2)};
  const held=c.mode==='hold-head'?1<<(Math.round(head.lane)-1):0;
  for(const id of expanded)wasm.touch_note_press(id);
  wasm.judge_touch_frame(tapT,held,0);
  const judgments=[];
  for(let i=0;i<wasm.judgment_count();i++)judgments.push([wasm.judgment_note(i),wasm.judgment_kind(i),wasm.judgment_source(i),wasm.judgment_error_ms(i)]);
  // A real finger stays down after tapping a joint: cover the restarted
  // outgoing link(s) so the touch-started edge is not broken by the next
  // sample for lack of coverage. Without this the restart is undone at once.
  const outgoing=chart.edges.map(([a,b],i)=>[a,b,i]).filter(([a])=>a===c.target).map(([, ,i])=>i);
  for(let k=1;k<=5;k++){
    for(const e of outgoing)wasm.touch_link_cover(e);
    wasm.judge_touch_frame(tapT+16*k,held,0);
  }
  const state=wasm.note_state(c.target);
  const after={just:wasm.stat(0),far:wasm.stat(1),miss:wasm.stat(2)};
  const targetJudged=judgments.find(j=>j[0]===c.target);
  const active=wasm.active_link_count();
  // Success: the tap itself scored the target (plain/reverse/hold-head) or
  // restarted its chain (miss-head: the MISS already stands, the tap must
  // re-arm the outgoing link without adding a judgement).
  let hit=false;
  if(c.mode==='miss-head')hit=state===1&&active>=1&&!targetJudged;
  else hit=state>=1&&state<=3&&Boolean(targetJudged)&&targetJudged[1]!==4;
  return {picked:picked!==null,pickedId:picked,expanded:expanded.length,hit,state,judgments,active,delta:[after.just-before.just,after.far-before.far,after.miss-before.miss]};
}

const rows=[];
for(const c of cases){
  // hold-head: past the joint's time the hold already completed it, so only
  // early / on-time taps measure the tap itself.
  const offsets=c.mode==='hold-head'?OFFSETS.filter(o=>o<=0):OFFSETS;
  for(const tapMode of ['on-note','at-line']){
    let hits=0,total=0,picks=0;
    const per=[];
    for(const offset of offsets){
      const r=await runCase(c,offset,tapMode);
      total++;if(r.hit)hits++;if(r.picked)picks++;
      // W: the tap picked a different note (dense-chart boundary: the tap
      // correctly hit the neighbour that sits at that time/place instead).
      per.push(`${offset>0?'+':''}${offset}:${r.picked?(r.pickedId===c.target?'P':'W'):'-'}${r.hit?'H':'-'}`);
    }
    rows.push({label:`${c.label} [${tapMode}]`,hits,total,picks,per:per.join(' '),offsets});
  }
}
for(const r of rows)console.log(`${r.label.padEnd(38)} hit ${r.hits}/${r.total} picked ${r.picks}/${r.total}  ${r.per}`);
const inRule=rows.filter(r=>!r.label.includes('dense'));
console.log(`\nsummary ${geometryArg}: total hit ${rows.reduce((a,r)=>a+r.hits,0)}/${rows.reduce((a,r)=>a+r.total,0)}`);
// In-rule hit rate: offsets within FAR (|offset|<=100) for plain/hold/reverse
// cases, all offsets for restart (miss-head) cases, both tap modes.
// Dense-chart cells where the neighbouring note is strictly nearer in time
// are tiebreaks, not misses: the tap registers the neighbour (shown as W
// in the table), so they are excluded from the rate.
let h=0,t=0;
for(const c of cases){
  const offsets=c.mode==='hold-head'?OFFSETS.filter(o=>o<=0):OFFSETS;
  for(const tapMode of ['on-note','at-line']){
    for(const offset of offsets){
      if(c.mode!=='miss-head'&&Math.abs(offset)>100)continue;
      if(c.chart==='dense'){
        const target=charts.dense.notes[c.target],other=charts.dense.notes[1-c.target];
        if(Math.abs(target.time+offset-other.time)<Math.abs(offset))continue;
      }
      const r=await runCase(c,offset,tapMode);
      t++;if(r.hit)h++;
    }
  }
}
console.log(`in-rule hit rate ${h}/${t} = ${(100*h/t).toFixed(1)}%`);
