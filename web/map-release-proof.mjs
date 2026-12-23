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
// Narrow a parsed Package down to one Map (one song): its charts, its
// audio references and its per-Map metadata. A single-Map import stores
// only that Map — the other Maps of the Package never reach the song
// list, the audio store or the saved pack. The whole Package stays
// importable only via the import-all path, which never calls this.
// `song` is the relayMapSong result for the wanted Map; its charts are
// kept as given (already carrying their nativeSourceIndex /
// publicSourceOrdinal), so Mod bindings that index the original chart
// list keep working. Per-Map metadata is keyed by songRow: the maps
// array keeps its indices (other entries become undefined) and the
// legacy maps object keeps only the wanted rows, so lookups by the kept
// charts' original songRow still resolve. Pack-level data (glyphs, MOD
// sprite names, native Mod sources) is shared by the Package, not by one
// Map, so it is kept as-is.
export function narrowParsedToSong(parsed,song){
 if(!song||!Array.isArray(song.charts))throw changed();
 const rows=new Set(song.charts.map(chart=>chart.songRow));
 const embeddedAudio=Object.fromEntries(Object.entries(parsed.embeddedAudio??{}).filter(([row])=>rows.has(Number(row))));
 const invalidAudio=(parsed.invalidAudio??[]).filter(row=>rows.has(row));
 let maps=parsed.maps;
 if(Array.isArray(maps))maps=maps.map((entry,index)=>rows.has(index)?entry:undefined);
 else if(maps&&typeof maps==='object')maps=Object.fromEntries(Object.entries(maps).filter(([row])=>rows.has(Number(row))));
 return {...parsed,charts:song.charts,embeddedAudio,invalidAudio,maps};
}
