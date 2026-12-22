import {validMapHash,validRankRevision} from './map-score-submission.mjs';
import {NOTE_REPLAY_JUDGE_VERSION,replayCanSubmitScore} from './replay.mjs';

export const SCOREBOARDS='/api/v1/scoreboards';
export const boardPageSize=20;
export class BoardError extends Error{constructor(status,code){super(code);this.status=status;this.code=code;}}
const idOkay=id=>Number.isSafeInteger(id)&&id>0;
const idxOk=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const urlFor=id=>SCOREBOARDS+'/'+encodeURIComponent(id)+'/entries';
const pageQuery=(offset,note=false)=>'?limit='+boardPageSize+'&offset='+offset+(note?'&judge=note':'');
async function get(path,signal,send){
 const r=await send(path,{method:'GET',signal});
 if(!r.headers.get('content-type')?.toLowerCase().includes('application/json'))throw new BoardError(r.ok?503:r.status,'board_unavailable');
 let data;try{data=await r.json();}catch{throw new BoardError(502,'board_unavailable');}
 if(!r.ok)throw new BoardError(r.status,data?.code??'board_unavailable');
 return data;
}
const check=(predicate)=>{if(!predicate)throw new BoardError(502,'bad_board_response');};
const pageValid=(p,items,offset)=>Array.isArray(items)&&items.length<=boardPageSize&&
 (p.nextOffset===null||(items.length===boardPageSize&&p.nextOffset===offset+boardPageSize));
const fields=['title','author','difficulty'];
const textFields=value=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>fields.includes(k)&&typeof value[k]==='string'&&value[k].length<=360);
const sourceOkay=s=>s===undefined||s&&['rlmap','rlpack'].includes(s.format)&&validRankRevision(s.workId)&&
 typeof s.title==='string'&&!!s.title.trim()&&s.title.length<=160&&typeof s.version==='string'&&
 !!s.version.trim()&&s.version.length<=64&&idxOk(s.ordinal,0,32767);
const overviewOkay=v=>textFields(v)&&fields.every(k=>Object.hasOwn(v,k));
export function createScoreboardClient(send){
 if(typeof send!=='function')throw new TypeError('A bound ranked transport is required');
 const client={
  async list(offset=0,signal){
   check(idxOk(offset,0,999999));const p=await get(SCOREBOARDS+pageQuery(offset),signal,send);
   check(pageValid(p,p?.scoreboards,offset)&&p.scoreboards.every(b=>validMapHash(b?.rankedChartId)&&b.mapHash===b.rankedChartId&&overviewOkay(b.overview)));
   return p;
  },
  async entries(id,offset=0,signal,{note=false}={}){
   check(validMapHash(id)&&idxOk(offset,0,999999));const p=await get(urlFor(id)+pageQuery(offset,note),signal,send);
   check((!note||p?.replayJudgeVersion===NOTE_REPLAY_JUDGE_VERSION)&&pageValid(p,p?.entries,offset)&&p.mapHash===id&&overviewOkay(p.overview)&&p.entries.every((r,i)=>sourceOkay(r?.source)&&textFields(r?.overviewDifferences)&&r.mapHash===id&&r.rankedChartId===id&&r.position===offset+i+1&&idOkay(r.submissionId)&&
    idxOk(r.score,0,1000000)&&['F','C','B','A','S','SS','EX','AJ'].includes(r.rank)&&
    Number.isFinite(r.justPercent)&&r.justPercent>=0&&r.justPercent<=100&&Array.isArray(r.counts)&&r.counts.length===3&&r.counts.every(n=>idxOk(n,0,16777216))));
   return p;
  },
  async replayRecord(id,submissionId,signal){
   check(validMapHash(id)&&idOkay(submissionId));
   const p=await get(urlFor(id)+'/'+submissionId+'/replay',signal,send);
   check(p?.rankedChartId===id&&p.mapHash===id&&p.submissionId===submissionId&&overviewOkay(p.overview)&&
     sourceOkay(p.source)&&textFields(p.overviewDifferences)&&replayCanSubmitScore(p.replay,{allowNote:p.replayJudgeVersion===NOTE_REPLAY_JUDGE_VERSION})&&p.replay.judgeVersion===(p.replayJudgeVersion??p.replay.judgeVersion)&&p.revision?.chartDigest===p.replay.chartDigest&&
     validMapHash(p.revision.assetRevision)&&validMapHash(p.revision.audioDigest));
   return p;
  },
  async replay(id,submissionId,signal){return (await client.replayRecord(id,submissionId,signal)).replay;}
 };
 return client;
}
