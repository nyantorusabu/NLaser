const version=1;
const itemLimit=32*1024*1024,bytesLimit=96*1024*1024,countLimit=64;
const budgetMs=450;
let connection, reset;
let generation=0;

export function chartDownloadKey(revision,id){
 return /^[a-f0-9]{64}$/.test(revision)&&Number.isSafeInteger(id)&&id>=0?'chart:'+revision+':'+id:null;
}
export function catalogueDownloadKey(revision){
 return /^[a-f0-9]{64}$/.test(revision)?'catalogue:'+revision:null;
}
export function audioDownloadKey(asset){
 return /^[a-f0-9]{32}\.(?:mp3|wav)$/.test(asset)?'audio:'+asset:null;
}
export function canStoreDownload(bytes){
 return bytes instanceof ArrayBuffer&&bytes.byteLength>0&&bytes.byteLength<=itemLimit;
}
function open(){
 if(!globalThis.indexedDB)return Promise.resolve(null);
 return connection??=new Promise(resolve=>{
  const request=indexedDB.open('rustlaser-downloads',version);
  request.onupgradeneeded=()=>{
   for(const store of ['payloads','sizes'])request.result.createObjectStore(store,{keyPath:'key'});
  };
  let abandoned=false;
  request.onerror=request.onblocked=()=>{abandoned=true;resolve(null);};
  request.onsuccess=()=>{
   const db=request.result;
   if(abandoned){db.close();return;}
   db.onversionchange=()=>{db.close();connection=null;};
   resolve(db);
  };
 }).catch(()=>null);
}
async function digest(bytes){
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
}
function withBudget(task,signal,ms=budgetMs){
 if(signal?.aborted)return Promise.resolve(null);
 return new Promise(resolve=>{
  const settle=value=>{
   clearTimeout(timer);signal?.removeEventListener('abort',abort);resolve(value);
  };
  const abort=()=>settle(null);
  const timer=setTimeout(abort,ms);
  signal?.addEventListener('abort',abort,{once:true});
  Promise.resolve().then(task).then(settle,abort);
 });
}
export function readDownloaded(key,signal,ms){
 if(!key||reset||!globalThis.crypto?.subtle)return Promise.resolve(null);
 const current=generation;
 return withBudget(async()=>{
  const db=await open();
  if(!db||signal?.aborted||current!==generation)return null;
  const entry=await new Promise(resolve=>{
   const request=db.transaction('payloads').objectStore('payloads').get(key);
   request.onsuccess=()=>resolve(request.result??null);
   request.onerror=()=>resolve(null);
  });
  if(!canStoreDownload(entry?.bytes)||signal?.aborted)return null;
  return await digest(entry.bytes)===entry.checksum&&current===generation?entry.bytes:null;
 },signal,ms);
}
export async function rememberDownloaded(key,bytes,signal){
 if(!key||reset||!globalThis.crypto?.subtle||!canStoreDownload(bytes)||signal?.aborted)return;
 const current=generation;
 try{
  const db=await withBudget(open,signal);
  if(!db||signal?.aborted||current!==generation)return;
  const checksum=await digest(bytes);
  if(signal?.aborted||current!==generation)return;
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['payloads','sizes'],'readwrite');
   tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>resolve();
   const payloads=tx.objectStore('payloads'),sizes=tx.objectStore('sizes');
   const request=sizes.getAll();
   request.onsuccess=()=>{
    try{
     if(signal?.aborted||current!==generation){tx.abort();return;}
     const old=request.result.filter(row=>row.key!==key).sort((a,b)=>a.timestamp-b.timestamp);
     let total=old.reduce((sum,row)=>sum+row.size,bytes.byteLength);
     for(let i=0;total>bytesLimit||old.length-i>=countLimit;i++){
      const row=old[i];total-=row.size;
      sizes.delete(row.key);payloads.delete(row.key);
     }
     payloads.put({key,bytes,checksum});
     sizes.put({key,size:bytes.byteLength,timestamp:Date.now()});
    }catch(error){try{tx.abort();}catch{}reject(error);}
   };
  });
 }catch{} // Cache traffic cannot interrupt play.
}


// Only the rebuildable download store is cleared. Leave the Package database
// and all settings/records alone. Freeze this tab's writes until it restarts.
export function clearGameDownloadCache(){
 if(reset)return reset;
 generation++;
 reset=(async()=>{
  if(!globalThis.indexedDB)return;
  const db=await withBudget(open,null,5000);
  if(!db)throw Error('本体キャッシュを開けません。');
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['payloads','sizes'],'readwrite');
   tx.oncomplete=resolve;
   tx.onabort=()=>reject(tx.error??Error('本体キャッシュを削除できませんでした。'));
   try{
    tx.objectStore('payloads').clear();
    tx.objectStore('sizes').clear();
   }catch(error){tx.abort();reject(error);}
  });
 })().catch(error=>{reset=null;throw error;});
 return reset;
}
