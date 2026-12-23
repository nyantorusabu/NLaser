import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {cameraProjection,laneX,touchContactMask,normalizeTouchLayout} from '../web/playfield.mjs';
import {touchCanvasPoint,hitProjectedNote,pickProjectedNote,pickLinkStart,chainRelayTargets,chainRelayTargetsFrom,coveredProjectedLinks,NOTE_TOUCH_SLOT,indexTouchChains,jointTargets,JOINT_TOUCH_SLOT,touchLineRescue} from '../web/note-touch.mjs';
import {createReplayRecorder,createReplayPlayer,loadReplayJudger,validateReplay,replayCanSubmitScore,replayTouchTargetsFit,replayJudgementSummary,NOTE_REPLAY_JUDGE_VERSION} from '../web/replay.mjs';

const note=(index,beat,lane,height=0,width=1)=>({index,time:beat*500,beat,lane,height,width});
const front=note(1,2,1,80),ground=note(0,2,1),chord=note(2,2,2);
const pose=[-14,130,-200,0,-15,16];
const geometry=(w,h,v=[[ground,0],[front,0],[chord,0]])=>({projection:cameraProjection(pose,w,h),
 unit:Math.min(w/480,h/360),visible:v,spans:[],w,h});
const foot=(g,n,z)=>g.projection.point([laneX(n.lane),.75*n.height,z]).slice(0,2);

test('projected tapping selects a face at its actual height, not the lane or hidden shadow; resize and letterbox coordinates',()=>{
 for(const [w,h] of [[480,360],[960,480],[412,915]]){
  const g=geometry(w,h),eligible=()=>true,held=new Set(),choose=pt=>pickProjectedNote(pt,g,1000,133,eligible,held);
  assert.equal(choose(foot(g,front,0)),1);
  assert.equal(choose(foot(g,ground,0)),0);
  assert.equal(choose(foot(g,chord,0)),2);
  assert.equal(choose(foot(g,ground,0).map((v,i)=>v-(i?g.unit*35:0))),null);
  const [x,y]=foot(g,front,0),rect={left:17,top:39,width:w/2,height:h/2};
  touchCanvasPoint({clientX:x/2+17,clientY:y/2+39},rect,w,h).forEach((v,i)=>assert.ok(Math.abs(v-[x,y][i])<1e-10));
  assert.equal(touchCanvasPoint({clientX:16,clientY:39},rect,w,h),null);
 }
 const g=geometry(480,360,[[front,0],[{...front,index:3},0]]);
 assert.equal(hitProjectedNote(foot(geometry(480,360),ground,0),g.projection,g.unit,front,0),false,'same authored lane at wrong y is not a tap');
 assert.equal(hitProjectedNote(foot(geometry(480,360),ground,0),g.projection,g.unit,front,0,NOTE_TOUCH_SLOT),false,'the finger slot still rejects a clearly different height in the same lane');
 const [raisedX]=foot(g,front,0),[,groundY]=foot(g,ground,0);
 assert.equal(hitProjectedNote([raisedX,groundY],g.projection,g.unit,front,0),false,'even the identical screen X does not bypass projected Y');
 assert.equal(hitProjectedNote([raisedX,groundY],g.projection,g.unit,front,0,NOTE_TOUCH_SLOT),false);
 const pick=(t,reserved=new Set())=>pickProjectedNote(foot(g,front,0),g,t,133,()=>true,reserved);
 assert.equal(pick(1000),3,'paint-front wins same-time overlap');
 assert.equal(pick(1000,new Set([3])),1,'a second pointer can take the other chord note');
 assert.equal(pick(800),null,'visible but outside timing window');
 const gone=cameraProjection([0,0,600,0,0,0],480,360);
 assert.equal(hitProjectedNote([240,180],gone,1,front,0),false,'behind the camera does not hit');
 assert.equal(normalizeTouchLayout('dynamic'),'note');
 assert.equal(touchContactMask(240,{left:0,width:480,height:360},[],'note'),0);
});

test('a near miss inside the finger slot picks the note only after exact shapes fail',()=>{
 const g=geometry(480,360),eligible=()=>true;
 const [x,y]=foot(g,ground,0);
 // 10 stage units above the ground note's centre: outside the exact face/pen
 // (its half depth is about 5 px and the pen about 3 px), inside the finger slot.
 const near=[x,y-10];
 assert.equal(hitProjectedNote(near,g.projection,g.unit,ground,0),false);
 assert.equal(hitProjectedNote(near,g.projection,g.unit,ground,0,NOTE_TOUCH_SLOT),true);
 assert.equal(pickProjectedNote(near,g,1000,133,eligible,new Set()),0);
 // The same offset still misses outside the timing window.
 assert.equal(pickProjectedNote(near,g,1200,133,eligible,new Set()),null);
 // Exact projection wins even when another slot note is nearer in time.
 const exactAt=note(5,2.2,1,0); // same lane/height, time 1100
 const g2=geometry(480,360,[[ground,0],[exactAt,0]]);
 assert.equal(pickProjectedNote(foot(g2,ground,0),g2,1000,133,eligible,new Set()),0);
 // Two candidates inside the slot choose the nearest time (paint order on tie).
 const other=note(6,2.2,1,0);
 const g3=geometry(480,360,[[ground,0],[other,0]]);
 assert.equal(pickProjectedNote(near,g3,1040,133,eligible,new Set()),0);
});

test('moving link coverage follows the active projected slice and exact link id',()=>{
 const g=geometry(480,360),from=note(3,3,2,50),to=note(4,4,4,90);
 g.spans=[[0,from,-60,to,60],[1,from,-60,to,60]];
 const p=g.projection.point([laneX(3),.75*70,0]);
 const finger={clientX:p[0],clientY:p[1],note:3,link:1},rect={left:0,top:0,width:480,height:360};
 assert.deepEqual(coveredProjectedLinks([finger],g,new Set([0,1]),rect,480,360),[1]);
 assert.deepEqual(coveredProjectedLinks([{...finger,clientY:p[1]+50}],g,new Set([0,1]),rect,480,360),[]);
 assert.deepEqual(coveredProjectedLinks([finger],g,new Set(),rect,480,360),[]);
});

test('real WASM exact notes, wrong-identity coverage, keyboard coexistence, V2 replay and V1 rank guard',async()=>{
 const chart={bpm:120,offset:0,notes:[ground,front,chord,note(3,3,3),note(4,4,4)],edges:[[3,4]]};
 const make=async()=>{
  const {instance}=await WebAssembly.instantiate(await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url)));
  loadReplayJudger(instance.exports,chart,null);return instance.exports;
 };
 const frame=(w,t,held,pressed,exact={notes:[],links:[]})=>{
  for(const i of exact.notes)w.touch_note_press(i);
  for(const i of exact.links)w.touch_link_cover(i);
  w.judge_touch_frame(t,held,pressed);
 };
 const wasm=await make(),digest='0'.repeat(64);
 const options={inputOffsetMs:0,skipMs:0,skipBeforeMs:null,sfxOffsetMs:0};
 const recorder=createReplayRecorder({chartDigest:digest,options,noteTouch:true});
 const take=(t,held,pressed,notes=[],links=[])=>{const exact={notes,links};recorder.frame(t,held,pressed,exact);frame(wasm,t,held,pressed,exact);};
 take(1000,2,2,[1]);
 assert.deepEqual([0,1,2].map(i=>wasm.note_state(i)),[0,1,1],'height-only target and simultaneous real lane key');
 take(1150,0,0);take(1500,0,0,[3]);assert.equal(wasm.active_link_count(),1);
 for(let t=1520;t<=2000;t+=20)take(t,0,0,[],[0]);
 take(2600,0,0);
 const summary=replayJudgementSummary(wasm,null);
 assert.deepEqual(summary.counts,[4,0,1]);assert.equal(wasm.active_link_count(),0);
 const record=recorder.finish(summary);
 assert.equal(validateReplay(record),true);assert.equal(record.version,2);assert.equal(record.judgeVersion,NOTE_REPLAY_JUDGE_VERSION);assert.equal(replayCanSubmitScore(record),false);
 assert.equal(replayTouchTargetsFit(record,chart),true);
 const other=await make();createReplayPlayer(record).advance(3000,(...args)=>frame(other,...args));
 assert.deepEqual(replayJudgementSummary(other,null),summary);
 const malformed=structuredClone(record);malformed.frames[0][3]=[500];
 assert.equal(replayTouchTargetsFit(malformed,chart),false);
 malformed.frames[0][3]=[1,1];assert.equal(validateReplay(malformed),false);
 const old=createReplayRecorder({chartDigest:digest,options});old.frame(1000,1,1);
 assert.equal(replayCanSubmitScore(old.finish(summary)),true);
 const legacy=await make();legacy.judge_frame(1000,1,1);
 assert.deepEqual([0,1].map(i=>legacy.note_state(i)),[1,1],'the old lane-only path is a negative control and remains unchanged');
 const broken=await make();
 frame(broken,1500,0,0,{notes:[3],links:[]});
 frame(broken,1710,0,0,{notes:[],links:[1]});
 assert.equal(broken.active_link_count(),0,'nonexistent/unrelated edge cannot hold by lane');
});

test('a discrete tap at the judgment line picks the face where it lands, not only the airborne face',()=>{
 // The ground note is 100 ms early, so its face sits 140 depth units up the
 // field; the line tap is ~89 px away from it and the finger slot is 24.
 const g=geometry(480,360,[[ground,140]]),eligible=()=>true,held=new Set();
 const linePoint=foot(g,ground,0),airPoint=foot(g,ground,140);
 assert.equal(pickProjectedNote(linePoint,g,1000,133,eligible,held),null,'the line tap misses the airborne face without the line test');
 assert.equal(pickProjectedNote(linePoint,g,1000,133,eligible,held,NOTE_TOUCH_SLOT,true),0);
 assert.equal(pickProjectedNote(airPoint,g,1000,133,eligible,held,NOTE_TOUCH_SLOT,true),0,'tapping the drawn face still works');
 // The same line tap 133 ms early is in the window but outside FAR: the
 // pick still registers it and the judge scores the MISS, as a key press
 // that early would.
 assert.equal(pickProjectedNote(linePoint,g,867,133,eligible,held,NOTE_TOUCH_SLOT,true),0);
});

test('notes past the line are rescued at depth 0 only when in-window candidates',()=>{
 const candidate=i=>i===0;
 assert.equal(touchLineRescue(ground,null,1100,133,candidate),true,'100 ms late and a candidate');
 assert.equal(touchLineRescue(ground,null,1200,133,candidate),false,'outside the window');
 assert.equal(touchLineRescue(ground,null,1100,133,()=>false),false,'not a candidate');
 assert.equal(touchLineRescue(ground,0,1100,133,candidate),false,'already on the field');
 assert.equal(touchLineRescue(front,null,1100,133,candidate),false,'a different note is not the candidate');
 const g=geometry(480,360,[[ground,0]]);
 assert.equal(pickProjectedNote(foot(g,ground,0),g,1100,133,()=>true,new Set()),0,'a rescued note at depth 0 is pickable late');
});

test('jointTargets also matches chain notes at the judgment line',()=>{
 // Geometric probe: a same-time, same-lane tail 800 depth units up the
 // field has its projected x far enough off the line tap that the airborne
 // test misses it, while the depth-0 test sweeps it in. Inside the real
 // time window the airborne reach already covers same-lane notes; the line
 // test is what keeps the sweep consistent with a line tap.
 const records=[note(0,1,2),note(1,2,2),note(2,2,2)];
 const edges=[[0,1],[1,2]];
 records.forEach(n=>n.edges=[]);
 edges.forEach(([a,b],i)=>{records[a].edges.push([b,i]);records[b].edges.push([a,i])});
 indexTouchChains(records,edges);
 assert.equal(records[1].joint,true);
 const g={projection:cameraProjection([0,130,-200,0,-15,0],480,360),unit:1,visible:records.map(n=>[n,800])};
 const at=foot(g,records[1],0);
 assert.deepEqual(jointTargets(1,at,g,records,1000,133,()=>true,new Set(),24,false),[1]);
 assert.deepEqual(jointTargets(1,at,g,records,1000,133,()=>true,new Set(),24,true),[1,2]);
});

test('joints have a larger touch area and cover only connected in-range branches',()=>{
 const records=[note(0,1,2),note(1,2,2),note(2,2,2,120),note(3,2,4),note(4,2,2,90),note(5,4,2)];
 const edges=[[0,1],[1,2],[1,3],[1,5]];
 records.forEach(n=>n.edges=[]);
 edges.forEach(([a,b],i)=>{records[a].edges.push([b,i]);records[b].edges.push([a,i])});
 indexTouchChains(records,edges);
 assert.equal(records[1].joint,true);
 assert.equal(records[0].joint,false);
 assert.ok(JOINT_TOUCH_SLOT>NOTE_TOUCH_SLOT&&NOTE_TOUCH_SLOT>18);
 const g={projection:cameraProjection([0,130,-200,0,-15,0],480,360),unit:1,visible:records.map(n=>[n,0])};
 const at=foot(g,records[1],0);
 const lower=[at[0],at[1]+43];
 const pick=n=>pickProjectedNote(lower,{...g,visible:[[n,0]]},1000,133,()=>true,new Set());
 assert.equal(pick(records[1]),1);
 assert.equal(pick({...records[1],joint:false}),null);
 assert.deepEqual(jointTargets(1,at,g,records,1000,133,()=>true,new Set(),24),[1,2]);
 assert.deepEqual(jointTargets(1,at,g,records,1000,133,()=>true,new Set([2]),24),[1]);
 const contact={clientX:at[0],clientY:at[1],jointChain:records[1].chain};
 g.spans=[[0,records[1],-10,records[2],10],[1,records[2],-10,records[2],10],[2,records[3],-10,records[3],10],[3,records[4],-10,records[4],10]];
 const links=coveredProjectedLinks([contact,contact],g,new Set([0,1,2,3]),{left:0,top:0,width:480,height:360},480,360,24);
 assert.deepEqual(links,[0,1]);
});

test('indexTouchChains records the true chain head even when the BFS starts mid-chain',()=>{
 // Records in time-scrambled order: the first record with edges is the joint,
 // but the chain head is the earlier note no link feeds into.
 const records=[note(0,3,2),note(1,2,1),note(2,5,2)];
 const edges=[[1,0],[0,2]];
 records.forEach(n=>n.edges=[]);
 edges.forEach(([a,b],i)=>{records[a].edges.push([b,i]);records[b].edges.push([a,i])});
 indexTouchChains(records,edges);
 assert.equal(records[0].chainHead,1,'head is the note with no incoming link');
 assert.equal(records[1].chainHead,1);
 assert.equal(records[2].chainHead,1);
 assert.equal(records[0].joint,true);
 assert.equal(records[1].joint,false);
});

test('a tap on a link stroke claims the head by horizontal range, ignoring height',()=>{
 // Head lane 1 at beat 2 (1000 ms), joint lane 2 at beat 4, end lane 4 at beat 6.
 const records=[note(0,2,1),note(1,4,2),note(2,6,4)];
 const edges=[[0,1],[1,2]];
 records.forEach(n=>n.edges=[]);
 edges.forEach(([a,b],i)=>{records[a].edges.push([b,i]);records[b].edges.push([a,i])});
 indexTouchChains(records,edges);
 const g={projection:cameraProjection(pose,480,360),unit:1,visible:records.map(n=>[n,0]),
  spans:[[0,records[0],0,records[1],800],[1,records[1],0,records[2],800]],w:480,h:360};
 const eligible=()=>true;
 const spanMid=(f,edge=0)=>{
  const [,a,za,b,zb]=g.spans[edge];
  const lane=a.lane+(b.lane-a.lane)*f,depth=za+(zb-za)*f;
  return g.projection.point([laneX(lane),0,depth]).slice(0,2);
 };
 // Mid first edge (lane 1.5): head lane 1 is within horizontal range.
 assert.equal(pickLinkStart(spanMid(0.5),g,records,1000,133,eligible,new Set()),0);
 // Same point, but outside the timing window: no claim.
 assert.equal(pickLinkStart(spanMid(0.5),g,records,1200,133,eligible,new Set()),null);
 // Far end of the steep second edge (lane 3): head lane 1 is outside range.
 assert.equal(pickLinkStart(spanMid(0.5,1),g,records,1000,133,eligible,new Set()),null);
 // Off the stroke entirely: no claim even though the head is in time.
 const off=[spanMid(0.5)[0]+150,spanMid(0.5)[1]];
 assert.equal(pickLinkStart(off,g,records,1000,133,eligible,new Set()),null);
 // Head already handled: no claim.
 assert.equal(pickLinkStart(spanMid(0.5),g,records,1000,133,i=>i!==0,new Set()),null);
 // Reserved head (another finger holds it): no claim.
 assert.equal(pickLinkStart(spanMid(0.5),g,records,1000,133,eligible,new Set([0])),null);
 // The claim carries the head and every relay of the chain, in time order,
 // joints AND the chain end (the end is not flagged `joint`, but the engine
 // only holds an edge whose target is in the exact set).
 assert.deepEqual(chainRelayTargets(0,records,eligible,new Set()),[0,1,2]);
 assert.deepEqual(chainRelayTargets(0,records,i=>i!==1,new Set()),[0,2],'handled relay excluded');
 assert.deepEqual(chainRelayTargets(0,records,eligible,new Set([1])),[0,2],'reserved relay excluded');
});

test('a tap that lands mid-segment claims the member at the tap, and a face tap on a chain member claims its relays',()=>{
 // Same chain: head beat 2 (1000 ms), joint beat 4 (2000 ms), end beat 6 (3000 ms).
 const records=[note(0,2,1),note(1,4,2),note(2,6,4)];
 const edges=[[0,1],[1,2]];
 records.forEach(n=>n.edges=[]);
 edges.forEach(([a,b],i)=>{records[a].edges.push([b,i]);records[b].edges.push([a,i])});
 indexTouchChains(records,edges);
 const g={projection:cameraProjection(pose,480,360),unit:1,visible:records.map(n=>[n,0]),
  spans:[[0,records[0],0,records[1],800],[1,records[1],0,records[2],800]],w:480,h:360};
 const eligible=()=>true;
 const spanMid=(f,edge=0)=>{
  const [,a,za,b,zb]=g.spans[edge];
  const lane=a.lane+(b.lane-a.lane)*f,depth=za+(zb-za)*f;
  return g.projection.point([laneX(lane),0,depth]).slice(0,2);
 };
 // Mid second edge (lane 3) as the joint arrives: the joint, not the head.
 assert.equal(pickLinkStart(spanMid(0.5,1),g,records,2000,133,eligible,new Set()),1);
 // Mid first edge (lane 1.5) as the head arrives: the head.
 assert.equal(pickLinkStart(spanMid(0.5,0),g,records,1000,133,eligible,new Set()),0);
 // Mid second edge as the head arrives: the head is out of lane range
 // (lane 1 vs a lane-3 tap) and both endpoints are out of window — no claim.
 assert.equal(pickLinkStart(spanMid(0.5,1),g,records,1000,133,eligible,new Set()),null);
 // A face tap on the head claims the head and every downstream relay, so
 // the chain does not break when the finger lifts or traces on.
 assert.deepEqual(chainRelayTargetsFrom(0,records,eligible,new Set()),[0,1,2]);
 // From the joint: the joint and the end only — nothing before it.
 assert.deepEqual(chainRelayTargetsFrom(1,records,eligible,new Set()),[1,2]);
 // From the end: the end alone.
 assert.deepEqual(chainRelayTargetsFrom(2,records,eligible,new Set()),[2]);
});
