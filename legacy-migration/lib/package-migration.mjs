import {replayChartDigest} from './replay.mjs';
import {groupSongs,projectText,parseProject,readRustLaserMap,readScratchAudio} from './charts.mjs';
import {packTrackIdentity,readPacks,readPackageTransferSnapshot,savePack} from './pack-library.mjs';
import {readBeatmapPackage,readPackagedAudio} from './package-formats.mjs';
import {preparePackageAudio,preparePackAudio,validateRecordingBytes} from './prepared-assets.mjs';

import {importedGlyphsFrom} from './glyph-stage.mjs';

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const magic='NE013PK1',kind='ne013-portable-package',limit=256*1024*1024,partLimit=64*1024*1024;
const formats=Object.freeze({'rmpack-v1':'.rmpack','legacy-zip':'.zip','sb3':'.sb3','rlmap-v2':'.rlmap'});
const sourceKind=format=>format==='rlmap-v2'?'standalone-map':'package';
const bytes=x=>x instanceof ArrayBuffer;
const has=(k)=>typeof k==='string'&&Object.hasOwn(formats,k);
const name=(x,max)=>typeof x==='string'&&x.trim()&&x.length<=max&&!/[\u0000-\u001f]/.test(x);
const idOk=x=>typeof x==='string'&&x.length<=140&&/^local:[A-Za-z0-9:._-]+$/.test(x);
const shaOk=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=x=>Error('Package移行：'+x);
const digest=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
 b=>b.toString(16).padStart(2,'0')).join('');
export const supportsPackageTransfer=pack=>has(pack?.sourceFormat)&&pack.sourceKind===sourceKind(pack.sourceFormat)&&idOk(pack.id);
const own=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const scoreDigests=songs=>Promise.all(songs.flatMap(song=>song.charts.map(c=>replayChartDigest(c))));
function buildHeader(id,title,format,archive,overrides,maps){
 return {kind,version:1,id,title,format,archive,overrides,maps};
}
async function describe(snapshot){
 const {pack,archive,assigned}=snapshot??{};
 if(!supportsPackageTransfer(pack))throw fail('現在は元ファイル付きの .rmpack / .zip / .sb3 / .rlmap v2 を移せます。');
 if(!bytes(archive)||!archive.byteLength||archive.byteLength>partLimit)throw fail('元のPackageアーカイブがありません。');
 if(!name(pack.title,16384))throw fail('Package名が対応形式ではありません。');
 if(assigned.length>128)throw fail('割当音源は128件までです。');
 const overrides=[],parts=[],seen=new Set();
 for(const row of [...assigned].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
  if(!bytes(row.bytes)||!row.bytes.byteLength||row.bytes.byteLength>partLimit||!name(row.name,255)||
     /[\\\/]/.test(row.name)||typeof row.type!=='string'||!(/^(?:audio\/[A-Za-z0-9+.-]{1,48})?$/.test(row.type))||
     seen.has(row.id))throw fail('対応できない割当音源があります。');
  seen.add(row.id);parts.push(row.bytes);
  overrides.push({id:row.id,name:row.name,type:row.type,size:row.bytes.byteLength,sha256:await digest(row.bytes)});
 }
 const manifest=buildHeader(pack.id,pack.title,pack.sourceFormat,
  {size:archive.byteLength,sha256:await digest(archive)},overrides,await scoreDigests(pack.songs));
 return {manifest,parts:[archive,...parts],proof:await digest(encoder.encode(JSON.stringify(manifest)))};
}

export async function packageTransferProof(id,{readSnapshot=readPackageTransferSnapshot}={}){
 try{
  const snapshot=await readSnapshot(id);
  if(!supportsPackageTransfer(snapshot?.pack))return null;
  const {proof}=await describe(snapshot);
  return {proof,pack:snapshot.pack,async audioDigest(song,index){
   const track=packTrackIdentity(id,song,index),assigned=snapshot.assigned.find(row=>row.id===track?.id);
   if(assigned)return digest(assigned.bytes);
   const format=snapshot.pack.sourceFormat;
   const archive=new File([snapshot.archive],'Package'+formats[format]);
   const media=snapshot.pack.packageMaps?.[track?.row]?.media;
   const embedded=snapshot.pack.embeddedAudio?.[track?.row];
   const recording=media?await readPackagedAudio(archive,media):embedded?await readScratchAudio(archive,embedded):null;
   return recording?digest(await recording.arrayBuffer()):null;
  }};
 }catch{return null;}
}

export async function listPackageTransferCandidates(){
 return (await readPacks()).filter(supportsPackageTransfer)
  .map(({id,title,songs,sourceFormat})=>({id,title,maps:songs.length,format:formats[sourceFormat]}));
}

export async function exportPackageTransfer(id,{readSnapshot=readPackageTransferSnapshot}={}){
 const snapshot=await readSnapshot(id);
 const {manifest,parts}=await describe(snapshot);
 const header=encoder.encode(JSON.stringify(manifest)),prefix=new Uint8Array(12);
 prefix.set(encoder.encode(magic));
 new DataView(prefix.buffer).setUint32(8,header.length,true);
 const result=new Blob([prefix,header,...parts],{type:'application/octet-stream'});
 if(result.size>limit||header.length>1024*1024)throw fail('バックアップの合計が256 MBを超えています。');
 return {blob:result,title:manifest.title};
}
const validPart=x=>Number.isSafeInteger(x?.size)&&x.size>0&&x.size<=partLimit&&shaOk(x.sha256);
export async function readPackageTransfer(file){
 if(!(file instanceof Blob)||file.size<12||file.size>limit)throw fail('256 MB以下のPackageバックアップを選んでください。');
 const prefix=await file.slice(0,12).arrayBuffer();
 try{if(decoder.decode(prefix.slice(0,8))!==magic)throw Error();}
 catch{throw fail('Packageバックアップではありません。');}
 const count=new DataView(prefix).getUint32(8,true);
 if(!count||count>1024*1024||count+12>=file.size)throw fail('ファイルの目次が不正です。');
 let raw;
 try{raw=JSON.parse(decoder.decode(await file.slice(12,12+count).arrayBuffer()));}
 catch{throw fail('ファイルの目次を読み込めません。');}
 if(!own(raw,['kind','version','id','title','format','archive','overrides','maps'])||raw.kind!==kind||raw.version!==1||
    !idOk(raw.id)||!name(raw.title,16384)||!has(raw.format)||!own(raw.archive,['size','sha256'])||
    !validPart(raw.archive)||!Array.isArray(raw.overrides)||raw.overrides.length>128||
    !Array.isArray(raw.maps)||!raw.maps.length||raw.maps.length>4096||!raw.maps.every(shaOk))
  throw fail('Packageの参照が不正です。');
 let offset=12+count;
 const pull=async part=>{
  const end=offset+part.size;
  if(end>file.size)throw fail('ファイルが途中で切れています。');
  const body=file.slice(offset,end);offset=end;
  if(await digest(await body.arrayBuffer())!==part.sha256)throw fail('内容が目次と一致しません。');
  return body;
 };
 const archive=new File([await pull(raw.archive)],'Package'+formats[raw.format]);
 let parsed;
 if(raw.format==='sb3'){
  const project=JSON.parse(await projectText(archive));
  parsed={...parseProject(project),glyphs:importedGlyphsFrom(project)};
 }else if(raw.format==='rlmap-v2'){
  parsed=await readRustLaserMap(archive);
  if(!parsed.nativeArchive)throw fail('譜面の保存形式が一致しません。');
 }else{
  parsed=await readBeatmapPackage(archive);
  if(raw.format==='rmpack-v1'?parsed.packageFormat!=='rmpack':parsed.packageFormat!=='legacy')
   throw fail('Packageの形式と譜面情報が一致しません。');
 }
 const nativeMods=parsed.nativeMods??[];
 const charts=nativeMods.length?parsed.charts.map((chart,index)=>({...chart,nativeSourceIndex:index})):parsed.charts;
 const songs=groupSongs(charts);
 if(!songs.length)throw fail('復元できる譜面がありません。');
 const maps=await scoreDigests(songs);
 if(maps.length!==raw.maps.length||maps.some((value,i)=>value!==raw.maps[i]))throw fail('元の譜面版を復元できません。');
 const expected=new Set(songs.map((song,i)=>packTrackIdentity(raw.id,song,i)?.id));
 const seen=new Set(),audio=[],overrides=[];
 for(const row of raw.overrides){
  if(!own(row,['id','name','type','size','sha256'])||!validPart(row)||!expected.has(row.id)||seen.has(row.id)||
     !name(row.name,255)||/[\\\/]/.test(row.name)||typeof row.type!=='string'||!(/^(?:audio\/[A-Za-z0-9+.-]{1,48})?$/.test(row.type)))
   throw fail('別の譜面の割当音源、または不正な録音があります。');
  const {id,name:label,type,size,sha256}=row;
  audio.push({id,name:label,type,bytes:await (await pull(row)).arrayBuffer()});seen.add(id);
  overrides.push({id,name:label,type,size,sha256});
 }
 if(offset!==file.size)throw fail('目次にないデータが含まれています。');
 overrides.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const manifest=buildHeader(raw.id,raw.title,raw.format,{size:raw.archive.size,sha256:raw.archive.sha256},overrides,maps);
 return {manifest,parsed,songs,archive,audio,proof:await digest(encoder.encode(JSON.stringify(manifest)))};
}

export async function planPackageTransfer(transfer){
 const snapshot=await readPackageTransferSnapshot(transfer.manifest.id);
 if(!snapshot)return {state:'new',maps:transfer.songs.length,audio:transfer.audio.length};
 const local=await packageTransferProof(transfer.manifest.id);
 return {state:local?.proof===transfer.proof?'duplicate':'conflict',maps:transfer.songs.length,audio:transfer.audio.length};
}
export async function applyPackageTransfer(transfer,{validate=validateRecordingBytes}={}){
 const plan=await planPackageTransfer(transfer);
 if(plan.state==='duplicate')return plan;
 if(plan.state==='conflict')throw fail('同じIDの別のPackageは置き換えません。');
 const {manifest,parsed,songs,archive,audio}=transfer;
 const {recordings}=parsed.packageFormat?await preparePackageAudio(parsed,archive,{validate}):
   await preparePackAudio(parsed,{archive,validate});
 for(const row of audio)await validate(row.bytes);
 const pack={id:manifest.id,title:manifest.title,songs,sourceKind:sourceKind(manifest.format),sourceFormat:manifest.format,
  glyphs:parsed.glyphs??[],modRefsKnown:true,nativeMods:parsed.nativeMods??[],embeddedAudio:parsed.embeddedAudio};
 if(parsed.packageFormat)pack.packageMaps=parsed.maps;
 else if(pack.glyphs.length)pack.localGlyphs=true;
 await savePack(pack,archive,{recordings,expectedAbsent:true,assignedAudio:audio});
 return {...plan,state:'added'};
}
