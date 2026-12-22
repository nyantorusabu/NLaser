function localAccountPath(location){
 if(!location?.href)return '/api/account/nyaitter';
 const u=new URL('./api/account/nyaitter/',location.href);
 return /^https?:$/.test(u.protocol)?u.pathname.slice(0,-1):'/api/account/nyaitter';
}
const unavailable=Object.freeze({available:false,linked:false});

function readSession(value){
 if(value?.available===false&&value.linked===false)return unavailable;
 if(value?.available===true&&value.linked===false)return {available:true,linked:false};
 const p=value?.profile;
 if(value?.available===true&&value.linked===true&&
    Number.isSafeInteger(p?.id)&&p.id>0&&typeof p.name==='string'&&
    (p.handle===null||typeof p.handle==='string')){
  return {available:true,linked:true,profile:{id:p.id,name:p.name,handle:p.handle}};
 }
 throw new Error('Invalid account state');
}

const mountedAccount=new URL('/play/013/', 'https://game.nyaitter.jp');
const sharedAccountPage=location=>location?.origin===mountedAccount.origin&&[mountedAccount.pathname,mountedAccount.pathname+'index.html'].includes(location?.pathname);
const sharedModule=new URL('../../nyaitter-login.mjs',import.meta.url);
const loadSharedAccount=()=>import(sharedModule.href);
function sharedAccountClient(load){
 let shared;
 const policy=()=>shared??=Promise.resolve().then(load).catch(error=>{shared=undefined;throw error;});
 const state=user=>user?{available:true,linked:true,profile:{id:user.id,name:user.displayName}}:{available:true,linked:false};
 return Object.freeze({sharedSession:true,
  async session(signal){
   const auth=await policy();
   return auth.loginEnabled()?state(await auth.readSession(signal)):unavailable;
  },
  async start(signal){
   const auth=await policy();
   return {authorizationUrl:await auth.startLogin(signal,'game')};
  },
  async unlink(signal){
   const auth=await policy();await auth.logout(signal);
   return state(null);
  },
 });
}
export function createNyaitterAccountClient({fetchImpl=globalThis.fetch,location=globalThis.location,sharedLoader=loadSharedAccount}={}){
 if(sharedAccountPage(location))return sharedAccountClient(sharedLoader);
 const call=async(route,method='GET')=>{
  const response=await fetchImpl(localAccountPath(location)+route,{
   method,credentials:'same-origin',cache:'no-store',redirect:'error',
   ...(method==='POST'&&{headers:{'content-type':'application/json'},body:'{}'}),
  });
  if(route==='/session'&&response.status===404)return unavailable;
  if(!response.ok)throw new Error('Account request failed');
  return response.json();
 };
 return Object.freeze({
  async session(){return readSession(await call('/session'));},
  async start(){
   const {authorizationUrl}=await call('/start','POST');
   const url=new URL(authorizationUrl);
   if(url.protocol!=='https:'||url.username||url.password||url.search||
      !/^#nyaitter-auth\?request_id=req_[0-9a-f]{48}$/.test(url.hash))throw new Error('Invalid authorization URL');
   return {authorizationUrl:url.href};
  },
  async unlink(){return readSession(await call('/unlink','POST'));},
 });
}

// A navigation hint only. Account status always comes from the private session endpoint.
export function consumeNyaitterLinkOutcome(location=globalThis.location, history=globalThis.history){
 const url=new URL(location.href);
 if(sharedAccountPage(url)){
  if(url.hash!=='#account')return null;
  history.replaceState(history.state,'',url.pathname+url.search);
  return 'returned';
 }
 if(!url.searchParams.has('nyaitter-link'))return null;
 const values=url.searchParams.getAll('nyaitter-link');
 url.searchParams.delete('nyaitter-link');
 history.replaceState(history.state,'',url.pathname+url.search+url.hash);
 return values.length===1&&['linked','denied','failed'].includes(values[0])?values[0]:null;
}
