const relativeBase=new URL('./api/account/nyaitter/',import.meta.url);
const BASE=/^https?:$/.test(relativeBase.protocol)?relativeBase.pathname.slice(0,-1):'/api/account/nyaitter';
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

export function createNyaitterAccountClient({fetchImpl=globalThis.fetch}={}){
 const call=async(route,method='GET')=>{
  const response=await fetchImpl(BASE+route,{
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
 if(!url.searchParams.has('nyaitter-link'))return null;
 const values=url.searchParams.getAll('nyaitter-link');
 url.searchParams.delete('nyaitter-link');
 history.replaceState(history.state,'',url.pathname+url.search+url.hash);
 return values.length===1&&['linked','denied','failed'].includes(values[0])?values[0]:null;
}
