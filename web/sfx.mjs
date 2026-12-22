import {audioPreferences} from './audio-preferences.mjs';

export const sfxNames=Object.freeze(['hitnotes','button_over','button_push']);
const bank=new URL('./game-sfx/bank.rsf',import.meta.url);

// One game asset, three exact original WAVs; no mod/chart-provided URL.
export function unpackSfx(bytes){
 const headerSize=4+4*sfxNames.length;
 if(bytes.byteLength<headerSize)throw Error('Invalid effect bank');
 const view=new DataView(bytes);
 if(view.getUint32(0)!==0x52534631)throw Error('Unknown effect bank');
 let start=headerSize;
 const cues=new Map(sfxNames.map((name,i)=>{
  const length=view.getUint32(4+4*i,true),end=start+length;
  if(length<44||end>bytes.byteLength||view.getUint32(start)!==0x52494646||
     view.getUint32(start+8)!==0x57415645)throw Error('Invalid effect: '+name);
  const cue=bytes.slice(start,end);start=end;return [name,cue];
 }));
 if(start!==bytes.byteLength)throw Error('Extra effect data');
 return cues;
}

let bootBank;
export function preloadSfxBank(fetcher=globalThis.fetch){
 if(!bootBank)bootBank=(async()=>{
  const response=await fetcher(bank,{signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error('ゲームの効果音を読み込めませんでした。');
  const max=2*1024*1024,reader=response.body?.getReader();
  if(!reader)throw Error('ゲームの効果音が空です。');
  const parts=[];let total=0;
  try {
   for(;;){const {value,done}=await reader.read();if(done)break;
    if((total+=value.byteLength)>max){await reader.cancel();throw Error('ゲームの効果音が大きすぎます。')}parts.push(value);
   }
  }finally{reader.releaseLock()}
  const raw=new Uint8Array(total);let offset=0;
  for(const part of parts){raw.set(part,offset);offset+=part.byteLength;}
  return unpackSfx(raw.buffer);
 })().catch(error=>{bootBank=null;throw error});
 return bootBank;
}

export function createSfxBus(context,{preferences=audioPreferences,fetcher=globalThis.fetch}={}){
 const gain=context.createGain(),decoded=new Map();
 gain.gain.value=preferences.gain('sfx');
 gain.connect(context.destination);
 const off=preferences.subscribe(channel=>{
  if(channel==='sfx')gain.gain.setValueAtTime(preferences.gain('sfx'),context.currentTime);
 });
 const observers=new Set();
 let request=null,closed=false;
 async function load(){
  try{
   const cues=await preloadSfxBank(fetcher);
   const buffers=await Promise.all([...cues].map(async([name,bytes])=>[name,await context.decodeAudioData(bytes.slice(0))]));
   if(closed)return false;
   for(const [name,buffer] of buffers)decoded.set(name,buffer);
   return true;
  }catch{return false;}
 }
 function schedule(name,when){
  const buffer=decoded.get(name);
  if(closed||!buffer||!preferences.gain('sfx')||context.state!=='running')return null;
  const source=context.createBufferSource();
  source.buffer=buffer;
  source.connect(gain);
  if(when===undefined)source.start();
  else source.start(when);
  if(name==='hitnotes'&&observers.size){
   const event={buffer,when:when??context.currentTime,offset:0,gain:gain.gain.value};
   for(const cb of observers)try{cb(event);}catch{} // A recorder cannot break gameplay.
  }
  return source;
 }
 return {
  observeReplaySounds(cb){observers.add(cb);return ()=>observers.delete(cb);},
  // Decoded effect buffer for offline soundtrack rendering (null before preload).
  getBuffer(name){return decoded.get(name)??null;},
  get output(){return gain;}, // Post-volume tap: capture only this game bus.
  preload(){
   if(closed)return Promise.resolve(false);
   if(decoded.size)return Promise.resolve(true);
   if(!request)request=Promise.resolve().then(load).finally(()=>{request=null;});
   return request;
  },
  schedule,
  play(name){return schedule(name)!==null;},
  disconnect(){
   if(closed)return;
   closed=true;off();observers.clear();gain.disconnect();decoded.clear();
  },
 };
}

function scheduledSources(){
 const pending=new Map();
 function add(source){
  if(!source)return;
  const ended=()=>pending.delete(source);
  pending.set(source,ended);
  source.addEventListener('ended',ended,{once:true});
 }
 function stop(){
  for(const [source,ended] of pending){
   source.removeEventListener('ended',ended);
   try{source.stop();}catch{}
  }
  pending.clear();
 }
 return {add,stop};
}

// One hit at the start of each visible count interval, never at the
// music boundary. The same bus applies the existing SFX volume.
export function createResumeCues(){
 const sources=scheduledSources();
 function start(schedule,begin,cueMs){
  sources.stop();
  if(!schedule||!Number.isFinite(begin)||!Array.isArray(cueMs)||!cueMs.length||cueMs.some((t,i)=>!Number.isFinite(t)||t<0||i>0&&t<=cueMs[i-1]))return;
  try{
   for(const t of cueMs)sources.add(schedule('hitnotes',begin+t/1000));
  }catch{sources.stop();} // The optional count sound cannot block music resume.
 }
 return {start,stop:sources.stop};
}

// PLAYER.draw: one cue per authored note time, not per judgment. Judge OFFSET
// cancels in the original comparison. Use the same Web Audio epoch as music
// instead of playing from a display frame (which has its own output clock).
export const defaultSfxOffsetMs=-90;
const cueLookaheadSeconds=.25;
const cuePollMs=30;
// All original charts fit (the largest contains 1,279 unique cue times).
// Reserve their whole soundtrack up front. Only unusually large imported
// charts need the bounded queue to avoid creating unbounded audio nodes.
const eagerCueLimit=2048;
export function createNoteCues(records){
 const times=[...new Set(records.map(({time})=>time).filter(Number.isFinite))].sort((a,b)=>a-b);
 const sources=scheduledSources();
 let timer=null;
 function stop(){
  if(timer!==null){clearTimeout(timer);timer=null;}
  sources.stop();
 }
 function start(context,musicStart,schedule,adjustmentMs=0,fromMs=0,notBefore=0){
  stop();
  const offsetMs=defaultSfxOffsetMs+(Number.isFinite(adjustmentMs)?adjustmentMs:0);
  let index=0;
  // SKIP INTRO / PRACTICE restarts pass the first playable note time so cues
  // for skipped notes (which may still be in the future during the preroll)
  // are never scheduled at all.
  const from=Number.isFinite(Number(fromMs))?Number(fromMs):0;
  if(from>0){
   let lo=0,hi=times.length;
   while(lo<hi){const mid=(lo+hi)>>>1;if(times[mid]<from)lo=mid+1;else hi=mid;}
   index=lo;
  }
  function pump(){
   timer=null;
   if(context.state==='closed')return;
   if(context.state==='running'){
    const now=context.currentTime;
    const horizon=times.length<=eagerCueLimit?Infinity:now+cueLookaheadSeconds;
    while(index<times.length){
     const when=musicStart+(times[index]+offsetMs)/1000;
     if(when>horizon)break;
     index++;
     // Never replay late cues in a burst after timer throttling or a long stall.
     if(when<Math.max(context.currentTime,notBefore))continue;
     sources.add(schedule('hitnotes',when));
    }
   }
   if(index<times.length)timer=setTimeout(pump,cuePollMs);
  }
  pump();
 }
 return {start,stop};
}

const controls='[data-title-volume] button,[data-title-volume] input,#song-picker button,#settings button,#settings input,#settings label,#results button,#stop,#nyaddon button';
const control=target=>target?.closest?.(controls);
const active=node=>node&&!node.matches(':disabled')&&!node.closest('[hidden],[inert],[aria-disabled="true"],[data-sfx-silent]');
const actionFor=node=>node?.matches('label')?node.control:node;
const tapSlop=8;
export function bindSfxControls(root,{prepare,play}){
 let pointer=null;
 const accepted=new WeakSet();
 root.addEventListener('pointerover',event=>{
  if(event.pointerType!=='mouse'&&event.pointerType!=='pen')return;
  const node=control(event.target),button=actionFor(node);
  if(active(node)&&active(button)&&!node.closest('#nyaddon')&&button!==actionFor(control(event.relatedTarget)))play('button_over');
 },true);
 root.addEventListener('pointerdown',event=>{
  if(!event.isTrusted||event.button!==0||event.isPrimary===false)return;
  pointer=null;
  const node=control(event.target),button=actionFor(node);
  if(active(node)&&active(button)){
   // Unlock/preload while this activation gesture is still available.
   pointer={id:event.pointerId,button,x:event.clientX,y:event.clientY,moved:false,forwarding:false};
   prepare();
  }else if(event.target?.id==='start'&&active(event.target))prepare();
 },true);
 const moved=event=>{
  if(pointer?.id===event.pointerId&&
    Math.max(Math.abs(event.clientX-pointer.x),Math.abs(event.clientY-pointer.y))>tapSlop)pointer.moved=true;
 };
 root.addEventListener('pointermove',moved,{capture:true,passive:true});
 root.addEventListener('pointerup',moved,{capture:true,passive:true});
 root.addEventListener('pointercancel',event=>{if(pointer?.id===event.pointerId)pointer.moved=true;},true);
 root.addEventListener('scroll',()=>{if(pointer)pointer.moved=true;},{capture:true,passive:true});
 root.addEventListener('click',event=>{
  if(!event.isTrusted||event.button!==0)return;
  const node=control(event.target),button=actionFor(node);
  if(!active(node)||!active(button)){
   if(event.target?.id==='start'&&active(event.target))prepare();
   return;
  }
  if(node!==button){
   // Native labels forward their click to the actual input. Count that click,
   // not both, and keep the original pointer's drag status for it.
   if(pointer?.button===button)pointer.forwarding=true;
   return;
  }
  const fromPointer=pointer?.button===button&&(event.detail>0||event.pointerType||pointer.forwarding);
  const dragged=fromPointer&&pointer.moved;
  pointer=null;
  if(dragged)return;
  if(!fromPointer)prepare();
  // Snapshot eligibility before a real button disables/hides itself.
  accepted.add(event);
 },true);
 root.addEventListener('click',event=>{
  if(accepted.has(event)&&!event.defaultPrevented)play('button_push');
 });
}
