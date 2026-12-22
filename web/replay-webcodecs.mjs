import {muxReplayWebM} from './replay-webm-container.mjs';
import {encodeSoundtrack,boundedCodecWait,replayAudioPlan,REPLAY_SAMPLE_RATE} from './replay-audio-render.mjs';
// Frames come from an actual playing replay and the queue is memory-bounded.
// Quality-mode VP8 encoders may withhold a large group before emitting anything;
// request bounded latency without changing resolution, rate or target bitrate.
const vConfig=(w,h)=>({codec:'vp8',width:w,height:h,bitrate:({360:1500000,720:4000000,1080:7000000})[h],framerate:30,latencyMode:'realtime'});
const aConfig={codec:'opus',sampleRate:REPLAY_SAMPLE_RATE,numberOfChannels:2,bitrate:128000};
const off=()=>globalThis.OfflineAudioContext||globalThis.webkitOfflineAudioContext;
export async function canEncode(_ctx,w,h){
 if(![off(),globalThis.VideoEncoder,globalThis.VideoFrame,globalThis.AudioEncoder,globalThis.AudioData].every(Boolean))return false;
 try{return (await VideoEncoder.isConfigSupported(vConfig(w,h))).supported&&(await AudioEncoder.isConfigSupported(aConfig)).supported;}catch{return false;}
}
export function encodeReplay({canvas,audioContext:c,effectsBus,height,width,signal,manualFrames=false,onProgress}){
 const doc=canvas.ownerDocument,win=doc.defaultView,aborted=()=>new DOMException('動画の書き出しをキャンセルしました。','AbortError');
 const surface=doc.createElement('canvas');surface.width=width;surface.height=height;
 const ctx=surface.getContext('2d',{alpha:false,willReadFrequently:true});
 if(!ctx)throw new Error('動画画面を準備できません。');
 if(typeof effectsBus?.observeReplaySounds!=='function')throw new Error('ヒット音の再生情報を取得できません。');
 let epoch=c.currentTime,presented=null;const plan=replayAudioPlan(epoch),local=new AbortController();
 let ve,ae,offSfx,raf,finished=false,closed=false,bytes=0,v=[],a=[],config=null,last=-Infinity,key=-Infinity,okay,bad;
 const done=new Promise((r,j)=>{okay=r;bad=j;});void done.catch(()=>{});
 const clean=()=>{
  if(closed)return;closed=true;win.cancelAnimationFrame(raf);offSfx?.();plan.clear();
  doc.removeEventListener('visibilitychange',hide);win.removeEventListener('pagehide',cancel);signal?.removeEventListener('abort',cancel);
  c.removeEventListener('statechange',state);
  for(const enc of [ve,ae])if(enc&&enc.state!=='closed')enc.close();surface.width=surface.height=1;v=[];a=[];
 };
 const fail=e=>{if(!closed){local.abort(e);clean();bad(e);}};
 const cancel=()=>fail(aborted());
 const hide=()=>{if(doc.hidden)fail(new Error('画面が非表示になったため、書き出しを中止しました。'));};
 const state=()=>{if(!finished&&c.state!=='running')fail(new Error('音声が中断されたため、書き出しを中止しました。'));};
 const packet=(track,chunk,meta)=>{
  if(closed)return;
  if(track===2&&meta?.decoderConfig?.description)config=new Uint8Array(meta.decoderConfig.description).slice();
  const n=chunk.byteLength;bytes+=n;
  if(bytes>512*1024*1024||v.length+a.length>=400000){fail(new Error('動画が大きすぎます。画質を下げてください。'));return;}
  const data=new Uint8Array(n);chunk.copyTo(data);(track===1?v:a).push({t:chunk.timestamp,key:chunk.type==='key',track,data:new Blob([data])});
 };
 const stamp=(time=c.currentTime)=>Math.max(0,Math.round((time-epoch)*1e6));
 // Producer backpressure: bound memory by real frame size, not song length.
 // Flushing also releases codec lookahead on encoders without useful dequeue events.
 const lim=Math.max(6,Math.min(60,Math.floor(160*1024*1024/(width*height*4))));
 let freshGroup=false;
 async function ready(){
  if(closed)throw local.signal.reason||aborted();
  if(ve.encodeQueueSize<lim-2)return;
  await boundedCodecWait(ve.flush(),local.signal,'動画エンコーダー');freshGroup=true;
 }
 function draw(t,force=false){
  if(!force&&t-last<30000)return;
  if(ve.encodeQueueSize>=lim)throw new Error('動画のエンコードが追いつきません。低い画質で再試行してください。');
  const {width:sw,height:sh}=canvas;if(!sw||!sh)throw new Error('リプレイ画面を取得できません。');
  const k=Math.min(width/sw,height/sh),direct=sw===width&&sh===height;
  if(!direct){ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);ctx.drawImage(canvas,(width-k*sw)/2,(height-k*sh)/2,k*sw,k*sh);}
  const us=Math.max(t,last+1),fr=new VideoFrame(direct?canvas:surface,{timestamp:us,duration:33333});
  const keyFrame=force||freshGroup||us-key>=2000000;freshGroup=false;
  try{ve.encode(fr,{keyFrame});if(keyFrame)key=us;}finally{fr.close();}last=us;
 }
 const tick=()=>{if(closed||finished)return;try{draw(stamp());raf=win.requestAnimationFrame(tick);}catch(e){fail(e);}};
 const frame=time=>{if(!closed&&!finished)try{presented=stamp(time);draw(presented);}catch(e){fail(e);}};
 const music=e=>{if(!closed&&!finished)try{if(Number.isFinite(e.epoch)){plan.setEpoch(e.epoch);epoch=e.epoch;}plan.music(e);}catch(error){fail(error);}};
 const finish=()=>{
  if(closed||finished)return done;
  finished=true;win.cancelAnimationFrame(raf);
  try{
   const ending=manualFrames&&presented!==null?presented:stamp();
   // A manual onFrame at this exact timestamp already captured the final view.
   if(!manualFrames||last!==ending)draw(ending,true);offSfx();offSfx=null;
   const duration=Math.max(1,ending)/1e6,events=plan.finish(duration);
   void(async()=>{
    // Flush video before encoding audio: no competing encoders or unbounded
    // list of PCM blocks. The result Canvas can already return to its menu.
    await boundedCodecWait(ve.flush(),local.signal,'動画エンコーダー');if(closed)return;
    await encodeSoundtrack({events,duration,encoder:ae,signal:local.signal,onProgress,Offline:off()});if(closed)return;
    const blob=muxReplayWebM({video:v,audio:a,width,height,sampleRate:REPLAY_SAMPLE_RATE,channels:2,durationUs:ending+33333,decoderConfig:config});
    clean();okay({blob,width,height,mimeType:'video/webm'});
   })().catch(fail);
  }catch(e){fail(e);}
  return done;
 };
 try{
  if(signal?.aborted)throw aborted();if(c.state!=='running'||doc.hidden)throw new Error('音声または画面が中断されています。');
  ve=new VideoEncoder({output:(ch,m)=>packet(1,ch,m),error:fail});ve.configure(vConfig(width,height));
  ae=new AudioEncoder({output:(ch,m)=>packet(2,ch,m),error:fail});ae.configure(aConfig);
  offSfx=effectsBus.observeReplaySounds(e=>{try{plan.effect(e);}catch(error){fail(error);}});
  signal?.addEventListener('abort',cancel,{once:true});doc.addEventListener('visibilitychange',hide);
  win.addEventListener('pagehide',cancel,{once:true});c.addEventListener('statechange',state);
  draw(0,true);if(!manualFrames)raf=win.requestAnimationFrame(tick);
  return Object.freeze({finish,cancel,done,width,height,frame,music,ready});
 }catch(e){fail(e);throw e;}
}
