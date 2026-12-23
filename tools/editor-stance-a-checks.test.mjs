import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkChart,audioEndBeat} from '../web/editor-checks.mjs';

const chart=(notes,extra={})=>({title:'T',difficulty:'EASY',bpm:120,offset:0,tempo:[],notes,...extra});
const note=(beat,lane=1,height=0)=>({id:beat*10+lane,beat,lane,width:1,height,links:[]});

test('checker: a clean chart has no findings',()=>{
 assert.deepEqual(checkChart(chart([note(0),note(1,2),note(2,3)]),{},4),[]);
 // No recording: beyond-audio is skipped, never a false positive.
 assert.deepEqual(checkChart(chart([note(9999,4)]),{},4),[]);
});

test('checker: unsnapped notes are flagged against the current divisor',()=>{
 const findings=checkChart(chart([note(0),note(0.3),note(1.5,2)]),{},4);
 assert.equal(findings.length,1);
 assert.equal(findings[0].kind,'unsnapped');
 assert.equal(findings[0].beat,0.3);
 // The same chart is clean at 1/10 (0.3 is on the 1/10 grid).
 assert.deepEqual(checkChart(chart([note(0.3)]),{},10),[]);
 // 1/3 is on the 1/3 grid but not on 1/4 (a finer divide contains the
 // coarser one, never the other way round).
 assert.equal(checkChart(chart([note(1/3,2)]),{},3).length,0);
 assert.equal(checkChart(chart([note(1/3,2)]),{},4).length,1);
});

test('checker: duplicate notes on the same lane and beat are flagged once',()=>{
 const findings=checkChart(chart([note(1,2),{...note(1,2),id:99},note(1,3)]),{},4);
 assert.equal(findings.length,1);
 assert.equal(findings[0].kind,'duplicate');
 assert.equal(findings[0].lane,2);
 // Same beat on a different lane is fine.
 assert.deepEqual(checkChart(chart([note(1,2),note(1,3)]),{},4),[]);
});

test('checker: negative-length holds are flagged, taps and linked taps are not',()=>{
 const bad=checkChart(chart([note(1,1,-5)]),{},4);
 assert.equal(bad.length,1);assert.equal(bad[0].kind,'zero-hold');
 assert.deepEqual(checkChart(chart([note(1,1,0)]),{},4),[]);
 assert.deepEqual(checkChart(chart([note(1,1,20)]),{},4),[]);
 const linked={...note(1,1,0),links:[3]};
 assert.deepEqual(checkChart(chart([linked,note(2,1,0)]),{},4),[]);
});

test('checker: notes beyond the recording end are flagged',()=>{
 // 120 BPM, no offset: 60 s is 120 beats.
 assert.ok(Math.abs(audioEndBeat(chart([]),60)-120)<0.01);
 assert.equal(audioEndBeat(chart([]),null),null);
 assert.equal(audioEndBeat(chart([]),0),null);
 const findings=checkChart(chart([note(119),note(120),note(121,2)]),{durationSec:60},4);
 assert.equal(findings.length,1);
 assert.equal(findings[0].kind,'beyond-audio');
 assert.equal(findings[0].beat,121);
 // Offset shifts the end: 1000 ms offset at 120 BPM is 2 beats.
 assert.ok(Math.abs(audioEndBeat(chart([],{offset:1000}),60)-118)<0.01);
 // Findings come out sorted by beat.
 const sorted=checkChart(chart([note(121,2),note(0.3)]),{durationSec:60},4);
 assert.deepEqual(sorted.map(f=>f.kind),['unsnapped','beyond-audio']);
});

test('checker: a non-chart returns no findings',()=>{
 assert.deepEqual(checkChart(null,{},4),[]);
 assert.deepEqual(checkChart({notes:'no'}, {},4),[]);
});
