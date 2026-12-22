import {NE_API_ORIGIN,NE_GAME_ORIGIN} from './ne-api-origin.mjs';
import {SCRATCH_RELAY_READ,scratchID,scratchImageURL,studioQuery,isStudioSnapshot} from './scratch-relay.mjs';
import {studioCardMetadata} from './studio.mjs';
import {relayRevision,relayMapHandle} from './map-release-proof.mjs';

export const MAP_SEARCH_SOURCES=Object.freeze(['all','scratch','ne']);
export const MAP_SEARCH_GAMES=Object.freeze(['all','relaser','nelaser','nodenote']);
export const MAP_SEARCH_SORTS=Object.freeze(['relevance','rating']);
export const MAP_RECENT_ORDERS=Object.freeze(['latest','popular']);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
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
 if(!raw||!['scratch','ne'].includes(raw.source)||source!=='all'&&raw.source!==source||
  !relayRevision(raw.revision)||!relayMapHandle(raw)||raw.key!==[raw.source,raw.id,raw.revision,raw.mapKey].join(':')||
  !MAP_SEARCH_GAMES.slice(1).includes(raw.game)||game!=='all'&&raw.game!==game||
  !Array.isArray(raw.difficulties)||!raw.difficulties.length)return null;
 const nullableText=v=>v===null||typeof v==='string'&&v.trim().length>0;
 if(raw.difficulties.length>128)return null;
 const difficulties=raw.difficulties.map(x=>Number.isSafeInteger(x?.ordinal)&&x.ordinal>=0&&nullableText(x.name)&&
   (nullableText(x.level)||typeof x.level==='number'&&Number.isFinite(x.level))?
    {ordinal:x.ordinal,name:x.name,level:x.level===null?null:String(x.level)}:null);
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
 const info={...identity,game:raw.game,rating,popularity,publishedAt};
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
