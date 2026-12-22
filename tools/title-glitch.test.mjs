import test from 'node:test';
import assert from 'node:assert/strict';
import {titleGlitchFrame} from '../web/title-glitch.mjs';

test('title glitch varies across frames',()=>{
 const frames=Array.from({length:40},(_,i)=>titleGlitchFrame(i*50));
 const dxs=new Set(frames.map(f=>f.dx));
 const colors=new Set(frames.map(f=>f.color));
 assert.ok(dxs.size>1,'dx should vary between frames');
 assert.ok(colors.size>1,'colour should shift on some frames');
 assert.ok(frames.some(f=>f.speckles.length>0),'some frames carry speckles');
});

test('title glitch is deterministic for the same elapsed time',()=>{
 assert.deepEqual(titleGlitchFrame(1234),titleGlitchFrame(1234));
 assert.deepEqual(titleGlitchFrame(0),titleGlitchFrame(0));
});

test('title glitch stays within a small displacement and the wordmark band',()=>{
 for(let ms=0;ms<10000;ms+=37){
  const f=titleGlitchFrame(ms);
  assert.ok(Math.abs(f.dx)<=4,'dx within bounds');
  assert.ok(Math.abs(f.dy)<=2,'dy within bounds');
  assert.ok(f.ghostAlpha>=0&&f.ghostAlpha<=1,'ghost alpha in range');
  for(const s of f.speckles){
   assert.ok(s.x>=-110&&s.x<=130,'speckle x inside the wordmark span');
   assert.ok(s.y>=6&&s.y<=18,'speckle y in the band below the wordmark');
   assert.ok(s.w>0&&s.h>0,'speckle has size');
  }
 }
});

test('title glitch is off under reduced motion',()=>{
 for(const ms of [0,50,1000,5000]){
  assert.deepEqual(titleGlitchFrame(ms,{reducedMotion:true}),
   {dx:0,dy:0,color:'#6666ff',ghostDx:0,ghostAlpha:0,ghostColor:'#6666ff',speckles:[]});
 }
 assert.deepEqual(titleGlitchFrame(-1),titleGlitchFrame(0,{reducedMotion:true}));
});
