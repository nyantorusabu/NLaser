import {isImportedPackId,packTrackIdentity} from './lib/pack-library.mjs';
import {supportsPackageTransfer} from './lib/package-migration.mjs';

// Fixed legacy e84 app DB and exact v5 schema. This route never initializes it,
// upgrades a different schema, reads unknown stores, or opens a writable tx.
const named='rustlaser-packs',packs='packs',archives='pack-archives',audio='song-audio';
function openLegacy(){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open(named);
  request.onupgradeneeded=()=>{request.transaction.abort();};
  request.onerror=()=>request.error?.name==='AbortError'?resolve(null):reject(request.error);
  request.onsuccess=()=>{
   const db=request.result;
   if(db.version!==5||![packs,archives,audio].every(name=>db.objectStoreNames.contains(name))){
    db.close();reject(Error('この保存形式は対応していません。旧版のデータは変更されません。'));return;
   }
   db.onversionchange=()=>db.close();resolve(db);
  };
 });
}
async function read(stores,query){
 const db=await openLegacy();if(!db)return null;
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,'readonly');
   let result,error;
   tx.oncomplete=()=>resolve(result);
   tx.onabort=()=>reject(error??tx.error??Error('この端末の保存データを読み込めません。'));
   try{query(tx,x=>{result=x;});}catch(e){error=e;tx.abort();}
  });
 }finally{db.close();}
}
export async function listLegacyPackages(){
 return await read([packs,archives],(tx,set)=>{
  const store=tx.objectStore(archives),rows=[],get=tx.objectStore(packs).openCursor();set(rows);
  get.onsuccess=()=>{
   const cursor=get.result;if(!cursor)return;
   const pack=cursor.value;
   if(isImportedPackId(pack?.id)&&pack.id===cursor.primaryKey&&typeof pack.title==='string'&&Array.isArray(pack.songs)&&pack.songs.length){
    const row={id:pack.id,title:pack.title,maps:pack.songs.length,reason:''};rows.push(row);
    if(!supportsPackageTransfer(pack))row.reason='この保存形式にはまだ対応していません。';
    else {
     const key=store.getKey(pack.id);
     key.onsuccess=()=>{if(key.result===undefined)row.reason='保存された元ファイルがありません。';};
    }
   }
   cursor.continue();
  };
 })??[];
}
export async function readLegacyPackageSnapshot(id){
 if(!isImportedPackId(id))return null;
 return await read([packs,archives,audio],(tx,set)=>{
  const entry=tx.objectStore(packs).get(id),raw=tx.objectStore(archives).get(id),assigned=[];
  entry.onsuccess=()=>{
   const pack=entry.result;
   if(pack?.id!==id||!supportsPackageTransfer(pack)||!Array.isArray(pack.songs))return;
   raw.onsuccess=()=>set({pack,archive:raw.result?.bytes,assigned});
   for(const [index,song] of pack.songs.entries()){
    const track=packTrackIdentity(id,song,index);if(!track)continue;
    const recording=tx.objectStore(audio).get(track.id);
    recording.onsuccess=()=>{if(recording.result?.id===track.id)assigned.push(recording.result);};
   }
  };
 });
}
