import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cataloguePlan,prepareCatalogue,preparePackAudio} from '../web/prepared-assets.mjs';
import {wav} from './scratch-audio-fixture.mjs';

const a='1234567890abcdef1234567890abcdef.wav';
const b='2234567890abcdef1234567890abcdef.wav';
const fetchRecording=()=>new Response(wav,{headers:{'content-type':'audio/wav'}});
const validate=async bytes=>assert.equal(new TextDecoder().decode(bytes.slice(0,4)),'RIFF');
test('the startup job counts all charts and each immutable recording once',async()=>{
 const rows=[{originalId:0,title:'One',audioAsset:a},{originalId:1,title:'One',audioAsset:a},
  {originalId:2,title:'Two',audioAsset:b}];
 const plan=cataloguePlan(rows,()=>null),requests=[],completed=[];
 assert.equal(plan.total,5);
 const prepared=await prepareCatalogue(plan,{
  readCharts:async entries=>entries,validate,step:name=>completed.push(name),
  fetcher:url=>{requests.push(url);return fetchRecording();},
 });
 assert.equal(requests.length,2);assert.equal(new Set(completed).size,5);
 assert.equal(prepared.audio.size,2);assert.equal(prepared.charts.size,3);
});
test('chart-only local content and a broken declared soundtrack are different outcomes',async()=>{
 const chart={title:'Fixture',songRow:0},progress=[];
 const job={progress:(done,total)=>progress.push([done,total])};
 const empty=await preparePackAudio({charts:[chart]},{job,validate,fetcher:()=>assert.fail('No sound was declared')});
 assert.equal(empty.recordings.size,0);assert.deepEqual(progress,[[1,2]]);
 await assert.rejects(preparePackAudio({charts:[chart],invalidAudio:[0]},{job,validate,fetcher:()=>assert.fail()}),/音源情報が無効/);
 await assert.rejects(preparePackAudio({charts:[chart],embeddedAudio:{0:a}},{job,validate,fetcher:()=>assert.fail()}),/音源を取り込めません/);
});
test('an associated recording is validated before it can be returned for atomic storage',async()=>{
 const data={charts:[{songRow:0,title:'Fixture'},{songRow:0,title:'Fixture'}],embeddedAudio:{0:a}};
 const progress=[],job={progress:(done,total)=>progress.push([done,total])};
 const fetched=await preparePackAudio(data,{remoteProject:388537072,job,validate,fetcher:fetchRecording});
 assert.equal(fetched.recordings.get(a).size,wav.length);assert.equal(fetched.total,3);
 assert.deepEqual(progress,[[1,3],[2,3]]);
 await assert.rejects(preparePackAudio(data,{remoteProject:388537072,validate:()=>{throw Error('corrupt')},fetcher:fetchRecording}),/音源を取り込めません/);
});
test('cancelling an import releases a decoder that never completes',async()=>{
 const previous=globalThis.OfflineAudioContext,ctrl=new AbortController();
 let reached;
 const begun=new Promise(resolve=>{reached=resolve;});
 globalThis.OfflineAudioContext=class{
  decodeAudioData(){reached();return new Promise(()=>{});}
 };
 try{
  const job={signal:ctrl.signal,progress(){}};
  const pending=preparePackAudio({charts:[{songRow:0,title:'Fixture'}],embeddedAudio:{0:a}},
   {remoteProject:388537072,job,fetcher:fetchRecording});
  const rejected=assert.rejects(pending,/stale import/);
  await begun;
  ctrl.abort(new DOMException('stale import','AbortError'));
  await rejected;
 }finally{
  if(previous===undefined)delete globalThis.OfflineAudioContext;
  else globalThis.OfflineAudioContext=previous;
 }
});
