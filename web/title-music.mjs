import {loadScratchAudio} from './original-audio.mjs';

// BGM sprite's public Scratch asset, not redistributed with the application.
const bitPortrait='55f806f84774057868313f0b7f7ee00f.mp3';

export function createTitleMusic({
 context,volume,load=signal=>loadScratchAudio(bitPortrait,fetch,signal),
}){
 let phase='stop',scale=0,pending=null,resource=null,decoding=false;
 let source=null,gain=null,failed=false,decoded=null,lastGain=null,epoch=0;
 const writeGain=audio=>{
  const value=volume()*scale;
  if(gain&&lastGain!==value){gain.gain.setValueAtTime(value,audio.currentTime);lastGain=value;}
 };
 const loadForTitle=()=>{
  if(pending||resource||decoded||decoding||failed)return;
  const controller=new AbortController();pending=controller;
  const timer=setTimeout(()=>controller.abort(),18000);
  Promise.resolve().then(()=>load(controller.signal)).then(data=>{
   if(pending===controller){resource=data;sync();}
  }).catch(()=>{if(pending===controller)failed=true;})
    .finally(()=>{clearTimeout(timer);if(pending===controller)pending=null;});
 };
 function sync(){
  const audio=context();
  if(phase!=='title'||!audio||audio.state!=='running')return;
  writeGain(audio);
  if(source||failed||decoding)return;
  if(!decoded&&resource){
   const bytes=resource,ticket=epoch;resource=null;decoding=true;
   Promise.resolve().then(()=>audio.decodeAudioData(bytes)).then(buffer=>{
    if(ticket!==epoch)return;
    if(buffer.duration>0)decoded=buffer;else failed=true;
   }).catch(()=>{if(ticket===epoch)failed=true;})
     .finally(()=>{if(ticket===epoch){decoding=false;sync();}});
   return;
  }
  if(!decoded)return;
  gain=audio.createGain();
  writeGain(audio);
  source=audio.createBufferSource();
  source.buffer=decoded;
  // BGM's forever / play-until-done restarts the same recording.
  source.loop=true;
  source.connect(gain);gain.connect(audio.destination);
  source.start();
 }
 function frame(next,gainScale){
  if(phase==='stop'&&next==='stop')return;
  phase=next;
  if(phase==='exit'){
   const audio=context();
   if(gain&&audio){
    const {curve,seconds}=gainScale;
    const start=audio.currentTime;
    gain.gain.cancelScheduledValues(start);
    gain.gain.setValueCurveAtTime(curve.map(value=>value*volume()),start,seconds);
   }
   return;
  }
  scale=gainScale;
  if(phase==='stop'){
   ++epoch;pending?.abort();pending=null;resource=null;decoded=null;decoding=false;failed=false;
   if(source){source.stop();source.disconnect();source=null;}
   if(gain){gain.disconnect();gain=null;lastGain=null;}
   return;
  }
  if(phase==='title')loadForTitle();
  sync();
 }
 return {frame,sync};
}
