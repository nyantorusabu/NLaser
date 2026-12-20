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
export function playRecordKey(packId,song,entry,originalRevision){
 const chartOrdinal=song?.charts?.indexOf(entry);
 if(typeof packId!=='string'||!packId||!Number.isSafeInteger(chartOrdinal)||chartOrdinal<0)return null;
 const songId=entry.songRow??song.charts[0]?.songRow;
 const chartId=entry.originalId??chartOrdinal;
 if(!Number.isSafeInteger(songId)||songId<0||!Number.isSafeInteger(chartId)||chartId<0)return null;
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
export function readPlayRecord(key,storage){
 if(!key)return null;
 try{
  const raw=JSON.parse((storage??globalThis.localStorage).getItem(key));
  if(!Array.isArray(raw))return null;
  const [best,rank,plays,just]=raw;
  if(!validScore(best,rank)||!Number.isSafeInteger(plays)||plays<=0)return null;
  const record={best,rank,plays};
  if(validJust(just))record.just=just;
  return record;
 }catch{return null;}
}
export function recordCompletedPlay(key,score,rank,storage,justPercent){
 if(!key||!validScore(score,rank))return null;
 try{
  const store=storage??globalThis.localStorage;
  const old=readPlayRecord(key,store);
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
