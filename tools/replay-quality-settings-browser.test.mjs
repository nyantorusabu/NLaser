import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav} from './scratch-audio-fixture.mjs';
const deps=process.env.RELASER_BROWSER_DEPS,wp=process.env.RELASER_WEBKIT_PATH;
for(const name of ['chromium','webkit'])test(name+' actual System panel changes persisted WebM output resolution',{skip:!deps||(name==='webkit'&&!wp),timeout:180000},async t=>{
 const {default:game}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const r=await game.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(r.status,Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=name==='chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wp});
 t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:393,height:851},hasTouch:true,reducedMotion:'reduce'});
 const base='http://127.0.0.1:'+server.address().port;
 // Local server + synthetic sound response only; no remote music is fetched.
 await page.route('**/*',r=>{
  const url=new URL(r.request().url());if(url.origin===base)return r.continue();
  if(url.hostname==='assets.scratch.mit.edu')return r.fulfill({body:wav,contentType:'audio/wav',headers:{'access-control-allow-origin':'*'}});return r.abort();
 });
 const open=async()=>{
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:85_000});
  await page.getByRole('button',{name:'PRESS START',exact:true}).tap();await page.locator('#picker-settings').tap();
  await page.getByRole('button',{name:'システム',exact:true}).tap();
 };
 await page.goto(base);await open();const q=page.locator('#option-replay-video');
 for(const [from,to] of [[360,720],[720,1080]]){
  assert.equal(await q.textContent(),'リプレイ動画の画質：'+from+'p');await q.tap();
  assert.equal(await q.textContent(),'リプレイ動画の画質：'+to+'p');
 }
 await page.reload();await open();assert.equal(await q.textContent(),'リプレイ動画の画質：1080p');
 await q.tap();assert.equal(await q.textContent(),'リプレイ動画の画質：360p');
});
