import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseProject} from '../web/charts.mjs';
import {playbackTimeMs,resumeLeadInMs,resumeCountInPlan,bpmAtBeat,tempoBeatSpanMs,tempoLeadInMs,leadInMs,LEAD_IN_BEATS,MIN_LEAD_IN_MS,MAX_LEAD_IN_MS,FALLBACK_BPM,skipIntroStart} from '../web/playback-clock.mjs';
import * as clock from '../web/playback-clock.mjs';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
const chartMs=(contextTime,musicStart,offsetMs,inputOffsetMs=0)=>playbackTimeMs(contextTime,musicStart,inputOffsetMs)-offsetMs;

test('a regular start restores the fixed four-second preroll independent of tempo',()=>{
  const now=80.5;
  assert.equal(clock.RELASER_PREROLL_SECONDS,4);
  for(const bpm of [30,60,90,120,180,240])for(const offset of [280,-640,0,.125]){
    const {startAt,prepareMs,audioStartMs,audioOrigin}=skipIntroStart(now,offset,0,true,Infinity,{bpm,tempo:[[2,60]]});
    close(prepareMs,4000);close(startAt-now,4-offset/1000);
    close(audioStartMs,0);close(audioOrigin,startAt);
    close(chartMs(now,audioOrigin,offset),-4000);
    close(chartMs(now+4,audioOrigin,offset),0);
    close(chartMs(now,audioOrigin,offset,32),-4032);
    close(chartMs(now,audioOrigin,offset,-32),-3968);
    close(chartMs(now+4,audioOrigin,offset,32),-32);
  }
  close(skipIntroStart(now,280,0,false).startAt,now+.2);
  close(skipIntroStart(now,60000,0,true).startAt,now+.2);
  close(skipIntroStart(now,140,0,true).startAt,now+4-.14);
  close(skipIntroStart(now,140,0,true,Infinity,{bpm:120,tempo:[[2,60]]}).startAt,now+4-.14);
});

test('resume count-in is four beats at the paused BPM, tempo-aware and bounded',()=>{
  assert.equal(LEAD_IN_BEATS,4);
  assert.equal(MIN_LEAD_IN_MS,1000);
  assert.equal(MAX_LEAD_IN_MS,8000);
  // Current BPM uses the same marker semantics as the WASM tempo clock.
  assert.equal(bpmAtBeat(120,[[-2,60],[2,240]],-1),60);
  assert.equal(bpmAtBeat(120,[[-2,60],[2,240]],0),60);
  assert.equal(bpmAtBeat(120,[[-2,60],[2,240]],1.99),60);
  assert.equal(bpmAtBeat(120,[[-2,60],[2,240]],2),240);
  assert.equal(bpmAtBeat(120,[[2,240]],1.99),120);
  assert.equal(bpmAtBeat('bad',[[1,'bad'],[2,0],null],0),FALLBACK_BPM);
  // Beat span integrates markers inside [beat, beat+beats).
  close(tempoBeatSpanMs(120,[],0,4),2000);
  close(tempoBeatSpanMs(120,[[2,60]],0,4),3000); // 0..2 @120 + 2..4 @60
  close(tempoBeatSpanMs(120,[[-2,60],[1,240]],0,4),1750); // current 60, then 240 from beat 1
  close(tempoBeatSpanMs(120,[[0,240]],0,4),1000);
  close(tempoBeatSpanMs(120,[[4,60]],0,4),2000); // marker exactly at the end is excluded
  close(tempoLeadInMs(120,[[-2,60],[2,240]],4),3000);
  close(tempoLeadInMs(90,[],4),4*60000/90);
  // Resume at arbitrary beats uses that position's BPM and upcoming markers.
  close(resumeLeadInMs(120,[],5),2000);
  close(resumeLeadInMs(120,[[2,60]],3),4000);
  close(resumeLeadInMs(60),4000);
  close(resumeLeadInMs(150),1600);
  assert.equal(resumeLeadInMs(10),MAX_LEAD_IN_MS);
  assert.equal(resumeLeadInMs(30),MAX_LEAD_IN_MS);
  assert.equal(resumeLeadInMs(240),MIN_LEAD_IN_MS);
  assert.equal(resumeLeadInMs(1000),MIN_LEAD_IN_MS);
  assert.equal(leadInMs(120),2000);
  assert.equal(leadInMs(120,[[1,'bad'],[2,0],null]),2000);
  for(const invalid of [0,-120,NaN,Infinity,'',null,undefined]){
    close(resumeLeadInMs(invalid),4*60000/FALLBACK_BPM);
  }
  close(resumeLeadInMs(120,[['-2',60]],0),4000);
  close(resumeLeadInMs(120,[['-2',60]],-3),3500);
});

test('skip intro keeps the fixed four-second preroll and reaches the target on the audio origin',()=>{
  const launch=100;
  const options={bpm:120,tempo:[[16,60]],targetBeat:30};
  const long=skipIntroStart(launch,140,30000,true,Infinity,options);
  assert.equal(long.skipMs,30000);close(long.prepareMs,4000);
  close(long.startAt-launch,.2);close(long.audioStartMs,26340);
  close(long.audioStartMs+(launch+4-long.startAt)*1000,30140);
  close(playbackTimeMs(launch+4,long.audioOrigin,32),30108);
  const short=skipIntroStart(launch,0,1000,true);
  assert.equal(short.audioStartMs,0);close(short.startAt,launch+3);
  close(playbackTimeMs(launch+4,short.audioOrigin,0),1000);
  const authored=skipIntroStart(launch,5000,1000,true);
  close(authored.startAt,launch+.2);close(authored.audioStartMs,2200);
  close(chartMs(launch+4,authored.audioOrigin,5000),1000);
  const edge=skipIntroStart(launch,800,1000,true);
  close(edge.audioStartMs,0);close(edge.startAt,launch+2.2);
  for(const [args,when] of [[[launch,140,0,true],launch+4-.14],[[launch,140,30000,false],launch+.2],
    [[launch,140,30000,true,20000,options],launch+4-.14],[[launch,0,-5,true],launch+4],[[launch,0,NaN,true],launch+4]]){
    const start=skipIntroStart(...args);
    assert.equal(start.skipMs,0);
    close(start.audioStartMs,0);close(start.startAt,when);close(start.audioOrigin,when);
  }
});

test('four cue intervals follow tempo boundaries and scale together only at safety bounds',()=>{
  assert.deepEqual(resumeCountInPlan(120,[[1,60],[3,240]],0),{totalMs:2750,cueMs:[0,500,1500,2500]});
  assert.deepEqual(resumeCountInPlan(10),{totalMs:8000,cueMs:[0,2000,4000,6000]});
});

test('all original charts agree with the WASM tempo span for normal start and resuming', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const {charts}=parseProject(JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8')));
  const wasm=(await WebAssembly.instantiate(readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url)))).instance.exports;
  assert.equal(charts.length,29);
  for(const {offset,bpm,tempo,notes} of charts){
    const launch=416;
    wasm.configure(bpm,offset);
    for(const event of tempo)wasm.tempo(...event);
    for(const n of notes)wasm.note(n.beat,n.lane,n.width);
    wasm.compile();
    // The JS tempo integration agrees with the WASM tempo clock.
    const back4=wasm.beat_time(0)-wasm.beat_time(-4);
    close(tempoLeadInMs(bpm,tempo,4),back4);
    close(wasm.beat_time(0),offset);
    const first=skipIntroStart(launch,offset,0,true,Infinity,{bpm,tempo});
    const music=first.audioOrigin;
    const prepareMs=Math.max(first.prepareMs,200+offset);
    close(chartMs(music,music,offset),-offset);
    close(chartMs(launch,music,offset),-prepareMs);
    close(chartMs(launch+prepareMs/1000,music,offset),0);
    close(wasm.chart_beat(playbackTimeMs(launch+prepareMs/1000,music,0)),0);
    if(notes.length){
      const firstNote=wasm.note_time(0);
      close(music+firstNote/1000,launch+(firstNote+prepareMs-offset)/1000);
    }
    // Resume count-in: four beats starting at beat 0 and at a later beat
    // equals the WASM beat_time difference over that span.
    const resume0=Math.min(MAX_LEAD_IN_MS,Math.max(MIN_LEAD_IN_MS,tempoBeatSpanMs(bpm,tempo,0,4)));
    assert.equal(resumeLeadInMs(bpm,tempo,0,4),resume0);
    close(tempoBeatSpanMs(bpm,tempo,0,4),wasm.beat_time(4)-wasm.beat_time(0));
    close(tempoBeatSpanMs(bpm,tempo,4,4),wasm.beat_time(8)-wasm.beat_time(4));
    close(resumeLeadInMs(bpm,tempo,bpm?0:0),resume0);
    // SKIP INTRO uses the same note-time axis: skipMs chart ms means audio offset+skipMs.
    const skip=10000;
    const targetBeat=wasm.chart_beat(offset+skip);
    const skipped=skipIntroStart(launch,offset,skip,true,Infinity,{bpm,tempo,targetBeat});
    const boundary=launch+skipped.prepareMs/1000;
    close(skipped.skipMs,skip);
    close(playbackTimeMs(boundary,skipped.audioOrigin,0),offset+skip);
    close(skipped.audioStartMs+(boundary-skipped.startAt)*1000,offset+skip);
  }
});
