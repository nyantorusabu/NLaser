import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 SHEET_DETENTS,sheetHeightForDetent,nearestDetent,scrubValue,tapTempoBpm,
 detectBpmFromPeaks,quantizeBeatValue,hitTestNode,
} from '../web/editor-panels.mjs';

// Bottom-sheet detents (Stance A §D3): peek ~25% of the host height,
// half, full. A right-hand dock is always full height.
test('sheet detents are peek/half/full fractions of the host height',()=>{
 assert.deepEqual({...SHEET_DETENTS},{peek:0.25,half:0.55,full:1});
 assert.equal(sheetHeightForDetent('peek',400,'bottom'),100);
 assert.equal(sheetHeightForDetent('half',400,'bottom'),220);
 assert.equal(sheetHeightForDetent('full',400,'bottom'),400);
 assert.equal(sheetHeightForDetent('peek',400,'right'),400);
 assert.equal(nearestDetent(90,400,'bottom'),'peek');
 assert.equal(nearestDetent(200,400,'bottom'),'half');
 assert.equal(nearestDetent(380,400,'bottom'),'full');
 assert.equal(nearestDetent(100,400,'right'),'full');
});

// Scrub-to-change (research §D4, Figma/Blender model): horizontal drag,
// Shift = x10, Alt = x0.1, second finger = coarse step.
test('scrubValue drags a value by step, with Shift/Alt/coarse modifiers',()=>{
 assert.equal(scrubValue(120,10,1),121);
 assert.equal(scrubValue(120,-10,1),119);
 assert.equal(scrubValue(120,10,1,{shift:true}),130);
 assert.equal(scrubValue(120,10,1,{alt:true}),120.1);
 assert.equal(scrubValue(120,10,1,{coarse:true}),125);
 assert.equal(scrubValue(1,10,0.1,{shift:true}),2);
 assert.equal(scrubValue(0,3,0.25),0.075); // 3px * 0.25 * 0.1, rounded
});

// Tap tempo (research §H2): averages the last 8 taps.
test('tapTempoBpm averages the last 8 taps and needs at least 2',()=>{
 assert.equal(tapTempoBpm([]),null);
 assert.equal(tapTempoBpm([1000]),null);
 assert.equal(tapTempoBpm([0,500,1000,1500]),120);
 assert.equal(tapTempoBpm([0,500,1000,1500,2000,2500,3000,3500,4000]),120);
 // An old outlier tap drops out of the 8-tap window.
 assert.equal(tapTempoBpm([0,5000,5500,6000,6500,7000,7500,8000,8500]),120);
 // A 250ms interval is 240 BPM; a 4s gap is not a tap interval.
 assert.equal(tapTempoBpm([0,250,500]),240);
 assert.equal(tapTempoBpm([0,4000]),null);
});

// BPM detect: synthetic impulses every 0.5s over 12.8s (256 buckets,
// 50ms each) read as 120 BPM; a flat signal reads as nothing.
test('detectBpmFromPeaks finds the impulse rate and rejects flat audio',()=>{
 const peaks=new Array(256).fill(0);
 for(let i=0;i<256;i+=10)peaks[i]=1;
 const found=detectBpmFromPeaks(peaks,12.8);
 assert.ok(found);
 assert.ok(Math.abs(found.bpm-120)<1,JSON.stringify(found));
 assert.ok(found.confidence>0);
 assert.equal(detectBpmFromPeaks(new Array(256).fill(0.5),12.8),null);
 assert.equal(detectBpmFromPeaks([],12.8),null);
 assert.equal(detectBpmFromPeaks(peaks,0),null);
});

test('quantizeBeatValue snaps to the current divisor',()=>{
 assert.equal(quantizeBeatValue(2.3,4),2.25);
 assert.equal(quantizeBeatValue(2.3,2),2.5);
 assert.equal(quantizeBeatValue(0.13,4),0.25);
});

test('hitTestNode returns the topmost node containing the point',()=>{
 const nodes=[
  {key:'a',x:0,y:0,w:100,h:100},
  {key:'b',x:50,y:50,w:100,h:100},
 ];
 assert.equal(hitTestNode(nodes,60,60).key,'b');
 assert.equal(hitTestNode(nodes,10,10).key,'a');
 assert.equal(hitTestNode(nodes,200,200),null);
 assert.equal(hitTestNode([],10,10),null);
});
