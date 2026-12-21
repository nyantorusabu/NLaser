// HTTPS-only synthetic test. Chromium resolves these names to this loopback
// listener; no DNS, deployment, provider credentials or OAuth are contacted.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:https';
import {createServer as proxyServer} from 'node:http';
import {connect} from 'node:net';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import {RANKED_API_ORIGIN as api,RANKED_GAME_ORIGIN as app} from '../web/ranked-score-policy.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const nserver=process.env.NSERVER_QA?pathToFileURL(resolve(process.env.NSERVER_QA)+'/'):new URL('../../nserver-integration/',import.meta.url);
const post='/api/v1/ranked-play',board='/api/v1/scoreboards';
const old='https://013.nyaitter.jp',other='https://outside.nyaitter.jp';
test('Chromium real HTTPS preflight to the exact Ne:Server origin, host-only cookie, no redirect follow',{skip:!deps,timeout:55000},async t=>{
 const {withOriginPolicy}=await import(new URL('src/origin-policy.mjs',nserver));
 const dir=await mkdtemp(join(tmpdir(),'ne-rank-tls-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const key=join(dir,'key.pem'),cert=join(dir,'cert.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-sha256','-days','1','-nodes','-keyout',key,'-out',cert,
  '-subj','/CN=game.nyaitter.jp','-addext',
  'subjectAltName=DNS:game.nyaitter.jp,DNS:ne-api.nyaitter.jp,DNS:013.nyaitter.jp,DNS:outside.nyaitter.jp'],{stdio:'ignore'});
 const traces=[];
 const cookieNames=s=>(s??'').split(';').filter(Boolean).map(v=>v.trim().split('=')[0]).sort();
 const core=async request=>{
  if(request.headers.get('cookie')!=='__Host-ne_fixture=approved-fixture')return Response.json({code:'sign_in_required'},{status:401});
  const url=new URL(request.url);
  if(url.pathname===post&&await request.text()==='{"forceRedirect":true}')return Response.redirect(other+'/deny',307);
  return Response.json({ok:true,origin:request.headers.get('origin'),path:url.pathname,method:request.method});
 };
 const guard=withOriginPolicy(core,{apiOrigin:api,appOrigin:app});
 const moduleText=await readFile(new URL('../web/ranked-score-policy.mjs',import.meta.url));
 const server=createServer({cert:await readFile(cert),key:await readFile(key)},async(req,res)=>{
   try{
    const host=req.headers.host;
    const u=new URL(req.url,'https://'+host);
    if(req.url==='/ranked-score-policy.mjs'&&(u.origin===app||u.origin===old)){
     res.writeHead(200,{'content-type':'text/javascript','cache-control':'no-store'}).end(moduleText);return;
    }
    if(u.origin===app||u.origin===old){
     res.writeHead(200,{'content-type':'text/html'}).end('<!doctype html><title>Loopback test</title>');return;
    }
    traces.push({origin:u.origin,path:u.pathname,method:req.method,
      cookies:cookieNames(req.headers.cookie),caller:req.headers.origin??null,preflight:req.headers['access-control-request-method']??null,
      requestedHeaders:req.headers['access-control-request-headers']??null,referrer:req.headers.referer??null});
    if(u.origin!==api)return res.writeHead(418).end();
    const request=new Request(u,{method:req.method,headers:req.headers,...(['GET','HEAD','OPTIONS'].includes(req.method)?{}:{body:req,duplex:'half'})});
    const response=await guard(request);
    res.writeHead(response.status,Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
   }catch(e){t.diagnostic(e.message);if(!res.headersSent)res.writeHead(500);res.end();}
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 const port=server.address().port;
 const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 // Fixed loopback fixture proxy: no DNS lookup, no outside connections even
 // on a test bug. It tunnels the four named HTTPS test authorities only.
 const allowed=new Set([app,api,old,other].map(o=>new URL(o).hostname+':443'));
 const proxy=proxyServer((_req,res)=>res.writeHead(403).end());
 const active=new Set();
 proxy.on('connect',(req,client,head)=>{
  if(!allowed.has(req.url)){client.end('HTTP/1.1 403 Forbidden\r\n\r\n');return;}
  active.add(client);client.on('close',()=>active.delete(client));
  const upstream=connect(port,'127.0.0.1',()=>{
   client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
   if(head.length)upstream.write(head);
   client.pipe(upstream).pipe(client);
  });
  active.add(upstream);upstream.on('close',()=>active.delete(upstream));
  upstream.on('error',()=>client.destroy());client.on('error',()=>upstream.destroy());
 });
 proxy.listen(0,'127.0.0.1');await once(proxy,'listening');
 t.after(()=>{for(const socket of active)socket.destroy();proxy.close();});
 const b=await chromium.launch({executablePath:await chrome.executablePath(),
   args:chrome.args.filter(a=>!a.startsWith('--disable-web-security')),
   proxy:{server:'http://127.0.0.1:'+proxy.address().port},
 });t.after(()=>b.close());
 const context=await b.newContext({ignoreHTTPSErrors:true}); // Only this generated test certificate.
 await context.addCookies([{
  name:'__Host-ne_fixture',value:'approved-fixture',url:api,secure:true,httpOnly:true,sameSite:'Lax',
 },{
  name:'__Host-frontend_fixture',value:'frontend-only',url:app,secure:true,httpOnly:true,sameSite:'Lax',
 }]);
 const p=await context.newPage();
 await p.goto(app+'/play/013/');
 const answer=await p.evaluate(async({post,board})=>{
  const {createRankedTransport}=await import('/ranked-score-policy.mjs');
  const disabled=createRankedTransport(false),send=createRankedTransport(true);
  const result=await (await send(post,{method:'POST',body:'{}'})).json();
  const ranked=await (await send(board)).json();
  let redirectRejected=false;try{await send(post,{method:'POST',body:'{"forceRedirect":true}'});}catch{redirectRejected=true;}
  return {disabled:disabled===null,result,ranked,redirectRejected};
 },{post,board});
 assert.deepEqual(answer,{disabled:true,result:{ok:true,origin:app,path:post,method:'POST'},
   ranked:{ok:true,origin:app,path:board,method:'GET'},redirectRejected:true});
 await p.goto(old+'/');
 const legacy=await p.evaluate(async({api,post})=>{
   const {createRankedTransport}=await import('/ranked-score-policy.mjs');
   let wrongOriginBlocked=false;try{await fetch(api+post,{method:'POST',mode:'cors',credentials:'include',
      headers:{'Content-Type':'application/json'},body:'{}'});}catch{wrongOriginBlocked=true;}
   return {noClient:createRankedTransport(true)===null,wrongOriginBlocked};
 },{api,post});
 assert.deepEqual(legacy,{noClient:true,wrongOriginBlocked:true});
 assert.equal(traces.filter(t=>t.origin===other).length,0);
 const allowedOptions=traces.find(x=>x.method==='OPTIONS'&&x.caller===app&&x.path===post);
 assert.equal(allowedOptions.preflight,'POST');assert.equal(allowedOptions.requestedHeaders,'content-type');
 assert.deepEqual(allowedOptions.cookies,[]);
 assert.ok(traces.some(x=>x.method==='OPTIONS'&&x.caller===old&&x.path===post));
 assert.equal(traces.filter(x=>x.method==='POST'&&x.caller===old).length,0);
 assert.equal(traces.filter(t=>t.method==='POST'&&t.caller===app).length,2);
 assert.ok(traces.filter(x=>x.method!=='OPTIONS').every(x=>x.origin===api&&x.caller===app&&x.referrer===null&&
  x.cookies.length===1&&x.cookies[0]==='__Host-ne_fixture'));
});
