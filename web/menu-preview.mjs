// The Scratch menu controller lives in Rust. This adapter only translates
// named tracks to handles and owns the browser's source/decoder lifetime.
export function createMenuPreview({engine,audio,volume,settings,decode,discard,blocked}){
 let sequence=0,wanted=null,audible=null,playing=null,started=null;
 let output=null,ready=null,loading=null,prepared=null,raf=0,last=null,exitAt=null;
 function disconnect(){
  if(!playing)return;
  const old=playing;playing=null;
  try{old.stop();}catch{}
  old.disconnect();
 }
 function clearPending(){
  loading=null;ready=null;
 }
 function stop({keepBuffer=false}={}){
  if(raf)cancelAnimationFrame(raf);
  raf=0;last=null;exitAt=null;wanted=null;audible=null;started=null;
  clearPending();prepared=null;disconnect();engine()?.menu_music_reset();
  if(!keepBuffer)discard();
 }
 function load(entry){
  const load={entry};loading=load;
  const request=prepared?.entry===entry?prepared.request:decode(entry.track);
  void request.then(buffer=>{
   if(loading!==load||wanted!==entry||audible!==entry)return;
   loading=null;
   if(buffer){ready={entry,buffer};wake();}
   else started=entry; // no recording: do not keep asking every frame
  },()=>{
   if(loading===load){loading=null;started=entry;} // Play can retry on demand.
  });
 }
 function frame(){
  raf=0;
  const now=performance.now();
  const wasm=engine();
  if(!wasm||!wanted)return;
  const elapsed=last===null?0:Math.max(0,now-last);
  last=now;
  const inSettings=settings();
  const cue=wasm.menu_music_step(elapsed,inSettings,volume(),exitAt===null?-1:(now-exitAt)/1000);
  const gain=wasm.menu_music_gain(),context=audio();
  if(output)output.gain.value=gain;
  if(cue>=0&&cue!==audible?.handle){
   disconnect();clearPending();
   if(started!==wanted)started=null;
   audible=cue===wanted.handle?wanted:null;
  }
  if(context?.state==='running'&&audible===wanted&&exitAt===null){
   if(ready){
    const {entry,buffer}=ready;ready=null;started=entry;
    let source;
    try{
     if(!output){output=context.createGain();output.connect(context.destination);}
     output.gain.value=gain;
     source=context.createBufferSource();
     source.buffer=buffer;source.connect(output);
     source.onended=()=>{
      if(playing===source)playing=null;
      source.disconnect();
     };
     source.start(); // Scratch MUSIC sprite starts this once at offset zero.
     playing=source;
    }catch{source?.disconnect();}
   }else if(!loading&&started!==wanted)load(wanted);
  }
  if(exitAt!==null&&now-exitAt>=800){
   // The 0.8s play-exit fade is over: stop the preview source instead of
   // leaving it playing silently to the end of its buffer. Clearing started
   // lets a later wake() reload and restart the same track on demand.
   disconnect();started=null;
   return;
  }
  if(exitAt!==null||!wasm.menu_music_settled(inSettings)){
   raf=requestAnimationFrame(frame);
  }
 }
 function wake(){
  // A blocked phase (the title screen, where the title music owns audio)
  // must never start a preview, even when a track is still wanted: stray
  // wake() calls from audio unlock, volume changes and state changes would
  // otherwise play the preview over the title music.
  if(wanted&&!raf&&!blocked?.()){last=performance.now();raf=requestAnimationFrame(frame);}
 }
 function request(track,{replay=false}={}){
  const wasm=engine();
  if(!track||!wasm)return;
  if(wanted?.track.id!==track.id){
   const entry=audible?.track.id===track.id?audible:{handle:++sequence,track};
   if(wanted&&wanted!==entry){clearPending();prepared=null;discard(track.id,{pendingOnly:true});}
   wanted=entry;wasm.menu_music_request(entry.handle);
  }
  if(replay){clearPending();disconnect();audible=null;started=null;wasm.menu_music_replay();}
  wake();
 }
 function prepare(){
  if(!wanted||!audio()||prepared?.entry===wanted||loading?.entry===wanted||ready?.entry===wanted||started===wanted)return;
  const request=decode(wanted.track);
  prepared={entry:wanted,request};
  void request.catch(()=>{}); // The preview and an explicit play own their own failure handling.
 }
 function exit(){
  if(!wanted)return;
  // The original reaches full music setting gain before an 0.8s play exit.
  // Keep the same decode in flight so the game can consume it.
  exitAt=performance.now();
  engine().menu_music_prepare_fade();wake();
 }
 function cancelExit(){
  if(exitAt===null)return;
  exitAt=null;wake();
 }
 function invalidate(track){
  prepared=null;discard();
  if(wanted?.track.id===track.id)request(track,{replay:true});
 }
 function loadFailed(track){
  if(wanted?.track.id!==track?.id)return;
  started=wanted;clearPending();
 }
 return {request,prepare,exit,cancelExit,invalidate,loadFailed,stop,wake};
}
