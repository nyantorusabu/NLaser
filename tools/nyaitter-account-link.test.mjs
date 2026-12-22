import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp,GAME_FAMILY_MOUNT} from '../worker/server.mjs';
import {createNyaitterAccountLink} from '../worker/nyaitter-account-link.mjs';
import {createNyaitterAccountClient,consumeNyaitterLinkOutcome} from '../web/nyaitter-account.mjs';

const origin='https://ne-laser.test';
const base='/api/account/nyaitter';
const approved='authcode_'+'a'.repeat(64);
const requestId='req_'+'b'.repeat(48);
const authPage='https://provider.test/';
const goodAuth=authPage+'#nyaitter-auth?request_id='+requestId;
const profile={id:314,name:'Fixture player',handle:'sample#0314'};
const config={gameOrigin:origin,nyaitterApiBase:'https://provider-api.test/server',
 nyaitterAuthorizePage:authPage,appId:'ne-laser-fixture',appName:'Fixture Ne:Laser',apiToken:'synthetic-secret-never-send-to-ui',
 callback:origin+base+'/callback'};

function fixture({customConfig=config,initiate,exchange,resolveActor,mountPath='/'}={}){
 const pending=new Map(),profiles=new Map(),calls=[];
 let currentTime=500000;
 const handler=createNyaitterAccountLink({
  config:customConfig,now:()=>currentTime,resolveActor:resolveActor??(req=>req.headers.get('fixture-actor')),
  store:{
   async getProfile(actor){return profiles.get(actor);},
   async begin(actor,p){pending.set(actor,{...p,claimed:false});},
   async claim(actor,state,now){
    const p=pending.get(actor);
    if(!p||p.state!==state||p.claimed||p.expiresAt<=now)return null;
    const verifier=p.verifier;
    pending.set(actor,{state,expiresAt:p.expiresAt,claimed:true});
    return {verifier};
   },
   async finish(actor,state,safeProfile,now){
    const p=pending.get(actor);
    if(!p||p.state!==state||!p.claimed||p.expiresAt<=now)return false;
    pending.delete(actor);profiles.set(actor,safeProfile);
    return true;
   },
   async clear(actor,state){if(pending.get(actor)?.state===state)pending.delete(actor);},
   async unlink(actor){pending.delete(actor);profiles.delete(actor);},
  },
  fetchImpl:async(url,options)=>{
   assert.equal(options.method,'POST');assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
   assert.equal(options.headers['content-type'],'application/json');
   assert.equal(new URL(url).origin,'https://provider-api.test');
   const body=JSON.parse(options.body);
   calls.push({url,body});
   if(url.endsWith('/initiate'))return initiate?await initiate(body):
    Response.json({success:true,request_id:requestId,auth_url:goodAuth});
   assert.equal(url,'https://provider-api.test/server/nyaitter-auth/token');
   return exchange?await exchange(body):Response.json({success:true,granted_scopes:['profile:read'],
    user:{...profile,scid:'hidden',me:'extra',icon_data:'https://example.test/private'}});
  },
 });
 const app=createApp({}, {accountLink:handler,mountPath});
 const send=(route,{actor='actor-A',method='GET',site=origin,bodyType='application/json'}={})=>{
  const headers=new Headers();
  if(actor)headers.set('fixture-actor',actor);
  if(site)headers.set('origin',site);
  if(bodyType)headers.set('content-type',bodyType);
  return app.fetch(new Request(origin+mountPath.slice(0,-1)+base+route,{method,headers}));
 };
 const start=(opts={})=>send('/start',{method:'POST',...opts});
 const callback=(state,query='code='+approved+'&token='+approved,opts={})=>
  send('/callback?state='+state+'&'+query,opts);
 const advance=(delta)=>{currentTime+=delta;};
 return {pending,profiles,calls,send,start,callback,advance,handler};
}

test('missing or non-canonical registration stays genuinely unavailable; routing remains isolated',async()=>{
 const handler=createNyaitterAccountLink();
 const f=fixture({customConfig:{...config,callback:'https://wrong.test/cb'}});
 for(const response of [await handler(new Request(origin+base+'/session')),await f.send('/session')]){
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await response.json(),{available:false,linked:false});
 }
 assert.equal((await f.start()).status,503);
 assert.equal(await handler(new Request(origin+'/index.html')),null);
 assert.equal(f.calls.length,0);
});

test('requires an authenticated host actor and same-origin POST; no request-supplied viewer or return URL',async()=>{
 const f=fixture();
 assert.equal((await f.send('/session',{actor:null})).status,401);
 assert.equal((await f.start({actor:null})).status,401);
 assert.equal((await f.start({site:'https://other.test'})).status,403);
 assert.equal((await f.start({site:null})).status,403);
 assert.equal((await f.start({bodyType:'text/plain'})).status,403);
 assert.equal((await f.send('/start')).status,405);
 assert.equal((await f.send('/unlink',{method:'POST',site:'https://other.test'})).status,403);
 assert.equal(f.calls.length,0);
});

test('actual Worker route delegates the tight documented wire, records only the verified profile, rejects replay',async()=>{
 const f=fixture();
 const response=await f.start();
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{authorizationUrl:goodAuth});
 const b=f.calls[0].body;
 const saved=f.pending.get('actor-A');
 assert.deepEqual(Object.keys(b).sort(),
  ['api_token','app_id','code_challenge','code_challenge_method','name','redirect_uri','scopes','state']);
 const expected=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(saved.verifier))).toString('base64url');
 assert.equal(b.code_challenge,expected);
 assert.equal(b.code_challenge_method,'S256');
 assert.equal(b.state,saved.state);
 assert.equal(b.redirect_uri,config.callback);
 assert.notEqual(b.code_challenge,saved.verifier);
 assert.deepEqual(b.scopes,['profile:read']);
 assert.equal((await f.callback(b.state,undefined,{actor:'actor-B'})).headers.get('location'),origin+'/?nyaitter-link=failed');
 assert.equal(f.calls.length,1);
 const returned=await f.callback(b.state);
 assert.equal(returned.status,303);
 assert.equal(returned.headers.get('referrer-policy'),'no-referrer');
 assert.equal(returned.headers.get('location'),origin+'/?nyaitter-link=linked');
 assert.deepEqual(f.calls[1].body,{
  app_id:config.appId,api_token:config.apiToken,code:approved,code_verifier:saved.verifier,
 });
 assert.deepEqual(f.profiles.get('actor-A'),profile);
 assert.equal(f.pending.size,0);
 assert.deepEqual(await (await f.send('/session')).json(),{available:true,linked:true,profile});
 assert.deepEqual(await (await f.send('/session',{actor:'actor-B'})).json(),{available:true,linked:false});
 assert.equal((await f.callback(b.state)).headers.get('location'),origin+'/?nyaitter-link=failed');
 assert.equal(f.calls.length,2);
 assert.deepEqual(await (await f.send('/unlink',{method:'POST'})).json(),{available:true,linked:false});
 assert.equal(f.profiles.size,0);
});

test('rejects invalid callback, expired state, and upstream redirects/result scope without creating fake links',async()=>{
 const cases=[
  ['missing code','',0,'failed'],
  ['duplicate code','code='+approved+'&code='+approved,0,'failed'],
  ['different token alias','code='+approved+'&token=not-the-code',0,'failed'],
  ['provider denial','error=access_denied',0,'denied'],
  ['provider denial with code','error=access_denied&code='+approved,0,'failed'],
 ];
 for(const [name,query,exchanges,outcome] of cases){
  const f=fixture();await f.start();
  const {state}=f.pending.get('actor-A');
  assert.equal((await f.callback(state,query)).headers.get('location'),origin+'/?nyaitter-link='+outcome,name);
  assert.equal(f.calls.length,1+exchanges);
  assert.equal(f.profiles.size,0);
 }
 const expired=fixture();await expired.start();const {state}=expired.pending.get('actor-A');
 expired.advance(5*60*1000+1);
 assert.equal((await expired.callback(state)).headers.get('location'),origin+'/?nyaitter-link=failed');
 assert.equal(expired.calls.length,1);
 const redirect=fixture({initiate:()=>Response.json({
  success:true,request_id:requestId,auth_url:'https://not-the-provider.test/#nyaitter-auth?request_id='+requestId,
 })});
 assert.equal((await redirect.start()).status,502);
 assert.equal(redirect.pending.size,0);
 for(const answer of [
  {success:true,user:profile,granted_scopes:['profile:read','continuous_access']},
  {success:true,user:profile,granted_scopes:['profile:read'],access_token:'fixture-must-not-persist'},
  {success:true,user:{id:profile.id,name:''},granted_scopes:['profile:read']},
  {success:false,user:profile,granted_scopes:['profile:read']},
 ]){
  const f=fixture({exchange:()=>Response.json(answer)});await f.start();
  assert.equal((await f.callback(f.pending.get('actor-A').state)).headers.get('location'),origin+'/?nyaitter-link=failed');
  assert.equal(f.profiles.size,0);
 }
});

test('an unlink or a newer initiation invalidates a callback that was already exchanging',async()=>{
 for(const action of ['unlink','start']){
  let reached,release;
  const entered=new Promise(r=>{reached=r;});
  const answer=new Promise(r=>{release=r;});
  const f=fixture({exchange:()=>{reached();return answer;}});
  await f.start();
  const first=f.pending.get('actor-A').state;
  const callback=f.callback(first);
  await entered;
  await f.send('/'+action,{method:'POST'});
  release(Response.json({success:true,user:profile,granted_scopes:['profile:read']}));
  assert.equal((await callback).headers.get('location'),origin+'/?nyaitter-link=failed');
  assert.equal(f.profiles.size,0);
  if(action==='start')assert.notEqual(f.pending.get('actor-A').state,first);
 }
});

test('the mounted auth callback has exactly the registered subpath and never returns to the Hub',async()=>{
 const mountPath=GAME_FAMILY_MOUNT,callback=origin+mountPath.slice(0,-1)+base+'/callback';
 const f=fixture({mountPath,customConfig:{...config,callback}});
 assert.equal((await f.start()).status,200);
 assert.equal(f.calls[0].body.redirect_uri,callback);
 const {state}=f.pending.get('actor-A');
 const r=await f.callback(state,'code='+approved+'&next=https://other.test/');
 assert.equal(r.headers.get('location'),origin+mountPath+'?nyaitter-link=linked');
 assert.deepEqual(await (await f.send('/session')).json(),{available:true,linked:true,profile});
 const wrong=fixture({mountPath,customConfig:config});
 assert.equal((await wrong.start()).status,503,'old root registration cannot start the mounted flow');
 assert.deepEqual(await (await wrong.send('/session')).json(),{available:false,linked:false});
 assert.equal(wrong.calls.length,0);
 const modified=[],history={state:null,replaceState(...args){modified.push(args);}};
 assert.equal(consumeNyaitterLinkOutcome({href:origin+mountPath+'index.html?x=2&nyaitter-link=denied#keep'},history),'denied');
 assert.deepEqual(modified,[[null,'',mountPath+'index.html?x=2#keep']]);
});

test('browser client uses only same-origin API and never treats the callback URL as linked proof',async()=>{
 const options=[];
 const client=createNyaitterAccountClient({fetchImpl:async(path,request)=>{
  options.push({path,request});
  if(path.endsWith('/start'))return Response.json({authorizationUrl:goodAuth});
  return Response.json({available:true,linked:false});
 }});
 const modified=[];
 const fakeHistory={state:{active:true},replaceState(...args){modified.push(args);}};
 assert.equal(consumeNyaitterLinkOutcome({href:origin+'/?debug=open&nyaitter-link=linked#settings'},fakeHistory),'linked');
 assert.deepEqual(modified,[[fakeHistory.state,'','/?debug=open#settings']]);
 assert.deepEqual(await client.session(),{available:true,linked:false});
 assert.deepEqual(await client.start(),{authorizationUrl:goodAuth});
 assert.deepEqual(await client.unlink(),{available:true,linked:false});
 assert.ok(options.every(({path,request})=>path.startsWith(base+'/')&&request.credentials==='same-origin'&&request.cache==='no-store'));
 assert.deepEqual(options.map(({request})=>request.method),['GET','POST','POST']);
 assert.ok(options.every(({request})=>request.body===undefined||request.body==='{}'));
 const unsafe=createNyaitterAccountClient({fetchImpl:()=>Response.json({authorizationUrl:'javascript:alert(1)'})});
 await assert.rejects(unsafe.start());
 const missing=createNyaitterAccountClient({fetchImpl:()=>new Response(null,{status:404})});
 assert.deepEqual(await missing.session(),{available:false,linked:false});
});

test('fixed game route uses the shared module, reconfirms logout, leaves previews alone',async()=>{
 const {createNyaitterAccountClient,consumeNyaitterLinkOutcome}=await import('../web/nyaitter-account.mjs');
 const location=new URL('https://game.nyaitter.jp/play/013/#account'),subject='2f21a2a6-2f3e-46e3-abdd-46e2c5243bcf';
 let surface,logout=false,loads=0,calls=[];
 const client=createNyaitterAccountClient({location,fetchImpl:()=>assert.fail('legacy worker'),sharedLoader:()=>{
  loads++;return {loginEnabled:()=>true,readSession:()=>({id:subject,displayName:'Pilot'}),startLogin:(_,x)=>{surface=x;return 'https://nyaitter.jp/'},logout:()=>{logout=true;}};
 }});
 assert.equal(loads,0);assert.equal((await client.session()).profile.id,subject);
 await client.start();assert.equal(surface,'game');assert.equal((await client.unlink()).linked,false);assert.equal(logout,true);assert.equal(loads,1);
 const history={state:null,replaceState:(_s,_t,path)=>calls.push(path)};
 assert.equal(consumeNyaitterLinkOutcome(location,history),'returned');assert.deepEqual(calls,['/play/013/']);
 assert.equal(consumeNyaitterLinkOutcome(new URL('https://preview.invalid/play/013/#account'),history),null);
});
