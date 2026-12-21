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

export function createSfxBus(context,{preferences=audioPreferences,fetcher=globalThis.fetch}={}){
 const gain=context.createGain(),decoded=new Map();
 gain.gain.value=preferences.gain('sfx');
 gain.connect(context.destination);
 const off=preferences.subscribe(channel=>{
  if(channel==='sfx')gain.gain.setValueAtTime(preferences.gain('sfx'),context.currentTime);
 });
 let request=null,closed=false;
 async function load(){
  try{
   const response=await fetcher(bank);
   if(!response.ok)return false;
   const cues=unpackSfx(await response.arrayBuffer());
   const buffers=await Promise.all([...cues].map(async([name,bytes])=>[name,await context.decodeAudioData(bytes)]));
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
  return source;
 }
 return {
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
   closed=true;off();gain.disconnect();decoded.clear();
  },
 };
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
 const pending=new Map();
 let timer=null;
 function stop(){
  if(timer!==null){clearTimeout(timer);timer=null;}
  for(const [source,ended] of pending){
   source.removeEventListener('ended',ended);
   try{source.stop();}catch{}
  }
  pending.clear();
 }
 function start(context,musicStart,schedule,adjustmentMs=0,fromMs=0){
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
     if(when<context.currentTime)continue;
     const source=schedule('hitnotes',when);
     if(!source)continue;
     const ended=()=>pending.delete(source);
     pending.set(source,ended);
     source.addEventListener('ended',ended,{once:true});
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
