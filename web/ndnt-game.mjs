import {inspectPackageZip,readPackageZipMember} from './package-zip.mjs';
import {ndntCharts} from './ndnt-playable.mjs';
import {ndntReleasePaths,NDNT_API_ORIGIN,ndntVideoId} from './ndnt-launch.mjs';
import {relayRevision,verifyRelayRevision} from './map-release-proof.mjs';

const names=['bundle.json','chart.ndnt','audio.m4a'],sizeLimit=10_000_000;
const invalid=()=>Error('この版のNODENOTE譜面または音源を読み込めません。');
const need=ok=>{if(!ok)throw invalid()};
const text=async f=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer()));
export async function readNodenoteBundle(file,{signal,title,videoId}={}){
 need(file instanceof Blob&&file.size>0&&file.size<=sizeLimit);
 const index=await inspectPackageZip(file);need(index.size===names.length&&names.every(n=>index.has(n)));
 const [manifest,chart,audio]=await Promise.all(names.map((n,i)=>readPackageZipMember(file,n,{signal,limit:i?sizeLimit:2048})));
 const m=await text(manifest);
 need(m?.kind==='nodenote-audio-bundle'&&m.version===1&&m.chartFile===names[1]&&m.audioFile===names[2]&&
  m.audioMime==='audio/mp4'&&m.audioStartMs===0&&ndntVideoId(m.videoId)&&(!videoId||m.videoId===videoId)&&
  Number.isSafeInteger(m.durationMs)&&m.durationMs>0&&m.durationMs<=2*3600*1000&&Number.isFinite(m.beatZeroMs)&&Number.isFinite(m.lastEventMs));
 const r=await ndntCharts(await text(chart),title);
 const tag=new Uint8Array(await audio.slice(0,20).arrayBuffer());
 need(tag.length>=20&&tag[4]===102&&tag[5]===116&&tag[6]===121&&tag[7]===112&&
  Math.abs(m.beatZeroMs-r.beatZeroMs)<=1e-6&&Math.abs(m.lastEventMs-r.lastEventMs)<=1e-6&&m.lastEventMs<=m.durationMs);
 signal?.throwIfAborted();
 return {...r,maps:[{media:{kind:'ndnt',entry:names[2],durationMs:m.durationMs,lastEventMs:m.lastEventMs},glyphs:[],modSources:[]}],
  packageFormat:'ndnt-audio-v1',glyphs:[],mods:[],embeddedAudio:{}};
}
async function responseBytes(resp,max,signal){
 need(resp.ok&&resp.body&&!resp.redirected);
 if(Number(resp.headers.get('content-length'))>max){await resp.body.cancel();throw invalid();}
 const rd=resp.body.getReader(),chunks=[];let n=0;
 try{for(;;){
  signal.throwIfAborted();
  const x=await rd.read();if(x.done)break;
  if((n+=x.value.byteLength)>max){await rd.cancel();throw invalid();}
  chunks.push(x.value);
 }}finally{rd.releaseLock();}
 need(n>0);return chunks;
}
export async function fetchNodenoteRelease({id,version},{fetcher=fetch,signal,progress=()=>{}}={}){
 const path=ndntReleasePaths(id,version);need(path);
 const deadline=AbortSignal.timeout(24_000),active=signal?AbortSignal.any([signal,deadline]):deadline;
 const opts={redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:active};
 const detail=async()=>{
  const resp=await fetcher(NDNT_API_ORIGIN+path.detail,opts);
  need(/^application\/json(?:;|$)/i.test(resp.headers.get('content-type')??''));
  const {item}=await text(new Blob(await responseBytes(resp,128_000,active)));
  const play=item?.nodenotePlayback,release=play?.neLaser;
  need(item?.id===id&&item.version===version&&item.kind==='map'&&item.format==='ndnt'&&item.status==='published'&&
    play?.youtubeStatus==='available'&&ndntVideoId(play.youtubeVideoId)&&release?.status==='available'&&
    release.bundleVersion===1&&release.importUrl===path.file&&relayRevision(release.bundleDigest)&&
    typeof item.title==='string'&&item.title.trim());
  return {digest:release.bundleDigest,videoId:play.youtubeVideoId,title:item.title};
 };
 const approved=await detail();progress(1);
 const resp=await fetcher(NDNT_API_ORIGIN+path.file,opts);need(/^application\/octet-stream(?:;|$)/i.test(resp.headers.get('content-type')??''));
 const file=new File(await responseBytes(resp,sizeLimit,active),'reviewed.ndnt.zip',{type:'application/zip'});
 await verifyRelayRevision(file,approved.digest,active);
 const parsed=await readNodenoteBundle(file,{signal:active,title:approved.title,videoId:approved.videoId});
 const confirmed=await detail();need(confirmed.digest===approved.digest&&confirmed.videoId===approved.videoId);
 progress(2);return {file,parsed,packId:'local:ndnt:'+id+':'+encodeURIComponent(version)};
}
