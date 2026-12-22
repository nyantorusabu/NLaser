let connection;
const packStore='packs', audioStore='song-audio', archiveStore='pack-archives',recordingStore='pack-recordings',glyphStore='pack-glyphs';
export const isImportedPackId=id=>typeof id==='string'&&/^(?:local|studio):.+$/.test(id);

// A recording override is owned by the first component of its exact track
// key, not by its song title, content hash or an approximate string prefix.
export function trackPackId(key){
  if(typeof key!=='string'||key[0]!=='[')return null;
  try{
    const tuple=JSON.parse(key);
    return Array.isArray(tuple)&&tuple.length===5&&typeof tuple[0]==='string'?tuple[0]:null;
  }catch{return null;}
}

export function packTrackIdentity(packId,song,index){
 const base=song?.charts?.[0];
 if(!packId||!base)return null;
 const {songRow,bpm,offset,audioAsset}=base;
 const row=Number.isSafeInteger(songRow)?songRow:index;
 return {id:JSON.stringify([packId,row,song.title,bpm,offset]),row,bpm,offset,audioAsset};
}

function database(){
  if(!globalThis.indexedDB)return Promise.resolve(null);
  connection??=new Promise((resolve,reject)=>{
    const request=indexedDB.open('rustlaser-packs',5);
    request.onupgradeneeded=()=>{
      const db=request.result;
      if(!db.objectStoreNames.contains(packStore))db.createObjectStore(packStore,{keyPath:'id'});
      if(!db.objectStoreNames.contains(audioStore))db.createObjectStore(audioStore,{keyPath:'id'});
      if(!db.objectStoreNames.contains(archiveStore))db.createObjectStore(archiveStore,{keyPath:'id'});
      if(!db.objectStoreNames.contains(recordingStore))db.createObjectStore(recordingStore,{keyPath:'id'});
      if(!db.objectStoreNames.contains(glyphStore))db.createObjectStore(glyphStore,{keyPath:'id'});
    };
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Packageを開けません。'));
    request.onsuccess=()=>{
      const db=request.result;
      db.onversionchange=()=>{db.close();connection=null;};
      resolve(db);
    };
  }).catch(error=>{connection=null;throw error;});
  return connection;
}

async function run(storeName,mode,operation){
  const db=await database();
  if(!db)return undefined;
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(storeName,mode),request=operation(tx.objectStore(storeName));
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error??request.error);
    tx.onerror=()=>reject(tx.error??request.error);
  });
}

export async function readPacks(){
  const rows=await run(packStore,'readonly',store=>store.getAll());
  return (rows??[]).filter(pack=>isImportedPackId(pack.id)&&
    typeof pack.title==='string'&&Array.isArray(pack.songs)&&pack.songs.length>0);
}

export async function savePack(pack,archive,{recordings=new Map(),glyphs=new Map(),signal,expectedAbsent=false,assignedAudio=[]}={}){
  const db=await database();
  if(!db)throw new Error('端末に保存できません。');
  const bytes=archive?await archive.arrayBuffer():null;
  // As with SB3 archives, use byte arrays instead of IndexedDB's browser-specific Blob backing store.
  const recordingRows=[];
  for(const [asset,recording] of recordings){
   if(signal?.aborted)throw signal.reason;
   recordingRows.push([asset,await recording.arrayBuffer()]);
  }
  if(signal?.aborted)throw signal.reason;
  if(assignedAudio.some(a=>trackPackId(a.id)!==pack.id||!(a.bytes instanceof ArrayBuffer)))throw Error('割当音源の参照が不正です。');
  await new Promise((resolve,reject)=>{
    const tx=db.transaction([packStore,archiveStore,recordingStore,glyphStore,...(assignedAudio.length?[audioStore]:[])],'readwrite');
    const abort=()=>{try{tx.abort();}catch{}};
    let problem;
    signal?.addEventListener('abort',abort,{once:true});
    tx.oncomplete=()=>{signal?.removeEventListener('abort',abort);resolve();};
    tx.onabort=()=>{signal?.removeEventListener('abort',abort);reject(signal?.reason??problem??tx.error??Error('端末に保存できません。'));};
    const store=()=>{
     try{
      tx.objectStore(packStore).put(pack);
      if(bytes)tx.objectStore(archiveStore).put({id:pack.id,bytes});
      else tx.objectStore(archiveStore).delete(pack.id);
      if(recordingRows.length)tx.objectStore(recordingStore).put({id:pack.id,recordings:recordingRows});
      else tx.objectStore(recordingStore).delete(pack.id);
      if(glyphs.size)tx.objectStore(glyphStore).put({id:pack.id,glyphs:[...glyphs]});
      else tx.objectStore(glyphStore).delete(pack.id);
      for(const row of assignedAudio)tx.objectStore(audioStore).put(row);
     }catch(error){problem=error;abort();}
    };
    if(!expectedAbsent){store();return;}
    const prior=tx.objectStore(packStore).getKey(pack.id);
    prior.onsuccess=()=>{
     if(prior.result!==undefined){problem=Error('同じIDのPackageがすでにあります。変更されていません。');abort();}
     else store();
    };
  });
}

// Read only the explicitly selected Pack, its documented archive and the
// exact active assigned recording keys in one snapshot. Do not scan any DB.
export async function readPackageTransferSnapshot(id){
 if(!isImportedPackId(id))return null;
 const db=await database();if(!db)return null;
 return new Promise((resolve,reject)=>{
  const tx=db.transaction([packStore,archiveStore,audioStore],'readonly');
  const pack=tx.objectStore(packStore).get(id),archive=tx.objectStore(archiveStore).get(id),assigned=[];
  tx.onabort=()=>reject(tx.error);tx.oncomplete=()=>resolve(pack.result?
   {pack:pack.result,archive:archive.result?.bytes,assigned}:null);
  pack.onsuccess=()=>{
   const songs=pack.result?.songs;
   if(!Array.isArray(songs))return;
   for(const [index,song] of songs.entries()){
    const track=packTrackIdentity(id,song,index);
    if(!track)continue;
    const entry=tx.objectStore(audioStore).get(track.id);
    entry.onsuccess=()=>{if(entry.result)assigned.push(entry.result);};
   }
  };
 });
}

// The editor saves a local copy and any local source recording atomically.
export async function saveEditorPack(pack,{archive,recording,glyphs,assignedAudio,copyFrom,copyTo,replace=false}={}){
  if(!isImportedPackId(pack.id))throw Error('編集コピーを保存できません。');
  const db=await database();if(!db)throw Error('端末に保存できません。');
  const bytes=archive?await archive.arrayBuffer():null;
  const recordingRow=recording?[recording[0],await recording[1].arrayBuffer()]:null;
  if(assignedAudio&&trackPackId(copyTo)!==pack.id)throw Error('編集コピーの音源を保存できません。');
  const assigned=assignedAudio?{id:copyTo,name:assignedAudio.name,type:assignedAudio.type,bytes:await assignedAudio.arrayBuffer()}:null;
  const stores=[packStore,...(bytes?[archiveStore]:[]),...(recordingRow?[recordingStore]:[]),...(glyphs?.size?[glyphStore]:[]),
   ...(assigned||(copyFrom&&copyTo&&copyFrom!==copyTo)?[audioStore]:[])];
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,'readwrite'),packs=tx.objectStore(packStore);
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error??Error('Packageが端末にありません。'));
    const store=()=>{
      packs.put(pack);
      if(bytes)tx.objectStore(archiveStore).put({id:pack.id,bytes});
      if(recordingRow)tx.objectStore(recordingStore).put({id:pack.id,recordings:[recordingRow]});
      if(glyphs?.size)tx.objectStore(glyphStore).put({id:pack.id,glyphs:[...glyphs]});
      if(assigned)tx.objectStore(audioStore).put(assigned);
      else if(copyFrom&&copyTo&&copyFrom!==copyTo){
        const audio=tx.objectStore(audioStore),source=audio.get(copyFrom);
        source.onsuccess=()=>{if(source.result)audio.put({...source.result,id:copyTo});};
      }
    };
    if(!replace){store();return;}
    const prior=packs.getKey(pack.id);
    prior.onsuccess=()=>{if(prior.result===undefined)tx.abort();else store();};
  });
}

// Metadata-only update for an existing editable Pack; leaves its archives,
// recordings, glyphs and assigned audio untouched.
export async function putPack(pack){
 if(!isImportedPackId(pack?.id))throw Error('内蔵のPackageは直接編集できません。');
 await run(packStore,'readwrite',store=>store.put(pack));
}

// Pack-owned recordings, glyphs, and raw archives are each keyed by pack.id.
// Shared upstream assets and the built-in downloads live outside these stores.
export async function deleteBeatmapPacks(ids=null){
  if(ids!==null&&(!Array.isArray(ids)||ids.some(id=>!isImportedPackId(id))))throw Error('初期収録のPackageは削除できません。');
  const selected=ids===null?null:new Set(ids),removed=new Set(ids??[]);
  if(selected&&!selected.size)return [];
  const db=await database();if(!db)return [...removed];
  const auxiliary=[archiveStore,recordingStore,glyphStore].filter(name=>db.objectStoreNames.contains(name));
  return new Promise((resolve,reject)=>{
    const tx=db.transaction([packStore,audioStore,...auxiliary],'readwrite');
    tx.oncomplete=()=>resolve([...removed]);
    tx.onabort=()=>reject(tx.error??new Error('Packageを削除できませんでした。'));
    function walk(name,owner){
      const store=tx.objectStore(name),request=store.openKeyCursor();
      request.onsuccess=()=>{
        const cursor=request.result;if(!cursor)return;
        const id=owner(cursor.primaryKey);
        if(isImportedPackId(id)&&(!selected||selected.has(id))){
          store.delete(cursor.primaryKey);removed.add(id);
        }
        cursor.continue();
      };
    }
    for(const name of [packStore,...auxiliary]){
      if(selected)for(const id of selected)tx.objectStore(name).delete(id);
      else walk(name,id=>id);
    }
    walk(audioStore,trackPackId);
  });
}

export async function readPackGlyphs(packId){
  const row=await run(glyphStore,'readonly',store=>store.get(packId));
  return new Map((Array.isArray(row?.glyphs)?row.glyphs:[]).filter(pair=>Array.isArray(pair)&&
   typeof pair[0]==='string'&&/^[0-9a-f]{32}\.png$/.test(pair[0])&&
   pair[1] instanceof ArrayBuffer&&pair[1].byteLength<=32*1024));
}

export async function readPackRecording(packId,asset){
  const row=await run(recordingStore,'readonly',store=>store.get(packId));
  const recording=row?.recordings?.find(pair=>pair[0]===asset)?.[1];
  if(recording instanceof ArrayBuffer&&recording.byteLength)
   return new Blob([recording],{type:asset.endsWith('.wav')?'audio/wav':'audio/mpeg'});
  return recording instanceof Blob&&recording.size?recording:null;
}

export async function readPackArchive(id){
  const row=await run(archiveStore,'readonly',store=>store.get(id));
  return row?.bytes instanceof ArrayBuffer ? new Blob([row.bytes]) : null;
}

const audioWrites=new Map();
function queueAudioWrite(id,operation){
  const previous=audioWrites.get(id)??Promise.resolve();
  const pending=previous.catch(()=>{}).then(operation);
  audioWrites.set(id,pending);
  const clear=()=>{if(audioWrites.get(id)===pending)audioWrites.delete(id);};
  pending.then(clear,clear);
  return pending;
}

export async function readSongAudio(id){
  const row=await run(audioStore,'readonly',store=>store.get(id));
  if(!(row?.bytes instanceof ArrayBuffer)||!row.bytes.byteLength||typeof row.name!=='string')return null;
  return {name:row.name,file:new Blob([row.bytes],{type:row.type})};
}

export function saveSongAudio(id,file){
  return queueAudioWrite(id,async()=>{
    const db=await database();if(!db)throw Error('端末に保存できません。');
    const bytes=await file.arrayBuffer(),owner=trackPackId(id);
    const row={id,name:file.name,type:file.type,bytes};
    if(!isImportedPackId(owner)){await run(audioStore,'readwrite',store=>store.put(row));return;}
    // Order against deletion in the same transaction, even across tabs.
    await new Promise((resolve,reject)=>{
      const tx=db.transaction([packStore,audioStore],'readwrite');
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error??new Error('Packageが端末にありません。'));
      const request=tx.objectStore(packStore).getKey(owner);
      request.onsuccess=()=>{
        if(request.result===undefined){tx.abort();return;}
        tx.objectStore(audioStore).put(row);
      };
    });
  });
}

export function removeSongAudio(id){
  return queueAudioWrite(id,async()=>{
    if(!globalThis.indexedDB)throw new Error('端末で削除できません。');
    await run(audioStore,'readwrite',store=>store.delete(id));
  });
}
