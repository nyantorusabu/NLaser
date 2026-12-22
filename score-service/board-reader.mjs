// One read interface for the game and Ne:Hub; no additional publish/write operation.
import {REPLAY_JUDGE_VERSION} from '../web/replay.mjs';
import {validRankedChartId} from '../web/score-submission.mjs';
const base='/api/v1/scoreboards';
const res=(status,body)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const eligible=b=>b?.public===true&&b.engine==='ne013'&&b.judgeVersion===REPLAY_JUDGE_VERSION&&
  validRankedChartId(b.chartId)&&/^[0-9a-f]{64}$/.test(b.digest)&&typeof b.title==='string'&&typeof b.difficulty==='string';

// Catalog implementation must return only eligible and visible boards, in a stable order.
// authorizeRead preserves the host service's audience/session; not a new anonymous grant.
export function createBoardReader({authorizeRead,lookupPublicBoard,listPublicBoards,store}={}) {
  return async request=>{
    const url=new URL(request.url);
    if(url.pathname!==base&&!url.pathname.startsWith(base+'/'))return res(404,{code:'not_found'});
    if(request.method!=='GET')return res(405,{code:'get_required'});
    if(typeof authorizeRead!=='function'||typeof lookupPublicBoard!=='function'||typeof listPublicBoards!=='function'||
       typeof store?.entries!=='function'||typeof store?.replay!=='function')return res(503,{code:'not_configured'});
    try{
      const viewer=await authorizeRead(request);
      if(!viewer)return res(403,{code:'view_not_allowed'});
      const suffix=url.pathname.slice(base.length),pieces=suffix.slice(1).split('/');
      const rawLimit=url.searchParams.get('limit')??'20',rawOffset=url.searchParams.get('offset')??'0';
      if(!/^[1-9]\d?$/.test(rawLimit)||+rawLimit>50||!/^\d{1,6}$/.test(rawOffset))return res(400,{code:'invalid_page'});
      const limit=+rawLimit,offset=+rawOffset;
      const page=(items,key)=>res(200,{[key]:items.slice(0,limit),nextOffset:items.length>limit?offset+limit:null});
      if(suffix===''){
        const rows=await listPublicBoards({viewer,offset,limit:limit+1,engine:'ne013',judgeVersion:REPLAY_JUDGE_VERSION});
        if(!Array.isArray(rows)||rows.length>limit+1||!rows.every(eligible))return res(503,{code:'catalog_unavailable'});
        return page(rows.map(b=>({rankedChartId:b.chartId,title:b.title,difficulty:b.difficulty})),'scoreboards');
      }
      let id;try{id=decodeURIComponent(pieces[0]);}catch{return res(404,{code:'not_found'});}
      if(!validRankedChartId(id)||pieces[1]!=='entries'||(pieces.length!==2&&(pieces.length!==4||pieces[3]!=='replay')))return res(404,{code:'not_found'});
      const board=await lookupPublicBoard(id,viewer);
      if(!eligible(board)||board.chartId!==id)return res(404,{code:'not_found'});
      if(pieces.length===2)return page(await store.entries(board,limit+1,offset),'entries');
      if(!/^[1-9]\d{0,15}$/.test(pieces[2])||!Number.isSafeInteger(+pieces[2]))return res(404,{code:'not_found'});
      const replay=await store.replay(board,+pieces[2]);
      return replay?res(200,{rankedChartId:id,submissionId:+pieces[2],replay}):res(404,{code:'not_found'});
    }catch{return res(503,{code:'board_unavailable'});}
  };
}
