import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const manifest=await readFile(new URL('../Cargo.toml',import.meta.url),'utf8');
const buildLabel=process.env.NELASER_EXPECT_BUILD_LABEL??'';
const version='VER '+manifest.match(/^version = "([^"]+)"/m)[1]+(buildLabel?' · '+buildLabel:'');
const credits=['原作 Re:LASER 公式 Discord','原作 Re:LASER / ZVA6・こむぎ湖','NyankoAddon / nyantorusabu'];
for(const engine of ['Chromium','WPE WebKit'])test(engine+' paints the runtime version at the title’s top left and keeps game credits in Resources',
 {timeout:120000,skip:!deps||engine==='WPE WebKit'&&!wpe},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const reply=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:748},hasTouch:true,reducedMotion:'reduce'});
 const address='http://127.0.0.1:'+server.address().port,external=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{
  const url=r.request().url();
  if(url.startsWith(address+'/'))return r.continue();
  if(/^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$/.test(url))
   return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
  external.push(url);return r.abort();
 });
 await page.addInitScript(()=>localStorage.setItem('rustlaser-screen-mode','native'));
 await page.goto(address);
 await page.locator('#boot-loader').waitFor({state:'hidden',timeout:85000});
 const entry=page.locator('.entry'),meta=page.locator('#title-version');
 assert.equal(await meta.textContent(),version);
 assert.equal(await meta.getAttribute('hidden'),null);
 assert.equal(await entry.locator('.credit').count(),0);
 assert.doesNotMatch(await entry.textContent(),/ZVA6|こむぎ湖|NyankoAddon/);
 for(const [width,height] of [[390,748],[760,390]]){
  await page.setViewportSize({width,height});
  await page.waitForFunction(({width,height})=>{
   const c=document.getElementById('title-canvas'),s=Math.min(devicePixelRatio||1,2);
   if(Math.abs(c.width-width*s)>1||Math.abs(c.height-height*s)>1)return false;
   const w=Math.round(140*s),h=Math.round(30*s);
   const samples=c.getContext('2d').getImageData(0,0,w,h).data;
   for(let i=0;i<samples.length;i+=4)if(samples[i]===100&&samples[i+1]===110&&samples[i+2]===132)return true;
   return false;
  },{width,height});
 }
 const tap=name=>page.getByRole('button',{name,exact:true}).tap();
 const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:70,timeout:20000});
 await tap('PRESS START');await phase('packs');
 await page.locator('#picker-settings').tap();await phase('settings');await tap('Resources');
 const resources=page.getByRole('region',{name:'Resources',exact:true});
 await resources.waitFor();assert.deepEqual(await resources.getByRole('link').allTextContents(),credits);
 assert.equal(await resources.getByRole('link',{name:credits[1],exact:true}).getAttribute('href'),'https://scratch.mit.edu/projects/388537072/');
 for(const route of ['/original-art/NOTICE.txt','/game-sfx/NOTICE.txt']){
  const response=await page.request.get(address+route);
  assert.equal(response.status(),200);assert.match(await response.text(),/Re:LASER/i);
 }
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
});
