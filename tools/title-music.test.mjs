import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTitleMusic} from '../web/title-music.mjs';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({decode}={}){
 const log=[];
 const audio={
  state:'suspended',currentTime:1,destination:{},
  decodeAudioData:decode??(async()=>({duration:100})),
  createGain:()=>({gain:{setValueAtTime:x=>log.push(x),cancelScheduledValues(){},setValueCurveAtTime:(curve,_,seconds)=>log.push([Array.from(curve),seconds])},connect(){},disconnect(){}}),
  createBufferSource:()=>({
   connect(){},disconnect(){},start(){log.push(['start',this.loop,this.buffer.duration]);},
   stop(){log.push('stop');},
  }),
 };
 let volume=.2,calls=0;
 const music=createTitleMusic({context:()=>audio,volume:()=>volume,
  load:async()=>{calls++;return new ArrayBuffer(1);}});
 return {callCount:()=>calls,log,audio,music,volume:v=>{volume=v;}};
}
test('title warms once, starts one looping original cue after browser activation, and fades',async()=>{
 const f=fixture();
 f.music.frame('stop',0);await tick();assert.equal(f.callCount(),0);
 f.music.frame('title',1);f.music.frame('title',1);await tick();
 assert.equal(f.callCount(),1);assert.deepEqual(f.log,[]);
 f.audio.state='running';f.music.sync();f.music.sync();await tick();
 assert.deepEqual(f.log,[.2,['start',true,100]]);
 f.volume(.5);f.music.sync();assert.equal(f.log.at(-1),.5);
 f.music.frame('exit',{curve:Float32Array.of(.5,.125,0),seconds:.8});
 assert.deepEqual(f.log.at(-1),[[.25,.0625,0],.8]);
 f.music.frame('stop',0);f.music.frame('stop',0);assert.equal(f.log.at(-1),'stop');
 assert.equal(f.log.filter(x=>x==='stop').length,1);
});
test('leaving before decode resolves neither starts a late cue nor revives on cleanup',async()=>{
 let pass;
 const f=fixture({decode:()=>new Promise(resolve=>{pass=resolve;})});
 f.audio.state='running';f.music.frame('title',1);await tick();
 assert.equal(typeof pass,'function');
 f.music.frame('exit',.64);f.music.frame('stop',0);pass({duration:100});await tick();f.music.sync();
 assert.deepEqual(f.log,[]);
});
