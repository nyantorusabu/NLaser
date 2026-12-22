// Only presentation. No fetching, indexing InDB/archives, decoding, writes,
// chart identity changes, or lookup by filenames, Scratch IDs or display text.
const miB=1024*1024;
export const SONG_AUDIO_PROOF_LIMITS=Object.freeze({bytesPerRecording:64*miB,bytesPerPass:96*miB,
 newRecordingsPerPass:32,mapEvidencePerPass:4096});
const verified=/^[a-f0-9]{64}$/;
const acceptsDigest=d=>typeof d==='string'&&d.length===64&&verified.test(d);
const tokenValue=new WeakMap(),resultValue=new WeakMap();
const blobRead=globalThis.Blob?.prototype.arrayBuffer;
const blobSize=globalThis.Blob&&Object.getOwnPropertyDescriptor(Blob.prototype,'size')?.get;
function token(record){
 const evidence=Object.freeze({});
 tokenValue.set(evidence,record);return evidence;
}

// Call ONLY with a byte digest verified for the currently effective recording
// of this Map, never with a hash scraped from an untrusted descriptor/song.
export function verifiedSongRecordingDigest(sha256){
 return acceptsDigest(sha256)?token({sha256}):null;
}

// Call ONLY after the existing player/importer has validated this exact
// recording Blob. Immutable Blob/File identity is our extant local-byte cache
// key. Reject buffers (mutable), strings, handles and network callbacks.
export function validatedSongRecordingBlob(blob){
 if(!blobRead||!blobSize||!(blob instanceof Blob))return null;
 try{
  const size=blobSize.call(blob);
  return Number.isSafeInteger(size)&&size>0&&size<=SONG_AUDIO_PROOF_LIMITS.bytesPerRecording?token({blob,size}):null;
 }catch{return null;}
}

export function pickerSongMapKey(row){
 if(typeof row?.packId!=='string'||!row.packId||row.packId.length>1024||
   !Number.isSafeInteger(row.songIndex)||row.songIndex<0)return null;
 return JSON.stringify(['map',row.packId,row.songIndex]);
}

const checkpoint=signal=>{
 if(signal?.aborted)throw signal.reason??new DOMException('Song evidence cancelled','AbortError');
};

export function createSongRecordingProofResolver({subtle=globalThis.crypto?.subtle,limits=SONG_AUDIO_PROOF_LIMITS}={}){
 // Individual callers may lower a pass's budget, never expand the hard caps.
 function bound(key){
  const n=limits?.[key];
  return Number.isSafeInteger(n)&&n>=0?Math.min(n,SONG_AUDIO_PROOF_LIMITS[key]):SONG_AUDIO_PROOF_LIMITS[key];
 }
 const byteBudget=bound('bytesPerPass'),recordingBudget=bound('newRecordingsPerPass');
 const accountBudget=bound('mapEvidencePerPass'),recordingLimit=bound('bytesPerRecording');
 const known=new WeakMap();
 let pending=null,busy=false,latest=0;
 const superseded=()=>new DOMException('Song list scope changed','AbortError');
 async function work(sequence,snapshot,signal){
  const resolved=new Map();
  let bytes=0,newFiles=0;
  const decide=()=>{
   checkpoint(signal);
   if(sequence!==latest)throw superseded();
  };
  decide();
  if(subtle)for(const [key,evidence] of snapshot){
   decide();
   const {blob,size}=tokenValue.get(evidence)??{};
   if(!blob||size>recordingLimit)continue;
   let sha256=known.get(blob);
   if(!sha256){
    if(newFiles>=recordingBudget||size>byteBudget-bytes)continue;
    ++newFiles;bytes+=size;
    try{
     const raw=await blobRead.call(blob);decide();
     if(!(raw instanceof ArrayBuffer)||raw.byteLength!==size)continue;
     const digest=await subtle.digest('SHA-256',raw);decide();
     if(!(digest instanceof ArrayBuffer)||digest.byteLength!==32)continue;
     sha256=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
     known.set(blob,sha256);
    }catch{
     // A single unsupported or unreadable recording stays independent.
     decide();
     continue;
    }
   }
   resolved.set(key,{evidence,sha256});
  }
  decide();
  const receipt=Object.freeze({});
  resultValue.set(receipt,resolved);return receipt;
 }
 function pump(){
  if(busy||!pending)return;
  const job=pending;pending=null;busy=true;
  void work(job.sequence,job.snapshot,job.signal).then(job.done,job.reject).finally(()=>{
   busy=false;pump();
  });
 }
 return Object.freeze({
  // One active hash job per resolver. A newer list request supersedes the old
  // snapshot. Already started WebCrypto calls finish, but stale receipts never
  // resolve. Superseded queued requests bail out before touching bytes.
  resolve(evidenceByMap,{signal}={}){
   const sequence=++latest,snapshot=[];
   if(!signal?.aborted&&evidenceByMap instanceof Map)for(const entry of evidenceByMap){
    if(snapshot.length>=accountBudget)break;
    snapshot.push(entry);
   }
   return new Promise((done,reject)=>{
    if(pending)pending.reject(superseded());
    pending={done,reject,signal,sequence,snapshot};
    pump();
   });
  },
 });
}

const asText=value=>typeof value==='string'&&value.trim()?value:null;
const candidateTitle=row=>asText(row?.song?.title)??asText(row?.title);
const explicitArtist=row=>asText(row?.song?.artist)??asText(row?.artist)??asText(row?.entry?.artist);
function effectiveDigest(key,evidenceByMap,resolved){
 const current=evidenceByMap instanceof Map?evidenceByMap.get(key):null;
 const supplied=tokenValue.get(current)?.sha256;
 if(supplied)return supplied;
 const old=resolved?.get(key);
 // A fresh override/removal creates a different token even if pack.id, row,
 // title and chart destination all remain the same. Ignore the older receipt.
 return current&&old?.evidence===current?old.sha256:null;
}

// Copy only verified digests for the same live evidence tokens. Callers can then
// release the source Blobs and keep a small digest-only in-memory cache.
export function resolvedSongRecordingDigests(evidenceByMap,receipt){
 const out=new Map(),resolved=resultValue.get(receipt);
 if(evidenceByMap instanceof Map)for(const key of evidenceByMap.keys()){
  const digest=effectiveDigest(key,evidenceByMap,resolved);
  if(digest)out.set(key,digest);
 }
 return out;
}

export function projectSongAudioGroups(rows,{evidenceByMap,receipt}={}){
 if(!Array.isArray(rows))return [];
 const maps=new Map(),occurrences=[],resolved=resultValue.get(receipt);
 for(const [position,row] of rows.entries()){
  // Unrecognized row shapes are kept apart; never derive identity from name.
  const key=pickerSongMapKey(row),identity=key??JSON.stringify(['choice',position]);
  let map=maps.get(identity);
  if(!map){
   map={key:identity,packId:key?row.packId:null,title:candidateTitle(row),artist:explicitArtist(row),choices:[]};
   maps.set(identity,map);
  }
  map.choices.push(row);
  occurrences.push({map,row});
 }
 const byBytes=new Map(),mapDigests=new Map();
 for(const map of maps.values()){
  const digest=map.packId?effectiveDigest(map.key,evidenceByMap,resolved):null;
  if(!digest)continue;
  mapDigests.set(map.key,digest);
  if(!byBytes.has(digest))byBytes.set(digest,new Set());
  byBytes.get(digest).add(map.packId);
 }
 const groups=new Map(),groupOf=new Map();
 for(const map of maps.values()){
  const sha256=mapDigests.get(map.key)??null;
  const merged=sha256!==null&&byBytes.get(sha256).size>1;
  const id=merged?'audio:'+sha256:map.key;
  let group=groups.get(id);
  if(!group){
   group={key:id,title:map.title,artist:map.artist,verifiedSameRecording:merged,sha256,
    titles:[],maps:[],choices:[]};
   groups.set(id,group);
  }
  group.maps.push(map);
  groupOf.set(map.key,group);
 }
 // Keep the filtered/sorted global chart option order even when Maps
 // interleave in level sorting. The entries themselves are never copied or
 // remapped; callers use the same packId, songIndex, song, entry and row key.
 for(const {map,row} of occurrences)groupOf.get(map.key).choices.push(row);
 return [...groups.values()].map(group=>{
  group.titles=[...new Set(group.maps.map(map=>map.title).filter(Boolean))];
  return group;
 });
}

function normalizeLabel(label){
 return typeof label==='string'&&label.length<=512?
  label.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase():'';
}

// Optional advisory clusters only; require an actually attributed artist and
// cross-Pack names. No fuzzy assertion nor any path to mutate the grouping.
export function suggestRelatedSongListings(groups){
 if(!Array.isArray(groups))return [];

 const buckets=new Map(),matches=[];
 for(const group of groups)for(const map of group?.maps??[]){
  const title=normalizeLabel(map.title),artist=normalizeLabel(map.artist);
  if(!title||!artist||!map.packId)continue;
  const name=JSON.stringify([title,artist]);
  if(!buckets.has(name))buckets.set(name,{groups:new Set(),packs:new Set()});
  const bucket=buckets.get(name);
  bucket.groups.add(group.key);bucket.packs.add(map.packId);
 }
 const seen=new Set();
 for(const bucket of buckets.values())if(bucket.groups.size>1&&bucket.packs.size>1){
  const listingKeys=[...bucket.groups],key=JSON.stringify([...listingKeys].sort());
  if(seen.has(key))continue;
  seen.add(key);matches.push({kind:'similar-title-and-artist',listingKeys});
 }
 return matches;
}
