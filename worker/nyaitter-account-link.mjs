const ACCOUNT_BASE='/api/account/nyaitter';
const ACCOUNT_CALLBACK=ACCOUNT_BASE+'/callback';
const ACCOUNT_HEADERS=Object.freeze({
 'cache-control':'private, no-store',
 'referrer-policy':'no-referrer',
 'x-content-type-options':'nosniff',
});
const ACCOUNT_SCOPE='profile:read';
const ACCOUNT_PENDING_MS=5*60*1000;
const ACCOUNT_STATE=/^[A-Za-z0-9_-]{43}$/;
const ACCOUNT_CODE=/^authcode_[0-9a-f]{64}$/;
const ACCOUNT_REQUEST=/^req_[0-9a-f]{48}$/;
const ACCOUNT_MAX_JSON=16*1024;
const accountUnavailable=Object.freeze({available:false,linked:false});
const accountUnlinked=Object.freeze({available:true,linked:false});

function accountUrl(value){
 if(typeof value!=='string'||value.length>2048)return null;
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&!url.username&&!url.password&&url.href===value?url:null;
 }catch{return null;}
}
function accountConfig(config){
 const game=accountUrl(config?.gameOrigin+'/');
 const api=accountUrl(config?.nyaitterApiBase);
 const page=accountUrl(config?.nyaitterAuthorizePage);
 if(!game||game.pathname!=='/'||game.search||game.hash||game.origin!==config.gameOrigin||
    !api||api.search||api.hash||!/^\/(?:api|server)$/.test(api.pathname)||
    !page||page.search||page.hash||!page.pathname.endsWith('/')||
    game.origin===api.origin||game.origin===page.origin||
    typeof config.appId!=='string'||!/^[A-Za-z0-9_.-]{1,128}$/.test(config.appId)||
    typeof config.appName!=='string'||!config.appName.trim()||config.appName.length>100||
    typeof config.apiToken!=='string'||!/^[!-~]{1,512}$/.test(config.apiToken))return null;
 const callback=accountUrl(config.callback);
 if(!callback||callback.origin!==game.origin||callback.search||callback.hash||!callback.pathname.endsWith(ACCOUNT_CALLBACK))return null;
 return {gameOrigin:game.origin, apiBase:api.href, page:page.href, appId:config.appId,
  appName:config.appName, apiToken:config.apiToken, callback:callback.href};
}
function accountJson(value,status=200,extra){
 return Response.json(value,{status,headers:{...ACCOUNT_HEADERS,...extra}});
}
function accountReturn(gameOrigin,mountPath,outcome){
 return new Response(null,{status:303,headers:{
  ...ACCOUNT_HEADERS,location:gameOrigin+mountPath+'?nyaitter-link='+outcome,
 }});
}
function accountSingleParam(params,key){
 const values=params.getAll(key);
 return values.length===1?values[0]:null;
}
function accountPublicProfile(user){
 if(!Number.isSafeInteger(user?.id)||user.id<=0||typeof user.name!=='string'||!user.name.trim()||user.name.length>100||
    (user.handle!=null&&(typeof user.handle!=='string'||user.handle.length>100)))return null;
 return {id:user.id,name:user.name,handle:user.handle??null};
}
function accountBase64Url(bytes){
 return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function accountJsonBody(response){
 if(!response.ok||response.headers.get('content-type')?.split(';')[0].trim()!=='application/json'||!response.body)return null;
 const reader=response.body.getReader();
 const decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,text='';
 try{
  for(;;){
   const part=await reader.read();
   if(part.done)return JSON.parse(text+decoder.decode());
   size+=part.value.length;
   if(size>ACCOUNT_MAX_JSON){void reader.cancel();return null;}
   text+=decoder.decode(part.value,{stream:true});
  }
 }finally{reader.releaseLock();}
}
function accountAuthorizationUrl(value,requestId,config){
 const url=accountUrl(value);
 return url&&ACCOUNT_REQUEST.test(requestId)&&
  url.href===config.page+'#nyaitter-auth?request_id='+requestId?url.href:null;
}

/**
 * resolveActor uses the host's authenticated identity, never browser-supplied user IDs.
 * store atomically owns one pending attempt/actor:
 * begin replaces it; claim is one-use and clears the verifier; finish only commits a
 * claimed, current, unexpired attempt; clear is state-conditional; unlink also cancels.
 * Only display profile data is retained. No Nyaitter credential is saved to the store.
 */
export function createNyaitterAccountLink({
 config, resolveActor, store, fetchImpl=globalThis.fetch, now=Date.now,
}={}){
 const confirmed=accountConfig(config);
 const configured=Boolean(confirmed&&typeof resolveActor==='function'&&
  ['getProfile','begin','claim','finish','clear','unlink'].every(key=>typeof store?.[key]==='function'));
 const remote=(route,body)=>fetchImpl(confirmed.apiBase+'/nyaitter-auth/'+route,{
  method:'POST',redirect:'error',credentials:'omit',
  headers:{'content-type':'application/json',accept:'application/json'},
  body:JSON.stringify(body),signal:AbortSignal.timeout(8000),
 }).then(accountJsonBody);

 return async function handleNyaitterAccount(request,mountPath='/'){
  const url=new URL(request.url),base=mountPath.slice(0,-1)+ACCOUNT_BASE;
  const route=url.pathname.slice(base.length);
  if(!url.pathname.startsWith(base+'/')||!['/session','/start','/callback','/unlink'].includes(route))return null;
  const method=route==='/start'||route==='/unlink'?'POST':'GET';
  if(request.method!==method)return accountJson({error:'method_not_allowed'},405,{allow:method});
  if(!configured||confirmed.callback!==confirmed.gameOrigin+base+'/callback')
   return route==='/session'?accountJson(accountUnavailable):accountJson({error:'unavailable'},503);
  if(url.origin!==confirmed.gameOrigin)return accountJson({error:'unavailable'},503);
  if(method==='POST'&&(request.headers.get('origin')!==confirmed.gameOrigin||
     request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')){
   return accountJson({error:'forbidden'},403);
  }

  try{
   const actor=await resolveActor(request);
   if(typeof actor!=='string'||actor.length===0||actor.length>256)return accountJson({error:'sign_in_required'},401);
   if(route==='/session'){
    const saved=await store.getProfile(actor);
    const profile=accountPublicProfile(saved);
    return accountJson(profile?{available:true,linked:true,profile}:accountUnlinked);
   }
   if(route==='/unlink'){
    await store.unlink(actor);
    return accountJson(accountUnlinked);
   }
   if(route==='/start'){
    const state=accountBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    const verifier=accountBase64Url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge=accountBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    await store.begin(actor,{state,verifier,expiresAt:now()+ACCOUNT_PENDING_MS});
    let authUrl;
    try{
     const pending=await remote('initiate',{
      app_id:confirmed.appId,api_token:confirmed.apiToken,name:confirmed.appName,
      redirect_uri:confirmed.callback,scopes:[ACCOUNT_SCOPE],state,
      code_challenge:challenge,code_challenge_method:'S256',
     });
     if(pending?.success===true)authUrl=accountAuthorizationUrl(pending.auth_url,pending.request_id,confirmed);
    }finally{
     if(!authUrl)await store.clear(actor,state);
    }
    return authUrl?accountJson({authorizationUrl:authUrl}):accountJson({error:'authorization_failed'},502);
   }

   const state=accountSingleParam(url.searchParams,'state');
   if(!state||!ACCOUNT_STATE.test(state))return accountReturn(confirmed.gameOrigin,mountPath,'failed');
   const pending=await store.claim(actor,state,now());
   if(!pending||!ACCOUNT_STATE.test(pending.verifier))return accountReturn(confirmed.gameOrigin,mountPath,'failed');
   let outcome='failed';
   try{
    const denial=accountSingleParam(url.searchParams,'error')==='access_denied';
    const code=accountSingleParam(url.searchParams,'code');
    const tokenAlias=accountSingleParam(url.searchParams,'token');
    if(denial&&!url.searchParams.has('code')&&!url.searchParams.has('token'))outcome='denied';
    else if(code&&ACCOUNT_CODE.test(code)&&!url.searchParams.has('error')&&
          (!url.searchParams.has('token')||tokenAlias===code)){
     const answer=await remote('token',{
      app_id:confirmed.appId,api_token:confirmed.apiToken,code,code_verifier:pending.verifier,
     });
     const profile=accountPublicProfile(answer?.user);
     if(answer?.success===true&&profile&&!Object.hasOwn(answer,'access_token')&&
        Array.isArray(answer.granted_scopes)&&answer.granted_scopes.length===1&&
        answer.granted_scopes[0]===ACCOUNT_SCOPE&&await store.finish(actor,state,profile,now()))outcome='linked';
    }
   }finally{
    if(outcome!=='linked')await store.clear(actor,state);
   }
   return accountReturn(confirmed.gameOrigin,mountPath,outcome);
  }catch{
   return route==='/callback'?accountReturn(confirmed.gameOrigin,mountPath,'failed'):accountJson({error:'authorization_failed'},502);
  }
 };
}
