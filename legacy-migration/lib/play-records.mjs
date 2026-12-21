const prefix='rustlaser-play-record-v1:';
const ranks=new Set(['F','C','B','A','S','SS','EX','AJ']);
const sampleRevisions=new WeakMap();

// Cache identification only, not a security boundary. Notes, timing and links
// determine judgement. Menu title/art and unrelated chart edits do not.
export function playRecordRevision(chart){
 if(!Array.isArray(chart?.notes))return null;
 if(sampleRevisions.has(chart))return sampleRevisions.get(chart);
 const input=JSON.stringify([chart.bpm,chart.offset,chart.tempo,chart.speed,
   chart.notes.map(n=>[n.beat,n.lane,n.width,Boolean(n.links?.length)]),chart.edges]);
 let a=2166136261,b=33554467;
 for(let i=0;i<input.length;i++){
  const c=input.charCodeAt(i);
  a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519);
 }
 const revision=[input.length,a>>>0,b>>>0].map(x=>x.toString(36)).join('.');
 sampleRevisions.set(chart,revision);
 return revision;
}
// Deterministic note-layout fingerprint (FNV-1a x2, 16 hex chars). It covers
// only playable note geometry and links (beat/lane/width/height/link targets),
// never BPM, offset, speed, camera, colour or guide events, or metadata.
// Order of rows and note ids do not matter: links are mapped to note positions.
export function noteLayoutHash(chart){
 if(!Array.isArray(chart?.notes))return null;
 const round=v=>Math.round(Number(v)*1e6)/1e6;
 const positionKey=n=>`${round(n.beat)}|${round(n.lane)}|${round(n.width??1)}|${round(n.height??0)}`;
 const idToPosition=new Map();
 for(const note of chart.notes)if(Number.isFinite(Number(note?.id)))idToPosition.set(Number(note.id),positionKey(note));
 const layout=chart.notes.map(note=>({
  beat:round(note.beat),lane:round(note.lane),width:round(note.width??1),height:round(note.height??0),
  links:Array.isArray(note.links)?note.links.map(id=>idToPosition.get(Number(id))).filter(Boolean).sort():[],
 })).sort((a,b)=>a.beat-b.beat||a.lane-b.lane||a.width-b.width||a.height-b.height||
  (a.links[0]??'').localeCompare(b.links[0]??'')||a.links.length-b.links.length);
 const input=JSON.stringify(layout);
 let a=2166136261,b=33554467;
 for(let i=0;i<input.length;i++){
  const c=input.charCodeAt(i);
  a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519);
 }
 return (a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
}
export function playRecordKey(packId,song,entry,originalRevision,options={}){
 const chartOrdinal=song?.charts?.indexOf(entry);
 if(typeof packId!=='string'||!packId||!Number.isSafeInteger(chartOrdinal)||chartOrdinal<0)return null;
 const songId=entry.songRow??song.charts[0]?.songRow;
 const chartId=entry.originalId??chartOrdinal;
 if(!Number.isSafeInteger(songId)||songId<0||!Number.isSafeInteger(chartId)||chartId<0)return null;
 // Edited local charts use their note-layout fingerprint so changed note
 // layouts are rated separately from the source chart and each other.
 if(options?.edited){
  const layout=noteLayoutHash(entry);
  if(!layout)return null;
  return prefix+JSON.stringify([packId,songId,chartId,song.title,entry.difficulty,'edited',layout]);
 }
 const revision=entry.recordRevision??playRecordRevision(entry)??originalRevision;
 if(typeof revision!=='string'||!revision)return null;
 return prefix+JSON.stringify([packId,songId,chartId,song.title,entry.difficulty,revision]);
}
function validScore(score,rank){
 return Number.isSafeInteger(score)&&score>=0&&score<=1000000&&ranks.has(rank);
}
function validJust(value){
 return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100;
}
// v1 storage was [best, rank, plays]. The optional fourth element is the best
// Just% (rounded to 0.01) independent of the score; old records stay readable
// and keep their exact three-element shape until a Just% play is recorded.
export function readPlayRecord(key,storage,fallbackKey=null){
 if(!key)return null;
 try{
  const raw=JSON.parse((storage??globalThis.localStorage).getItem(key));
  if(!Array.isArray(raw))return fallbackKey&&fallbackKey!==key?readPlayRecord(fallbackKey,storage):null;
  const [best,rank,plays,just]=raw;
  if(!validScore(best,rank)||!Number.isSafeInteger(plays)||plays<=0)return fallbackKey&&fallbackKey!==key?readPlayRecord(fallbackKey,storage):null;
  const record={best,rank,plays};
  if(validJust(just))record.just=just;
  return record;
 }catch{return null;}
}
export function recordCompletedPlay(key,score,rank,storage,justPercent,fallbackKey=null){
 if(!key||!validScore(score,rank))return null;
 try{
  const store=storage??globalThis.localStorage;
  // Existing records written before the edited-layout key stay readable.
  const old=readPlayRecord(key,store)??(fallbackKey&&fallbackKey!==key?readPlayRecord(fallbackKey,store):null);
  const improved=!old||score>old.best;
  const record={best:improved?score:old.best,rank:improved?rank:old.rank,
    plays:Math.min(Number.MAX_SAFE_INTEGER,(old?.plays??0)+1)};
  const candidate=validJust(justPercent)?justPercent:undefined;
  const previous=old?.just;
  const just=candidate===undefined?previous:previous===undefined?candidate:Math.max(previous,candidate);
  if(just!==undefined)record.just=just;
  store.setItem(key,JSON.stringify(just===undefined?[record.best,record.rank,record.plays]:[record.best,record.rank,record.plays,just]));
  return record;
 }catch{return null;}
}
