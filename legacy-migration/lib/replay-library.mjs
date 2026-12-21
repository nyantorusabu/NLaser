// Separate stores allow listing/purging history without deserializing frame
// arrays. Neither charts nor audio are owned by this library.
const name='nelaser-replay-v1',key='nelaser-replay-keep',defaults=5;
export function normalizeReplayRetention(raw){
 const n=typeof raw==='number'||typeof raw==='string'&&/^\d+$/.test(raw)?Number(raw):NaN;
 return Number.isSafeInteger(n)&&n>=0?n:defaults;
}
export function readReplayRetention(storage){
 try{const s=(storage??globalThis.localStorage)?.getItem(key);return s===null?defaults:normalizeReplayRetention(s);}
 catch{return defaults;}
}
export function writeReplayRetention(value,storage){
 const next=normalizeReplayRetention(value);
 try{(storage??globalThis.localStorage)?.setItem(key,String(next));}catch{}
 return next;
}
export function replayHistoryItem(replay,locator){
 const finishedMs=Date.now();
 return {id:String(finishedMs).padStart(16,'0')+'-'+crypto.randomUUID(),finishedMs,locator,
  score:replay.result.score,rank:replay.result.rank};
}
export function openReplayLibrary(factory=globalThis.indexedDB){
 return new Promise((resolve,reject)=>{
  if(!factory){reject(Error('この端末では履歴を保存できません。'));return;}
  const task=factory.open(name,1);
  task.onupgradeneeded=()=>{
   task.result.createObjectStore('attempts');
   task.result.createObjectStore('history',{keyPath:'id'});
  };
  task.onerror=()=>reject(task.error);
  task.onsuccess=()=>resolve(task.result);
 });
}
async function transaction(factory,stores,mode,callback){
 const db=await openReplayLibrary(factory);
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,mode);
   let result;
   tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(tx.error);
   try{callback(tx,value=>{result=value;});}catch(error){tx.abort();reject(error);}
  });
 }finally{db.close();}
}
function trim(tx,keep){
 const attempts=tx.objectStore('attempts');
 const cursor=tx.objectStore('history').openKeyCursor(null,'prev');
 let count=0;
 cursor.onsuccess=()=>{
  const row=cursor.result;if(!row)return;
  if(count++>=keep){
   attempts.delete(row.primaryKey);
   tx.objectStore('history').delete(row.primaryKey);
  }
  row.continue();
 };
}
export function storeReplay(item,replay,keep=readReplayRetention(),factory){
 return transaction(factory,['history','attempts'],'readwrite',tx=>{
  if(keep>0){
   tx.objectStore('history').put(item);
   tx.objectStore('attempts').put(replay,item.id);
  }
  trim(tx,keep);
 });
}
export function trimReplays(keep,factory){
 return transaction(factory,['history','attempts'],'readwrite',tx=>trim(tx,keep));
}
export function listReplayHistory(limit=20,endBefore=null,factory){
 return transaction(factory,['history'],'readonly',(tx,set)=>{
  const rows=[];set(rows);
  const range=endBefore===null?null:IDBKeyRange.upperBound(endBefore,true);
  const cursor=tx.objectStore('history').openCursor(range,'prev');
  cursor.onsuccess=()=>{const row=cursor.result;if(!row)return;rows.push(row.value);if(rows.length<limit)row.continue();};
 });
}
export function readReplay(id,factory){
 return transaction(factory,['attempts'],'readonly',(tx,set)=>{
  const get=tx.objectStore('attempts').get(id);get.onsuccess=()=>set(get.result??null);
 });
}

// Importing is local and append-only (no overwrite or retention pruning).
export function readReplayMigration(ids,factory){
 if(!ids.length)return Promise.resolve(new Map());
 return transaction(factory,['attempts','history'],'readonly',(tx,set)=>{
  const existing=new Map();set(existing);
  for(const id of ids){
   const a=tx.objectStore('history').get(id),b=tx.objectStore('attempts').get(id);
   b.onsuccess=()=>{if(a.result||b.result)existing.set(id,{item:a.result,replay:b.result});};
  }
 });
}
export function mergeReplayMigration(rows,factory){
 if(!rows.length)return Promise.resolve({added:0,skipped:0});
 return transaction(factory,['attempts','history'],'readwrite',(tx,set)=>{
  const result={added:0,skipped:0};set(result);
  const history=tx.objectStore('history'),attempts=tx.objectStore('attempts');
  for(const {item,replay} of rows){
   const old=history.getKey(item.id),previous=attempts.getKey(item.id);
   previous.onsuccess=()=>{
    if(old.result!==undefined||previous.result!==undefined){result.skipped++;return;}
    history.add(item);attempts.add(replay,item.id);result.added++;
   };
  }
 });
}
