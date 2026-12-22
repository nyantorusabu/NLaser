import {NE_API_ORIGIN} from './ne-api-origin.mjs';
import {HUB_MAP_FORMATS,hubMapPaths,publicMapOptions} from './map-relay.mjs';
import {relayRevision,verifyRelayRevision} from './map-release-proof.mjs';
import {readRustLaserMap} from './charts.mjs';
import {readBeatmapPackage} from './package-formats.mjs';

const mapLimit=10_000_000,packLimit=128*1024*1024;
const missing=()=>new Error('このNe:Hubの版は現在取り込めません。');
async function readFile(response,limit,signal){
 if(!response.ok||!response.body)throw missing();
 const declared=response.headers.get('content-length');
 if(declared!==null&&Number(declared)>limit){await response.body.cancel();throw Error('ファイルが大きすぎます。');}
 const reader=response.body.getReader(),chunks=[];
 let size=0;
 try{
  for(;;){
   signal.throwIfAborted();
   const {value,done}=await reader.read();if(done)break;
   if((size+=value.byteLength)>limit){await reader.cancel();throw Error('ファイルが大きすぎます。');}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 if(!size)throw missing();
 return chunks;
}

export async function fetchHubMapRelease(entry,{getJson,fetcher=fetch,signal,progress=()=>{},
 loadNodenote=()=>import('./ndnt-game.mjs')}={}){
 if(entry?.source!=='ne'||!HUB_MAP_FORMATS.includes(entry.format)||!relayRevision(entry.revision))throw missing();
 const {id,version,format}=entry,paths=hubMapPaths(id,version);
 if(entry.downloadUrl!==paths.file)throw missing();
 if(format==='ndnt'){
  // Reuse EA05's exact release/MD5-asset-independent digest and duration checks.
  // In a build lacking that parser, never masquerade as compatible or import
  // the posted .ndnt as a .rlmap.
  let reader;try{reader=await loadNodenote();}catch{throw Error('このビルドではNODENOTEの譜面を開けません。');}
  if(typeof reader?.fetchNodenoteRelease!=='function')throw missing();
  const bundle=await reader.fetchNodenoteRelease({id,version},{fetcher,signal,progress});
  await verifyRelayRevision(bundle.file,entry.revision,signal);
  return bundle;
 }
 const deadline=AbortSignal.timeout(24_000),active=signal?AbortSignal.any([signal,deadline]):deadline;
 const policy={...publicMapOptions(),signal:active};
 const {item}=await getJson(NE_API_ORIGIN+paths.detail,100_000,12_000,policy);
 if(item?.id!==id||item.version!==version||item.status!=='published'||item.kind!=='map'||
    item.format!==format||item.downloadUrl!==paths.file||typeof item.title!=='string'||!item.title.trim())throw missing();
 progress(1);
 const bytes=await readFile(await fetcher(NE_API_ORIGIN+paths.file,policy),format==='rlmap'?mapLimit:packLimit,active);
 // .rlpack uses the same V1 manifest container as the legacy .rmpack parser.
 const file=new File(bytes,format==='rlmap'?'reviewed.rlmap':'reviewed.rmpack',{type:'application/octet-stream'});
 await verifyRelayRevision(file,entry.revision,active);
 const parsed=format==='rlmap'?await readRustLaserMap(file):await readBeatmapPackage(file,{signal:active});
 if(!parsed?.charts?.length)throw missing();
 active.throwIfAborted();progress(2);
 return {file,parsed:{...parsed,title:item.title},packId:'local:hub:'+id+':'+encodeURIComponent(version)};
}
