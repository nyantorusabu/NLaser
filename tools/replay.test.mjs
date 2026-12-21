import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {createJustPercentTracker} from '../web/just-percent.mjs';
import {createReplayPlayer,createReplayRecorder,loadReplayJudger,replayChartDigest,replayJudgementSummary,replayReachedResult,replayResultsMatch,validateReplay} from '../web/replay.mjs';
import {normalizeReplayRetention,readReplayRetention,writeReplayRetention} from '../web/replay-library.mjs';
const notes=[[1,1],[2,1],[2,2],[3,3],[4,3],[6,4]].map(([beat,lane],i)=>({beat,lane,width:1,height:0,links:i===3?[4]:[]}));
const chart={bpm:120,offset:120,tempo:[[5,150]],speed:[[3,-2],[5,1]],notes,edges:[[3,4]]};
const options={inputOffsetMs:25,skipMs:1000,skipBeforeMs:1120,sfxOffsetMs:-10};
const sample=[[-2905,0,0],[1120,1,3],[1136,0,0],[1620,4,4],[2000,4,0],[2110,4,0],
 [2110,0,0],[2135,0,0],[2134.999994,0,0],[3020,8,8],[3590,0,0]];
async function newEngine(){
 const bytes=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
 const {instance}=await WebAssembly.instantiate(bytes);
 loadReplayJudger(instance.exports,chart,options.skipBeforeMs);
 return instance.exports;
}
function judge(w,tracker,...args){
 w.judge_frame(...args);
 for(let i=0;i<w.judgment_count();i++)tracker.add(w.judgment_kind(i),w.judgment_error_ms(i));
}

test('snapshot contains the real frame boundary, held releases, equal/backwards time and exact summary',async()=>{
 const digest=await replayChartDigest(chart,webcrypto.subtle);
 const w=await newEngine(),observed=createJustPercentTracker(),rec=createReplayRecorder({chartDigest:digest,options});
 for(const [i,row] of sample.entries()){
  if(i===7){rec.pause(2120);rec.pause(2125);}
  rec.frame(...row);judge(w,observed,...row);
 }
 const result=replayJudgementSummary(w,observed.percent());
 assert.deepEqual(result.counts,[5,0,0]);assert.ok(replayReachedResult(w,3590,3020));
 const data=JSON.parse(JSON.stringify(rec.finish(result)));
 assert.equal(rec.finish(result),null);
 assert.deepEqual(data.frames,sample);
 assert.deepEqual(data.pauses,[[7,2125]]);
 assert.ok(validateReplay(data));
 const copy=await newEngine(),recomputed=createJustPercentTracker(),consumed=[];
 const playback=createReplayPlayer(data);
 for(const target of [-3000,0,1500,4000])playback.advance(target,(...row)=>{consumed.push(row);judge(copy,recomputed,...row);});
 assert.deepEqual(consumed,sample);assert.equal(playback.done,true);
 assert.ok(replayResultsMatch(result,replayJudgementSummary(copy,recomputed.percent())));
 for(const mut of [
  a=>a.version++,a=>a.frames[0][2]=16,a=>a.frames[0][0]=NaN,
  a=>a.options.skipBeforeMs=null,a=>a.pauses.push([7,1]),a=>a.result.score=1e30,
 ]){const broken=structuredClone(data);mut(broken);assert.equal(validateReplay(broken),false);}
});

test('visual, authored note and timing revisions do not alias; history default is five and zero is valid',async()=>{
 const original=await replayChartDigest(chart,webcrypto.subtle);
 const visual=await replayChartDigest({...chart,colors:[['0','0','null','null','clear']]},webcrypto.subtle);
 const timing=await replayChartDigest({...chart,offset:chart.offset+1},webcrypto.subtle);
 const altered=await replayChartDigest({...chart,notes:chart.notes.map((n,i)=>i===3?{...n,lane:n.lane+1}:n)},webcrypto.subtle);
 assert.equal(new Set([original,visual,timing,altered]).size,4);
 const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
 assert.equal(readReplayRetention(storage),5);assert.equal(writeReplayRetention(0,storage),0);assert.equal(readReplayRetention(storage),0);
 assert.equal(writeReplayRetention(120,storage),120);assert.equal(readReplayRetention(storage),120);
 assert.equal(normalizeReplayRetention(''),5);assert.equal(normalizeReplayRetention(-2),5);
});
