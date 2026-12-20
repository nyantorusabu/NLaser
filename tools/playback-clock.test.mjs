import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseProject} from '../web/charts.mjs';
import {musicStartTime,playbackTimeMs,leadInMs,tempoLeadInMs,LEAD_IN_BEATS,MIN_LEAD_IN_MS,MAX_LEAD_IN_MS,FALLBACK_BPM,PAUSE_REENTRY_SECONDS} from '../web/playback-clock.mjs';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);
const chartMs=(contextTime,musicStart,offsetMs,inputOffsetMs=0)=>playbackTimeMs(contextTime,musicStart,inputOffsetMs)-offsetMs;

test('imported charts play from the recording start with a four-beat lead-in',()=>{
  const now=80.5;
  for(const offset of [280,-640,0,.125]){
    const lead=leadInMs(120);
    close(lead,2000);
    const music=musicStartTime(now,offset,true,{bpm:120});
    // The recording is never fast-forwarded: audio zero sits at chart time -offset.
    close(playbackTimeMs(music,music,0),0);
    close(chartMs(music,music,offset),-offset);
    // Beat 0 arrives exactly four beats after launch (for these normal offsets).
    close(chartMs(now,music,offset),-lead);
    close(chartMs(now+lead/1000,music,offset),0);
    // Judgement OFFSET shifts only the judgement/display clock, not the audio epoch.
    close(chartMs(now,music,offset,32),-lead-32);
    close(chartMs(music,music,offset,-32),-offset+32);
    close(playbackTimeMs(music,music,-32),32);
  }
  // Practice charts keep their direct schedule-ahead start.
  close(musicStartTime(now,280,false,{bpm:120}),now+.2);
  // A long authored intro already provides at least the preparation time.
  close(musicStartTime(now,60000,true,{bpm:120}),now+.2);
  close(chartMs(now,musicStartTime(now,60000,true,{bpm:120}),60000),-60200);
  // The AudioContext epoch, note time and SFX cue share one musicStart.
  const lead=leadInMs(120),offset=140,music=musicStartTime(now,offset,true,{bpm:120});
  close(music+offset/1000,now+lead/1000);
  close(music+(offset-90)/1000,now+lead/1000-0.09);
  assert.equal(LEAD_IN_BEATS,4);
  assert.ok(PAUSE_REENTRY_SECONDS>0&&PAUSE_REENTRY_SECONDS<=1);
});

test('tempo markers before beat zero and extreme BPMs are integrated and bounded',()=>{
  // -4..-2 at 120 BPM (500 ms/beat) + -2..0 at 60 BPM (1000 ms/beat).
  close(tempoLeadInMs(120,[[-2,60],[2,240]],4),3000);
  close(tempoLeadInMs(120,[[2,240]],4),2000); // future changes do not alter the lead-in
  close(tempoLeadInMs(120,[[0,240]],4),2000);
  close(tempoLeadInMs(90,[],4),4*60000/90);
  assert.equal(leadInMs(10),MAX_LEAD_IN_MS);
  assert.equal(leadInMs(30),MAX_LEAD_IN_MS);
  assert.equal(leadInMs(240),MIN_LEAD_IN_MS);
  assert.equal(leadInMs(1000),MIN_LEAD_IN_MS);
  assert.equal(leadInMs(60),4000);
  assert.equal(leadInMs(150),1600);
  for(const invalid of [0,-120,NaN,Infinity,'',null,undefined]) {
    close(leadInMs(invalid),4*60000/FALLBACK_BPM);
  }
  close(leadInMs(120,[[1,'bad'],[2,0],null]),2000);
  close(leadInMs(120,[['-2',60]]),3000);
});

test('all original charts preserve the authored audio start and a WASM-consistent lead-in', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const {charts}=parseProject(JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8')));
  const wasm=(await WebAssembly.instantiate(readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url)))).instance.exports;
  assert.equal(charts.length,29);
  for(const {offset,bpm,tempo,notes} of charts){
    const launch=416;
    const raw=tempoLeadInMs(bpm,tempo);
    wasm.configure(bpm,offset);
    for(const event of tempo)wasm.tempo(...event);
    for(const n of notes)wasm.note(n.beat,n.lane,n.width);
    wasm.compile();
    // The JS tempo integration agrees with the WASM tempo clock's beat_time.
    close(wasm.beat_time(0)-wasm.beat_time(-4),raw);
    close(wasm.beat_time(0),offset);
    const lead=Math.min(MAX_LEAD_IN_MS,Math.max(MIN_LEAD_IN_MS,raw));
    assert.equal(leadInMs(bpm,tempo),lead);
    const music=musicStartTime(launch,offset,true,{bpm,tempo});
    const prepareMs=Math.max(lead,200+offset);
    // Audio zero is still aligned to chart time -offset; beat 0 lands after prep.
    close(chartMs(music,music,offset),-offset);
    close(chartMs(launch,music,offset),-prepareMs);
    close(chartMs(launch+prepareMs/1000,music,offset),0);
    close(wasm.chart_beat(playbackTimeMs(launch+prepareMs/1000,music,0)),0);
    // SFX cues follow the same origin: note time maps to the same context time.
    if(notes.length){
      const firstNote=wasm.note_time(0);
      close(music+firstNote/1000,launch+(firstNote+prepareMs-offset)/1000);
    }
  }
});
