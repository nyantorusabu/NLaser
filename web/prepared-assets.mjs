import {audioDownloadKey,readDownloaded,rememberDownloaded} from './download-cache.mjs';
import {isScratchSoundAsset,loadScratchAudio,TITLE_RECORDING} from './original-audio.mjs';
import {ORIGINAL_SCRATCH_PROJECT,SCRATCH_RELAY_READ,scratchAssetURL,scratchID} from './scratch-relay.mjs';
import {readScratchAudio} from './charts.mjs';
import {glyphSource,pngGlyphDimensions} from './glyph-stage.mjs';

import {SONG_AUDIO_PROOF_LIMITS} from './song-audio-grouping.mjs';

export const titleRecording=TITLE_RECORDING;
function recordingProofCandidates(){
 const found=new Map();let size=0;
 return {found,add(key,file){
  if(!file?.size||file.size>SONG_AUDIO_PROOF_LIMITS.bytesPerRecording||
   found.size>=SONG_AUDIO_PROOF_LIMITS.newRecordingsPerPass||
   size+file.size>SONG_AUDIO_PROOF_LIMITS.bytesPerPass)return;
  size+=file.size;found.set(key,file);
 }};
}
const catalogueBudget=96*1024*1024,packBudget=128*1024*1024;
const checkpoint=signal=>{if(signal?.aborted)throw signal.reason??new DOMException('Cancelled','AbortError');};
const asBlob=(bytes,id)=>new Blob([bytes],{type:id.endsWith('.wav')?'audio/wav':'audio/mpeg'});

async function probe(bytes,signal){
 checkpoint(signal);
 const Offline=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext;
 if(!Offline)throw Error('このブラウザは音源を確認できません。');
 let timer,abort;
 const limit=new Promise((_,reject)=>{
  timer=setTimeout(()=>reject(Error('音源を確認できませんでした。')),12000);
  abort=()=>reject(signal.reason??new DOMException('Cancelled','AbortError'));
  signal?.addEventListener('abort',abort,{once:true});
 });
 try{
  const decode=new Offline(1,1,44100).decodeAudioData(bytes.slice(0));
  const sound=await Promise.race([decode,limit]);
  if(!(sound.duration>0))throw Error('音源が空です。');
  return sound.duration;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}

async function batch(items,work,controller){
 let cursor=0,failure=null;
 const worker=async()=>{
  while(!failure&&cursor<items.length){
   const item=items[cursor++];
   try{checkpoint(controller.signal);await work(item,controller.signal);}
   catch(error){if(!failure){failure=error;controller.abort(error);}return;}
  }
 };
 await Promise.all(Array.from({length:Math.min(2,items.length)},worker));
 if(failure)throw failure;
}

export function cataloguePlan(entries,approved){
 const recordings=new Map();
 for(const entry of entries){
  const asset=entry.audioAsset??approved('original',entry.title)?.asset;
  if(!isScratchSoundAsset(asset))throw Error(entry.title+' の音源情報が見つかりません。');
  recordings.set(asset,entry.title);
 }
 return {entries,recordings,total:entries.length+recordings.size};
}

export async function prepareCatalogue(plan,{readCharts,step=()=>{},validate=probe,fetcher=fetch}){
 const chartMap=new Map(),audioMap=new Map(),controller=new AbortController();
 let retained=0;
 const charts=Promise.resolve().then(async()=>{
  const scores=await readCharts(plan.entries,controller.signal);
  checkpoint(controller.signal);
  if(scores.length!==plan.entries.length)throw Error('内蔵Mapデータを読み込めません。');
  for(let i=0;i<scores.length;i++){
   const id=plan.entries[i].originalId;
   chartMap.set(id,scores[i]);step('chart:'+id);
  }
 }).catch(error=>{if(!controller.signal.aborted)controller.abort(error);throw controller.signal.reason;});
 const audio=batch([...plan.recordings],async(item,signal)=>{
  const [asset,title]=item,key=audioDownloadKey(asset);
  try{
   let bytes=await readDownloaded(key,signal,5000);
   if(bytes)try{await validate(bytes,signal);}catch{bytes=null;}
   checkpoint(signal);
   if(!bytes){
    bytes=await loadScratchAudio(ORIGINAL_SCRATCH_PROJECT,asset,fetcher,signal,24000);checkpoint(signal);
    await validate(bytes,signal);checkpoint(signal);
    await rememberDownloaded(key,bytes,signal);
   }
   retained+=bytes.byteLength;
   if(retained>catalogueBudget)throw Error('内蔵音源が大きすぎます。');
   audioMap.set(asset,asBlob(bytes,asset));step('audio:'+asset);
  }catch(error){
   if(signal.aborted)throw error;
   throw Error(title+' の音源を読み込めません。',{cause:error});
  }
 },controller);
 await Promise.all([charts,audio]);
 return {charts:chartMap,audio:audioMap};
}

export async function preparePackAudio(parsed,{archive,remoteProject=null,builtin=new Map(),job,extra=0,validate=probe,fetcher=fetch}={}){
 if(remoteProject!==null&&!scratchID(remoteProject))throw Error('作品IDが無効です。');
 const remote=remoteProject!==null;
 const byId=new Map(),invalid=new Set(parsed.invalidAudio);
 for(const chart of parsed.charts){
  if(invalid.has(chart.songRow))throw Error(chart.title+' の音源情報が無効です。');
  const id=parsed.embeddedAudio?.[chart.songRow];
  if(id===undefined)continue;
  if(!isScratchSoundAsset(id))throw Error(chart.title+' の音源情報が無効です。');
  byId.set(id,chart.title);
 }
 if(byId.size>64)throw Error('1つのPackageで読み込める音源は64件までです。');
 const controller=new AbortController(),parent=job?.signal;
 const cancel=()=>controller.abort(parent.reason);
 parent?.addEventListener('abort',cancel,{once:true});
 const recordings=new Map(),proofs=recordingProofCandidates();
 let bytesTotal=0,done=1;
 const total=byId.size+extra+2;
 job?.progress(done,total);
 try{
  checkpoint(parent);
  await batch([...byId],async([id,title],signal)=>{
   try{
    if(remote&&builtin.has(id)){
     const blob=builtin.get(id);bytesTotal+=blob.size;
     if(bytesTotal>packBudget)throw Error('Packageの音源が大きすぎます。');
     recordings.set(id,blob);proofs.add(id,blob);
    }else{
     const file=archive?await readScratchAudio(archive,id):null;
     const bytes=file?await file.arrayBuffer():remote?await loadScratchAudio(remoteProject,id,fetcher,signal,24000):null;
     if(!bytes)throw Error('録音がありません。');
     checkpoint(signal);await validate(bytes,signal);checkpoint(signal);
     bytesTotal+=bytes.byteLength;
     if(bytesTotal>packBudget)throw Error('Packageの音源が大きすぎます。');
     const recording=file??asBlob(bytes,id);
     proofs.add(id,recording);
     if(remote)recordings.set(id,recording);
    }
    job?.progress(++done,total);
   }catch(error){
    if(signal.aborted)throw error;
    throw Error(title+' の音源を取り込めません。',{cause:error});
   }
  },controller);
  return {recordings,validated:proofs.found,total,done};
 }finally{parent?.removeEventListener('abort',cancel);}
}

const originalOnly=new Map();
const glyphId=/^[0-9a-f]{32}\.png$/,maxGlyphBytes=32*1024,maxGlyphPackBytes=8*1024*1024,maxGlyphFiles=256;
function fontError(message,cause){
 const error=Error(message,{cause});error.name='StudioGlyphError';return error;
}
export function studioGlyphPlan(entries){
 const characters=new Map((Array.isArray(entries)?entries:[]).filter(row=>Array.isArray(row)&&
  typeof row[0]==='string'&&Array.from(row[0]).length===1&&glyphSource(row[0],originalOnly)!=='original'&&
  typeof row[1]==='string'&&glyphId.test(row[1])).map(row=>[row[0],row[1]]));
 const ids=new Set(characters.values());
 if(ids.size>maxGlyphFiles)throw fontError('1つのPackageで取り込めるフォント画像は'+maxGlyphFiles+'件までです。');
 return [...ids];
}
async function validateGlyph(bytes,dimensions,signal){
 checkpoint(signal);
 await new Promise((resolve,reject)=>{
  const image=new Image(),url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
  const stop=error=>{
   clearTimeout(timer);signal?.removeEventListener('abort',abort);
   image.onload=image.onerror=null;URL.revokeObjectURL(url);
   if(error)reject(error);else resolve();
  };
  const abort=()=>stop(signal.reason??new DOMException('Cancelled','AbortError'));
  const timer=setTimeout(()=>stop(Error('Font image decode timed out')),6000);
  signal?.addEventListener('abort',abort,{once:true});
  image.onload=()=>stop(image.naturalWidth===dimensions.w&&image.naturalHeight===dimensions.h?null:Error('Font image dimensions changed'));
  image.onerror=()=>stop(Error('Font image is unreadable'));
  image.src=url;
 });
}
async function fetchGlyph(project,id,fetcher,signal){
 if(!glyphId.test(id))throw Error('Invalid font image ID');
 checkpoint(signal);
 const controller=new AbortController();
 const abort=()=>controller.abort(signal.reason);
 const timer=setTimeout(()=>controller.abort(new DOMException('Font image timed out','TimeoutError')),8000);
 signal.addEventListener('abort',abort,{once:true});
 try{
  const response=await fetcher(scratchAssetURL(project,id),{...SCRATCH_RELAY_READ,signal:controller.signal});
  if(!response.ok||!response.body)throw Object.assign(Error('Font image unavailable'),{status:response.status});
  if(Number(response.headers.get('content-length'))>maxGlyphBytes)throw Error('Font image exceeds limit');
  const reader=response.body.getReader(),chunks=[];
  let length=0;
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   length+=value.byteLength;
   if(length>maxGlyphBytes){await reader.cancel();throw Error('Font image exceeds limit');}
   chunks.push(value);
  }
  const bytes=new Uint8Array(length);let at=0;
  for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  return bytes;
 }finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
}
export async function prepareStudioGlyphs(ids,{projectId,job,done=1,total=ids.length+2,fetcher=fetch,validate=validateGlyph}={}){
 if(ids.length&&!scratchID(projectId))throw fontError('フォントの公開作品IDが無効です。');
 const files=new Map(),missing=new Set(),controller=new AbortController(),parent=job?.signal;
 const deadline=AbortSignal.timeout(18_000);
 const cancel=()=>controller.abort(parent.reason);
 parent?.addEventListener('abort',cancel,{once:true});
 let size=0;
 try{
  checkpoint(parent);
  await batch(ids,async(id,signal)=>{
   const request=AbortSignal.any([signal,deadline]);
   try{
    let bytes;
    for(let attempt=0;attempt<2;attempt++){
     try{bytes=await fetchGlyph(projectId,id,fetcher,request);break;}
     catch(error){
      if(request.aborted||attempt!==0||error.status&&![500,502,503,504].includes(error.status))throw error;
     }
    }
    checkpoint(request);
    const dimensions=pngGlyphDimensions(bytes);
    if(!dimensions)throw Error('Font image is not a small PNG');
    await validate(bytes,dimensions,request);checkpoint(request);
    if(size+bytes.byteLength>maxGlyphPackBytes)throw Error('Pack font data exceeds limit');
    size+=bytes.byteLength;
    files.set(id,bytes.buffer);
   }catch(error){
    if(signal.aborted)throw error;
    // Glyphs are optional decoration; one failed immutable bitmap must not
    // invalidate a playable chart. Persist only verified bytes, report fallback,
    // and never try again while drawing or playing.
    missing.add(id);
   }finally{job?.progress(++done,total);}
  },controller);
  return {files,missing};
 }finally{parent?.removeEventListener('abort',cancel);}
}

// The local Package keeps its original bytes. Validate every distinct associated recording
// before the Package and all its Maps are visible or written to one storage transaction.
export async function preparePackageAudio(parsed,archive,{job,validate=probe}={}){
 const {readPackagedAudio}=await import('./package-formats.mjs');
 const refs=new Map(),proofs=recordingProofCandidates();
 for(const chart of parsed.charts){
  const ref=parsed.maps[chart.songRow]?.media;
  if(ref)refs.set(packagedRecordingKey(ref),{ref,title:chart.title});
 }
 const controller=new AbortController(),parent=job?.signal,cancel=()=>controller.abort(parent.reason);
 parent?.addEventListener('abort',cancel,{once:true});
 let done=1;
 const total=refs.size+2;
 job?.progress(done,total);
 try{
  checkpoint(parent);
  await batch([...refs.values()],async({ref,title},signal)=>{
   try{
    const recording=await readPackagedAudio(archive,ref,signal);
    if(!recording?.size)throw Error('録音がありません。');
    checkpoint(signal);const duration=await validate(await recording.arrayBuffer(),signal);checkpoint(signal);
    if(ref.kind==='ndnt'&&(!Number.isFinite(duration)||Math.abs(duration*1000-ref.durationMs)>48||duration*1000+1<ref.lastEventMs))
     throw Error('収録されたAACと譜面の時間が一致しません。');
    proofs.add(packagedRecordingKey(ref),recording);
    job?.progress(++done,total);
   }catch(error){
    if(signal.aborted)throw error;
    throw Error(title+' の音源を取り込めません。',{cause:error});
   }
  },controller);
  return {recordings:new Map(),validated:proofs.found,total,done};
 }finally{parent?.removeEventListener('abort',cancel);}
}

export const packagedRecordingKey=ref=>JSON.stringify([ref.kind,ref.entry,ref.member]);

// The same local decoder for ordinary imports and transferred recordings.
export {probe as validateRecordingBytes};
