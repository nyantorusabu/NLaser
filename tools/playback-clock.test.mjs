import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseProject} from '../web/charts.mjs';
import {musicStartTime,playbackTimeMs} from '../web/playback-clock.mjs';

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,`${actual} != ${expected}`);

test('audio origin and judge offset are independent on imported charts',()=>{
  const now=80.5;
  for(const offset of [280,-640,0,.125]){
    const music=musicStartTime(now,offset,true);
    close(playbackTimeMs(now,music,0)-offset,-4000);
    close(playbackTimeMs(music,music,0)-offset,-offset);
    close(playbackTimeMs(now+4,music,0)-offset,0);
    close(playbackTimeMs(now+4,music,32)-offset,-32);
    close(playbackTimeMs(music,music,-32),32);
  }
  close(musicStartTime(now,280,false),now+.2);
  close(musicStartTime(now,60000,true),now+.2);
});

test('all original charts preserve the four-second beat origin and authored audio start', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const {charts}=parseProject(JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8')));
  const wasm=(await WebAssembly.instantiate(readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url)))).instance.exports;
  assert.equal(charts.length,29);
  for(const {offset,bpm,tempo} of charts){
    const launch=416, music=musicStartTime(launch,offset,true);
    wasm.configure(bpm,offset);
    for(const event of tempo)wasm.tempo(...event);
    wasm.compile();
    close(playbackTimeMs(launch,music,0)-offset,-4000);
    close(playbackTimeMs(launch+4,music,0),offset);
    close(wasm.chart_beat(playbackTimeMs(launch+4,music,0)),0);
    close(playbackTimeMs(music,music,0),0);
  }
});
