// Integrity only: the search snapshot identifies exact public bytes. It does
// not confer publication, authorize a source, or turn a label into an ID.
export const relayRevision=value=>typeof value==='string'&&value.length===64&&/^[a-f0-9]{64}$/.test(value);
const changed=()=>Error('譜面の版が検索結果と一致しません。検索し直してください。');
export async function verifyRelayRevision(blob,expected,signal){
 if(!relayRevision(expected)||!(blob instanceof Blob)||!globalThis.crypto?.subtle)throw changed();
 signal?.throwIfAborted();
 const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
 signal?.throwIfAborted();
 const actual=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
 if(actual!==expected)throw changed();
}

const number=value=>Number.isSafeInteger(value)&&value>=0;
export function relayMapHandle(entry){
 if(!entry||!number(entry.position)||typeof entry.mapKey!=='string'||entry.mapKey.length>24)return null;
 if(entry.source==='scratch'||entry.format==='rlmap'){
  return number(entry.sourceRow)&&entry.mapKey==='row:'+entry.sourceRow?{kind:'row',row:entry.sourceRow}:null;
 }
 if(entry.format==='rlpack'){
  return entry.mapKey==='pack:'+entry.position?{kind:'pack',row:entry.position}:null;
 }
 if(entry.format==='ndnt'){
  return entry.mapKey==='ndnt:0'&&entry.position===0?{kind:'ndnt'}:null;
 }
 return null;
}
export function relayMapSong(songs,entry){
 const handle=relayMapHandle(entry);
 if(!handle)throw changed();
 // NODENOTE bundle metadata confirms one Map (possibly many difficulties).
 if(handle.kind==='ndnt'){if(songs.length===1&&songs[0].charts.length)return songs[0];throw changed();}
 const found=songs.filter(song=>song.charts.length&&song.charts.every(c=>c.songRow===handle.row));
 if(found.length!==1)throw changed();
 return found[0];
}
