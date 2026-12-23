import {NE_API_ORIGIN,NE_GAME_ORIGIN} from './ne-api-origin.mjs';
import {SCRATCH_RELAY_READ,scratchID,scratchImageURL,studioQuery,isStudioSnapshot} from './scratch-relay.mjs';
import {studioCardMetadata} from './studio.mjs';
import {relayRevision,relayMapHandle} from './map-release-proof.mjs';

export const MAP_SEARCH_SOURCES=Object.freeze(['all','scratch','ne']);
export const MAP_SEARCH_GAMES=Object.freeze(['all','relaser','nodenote']);
export const MAP_SEARCH_SORTS=Object.freeze(['relevance','rating']);
export const MAP_RECENT_ORDERS=Object.freeze(['latest','popular']);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const chartDigest=/^[0-9a-f]{16}$/;
// Per-difficulty chart identity, when the relay provides it: the 16-hex
// note-layout fingerprint (web/play-records.mjs noteLayoutHash — playable
// note geometry and links only, never BPM, offset, events or metadata).
// The relay response carries no such field yet, so rows without it are
// never merged: title alone is not an identity (two different HARD 16
// charts of マシンガンポエムドール share title, difficulty and level but
// have 2300 vs 1589 notes). A malformed digest is dropped, never fatal.
const difficultyDigest=value=>typeof value==='string'&&chartDigest.test(value)?value:null;
export const mapRelayId=id=>typeof id==='string'&&id.length===36&&uuid.test(id);
const versionTag=v=>typeof v==='string'&&v.length>0&&v.length<=64&&v.trim()===v&&!['.','..'].includes(v)&&!/[\\/\x00-\x1f\x7f]/.test(v);
export const HUB_MAP_FORMATS=Object.freeze(['rlmap','rlpack','ndnt']);

export function hubMapPaths(id,version){
 if(!mapRelayId(id)||version!==undefined&&!versionTag(version))throw new TypeError('作品・版の指定が無効です。');
 const root='/api/hub/catalog/'+id,detail=version===undefined?root:root+'/versions/'+encodeURIComponent(version);
 return {root,detail, ...(version!==undefined?{file:detail+'/file'}:{})};
}
export function publicMapOptions(origin=globalThis.location?.origin){
 // Only the deployed game origin can carry its Ne:Server session. Scratch
 // imports and Scratch-only searches never carry a Ne session.
 return {...SCRATCH_RELAY_READ,credentials:origin===NE_GAME_ORIGIN?'include':'omit'};
}
function card(raw,source,game){
 // Ne:Laser is the player, not a game: a chart tagged 'nelaser' is a
 // Re:Laser chart (the live relay returns none — verified 0 nelaser
 // entries in search and recent — so this only guards a mis-tag).
 const entryGame=raw?.game==='nelaser'?'relaser':raw?.game;
 if(!raw||!['scratch','ne'].includes(raw.source)||source!=='all'&&raw.source!==source||
  !relayRevision(raw.revision)||!relayMapHandle(raw)||raw.key!==[raw.source,raw.id,raw.revision,raw.mapKey].join(':')||
  !MAP_SEARCH_GAMES.slice(1).includes(entryGame)||game!=='all'&&entryGame!==game||
  !Array.isArray(raw.difficulties)||!raw.difficulties.length)return null;
 const nullableText=v=>v===null||typeof v==='string'&&v.trim().length>0;
 if(raw.difficulties.length>128)return null;
 const difficulties=raw.difficulties.map(x=>Number.isSafeInteger(x?.ordinal)&&x.ordinal>=0&&nullableText(x.name)&&
   (nullableText(x.level)||typeof x.level==='number'&&Number.isFinite(x.level))?
    {ordinal:x.ordinal,name:x.name,level:x.level===null?null:String(x.level),
     ...(difficultyDigest(x.chartDigest)?{chartDigest:difficultyDigest(x.chartDigest)}:{})}:null);
 if(difficulties.some(x=>x===null)||new Set(difficulties.map(x=>x.ordinal)).size!==difficulties.length)return null;
 const identity={revision:raw.revision,mapKey:raw.mapKey,position:raw.position,sourceRow:raw.sourceRow,difficulties,
  parentTitle:typeof raw.parentTitle==='string'?raw.parentTitle:''};
 const rate=raw.rating;
 const rating=Number.isSafeInteger(rate?.count)&&rate.count>0&&Number.isFinite(rate.average)&&rate.average>=1&&rate.average<=5?
  {average:rate.average,count:rate.count}:null;
 const per=raw.popularity,metric=raw.source==='scratch'?'scratch_loves':'ne_ratings_count';
 const popularity=per?.metric===metric&&Number.isSafeInteger(per.value)&&per.value>=0?{metric,value:per.value}:null;
 const publishedAt=typeof raw.publishedAt==='string'&&raw.publishedAt.length<=28&&Number.isFinite(Date.parse(raw.publishedAt))?
  raw.publishedAt:null;
 const info={...identity,game:entryGame,rating,popularity,publishedAt};
 if(raw.source==='scratch'){
  if(!scratchID(raw.id)||raw.detailUrl!=='/api/relay/scratch/projects/'+raw.id)return null;
  const x=studioCardMetadata(raw);
  return x&&{...x,...info,source:'scratch',key:raw.key};
 }
 if(!mapRelayId(raw.id)||!versionTag(raw.version)||!HUB_MAP_FORMATS.includes(raw.format)||
    typeof raw.title!=='string'||!raw.title.trim())return null;
 const paths=hubMapPaths(raw.id,raw.version);
 if(raw.detailUrl!==paths.root||raw.downloadUrl!==paths.file)return null;
 const author=typeof raw.author==='string'?raw.author:'';
 return {...info,key:raw.key,id:raw.id,title:raw.title,author,cardAuthor:Array.from(author).slice(0,16).join(''),
  source:'ne',format:raw.format,version:raw.version,downloadUrl:paths.file,thumbnail:null,avatar:null};
}
export const mapImageURL=scratchImageURL;

const count=n=>Number.isSafeInteger(n)&&n>=0;
const coverage=(data,fields)=>{
 if(!data||!fields.every(f=>count(data[f])))return null;
 return Object.fromEntries(fields.map(f=>[f,data[f]]));
};
export const relayDifficultyLabel=({name,level})=>name===null&&level===null?'—':(name??'—')+' '+(level??'—');
// Same name and level, different chart data: show how many distinct charts
// hide behind one label (e.g. HARD 16（2種）). Entries without a digest
// cannot be told apart, so each counts as its own kind.
export function relayDifficultySummary(difficulties){
 const groups=new Map();
 for(const d of difficulties??[]){
  const label=relayDifficultyLabel(d),key=label;
  if(!groups.has(key))groups.set(key,{label,kinds:new Set()});
  groups.get(key).kinds.add(d?.chartDigest??Symbol());
 }
 return [...groups.values()].map(({label,kinds})=>kinds.size>1?`${label}（${kinds.size}種）`:label).join(' / ');
}
// One Package's display name in a merged row: its project title when it
// names the project, otherwise its author handle.
export const relayPackageName=row=>{
 const parent=typeof row?.parentTitle==='string'?row.parentTitle.trim():'';
 if(parent&&parent!==row?.title)return parent;
 const author=row?.cardAuthor||row?.author||'';
 return author?`@${author}`:'';
};
// The package names of a merged row, base first: the representative row
// itself, then each variant. Names that collide get their author appended
// so every name still leads to exactly one Package. Null when the row is
// not merged.
export function relayPackageNames(project){
 if(!Array.isArray(project?.variants)||!project.variants.length)return null;
 const rows=[project,...project.variants];
 const names=rows.map(row=>({name:relayPackageName(row),row}));
 const counts=new Map();
 for(const {name} of names)counts.set(name,(counts.get(name)??0)+1);
 for(const entry of names)if(counts.get(entry.name)>1){
  const author=entry.row.cardAuthor||entry.row.author||'';
  entry.name=author?`${entry.name} @${author}`:entry.name;
 }
 return names;
}
export function relayMergedSummary(project){
 const names=relayPackageNames(project);
 if(!names)return null;
 return `同じ譜面 他${names.length-1}件：${names.map(n=>n.name).join('、')}`;
}
// Collapse search rows that are the same chart under one digest into one
// row. Rows are merged only when they share a game, a title and at least
// one per-difficulty chart digest; rows without any digest are never merged
// (title alone is not an identity), and a row joins a merge only when all
// of its difficulties carry a digest, so a partially indexed row never
// hides a chart it does not share. The representative is the most popular
// Package (relay popularity value; a missing value ranks last), then the
// most difficulties, then the earliest published. Difficulties union by
// digest; each keeps the projects that provide it. Variants keep their
// full rows so a later merge over accumulated pages re-derives the same
// result: dedupeRelayMaps is idempotent.
export function dedupeRelayMaps(projects){
 const flat=[];
 const seen=new Set();
 const strip=row=>{
  const {variants,...rest}=row;
  return {...rest,difficulties:(row.difficulties??[]).map(d=>{
   const {sources,...kept}=d;
   return kept;
  })};
 };
 for(const row of projects??[]){
  if(!row||typeof row.key!=='string')continue;
  const parts=[strip(row),...(Array.isArray(row.variants)?row.variants:[])];
  for(const part of parts){
   if(seen.has(part.key))continue;
   seen.add(part.key);flat.push(part);
  }
 }
 const groups=new Map();
 for(const [index,row] of flat.entries()){
  const key=`${row.game}\0${row.title}`;
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({row,index});
 }
 const popularity=row=>Number.isSafeInteger(row.popularity?.value)?row.popularity.value:-1;
 const publishedAt=row=>{const t=Date.parse(row.publishedAt??'');return Number.isFinite(t)?t:Infinity;};
 const digests=row=>new Set((row.difficulties??[]).map(d=>d.chartDigest).filter(Boolean));
 const out=[];
 for(const members of groups.values()){
  // Connected components over shared digests; digest-less rows stand alone.
  const parent=members.map((_,i)=>i);
  const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
  const union=(a,b)=>{a=find(a);b=find(b);if(a!==b)parent[a]=b;};
  const byDigest=new Map();
  members.forEach(({row},i)=>{
   for(const digest of digests(row)){
    if(byDigest.has(digest))union(i,byDigest.get(digest));
    else byDigest.set(digest,i);
   }
  });
  const components=new Map();
  members.forEach((member,i)=>{
   const root=find(i),key=`${member.row.game}\0${member.row.title}\0${root}`;
   if(!components.has(key))components.set(key,[]);
   components.get(key).push(member);
  });
  for(const component of components.values()){
   const mergeable=component.filter(({row})=>{
    const ds=row.difficulties??[];
    return ds.length>0&&ds.every(d=>d.chartDigest);
   });
   const standalone=component.filter(({row})=>{
    const ds=row.difficulties??[];
    return !(ds.length>0&&ds.every(d=>d.chartDigest));
   });
   // Rows that cannot merge stay as they are, in input order.
   for(const member of standalone)out.push(member);
   if(!mergeable.length)continue;
   if(mergeable.length===1){out.push(mergeable[0]);continue;}
   const ranked=[...mergeable].sort((a,b)=>
    popularity(b.row)-popularity(a.row)||
    (b.row.difficulties.length-a.row.difficulties.length)||
    publishedAt(a.row)-publishedAt(b.row)||
    a.index-b.index);
   const rep=ranked[0].row;
   const firstIndex=Math.min(...mergeable.map(m=>m.index));
   const difficultyByDigest=new Map();
   const ordered=[];
   const take=(row)=>{
    for(const d of row.difficulties){
     if(!difficultyByDigest.has(d.chartDigest)){
      const entry={...d,sources:[]};
      difficultyByDigest.set(d.chartDigest,entry);ordered.push(entry);
     }
     const entry=difficultyByDigest.get(d.chartDigest);
     if(!entry.sources.includes(row.key))entry.sources.push(row.key);
    }
   };
   take(rep);
   for(const {row} of mergeable)if(row!==rep)take(row);
   const variants=mergeable.filter(({row})=>row!==rep).map(({row})=>row);
   out.push({row:{...rep,difficulties:ordered,variants},index:firstIndex});
  }
 }
 return out.sort((a,b)=>a.index-b.index).map(({row})=>row);
}
// The installed Package id a search row imports as: the Scratch project
// id for scratch rows, the Hub release id for Ne:Hub rows.
export function relayPackId(row){
 if(row?.source==='scratch'&&typeof row.id==='number')return 'studio:'+row.id;
 if(row?.source==='ne'&&typeof row.id==='string'&&typeof row.version==='string')
  return 'local:hub:'+row.id+':'+encodeURIComponent(row.version);
 return null;
}
// One Package's display name in the Package view: its project title when
// known, otherwise the author handle (scratch) or the map title (Ne:Hub,
// where each catalogue item is its own Package).
export function relayPackageTitle(row){
 const parent=typeof row?.parentTitle==='string'?row.parentTitle.trim():'';
 if(parent)return parent;
 if(row?.source==='ne')return row?.title??'';
 const author=row?.cardAuthor||row?.author||'';
 return author?`@${author}`:(row?.title??'');
}
// Group fetched rows by Package (one Scratch project, or one Ne:Hub item),
// in first-appearance order. Each group keeps its rows in fetched order;
// a row belongs to exactly one Package.
export function groupRelayPackages(projects){
 const groups=new Map();
 for(const row of projects??[]){
  if(!row||typeof row.key!=='string')continue;
  const key=`${row.source}:${row.id}`;
  if(!groups.has(key))groups.set(key,{key,source:row.source,id:row.id,
   name:relayPackageTitle(row),author:row.author??'',cardAuthor:row.cardAuthor??'',rows:[]});
  const group=groups.get(key);
  if(!group.rows.some(r=>r.key===row.key))group.rows.push(row);
 }
 return [...groups.values()];
}
export function relayCoverageNotices({scratchState,scratchCoverage,neCoverage,source,game}){
 const notices=[];
 if(source!=='ne'&&['all','relaser'].includes(game)){
  if(scratchState==='stale')notices.push('Scratchは前回の検索データを表示中');
  if(scratchCoverage?.pending>0)notices.push('Scratch：未確認 '+scratchCoverage.pending+'件');
 }
 if(source!=='scratch'&&game!=='relaser'){
  if(neCoverage?.backlog>0)notices.push('Ne:Hub全体：未索引 '+neCoverage.backlog+'件');
  if(neCoverage?.unsupported>0)notices.push('Ne:Hub全体：検索対象外 '+neCoverage.unsupported+'件');
 }
 return notices;
}

export async function relayMapPage(getJson,{source='all',game='all',sort='relevance',order='latest',q='',cursor,signal}={}){
 if(!MAP_SEARCH_SOURCES.includes(source)||!MAP_SEARCH_GAMES.includes(game)||!MAP_SEARCH_SORTS.includes(sort)||
    !MAP_RECENT_ORDERS.includes(order)||cursor!==undefined&&!isStudioSnapshot(cursor))throw new TypeError('検索条件が無効です。');
 const query=studioQuery(q),path=query?'/api/relay/maps':'/api/relay/maps/recent';
 const params=new URLSearchParams({source,game,...(query?{q:query,sort}:{order}),limit:'24'});
 if(cursor!==undefined)params.set('cursor',cursor);
 const raw=await getJson(NE_API_ORIGIN+path+'?'+params,1_000_000,15000,
  {...(source==='scratch'?SCRATCH_RELAY_READ:publicMapOptions()),signal});
 if(!Array.isArray(raw?.items)||raw.items.length>24||!(raw.nextCursor===null||isStudioSnapshot(raw.nextCursor))||
    cursor!==undefined&&raw.nextCursor===cursor||
    !['ready','stale','unavailable'].includes(raw.scratchIndex?.state))throw Error('譜面検索の応答が無効です。');
 const scratch=coverage(raw.scratchIndex.coverage,['total','analyzed']);
 const ne=coverage(raw.neIndex,['total','indexed','backlog','unsupported']);
 const scratchCoverage=scratch&&scratch.analyzed<=scratch.total?
  {...scratch,pending:scratch.total-scratch.analyzed}:null;
 const neCoverage=ne&&ne.indexed+ne.backlog+ne.unsupported===ne.total?ne:null;
 return {projects:raw.items.map(x=>card(x,source,game)).filter(Boolean),nextCursor:raw.nextCursor,
  exhausted:raw.nextCursor===null,scratchState:raw.scratchIndex.state,scratchCoverage,neCoverage};
}
