import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav,routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' select sidebar increments by ten milliseconds; normal settings retain independent precision',
 {skip:!deps||(engine==='WPE WebKit'&&!wpe),timeout:150000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(r.status,Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.closeAllConnections());
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const chrome=engine==='Chromium'&&!process.env.RELASER_CHROMIUM_PATH?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
 const browser=engine==='Chromium'?await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH||await chrome.executablePath(),args:chrome?.args??['--no-sandbox','--disable-dev-shm-usage']}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
 const addr='http://127.0.0.1:'+server.address().port;
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await routeScratchFixtureAudio(page);

 const phase=n=>page.waitForFunction(n=>document.body.dataset.phase===n,n,{polling:40});
 const hit=async id=>{const e=page.locator('#'+id),r=await e.boundingBox();assert.ok(r);await page.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);};
 await page.goto(addr);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:45000});
 await page.getByRole('button',{name:'PRESS START',exact:true}).tap();await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();await phase('songs');
 await hit('picker-settings');await phase('settings');await page.locator('#option-offset').fill('25');
 await hit('settings-close');await phase('songs');
 for(const [id,want] of [['offset-plus',35],['offset-minus',25],['offset-minus',15]]){
  assert.match(await page.locator('#'+id).getAttribute('aria-label'),/10ミリ秒/);await hit(id);
  assert.equal(await page.locator('#offset-readout').textContent(),'+'+want);
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-offset')),String(want));}
 await page.getByRole('button',{name:'ライアーダンサー',exact:true}).tap();await phase('difficulty');
 await hit('offset-plus');assert.equal(await page.locator('#offset-readout').textContent(),'+25');await hit('picker-settings');await phase('settings');assert.equal(await page.locator('#option-offset').inputValue(),'25');
 assert.deepEqual(errors,[]);
});
