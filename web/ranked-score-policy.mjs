// Worker-free deployment trust boundary. No URL, mode, headers or credentials
// from page/query/manifest can redirect these authenticated requests.
export const RANKED_GAME_ORIGIN='https://game.nyaitter.jp';
export const RANKED_API_ORIGIN='https://ne-api.nyaitter.jp';
const post=['/api/v1/ranked-play','/api/v1/score-submissions'];
const index='/api/v1/scoreboards';
const board=/^\/api\/v1\/scoreboards\/[a-f0-9]{64}\/entries$/;
const replay=/^\/api\/v1\/scoreboards\/[a-f0-9]{64}\/entries\/[1-9][0-9]{0,15}\/replay$/;
const page=/^limit=(?:[1-9]|[1-4][0-9]|50)&offset=\d{1,6}(?:&judge=note)?$/;
function knownPath(path,method){
 if(typeof path!=='string'||path.length>256||/[^!-~]/.test(path))return false;
 if(method==='POST')return post.includes(path);
 if(method!=='GET')return false;
 const [base,query,...other]=path.split('?');
 if(other.length)return false;
 if(replay.test(base))return query===undefined;
 return (base===index||board.test(base))&&(query===undefined||page.test(query));
}

export function createRankedTransport(enabled,env=globalThis){
 // Runtime pin in addition to the compile-time switch. The old 013 host,
 // local preview, other GitHub Pages and nested redirects never opt in.
 if(enabled!==true||env.location?.origin!==RANKED_GAME_ORIGIN||typeof env.fetch!=='function')return null;
 const fetch=env.fetch.bind(env);
 return (path,{method='GET',body,signal}={})=>{
  if(!knownPath(path,method)||method==='POST'&&typeof body!=='string'||method==='GET'&&body!==undefined)
   throw new TypeError('Unsupported ranked API request');
  return fetch(RANKED_API_ORIGIN+path,{method,signal,...(method==='POST'?{body,headers:{'Content-Type':'application/json'}}:{headers:{Accept:'application/json'}}),
   credentials:'include',mode:'cors',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
 };
}
