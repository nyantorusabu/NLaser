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
export function readPlayRecord(key,storage){
 if(!key)return null;
 try{
  const raw=JSON.parse((storage??globalThis.localStorage).getItem(key));
  if(!Array.isArray(raw))return null;
  const [best,rank,plays]=raw;
  if(!validScore(best,rank)||!Number.isSafeInteger(plays)||plays<=0)return null;
  return {best,rank,plays};
 }catch{return null;}
}
export function recordCompletedPlay(key,score,rank,storage){
 if(!key||!validScore(score,rank))return null;
 try{
  const store=storage??globalThis.localStorage;
  const old=readPlayRecord(key,store);
  const improved=!old||score>old.best;
  const record={best:improved?score:old.best,rank:improved?rank:old.rank,
    plays:Math.min(Number.MAX_SAFE_INTEGER,(old?.plays??0)+1)};
  store.setItem(key,JSON.stringify([record.best,record.rank,record.plays]));
  return record;
 }catch{return null;}
}
