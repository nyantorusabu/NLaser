// Local same-origin HTTP composition for tests and non-public development.
// The Pages build uses the separate pinned API; no markup can enable it.
import {MAP_SCORE_START_ROUTE} from '../web/map-score-submission.mjs';
import {SCORE_SUBMISSION_ROUTE} from '../web/score-submission.mjs';

const scoreboard='/api/v1/scoreboards';
export function createRankedGameHost({gameFetch,catalogFetch,scoreService,configured=false}={}){
 if(typeof gameFetch!=='function')throw Error('The host must supply the existing game handler');
 const enabled=configured===true&&scoreService?.ready===true;
 return async request=>{
  const {pathname:p}=new URL(request.url);
  if(enabled&&(p===MAP_SCORE_START_ROUTE||p===SCORE_SUBMISSION_ROUTE||p===scoreboard||p.startsWith(scoreboard+'/')))
   return scoreService.fetch(request);
  if(p.startsWith('/api/hub/')&&typeof catalogFetch==='function')return catalogFetch(request);
  return gameFetch(request);
 };
}
