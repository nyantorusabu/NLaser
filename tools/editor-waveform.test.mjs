import {test} from 'node:test';
import assert from 'node:assert/strict';
import {waveformPeaks,beatToMs,waveformBucketAt} from '../web/editor-waveform.mjs';
import {createBeatClock,tempoBeatSpanMs} from '../web/playback-clock.mjs';

test('waveform peaks are max-abs per bucket',()=>{
 assert.deepEqual(waveformPeaks(new Float32Array([0,0.5,-1,0.25]),2),[0.5,1]);
 assert.deepEqual(waveformPeaks(new Float32Array([]),4),[0,0,0,0]);
 assert.deepEqual(waveformPeaks(null,3),[0,0,0]);
 // A single loud sample is not averaged away (Float32 precision).
 const data=new Float32Array(1000);data[777]=0.9;
 assert.ok(Math.abs(waveformPeaks(data,10)[7]-0.9)<1e-6);
 assert.equal(waveformPeaks(data,10).length,10);
});

test('beatToMs matches the playback clock in both directions',()=>{
 const bpm=120,tempo=[];
 const clock=createBeatClock(bpm,tempo);
 for(const beat of [0,1,2,4,8,16,33.5]){
  const ms=beatToMs(bpm,tempo,beat);
  // 120 BPM is 500 ms per beat.
  assert.equal(ms,beat*500);
  assert.ok(Math.abs(clock(ms)-beat)<1e-9,beat);
 }
 // A tempo change mid-chart stays consistent with the span helper.
 const tempo2=[{beat:4,bpm:60}];
 assert.equal(beatToMs(120,tempo2,8),tempoBeatSpanMs(120,tempo2,0,8));
 assert.equal(beatToMs(120,tempo2,-2),-tempoBeatSpanMs(120,tempo2,-2,2));
});

test('waveformBucketAt maps recording time to a bucket',()=>{
 const peaks=[0,0.5,1,0.25];
 assert.equal(waveformBucketAt(peaks,4,0),0);
 assert.equal(waveformBucketAt(peaks,4,1.5),1);
 assert.equal(waveformBucketAt(peaks,4,3.99),3);
 assert.equal(waveformBucketAt(peaks,4,4),-1);
 assert.equal(waveformBucketAt(peaks,4,-0.1),-1);
 assert.equal(waveformBucketAt(peaks,0,0),-1);
});
