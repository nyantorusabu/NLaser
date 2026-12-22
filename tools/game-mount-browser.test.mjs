import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {routeScratchFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const asset='d299e29ce831c8417aa4256b1be64657.wav';
const original=parseProject({targets:[{isStage:true},{name:'main',lists:{chart:['songsdata',
 ['#Mount Fixture/120/0','*EASY/2','1/1/0/1/null','2/2/0/1/null']]},sounds:[{name:'Mount Fixture',md5ext:asset}]}]});
for(const engine of ['Chromium','WPE WebKit'])test(engine+' boots, plays and opens Settings at the mounted path without touching the Hub',{
 skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:200000,
},async t=>{
 const {createNe013Handler,createNyaitterAccountLink,GAME_FAMILY_MOUNT}=await import('../dist/server/index.js');
 const staticPages=process.env.RELASER_MOUNT_EDGE!=='worker'&&engine==='WPE WebKit';
 const prefix=GAME_FAMILY_MOUNT.slice(0,-1),app=createNe013Handler({
  mountPath:GAME_FAMILY_MOUNT,accountLink:createNyaitterAccountLink(),
 });
 let hub=0;
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/'){hub++;res.end('NE:HUB sentinel');return;}
  const local=new URL(url);
  if(url.pathname.startsWith(GAME_FAMILY_MOUNT)){
   local.pathname=local.pathname.slice(prefix.length);
   const fixture=fixtureOriginal(original,local);
   if(fixture){res.setHeader('content-type',fixture[1]);res.end(fixture[0]);return;}
   if(staticPages){
    const relative=local.pathname==='/'?'index.html':local.pathname.slice(1);
    const key=relative.split('/');
    if(key.some(part=>!part||!/^[-a-zA-Z0-9_.]+$/.test(part)||part==='.'||part==='..')){res.writeHead(404);res.end();return;}
    const type={html:'text/html',mjs:'text/javascript',css:'text/css',wasm:'application/wasm',
      rsf:'application/octet-stream',png:'image/png',woff2:'font/woff2'}[relative.split('.').at(-1)];
    try{
     const bytes=await readFile(new URL('../web-dist/'+relative,import.meta.url));
     if(type)res.setHeader('content-type',type);
     res.end(bytes);return;
    }catch{res.writeHead(404);res.end();return;}
   }
  }
  const response=await app.fetch(new Request(url,{method:req.method}));
  res.writeHead(response.status,Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:560},reducedMotion:'reduce'});
 const origin='http://127.0.0.1:'+server.address().port,seen=new Set(),errors=[];
 page.on('request',r=>{if(r.url().startsWith(origin+'/'))seen.add(new URL(r.url()).pathname);});
 page.on('pageerror',error=>errors.push(error.message));
 await routeScratchFixtureAudio(page);
 const wait=phaseWaiter(page);
 const click=(name)=>page.getByRole('button',{name,exact:true}).click();
 await page.goto(origin+(staticPages?GAME_FAMILY_MOUNT:prefix)+'?boot=1#keep');
 await wait('title',45000);
 assert.equal(page.url(),origin+GAME_FAMILY_MOUNT+'?boot=1#keep');
 await click('PRESS START');await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await click('Re:LASER');await wait('songs');
 await click('Mount Fixture');await wait('difficulty');await click('EASY 2');await wait('playing');
 await page.locator('#stop').click();await wait('difficulty');
 await page.goto(origin+GAME_FAMILY_MOUNT+'index.html?preserve=1&nyaitter-link=denied#state');
 await wait('settings',45000);
 assert.equal(page.url(),origin+GAME_FAMILY_MOUNT+'index.html?preserve=1#state');
 await page.waitForFunction(()=>document.querySelector('#account-status')?.textContent.length>0,null,{polling:25});
 const paths=[...seen];
 assert.equal(hub,0);
 assert.ok(paths.filter(p=>p!==prefix).every(p=>p.startsWith(GAME_FAMILY_MOUNT)),JSON.stringify(paths));
 for(const p of ['style.css','rustlaser.wasm','original-art/font.png','api/original-catalogue','api/account/nyaitter/session'])
  assert.ok(seen.has(GAME_FAMILY_MOUNT+p),p);
 assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({engine,transport:staticPages?'static-file tree':'mounted Worker',sameOriginRequests:seen.size,hubHits:hub,deepLink:page.url().replace(origin,'')}));
});
