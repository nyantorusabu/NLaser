import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webmDimensions,isWebM,exportReplayWebM,getReplayHeight,bindReplayHeight} from '../web/replay-webm.mjs';

test('replay output sizes preserve landscape, 4:3 and portrait framing',()=>{
 for(const [w,h,widths] of [[480,360,[480,960,1440]],[1600,900,[640,1280,1920]],[360,640,[202,406,608]]])
  [360,720,1080].forEach((v,i)=>assert.deepEqual(webmDimensions(w,h,v),{width:widths[i],height:v}));
 assert.deepEqual(webmDimensions(393,800,1080),{width:530,height:1080});
 for(const v of [0,480,2160,NaN])assert.throws(()=>webmDimensions(4,3,v));
 assert.throws(()=>webmDimensions(Infinity,3,360));assert.throws(()=>webmDimensions(3840,10,1080));
});
test('WebM header detection reads an actual EBML DocType element',async()=>{
 const blob=a=>new Blob([Uint8Array.from(a)]);
 assert.ok(await isWebM(blob([26,69,223,163,135,66,130,132,119,101,98,109])));
 for(const a of [[0,0,0,24,102,116,121,112,119,101,98,109],[26,69,223,163,135,66,129,132,119,101,98,109],
  [26,69,223,163,135,66,130,132,109,107,118,32],[26,69,223,163,135,66]])assert.equal(await isWebM(blob(a)),false);
});
test('video preferences: default, all options, persistence, corrupt values',()=>{
 const prev=Object.getOwnPropertyDescriptor(globalThis,'localStorage');let value=null,handler;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>value,setItem:(_,v)=>value=v}});
 try{
  const b={addEventListener:(_,cb)=>handler=cb};
  assert.equal(getReplayHeight(),360);bindReplayHeight(b);
  for(const v of [720,1080,360]){handler();assert.equal(getReplayHeight(),v);assert.match(b.textContent,new RegExp(v+'p'));}
  value='999';assert.equal(getReplayHeight(),360);
 }finally{if(prev)Object.defineProperty(globalThis,'localStorage',prev);else delete globalThis.localStorage;}
});
test('export rejects missing soundtrack, nonexistent replay, aborted or failed viewer; saves nothing',async()=>{
 let saves=0;
 async function check(startReplay,record={},signal){await assert.rejects(exportReplayWebM(record,{startReplay,signal,onReady:()=>saves++}));}
 await check((_,h)=>h.beforeStart({hasAudio:false}));await check(()=>false);await check((_,h)=>h.onAbort());
 await check(()=>null,null);await check(()=>true,{},AbortSignal.abort());assert.equal(saves,0);
});

test('source schedule reuses actual times, seek offset and gain, filters out-of-range sounds without losing intentionally muted music',async()=>{
 const {replayAudioPlan}=await import('../web/replay-audio-render.mjs');
 const p=replayAudioPlan(10),buffer={duration:3};
 p.music({buffer,when:10.25,offset:.75,gain:.4});p.effect({buffer,when:10.6,gain:.2});
 p.effect({buffer,when:12,gain:.2});p.effect({buffer,when:9,gain:0});
 assert.deepEqual(p.finish(1).map(e=>[e.start.toFixed(2),e.offset,e.gain]),[['0.25',.75,.4],['0.60',0,.2]]);
 const silent=replayAudioPlan(0);silent.music({buffer,when:0,gain:0});assert.deepEqual(silent.finish(1),[]);
 assert.throws(()=>replayAudioPlan(0).finish(1));const bad=replayAudioPlan(0);assert.throws(()=>bad.music({buffer,when:0,gain:NaN}));
 const duplicate=replayAudioPlan(0);duplicate.music({buffer,when:0,gain:1});duplicate.music({buffer,when:0,gain:1});assert.throws(()=>duplicate.finish(1));
});
test('stalled offline renderer wait releases promptly on abort',async()=>{
 const {boundedCodecWait}=await import('../web/replay-audio-render.mjs'),c=new AbortController();
 const p=boundedCodecWait(new Promise(()=>{}),c.signal,'offline');c.abort();await assert.rejects(p,{name:'AbortError'});
});
test('missing native VP8+Opus encoder is a typed failure, never an MP4 or empty download',async()=>{
 const {startReplayWebM}=await import('../web/replay-webm.mjs');const c={state:'running'};
 const node=()=>({context:c,connect(){throw Error('must not open a microphone or any graph');}});
 const canvas={width:480,height:360,ownerDocument:{defaultView:{}}};
 await assert.rejects(startReplayWebM({canvas,audioContext:c,audioOutputs:[node(),node()]}),{name:'NotSupportedError'});
});

test('1080p memory limit pauses the writer; a cancelled pending flush never emits another frame',async()=>{
 const {encodeReplay}=await import('../web/replay-webcodecs.mjs');
 const previous=new Map(),objects=[];
 class Codec{
  constructor(){this.state='configured';this.encodeQueueSize=0;this.timestamps=[];objects.push(this);}
  configure(){}
  encode(frame,{keyFrame}){this.encodeQueueSize++;this.timestamps.push([frame.time,keyFrame]);}
  flush(){return new Promise(resolve=>{this.drain=()=>{this.encodeQueueSize=0;resolve();};});}
  close(){this.state='closed';}
 }
 const win=new EventTarget();win.cancelAnimationFrame=()=>{};
 const doc=new EventTarget();doc.defaultView=win;doc.createElement=()=>({getContext(){return {};}});
 const audio=new EventTarget();audio.state='running';audio.currentTime=10;
 const canvas={height:1080,width:1920,ownerDocument:doc},bus={observeReplaySounds:()=>()=>{}};
 for(const [key,fixture] of Object.entries({VideoFrame:class{constructor(_,opts){this.time=opts.timestamp;}close(){}},VideoEncoder:Codec,AudioEncoder:Codec})){
  previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,value:fixture});
 }
 try{
  const run=encodeReplay({canvas,audioContext:audio,effectsBus:bus,width:1920,height:1080,manualFrames:true});
  const video=objects[0];
  for(let i=1;i<18;i++){await run.ready();run.frame(10+i/30);}
  assert.equal(video.timestamps.length,18);
  let released=false;const pending=run.ready().then(()=>released=true);
  await Promise.resolve();assert.equal(released,false);
  video.drain();await pending;run.frame(10+18/30);
  assert.deepEqual(video.timestamps.at(-1),[600000,true]);
  for(let i=19;i<36;i++){await run.ready();run.frame(10+i/30);}
  const wait=run.ready();run.cancel();
  await assert.rejects(wait,{name:'AbortError'});await assert.rejects(run.done,{name:'AbortError'});
  run.frame(12);assert.equal(video.timestamps.length,36);
 }finally{
  for(const [k,p] of previous){if(p)Object.defineProperty(globalThis,k,p);else delete globalThis[k];}
 }
});
