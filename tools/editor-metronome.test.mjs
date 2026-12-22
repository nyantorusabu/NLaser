import {test} from 'node:test';
import assert from 'node:assert/strict';
import {metronomePlan} from '../web/editor-metronome.mjs';

test('metronome plan clicks every beat from the start beat',()=>{
 const plan=metronomePlan(120,[],0,2);
 assert.deepEqual(plan.map(p=>p.beat),[0,1,2,3]);
 assert.deepEqual(plan.map(p=>p.offsetSec),[0,0.5,1,1.5]);
 // Accent is every fourth beat (4/4 assumption, a design choice).
 assert.deepEqual(plan.map(p=>p.accent),[true,false,false,false]);
});

test('metronome plan starts at the preview beat and stops at the recording end',()=>{
 // Starting mid-beat (2.5), the first click is the next beat boundary
 // (beat 3), 0.25 s after the preview starts.
 const plan=metronomePlan(120,[],2.5,1);
 assert.deepEqual(plan.map(p=>p.beat),[3,4]);
 assert.deepEqual(plan.map(p=>p.offsetSec),[0.25,0.75]);
 assert.equal(metronomePlan(120,[],0,0).length,0);
 assert.equal(metronomePlan(120,[],0,-1).length,0);
 // A tempo change moves the later clicks with the beat clock.
 // Tempo is [[beat, bpm], ...]: 120 BPM to beat 2, then 60 BPM.
 const changed=metronomePlan(120,[[2,60]],0,2.5);
 assert.deepEqual(changed.map(p=>p.offsetSec),[0,0.5,1,2]);
});
