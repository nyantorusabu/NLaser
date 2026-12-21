import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseProject} from '../web/charts.mjs';
import {musicStartTime,playbackTimeMs,RELASER_PREROLL_SECONDS,resumeLeadInMs,bpmAtBeat,tempoBeatSpanMs,tempoLeadInMs,leadInMs,LEAD_IN_BEATS,MIN_LEAD_IN_MS,MAX_LEAD_IN_MS,FALLBACK_BPM,skipIntroStart} from '../web/playback-clock.mjs';
import * as clock from '../web/playback-clock.mjs';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
const chartMs=(contextTime,musicStart,offsetMs,inputOffsetMs=0)=>playbackTimeMs(contextTime,musicStart,inputOffsetMs)-offsetMs;

test('start uses the original Re:LASER four-second preroll, independent of BPM',()=>{
  const now=80.5;
  assert.equal(RELASER_PREROLL_SECONDS,4);
  assert.equal('PAUSE_REENTRY_SECONDS' in clock,false,'the fixed 0.75 s re-entry is replaced by a four-beat resume count-in');
  for(const offset of [280,-640,0,.125]){
    // The recording is never fast-forwarded: audio zero sits at chart time -offset.
    const music=musicStartTime(now,offset,true);
    close(music-now,4-offset/1000);
    close(playbackTimeMs(music,music,0),0);
    close(chartMs(music,music,offset),-offset);
    // Beat 0 arrives exactly four seconds after launch.
    close(chartMs(now,music,offset),-4000);
    close(chartMs(now+4,music,offset),0);
    // Judgement OFFSET shifts only the judgement/display clock, not the audio epoch.
    close(chartMs(now,music,offset,32),-4032);
    close(chartMs(music,music,offset,-32),-offset+32);
    close(playbackTimeMs(music,music,-32),32);
  }
  // Practice charts keep their direct schedule-ahead start.
  close(musicStartTime(now,280,false),now+.2);
  // A long authored intro already provides at least the preparation time.
  close(musicStartTime(now,60000,true),now+.2);
  close(chartMs(now,musicStartTime(now,60000,true),60000),-60200);
  // BPM/tempo arguments no longer change the start preroll.
  close(musicStartTime(now,140,true,{bpm:240,tempo:[[-2,60]]}),now+4-.14);
  // The AudioContext epoch, note time and SFX cue share one musicStart.
  const offset=140,music=musicStartTime(now,offset,true);
  close(music+offset/1000,now+4);
  close(music+(offset-90)/1000,now+4-0.09);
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

test('skip intro starts directly at the skip point with the original four-second preparation',()=>{
  const launch=100;
  // offset 140, skip 30 s: source starts at launch+0.2 from audio 26.34 s so the skip
  // point (30 s after beat 0 = audio 30.14 s) arrives exactly at launch+4 s.
  const long=skipIntroStart(launch,140,30000,true);
  assert.equal(long.skipMs,30000);
  close(long.startAt-launch,.2);
  close(long.audioStartMs,26340);
  close(long.audioOrigin,launch+.2-26.34);
  // Chart clock during preparation: the skip point arrives four seconds after
  // launch, so chart time at launch is skipMs - 4000; no fast-forward.
  const chartAt=(c,offset,clock)=>playbackTimeMs(c,clock.audioOrigin,0)-offset;
  close(chartAt(launch,140,long),26000);
  close(chartAt(launch+4,140,long),30000);
  close(playbackTimeMs(launch+4,long.audioOrigin,0),30140);
  close(playbackTimeMs(launch,long.audioOrigin,0),26140);
  // The audio position at the schedule time plus elapsed time lands on the target.
  close(long.audioStartMs+(launch+4-long.startAt)*1000,30140);
  // A skip shorter than the 3.8 s that can be played from audio zero starts at
  // audio zero and still reaches the target four seconds after launch.
  const short=skipIntroStart(launch,0,1000,true);
  assert.equal(short.audioStartMs,0);
  close(short.startAt-launch,3);
  close(chartAt(launch,0,short),-3000);
  close(chartAt(launch+4,0,short),1000);
  close(playbackTimeMs(launch+4,short.audioOrigin,0),1000);
  // Authored offset + skip share the target audio ms.
  const authored=skipIntroStart(launch,5000,1000,true);
  close(authored.startAt-launch,.2);
  close(authored.audioStartMs,2200);
  close(chartAt(launch,5000,authored),-3000);
  close(chartAt(launch+4,5000,authored),1000);
  // Boundary: target audio at exactly 3800 ms has no seek and starts at launch+0.2.
  const edge=skipIntroStart(launch,800,3000,true);
  close(edge.audioStartMs,0);
  close(edge.startAt-launch,.2);
  close(chartAt(launch,800,edge),-1000);
  close(chartAt(launch+4,800,edge),3000);
  // Judgement OFFSET shifts only the chart clock, never the audio origin.
  close(playbackTimeMs(launch+4,long.audioOrigin,32),30108);
  // Zero skip, the practice meter and targets beyond the recording use the normal clock.
  for(const [args,expectedWhen] of [[[launch,140,0,true],launch+4-.14],[[launch,140,30000,false],launch+.2],[[launch,140,30000,true,20000],launch+4-.14],[[launch,0,-5,true],launch+4],[[launch,0,NaN,true],launch+4]]){
    const clock=skipIntroStart(...args);
    assert.equal(clock.skipMs,0);
    assert.equal(clock.audioStartMs,0);
    close(clock.startAt,expectedWhen);
    close(clock.audioOrigin,expectedWhen);
  }
  // Skip values are clamped to non-negative finite numbers.
  assert.equal(skipIntroStart(launch,0,1e9,true).skipMs,1e9);
  assert.equal(skipIntroStart(launch,0,'bad',true).skipMs,0);
});

test('all original charts keep the four-second start and a WASM-consistent four-beat resume span', {skip:!process.env.RELASER_REFERENCE},async()=>{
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
    // Start: four-second preroll after launch, recording still starts at audio zero.
    const music=musicStartTime(launch,offset,true);
    const prepareMs=Math.max(4000,200+offset);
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
    const skipped=skipIntroStart(launch,offset,skip,true,Infinity);
    close(skipped.skipMs,skip);
    close(skipped.startAt-launch,.2);
    close(skipped.audioStartMs,offset+skip-3800);
    close(playbackTimeMs(launch,skipped.audioOrigin,0),offset+skip-4000);
    close(playbackTimeMs(launch+4,skipped.audioOrigin,0),offset+skip);
    // The recording is never fast-forwarded: audio position advances 1:1 from audioStartMs.
    close(skipped.audioStartMs+(launch+4-skipped.startAt)*1000,offset+skip);
  }
});
