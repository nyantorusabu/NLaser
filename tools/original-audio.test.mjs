import {test} from 'node:test';
import assert from 'node:assert/strict';
import {approvedAudio,loadOriginalAudio,loadScratchAudio} from '../web/original-audio.mjs';
test('retains known performer attribution for the original song only',()=>{
 assert.equal(approvedAudio('local:test','シャイニングスター'),null);
 assert.equal(approvedAudio('original','ボルガダイナマイト'),null);
 assert.match(approvedAudio('original','シャイニングスター').credit,/魔王魂/);
});
test('downloads only the designated asset and never includes account credentials',async()=>{
 const source=approvedAudio('original','シャイニングスター');
 const res=await loadOriginalAudio(source,async(url,options)=>{
  assert.equal(url,'https://assets.scratch.mit.edu/internalapi/asset/'+source.asset+'/get');
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  return new Response(new Uint8Array([1,2,3]));
 });
 assert.deepEqual([...new Uint8Array(res)],[1,2,3]);
 await assert.rejects(loadOriginalAudio({...source},async()=>assert.fail('must not fetch')));
 await assert.rejects(loadOriginalAudio(source,async()=>new Response('',{headers:{'content-length':String(65*1024*1024)}})),/large/);
});

test('published Scratch tracks use fixed-origin signed-out fetches and reject invalid IDs or empty responses',async()=>{
 const id='d299e29ce831c8417aa4256b1be64657.mp3';
 const signal=new AbortController().signal;
 const bytes=await loadScratchAudio(id,async(url,o)=>{
  assert.equal(url,'https://assets.scratch.mit.edu/internalapi/asset/'+id+'/get');
  assert.equal(o.referrerPolicy,'no-referrer');
  assert.equal(o.redirect,'error');
  assert.equal(o.credentials,'omit');
  assert.equal(o.cache,'no-store');
  assert.ok(o.signal instanceof AbortSignal);
  return new Response(new Uint8Array([1,2,3]));
 },signal);
 assert.equal(bytes.byteLength,3);
 await assert.rejects(loadScratchAudio('https://example.org/song.mp3',()=>assert.fail('must not fetch')),/Invalid/);
 await assert.rejects(loadScratchAudio(id,()=>new Response(new Uint8Array([]))),/Empty/);
 await assert.rejects(loadScratchAudio(id,()=>new Response(null,{status:404})),/unavailable/);
 const cancelled=new AbortController();
 const pending=loadScratchAudio(id,(_url,o)=>new Promise((_,reject)=>{
  o.signal.addEventListener('abort',()=>reject(o.signal.reason),{once:true});
 }),cancelled.signal);
 cancelled.abort(new DOMException('cancelled by importer','AbortError'));
 await assert.rejects(pending,/cancelled by importer/);
});
