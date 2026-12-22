import {test} from 'node:test';
import assert from 'node:assert/strict';
import {approvedAudio,loadOriginalAudio,loadScratchAudio} from '../web/original-audio.mjs';
test('retains known performer attribution for the original song only',()=>{
 assert.equal(approvedAudio('local:test','シャイニングスター'),null);
 assert.equal(approvedAudio('original','ボルガダイナマイト'),null);
 assert.match(approvedAudio('original','シャイニングスター').credit,/魔王魂/);
});
test('downloads only the designated asset from the fixed Ne:Server relay and never includes account credentials',async()=>{
 const source=approvedAudio('original','シャイニングスター');
 const res=await loadOriginalAudio(source,async(url,options)=>{
  assert.equal(url,'https://ne-api.nyaitter.jp/api/relay/scratch/projects/388537072/assets/'+source.asset);
  assert.equal(options.method,'GET');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  assert.equal(options.mode,'cors');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.cache,'no-store');
  assert.ok(options.signal instanceof AbortSignal);assert.equal(JSON.stringify(options).includes('token'),false);
  return new Response(new Uint8Array([1,2,3]));
 });
 assert.deepEqual([...new Uint8Array(res)],[1,2,3]);
 await assert.rejects(loadOriginalAudio({...source},async()=>assert.fail('must not fetch')),/Invalid audio track/);
 await assert.rejects(loadOriginalAudio(source,async()=>new Response('',{headers:{'content-length':String(65*1024*1024)}})),/large/);
});

test('published Scratch tracks use relay signed-out fetches and reject invalid IDs or empty responses',async()=>{
 const project=12345,id='d299e29ce831c8417aa4256b1be64657.mp3';
 const signal=new AbortController().signal;
 const bytes=await loadScratchAudio(project,id,async(url,o)=>{
  assert.equal(url,'https://ne-api.nyaitter.jp/api/relay/scratch/projects/'+project+'/assets/'+id);
  assert.equal(o.method,'GET');assert.equal(o.referrerPolicy,'no-referrer');
  assert.equal(o.redirect,'error');assert.equal(o.credentials,'omit');assert.equal(o.mode,'cors');
  assert.equal(o.cache,'no-store');assert.ok(o.signal instanceof AbortSignal);
  assert.equal(JSON.stringify(o).includes('token'),false);
  return new Response(new Uint8Array([1,2,3]));
 },signal);
 assert.equal(bytes.byteLength,3);
 await assert.rejects(loadScratchAudio(project,'https://example.org/song.mp3',()=>assert.fail('must not fetch')),/Invalid/);
 await assert.rejects(loadScratchAudio(0,id,()=>assert.fail('must not fetch')),/ID/);
 await assert.rejects(loadScratchAudio(project,id,()=>new Response(new Uint8Array([]))),/Empty/);
 await assert.rejects(loadScratchAudio(project,id,()=>new Response(null,{status:404})),/unavailable/);
 await assert.rejects(loadScratchAudio(project,id,async()=>new Response('',{headers:{'content-length':String(65*1024*1024)}})),/large/);
 const cancelled=new AbortController();
 const pending=loadScratchAudio(project,id,(_url,o)=>new Promise((_,reject)=>{
  o.signal.addEventListener('abort',()=>reject(o.signal.reason),{once:true});
 }),cancelled.signal);
 cancelled.abort(new DOMException('cancelled by importer','AbortError'));
 await assert.rejects(pending,/cancelled by importer/);
 const timed=loadScratchAudio(project,id,(_url,o)=>new Promise((_,reject)=>{
  o.signal.addEventListener('abort',()=>reject(o.signal.reason),{once:true});
 }),undefined,10);
 await assert.rejects(timed,/timed out/);
});
