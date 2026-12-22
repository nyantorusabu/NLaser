import {ORIGINAL_SCRATCH_PROJECT,SCRATCH_RELAY_READ,scratchAssetURL} from './scratch-relay.mjs';

export const TITLE_RECORDING='55f806f84774057868313f0b7f7ee00f.mp3';
// Remote in-game playback, not a media re-distribution. Only entries whose
// recording provenance and game-use terms are verified are listed here.
export const ORIGINAL_AUDIO=Object.freeze({
 'シャイニングスター':Object.freeze({
  asset:'67995dbfb69181574ff3219b5dbc8d29.mp3',
  credit:'シャイニングスター / 魔王魂',
  attribution:'https://maou.audio/14_shining_star/',
 }),
});
export function approvedAudio(packId,title){
 return packId==='original'&&Object.hasOwn(ORIGINAL_AUDIO,title)?ORIGINAL_AUDIO[title]:null;
}
export function isScratchSoundAsset(asset){
 return typeof asset==='string'&&asset.length===36&&/^[0-9a-f]{32}\.(mp3|wav)$/.test(asset);
}
// Resolve only published Scratch asset IDs, not URLs supplied by a pack.
export async function loadScratchAudio(project,asset,fetcher=fetch,signal,timeout=18000){
 if(!isScratchSoundAsset(asset))throw Error('Invalid audio asset');
 const url=scratchAssetURL(project,asset);
 const controller=new AbortController();
 const abort=()=>controller.abort(signal.reason);
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>controller.abort(new DOMException('Audio download timed out','TimeoutError')),timeout);
 try{
 // The app reuses only decoder-verified IndexedDB bytes; a retry must not reuse a prior failure.
 const r=await fetcher(url,{...SCRATCH_RELAY_READ,signal:controller.signal});
 if(!r.ok||!r.body)throw Error('Audio unavailable');
 const limit=64*1024*1024;
 const declared=Number(r.headers.get('content-length'));
 if(declared>limit)throw Error('Audio too large');
 const reader=r.body.getReader(),chunks=[];
 let length=0;
 for(;;){
  const {value,done}=await reader.read();if(done)break;
  length+=value.byteLength;
  if(length>limit){await reader.cancel();throw Error('Audio too large');}
  chunks.push(value);
 }
 const buffer=new Uint8Array(length);let offset=0;
 for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.byteLength;}
 if(!length)throw Error('Empty audio');
 return buffer.buffer;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}

export async function loadOriginalAudio(track,fetcher=fetch){
 if(!Object.values(ORIGINAL_AUDIO).includes(track))throw Error('Invalid audio track');
 return loadScratchAudio(ORIGINAL_SCRATCH_PROJECT,track.asset,fetcher);
}
