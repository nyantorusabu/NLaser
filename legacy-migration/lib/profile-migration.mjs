import {replayChartDigest,validateReplay} from './replay.mjs';
import {isImportedPackId,packTrackIdentity} from './pack-library.mjs';
import {listReplayHistory,readReplay,mergeReplayMigration,readReplayMigration} from './replay-library.mjs';

import {playRecordKey} from './play-records.mjs';
import {packageTransferProof} from './package-migration.mjs';

const kind='ne013-portable-profile',limit=64*1024*1024,maxReplays=500;
const scorePrefix='rustlaser-play-record-v1:',edit='rustlaser-edit-style',legacyEdit='rustlaser-editor-style';
const json=x=>{try{return JSON.parse(x);}catch{return null;}};
const within=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
const integer=(x,a,b)=>Number.isSafeInteger(x)&&within(x,a,b);
const one=(...values)=>x=>values.includes(x)?x:null;
const number=(a,b,whole=false)=>x=>typeof x==='string'&&/^-?\d+(\.\d+)?$/.test(x)&&(whole?integer:within)(+x,a,b)?String(+x):null;
const flag=one('0','1');
const validators={
 'rustlaser-offset':number(-500,500),
 'rustlaser-scroll-speed':number(1,9),
 'rustlaser-sfx-offset':number(-200,200,true),
 'rustlaser-touch-enabled':flag,
 'rustlaser-touch-layout':one('fixed','equal','dynamic'),
 'rustlaser-screen-mode':x=>x==='full'?'native':one('scratch','native')(x),
 'rustlaser-ui-style':one('nelaser','nodenote'),
 [edit]:one('re013','ne013','nodenote'),
 'rustlaser-just-percent-display':flag,
 'rustlaser-timing-bar-display':flag,
 'rustlaser-practice-mode':one('off','fc','aj'),
 'rustlaser-skip-intro-ms':number(0,9999000,true),
 'nelaser-replay-keep':number(0,Number.MAX_SAFE_INTEGER,true),
 'nelaser-replay-webm-height-v1':one('360','720','1080'),
 'rustlaser-lane-keys':raw=>{
  const x=json(raw);
  return Array.isArray(x)&&x.length===4&&new Set(x).size===4&&x.every(k=>
   typeof k==='string'&&/^(?:Key[A-Z]|Digit[0-9]|Arrow(?:Left|Up|Right|Down)|Space)$/.test(k))?JSON.stringify(x):null;
 },
 'rustlaser-audio-volume':raw=>{
  const x=json(raw);
  return x&&integer(x.music,0,100)&&integer(x.sfx,0,100)?JSON.stringify({music:x.music,sfx:x.sfx}):null;
 },
};
const idx=x=>integer(x,0,Number.MAX_SAFE_INTEGER);
const packageId=x=>x==='original'||isImportedPackId(x)&&x.length<=140&&/^[A-Za-z0-9_:.-]+$/.test(x);
const text=(x,cap)=>typeof x==='string'&&x.length<=cap&&!/[\u0000-\u001f]/.test(x);
const revision=x=>typeof x==='string'&&/^[A-Za-z0-9._-]{1,160}$/.test(x);
const ranks=new Set(['F','C','B','A','S','SS','EX','AJ']);
const err=message=>Error('Ne:013移行：'+message);
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function owner(key){
 if(typeof key!=='string'||!key.startsWith(scorePrefix)||key.length>25000)return null;
 const x=json(key.slice(scorePrefix.length));
 if(!Array.isArray(x)||![6,7].includes(x.length))return null;
 const [pack,row,ordinal,title,difficulty,rev,variant]=x;
 return packageId(pack)&&idx(row)&&idx(ordinal)&&text(title,16384)&&text(difficulty,4096)&&
  (x.length===6?revision(rev):['timing','edited'].includes(rev)&&revision(variant))?pack:null;
}
function score(value){
 if(!Array.isArray(value)||![3,4].includes(value.length))return null;
 const [best,rank,plays,just]=value;
 return integer(best,0,1000000)&&ranks.has(rank)&&integer(plays,1,Number.MAX_SAFE_INTEGER)&&
  (value.length===3||within(just,0,100))?[...value]:null;
}
function sanitizeReplay(item,replay){
 if(!validateReplay(replay)||!item||typeof item.id!=='string'||!/^[0-9]{16}-[a-f0-9-]{36}$/.test(item.id)||
    !integer(item.finishedMs,0,8640000000000000)||!item.id.startsWith(String(item.finishedMs).padStart(16,'0')+'-')||
    item.score!==replay.result.score||item.rank!==replay.result.rank)return null;
 const at=item.locator;
 if(!at||!packageId(at.packId)||!idx(at.row)||!idx(at.ordinal)||!text(at.title,16384)||!text(at.difficulty,4096)||
    !(at.originalId===null||idx(at.originalId))||
    !(at.audioDigest===null||typeof at.audioDigest==='string'&&/^[a-f0-9]{64}$/.test(at.audioDigest)))return null;
 const {packId,row,ordinal,title,difficulty,originalId,audioDigest}=at;
 const locator={packId,row,ordinal,title,difficulty,originalId,audioDigest};
 if(Array.isArray(at.pickerTiming)&&at.pickerTiming.length===2&&within(at.pickerTiming[0],Number.MIN_VALUE,1000)&&within(at.pickerTiming[1],-120000,120000))
  locator.pickerTiming=[...at.pickerTiming];
 const {kind,version,judgeVersion,chartDigest,options,frames,pauses,result}=replay;
 const {inputOffsetMs,skipMs,skipBeforeMs,sfxOffsetMs}=options;
 const {score,rank,counts,justPercent}=result;
 return {item:{id:item.id,finishedMs:item.finishedMs,locator,score,rank},
  replay:{kind,version,judgeVersion,chartDigest,options:{inputOffsetMs,skipMs,skipBeforeMs,sfxOffsetMs},
    frames,pauses,result:{score,rank,counts,justPercent}}};
}
function parse(x){
 if(!x||x.kind!==kind||x.version!==1||!sha(x.catalogueEdition)||!x.settings||typeof x.settings!=='object'||Array.isArray(x.settings)||
    !Array.isArray(x.scores)||x.scores.length>10000||!Array.isArray(x.replays)||x.replays.length>maxReplays||
    Object.keys(x).some(k=>!['kind','version','catalogueEdition','settings','scores','replays','packageProofs'].includes(k))||
    (x.packageProofs!==undefined&&(!Array.isArray(x.packageProofs)||x.packageProofs.length>128)))
  throw err('対応する端末設定・記録バックアップではありません。');
 const settings={},scores=[],replays=[],seen=new Set();
 for(const [key,value] of Object.entries(x.settings)){
  const safe=Object.hasOwn(validators,key)&&typeof value==='string'&&value.length<=2048&&validators[key](value);
  if(typeof safe!=='string')throw err('対象外の設定、または値が含まれています。');
  settings[key]=safe;
 }
 for(const row of x.scores){
  if(!Array.isArray(row)||row.length!==2||!owner(row[0])||seen.has(row[0])||!score(row[1]))
   throw err('スコアの書式または重複が不正です。');
  seen.add(row[0]);scores.push([row[0],score(row[1])]);
 }
 for(const row of x.replays){
  const r=sanitizeReplay(row?.item,row?.replay);
  if(!r||seen.has(r.item.id))throw err('リプレイの書式・判定版が不正か、重複しています。');
  seen.add(r.item.id);replays.push(r);
 }
 const packageProofs=[],seenPackages=new Set();
 for(const row of x.packageProofs??[]){
  if(!Array.isArray(row)||row.length!==2||row[0]==='original'||!packageId(row[0])||!sha(row[1])||seenPackages.has(row[0]))
   throw err('Package版の証明が不正か、重複しています。');
  seenPackages.add(row[0]);packageProofs.push([...row]);
 }
 return {kind,version:1,catalogueEdition:x.catalogueEdition,settings,scores,replays,packageProofs};
}
export async function readProfileMigration(file){
 if(!(file instanceof Blob)||!file.size||file.size>limit)throw err('64 MB以下のバックアップを選んでください。');
 return parse(json(await file.text()));
}
export async function exportProfileMigration({storage=globalThis.localStorage,factory,catalogueEdition,
 readPackageProof=packageTransferProof,includePackageScore=()=>true,includeReplays=true}={}){
 const settings={},scores=[],replays=[];
 for(const [key,read] of Object.entries(validators)){
  const raw=storage.getItem(key)??(key===edit?storage.getItem(legacyEdit):null),safe=typeof raw==='string'?read(raw):null;
  if(typeof safe==='string')settings[key]=safe;
 }
 for(let i=0;i<storage.length;i++){
  const key=storage.key(i);
  const id=owner(key);
  if(!id||id!=='original'&&!includePackageScore(id))continue;
  const value=score(json(storage.getItem(key)));
  if(value)scores.push([key,value]);
 }
 if(includeReplays)for(let cursor=null;;){
  const page=await listReplayHistory(32,cursor,factory);
  for(const item of page){
   const r=sanitizeReplay(item,await readReplay(item.id,factory));
   if(!r)throw err('対応外のリプレイがあります。元のデータは未変更です。');
   replays.push(r);if(replays.length>maxReplays)throw err('リプレイは500件までです。');
  }
  if(page.length<32)break;cursor=page.at(-1).id;
 }
 const owners=new Set([...scores.map(([key])=>owner(key)),...replays.map(row=>row.item.locator.packId)]);
 const packageProofs=[];
 owners.delete('original');
 if(owners.size>128)throw err('Packageの記録は1ファイルにつき128件までです。');
 for(const id of owners){
  const local=await readPackageProof(id);
  if(local)packageProofs.push([id,local.proof]);
 }
 const out=new Blob([JSON.stringify(parse({kind,version:1,catalogueEdition,settings,scores,replays,packageProofs}))],{type:'application/json'});
 if(out.size>limit)throw err('バックアップが64 MBを超えています。');
 return out;
}
function mergeScore(a,b){
 if(!a)return b;
 const out=[Math.max(a[0],b[0]),b[0]>a[0]?b[1]:a[1],Math.max(a[2],b[2])];
 if(a.length===4||b.length===4)out.push(Math.max(a[3]??0,b[3]??0));
 return out;
}
async function buildPlan(profile,storage,{catalogueEdition,scoreKeys,originalReplayDigests,readPackageProof=packageTransferProof}){
 const packs=new Map();
 for(const [id,proof] of profile.packageProofs??[]){
  const local=await readPackageProof(id);
  if(local?.proof!==proof)continue;
  const keys=new Set(local.pack.songs.flatMap(song=>song.charts.map(c=>playRecordKey(id,song,c,null))));
  packs.set(id,{...local,keys});
 }
 const sameCatalogue=profile.catalogueEdition===catalogueEdition;
 const report={settings:0,scores:0,kept:0,unresolved:0},writes=[],replays=[];
 for(const [key,value] of Object.entries(profile.settings)){
  const before=storage.getItem(key);
  if(before!==null||key===edit&&storage.getItem(legacyEdit)!==null){report.kept++;continue;}
  writes.push({key,before,value});report.settings++;
 }
 for(const [key,value] of profile.scores){
  const id=owner(key);
  if(id==='original'?(!sameCatalogue||!scoreKeys?.has(key)):!packs.get(id)?.keys.has(key)){report.unresolved++;continue;}
  const before=storage.getItem(key),merged=JSON.stringify(mergeScore(score(json(before)),value));
  if(merged!==before){writes.push({key,before,value:merged});report.scores++;}
 }
 const extraReplays=new Map();
 async function matchesCustom(record,local){
  const {locator}=record.item;
  if(!local||locator.originalId!==null||!sha(locator.audioDigest))return false;
  const key=JSON.stringify([locator.packId,locator.row,locator.ordinal,locator.audioDigest,record.replay.chartDigest]);
  if(extraReplays.has(key))return extraReplays.get(key);
  const sheets=local.pack.songs;
  for(const [index,song] of sheets.entries()){
   const track=packTrackIdentity(locator.packId,song,index),chart=song.charts[locator.ordinal];
   if(track?.row===locator.row&&chart&&await replayChartDigest(chart)===record.replay.chartDigest){
    const verified=await local.audioDigest(song,index).catch(()=>null)===locator.audioDigest;
    extraReplays.set(key,verified);return verified;
   }
  }
  extraReplays.set(key,false);return false;
 }
 for(const row of profile.replays){
  const {packId,originalId}=row.item.locator;
  if(packId==='original'?(sameCatalogue&&originalReplayDigests?.get(originalId)===row.replay.chartDigest):
   await matchesCustom(row,packs.get(packId)))replays.push(row);
  else report.unresolved++;
 }
 return {report,writes,replays};
}
export async function planProfileMigration(profile,{storage=globalThis.localStorage,factory,...sources}={}){
 const {report,replays}=await buildPlan(profile,storage,sources);
 const existing=await readReplayMigration(replays.map(row=>row.item.id),factory);
 const result={...report,replays:0,duplicate:0,conflicts:0};
 for(const row of replays){
  const old=existing.get(row.item.id);
  if(!old){result.replays++;continue;}
  const previous=sanitizeReplay(old.item,old.replay);
  if(previous&&JSON.stringify(previous)===JSON.stringify(row))result.duplicate++;else result.conflicts++;
 }
 return result;
}
export async function applyProfileMigration(profile,{storage=globalThis.localStorage,factory,...sources}={}){
 const {report,writes,replays}=await buildPlan(profile,storage,sources),committed=[];
 try{
  for(const row of writes){
   if(storage.getItem(row.key)!==row.before)throw err('別画面のデータが変わりました。やり直してください。');
   storage.setItem(row.key,row.value);committed.push(row);
  }
  const result=await mergeReplayMigration(replays,factory);
  return {...report,replays:result.added,skippedReplays:result.skipped};
 }catch(error){
  for(const row of committed.reverse())if(storage.getItem(row.key)===row.value){
   if(row.before===null)storage.removeItem(row.key);else storage.setItem(row.key,row.before);
  }
  throw error;
 }
}
