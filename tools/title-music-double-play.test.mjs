import test from 'node:test';
import assert from 'node:assert/strict';
import {createTitleMusic} from '../web/title-music.mjs';
import {createMenuPreview} from '../web/menu-preview.mjs';

const tick=()=>new Promise(r=>setImmediate(r));

// One shared fake AudioContext for both music players, tracking live sources.
function fakeAudio(){
 const live=new Set();
 return {live,
  state:'running',currentTime:10,destination:{},
  decodeAudioData:async()=>({duration:100}),
  createGain:()=>({gain:{value:1,setValueAtTime(){},cancelScheduledValues(){},setValueCurveAtTime(){}},
   connect(){},disconnect(){}}),
  createBufferSource:()=>{
   const s={buffer:null,loop:false,connect(){},disconnect(){},
    start(){live.add(s);},stop(){live.delete(s);},onended:null};
   return s;
  }};
}

function setup(){
 const audio=fakeAudio();
 let titleBlocked=true;
 let now=0;
 const realNow=performance.now;
 performance.now=()=>now;
 let frames=new Map(),nextId=0;
 const realRaf=globalThis.requestAnimationFrame,realCancel=globalThis.cancelAnimationFrame;
 globalThis.requestAnimationFrame=fn=>{const id=++nextId;frames.set(id,fn);return id;};
 globalThis.cancelAnimationFrame=id=>{frames.delete(id);};
 const pump=()=>{const q=[...frames.values()];frames.clear();q.forEach(fn=>fn(now));};
 const advance=ms=>{now+=ms;pump();};
 let requested=0;
 const wasm={
  menu_music_reset(){requested=0;},
  menu_music_request(h){requested=h;},
  menu_music_replay(){},
  menu_music_prepare_fade(){},
  menu_music_step(){return requested>0?requested:-1;},
  menu_music_gain(){return .1;},
  menu_music_settled(){return true;},
 };
 const title=createTitleMusic({context:()=>audio,volume:()=>.2,
  load:async()=>new ArrayBuffer(1)});
 const preview=createMenuPreview({engine:()=>wasm,audio:()=>audio,volume:()=>.2,
  settings:()=>false,decode:async()=>({duration:12}),discard(){},
  blocked:()=>titleBlocked});
 const track={id:'t1'};
 const restore=()=>{
  performance.now=realNow;
  globalThis.requestAnimationFrame=realRaf;
  globalThis.cancelAnimationFrame=realCancel;
 };
 return {audio,title,preview,track,pump,advance,restore,setBlocked:v=>{titleBlocked=v;}};
}

test('title music and menu preview never play at the same time',async()=>{
 const {audio,title,preview,track,pump,advance,restore,setBlocked}=setup();
 try{
  // On the title screen the title music plays alone.
  title.frame('title',1);await tick();title.sync();await tick();
  assert.equal(audio.live.size,1,'title music alone');
  // A stray wake() while a preview is wanted must not start it over the
  // title music (audio unlock / volume change / state change all wake).
  preview.request(track);pump();await tick();pump();
  assert.equal(audio.live.size,1,'preview stays silent on the title screen');
  preview.wake();pump();await tick();pump();
  assert.equal(audio.live.size,1,'stray wake() stays silent on the title screen');
  // Leaving the title stops the title music; the preview then plays alone.
  title.frame('stop',0);
  assert.equal(audio.live.size,0,'title music stops on exit');
  setBlocked(false);
  preview.request(track);pump();await tick();pump();
  assert.equal(audio.live.size,1,'preview alone on the picker');
  // Returning to the title stops the preview and restarts the title music.
  preview.stop();
  assert.equal(audio.live.size,0,'preview stops on return');
  setBlocked(true);
  title.frame('title',1);await tick();title.sync();await tick();
  assert.equal(audio.live.size,1,'title music alone again');
 }finally{restore();}
});

test('menu preview exit stops the source when the fade completes',async()=>{
 const {audio,preview,track,pump,advance,restore,setBlocked}=setup();
 try{
  setBlocked(false);
  preview.request(track);pump();await tick();pump();
  assert.equal(audio.live.size,1,'preview playing before exit');
  preview.exit();
  advance(300);
  assert.equal(audio.live.size,1,'preview still fading at 300ms');
  advance(500);
  assert.equal(audio.live.size,0,'preview source stopped at fade end');
  // Cancelling the exit after the fade reloads and restarts the preview.
  preview.cancelExit();pump();await tick();pump();
  assert.equal(audio.live.size,1,'preview restarts after a late cancel');
 }finally{restore();}
});

test('menu preview exit cancelled mid-fade keeps the same source playing',async()=>{
 const {audio,preview,track,pump,advance,restore,setBlocked}=setup();
 try{
  setBlocked(false);
  preview.request(track);pump();await tick();pump();
  assert.equal(audio.live.size,1,'preview playing before exit');
  const [first]=audio.live;
  preview.exit();
  advance(300);
  preview.cancelExit();pump();await tick();pump();
  assert.equal(audio.live.size,1,'preview still playing after mid-fade cancel');
  assert.ok(audio.live.has(first),'same source resumes, no second source');
  advance(1000);
  assert.equal(audio.live.size,1,'no extra source after the fade window');
 }finally{restore();}
});
