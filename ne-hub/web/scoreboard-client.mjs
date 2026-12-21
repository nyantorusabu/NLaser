import {validRankedChartId} from './score-submission.mjs';
import {validateReplay} from './replay.mjs';

export const SCOREBOARDS='/api/v1/scoreboards';
export const boardPageSize=20;
export class BoardError extends Error{constructor(status,code){super(code);this.status=status;this.code=code;}}
const idOkay=id=>Number.isSafeInteger(id)&&id>0;
const idxOk=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const urlFor=id=>SCOREBOARDS+'/'+encodeURIComponent(id)+'/entries';
const pageQuery=offset=>'?limit='+boardPageSize+'&offset='+offset;
async function get(path,signal,send){
 const r=await send(path,{credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',signal,headers:{Accept:'application/json'}});
 if(!r.headers.get('content-type')?.toLowerCase().includes('application/json'))throw new BoardError(r.ok?503:r.status,'board_unavailable');
 let data;try{data=await r.json();}catch{throw new BoardError(502,'board_unavailable');}
 if(!r.ok)throw new BoardError(r.status,data?.code??'board_unavailable');
 return data;
}
const check=(predicate)=>{if(!predicate)throw new BoardError(502,'bad_board_response');};
const pageValid=(p,items,offset)=>Array.isArray(items)&&items.length<=boardPageSize&&
 (p.nextOffset===null||(items.length===boardPageSize&&p.nextOffset===offset+boardPageSize));
export function createScoreboardClient(send=globalThis.fetch){
 const client={
  async list(offset=0,signal){
   check(idxOk(offset,0,999999));const p=await get(SCOREBOARDS+pageQuery(offset),signal,send);
   check(pageValid(p,p?.scoreboards,offset)&&p.scoreboards.every(b=>validRankedChartId(b?.rankedChartId)&&typeof b.title==='string'&&typeof b.difficulty==='string'));
   return p;
  },
  async entries(id,offset=0,signal){
   check(validRankedChartId(id)&&idxOk(offset,0,999999));const p=await get(urlFor(id)+pageQuery(offset),signal,send);
   check(pageValid(p,p?.entries,offset)&&p.entries.every((r,i)=>r?.rankedChartId===id&&r.position===offset+i+1&&idOkay(r.submissionId)&&
    idxOk(r.score,0,1000000)&&['F','C','B','A','S','SS','EX','AJ'].includes(r.rank)&&
    Number.isFinite(r.justPercent)&&r.justPercent>=0&&r.justPercent<=100&&Array.isArray(r.counts)&&r.counts.length===3&&r.counts.every(n=>idxOk(n,0,16777216))));
   return p;
  },
  async replayRecord(id,submissionId,signal){
   check(validRankedChartId(id)&&idOkay(submissionId));
   const p=await get(urlFor(id)+'/'+submissionId+'/replay',signal,send);
   check(p?.rankedChartId===id&&p.submissionId===submissionId&&validateReplay(p.replay));
   return p;
  },
  async replay(id,submissionId,signal){return (await client.replayRecord(id,submissionId,signal)).replay;}
 };
 return client;
}
