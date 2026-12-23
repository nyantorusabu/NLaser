import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const noUnexpectedRequests=(requests)=>assert.deepEqual(requests.filter(url=>!url.startsWith('/')
 && !/^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[0-9a-f]{32}\.(?:wav|mp3)\/get$/.test(url)),[],
 'startup has no Studio, remote chart, or external add-on fetch');
for(const engine of ['Chromium','WPE WebKit'])test(engine+' boots only when actual startup assets are ready and can retry',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:150_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const catalogue=(await import('../web-dist/original-index.mjs')).default;
  const total=5+catalogue.length+new Set(catalogue.map(e=>e.audioAsset)).size;
  const holds=new Map(),requests=[];
  let failedAsset='';
  const hold=path=>{let resolve;const wait=new Promise(r=>resolve=r);holds.set(path,wait);return ()=>{holds.delete(path);resolve();};};
  const app=hold('/app.mjs'),wasm=hold('/rustlaser.wasm'),logo=hold('/original-art/logo.png');
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   requests.push(url.pathname);
   await holds.get(url.pathname);
   const response=await packed.fetch(new Request(url));
   if(url.pathname===failedAsset){
    res.writeHead(503,Object.fromEntries(response.headers));res.end();return;
   }
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>{app();wasm();logo();server.close();});await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  let browser;
  if(engine==='Chromium'){
   const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
   browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  }else browser=await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const address='http://127.0.0.1:'+server.address().port;
  const preparePage=async()=>{
   const page=await browser.newPage({viewport:{width:390,height:780},reducedMotion:'no-preference'});
   await page.route('**/*',route=>{
    if(route.request().url().startsWith(address+'/'))return route.continue();
    requests.push(route.request().url());
    if(new URL(route.request().url()).hostname==='assets.scratch.mit.edu')
     return route.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
    return route.abort();
   });
   await page.addInitScript(()=>{
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    let now=0;
    Object.defineProperty(performance,'now',{value:()=>now});
    window.titleDraws=[];
    window.setTitleClock=(value)=>{now=value;window.dispatchEvent(new Event('resize'));};
    CanvasRenderingContext2D.prototype.drawImage=function(asset,...args){
     if(this.canvas.id==='title-canvas'){
      const kind=({47:'creator',656:'icon',99:'logo'})[asset.naturalWidth||asset.width];
      if(kind)window.titleDraws.push({at:now,kind});
     }
     return draw.call(this,asset,...args);
    };
   });
   return page;
  };
  const page=await preparePage();
  const boot=page.locator('#boot-loader'),progress=page.getByRole('progressbar',{name:'読み込みの進捗'});
  const started=()=>page.locator('.entry').evaluate(e=>!e.classList.contains('title-intro'));
  const expectProgress=value=>page.waitForFunction(n=>document.getElementById('boot-progress')?.value===n,value);
  await page.goto(address,{waitUntil:'commit'});
  await progress.waitFor();
  assert.equal(await progress.getAttribute('max'),'5');
  assert.equal(await boot.getByRole('status').textContent(),'Ne:Laserを読み込んでいます…');
  assert.equal(await progress.evaluate(e=>e.value),0);
  assert.equal(await page.evaluate(()=>document.body.dataset.titleReady==='true'),false);

  app();
  await expectProgress(total-2);
  assert.equal(await boot.isVisible(),true);
  await page.evaluate(()=>setTitleClock(9000));
  assert.deepEqual(await page.evaluate(()=>window.titleDraws),[]);
  wasm();
  await expectProgress(total-1);
  assert.equal(await boot.isVisible(),true);
  assert.equal(await page.evaluate(()=>document.body.dataset.titleReady==='true'),false);
  // A tap on the title canvas during boot must do nothing: dispatch the
  // pointer events directly (a real click would land on the boot loader).
  await page.evaluate(()=>{
   const c=document.querySelector('#title-canvas'),r=c.getBoundingClientRect();
   const at={bubbles:true,cancelable:true,pointerId:1,pointerType:'mouse',
    clientX:r.left+r.width/2,clientY:r.top+r.height/2,button:0};
   c.dispatchEvent(new PointerEvent('pointerdown',at));
   c.dispatchEvent(new PointerEvent('pointerup',at));
  });
  assert.equal(await page.evaluate(()=>document.body.dataset.titleReady==='true'),false);
  noUnexpectedRequests(requests);
  logo();

  await boot.waitFor({state:'hidden'});
  assert.equal(await page.locator('#boot-progress').evaluate(e=>e.value),total);
  await page.waitForFunction(()=>window.titleDraws.some(frame=>frame.kind==='creator'));
  assert.equal(await started(),false,'the title intro has just started, not elapsed during the loader');
  assert.equal(await page.evaluate(()=>window.titleDraws.find(frame=>frame.kind==='creator').at),9000);
  noUnexpectedRequests(requests);
  for(const asset of ['/app.mjs','/rustlaser.wasm','/original-art/logo.png','/original-art/font.png',
   '/menu-pixel.woff2','/misaki-gothic.woff2']){
   assert.equal(requests.filter(url=>url===asset).length,1,asset+' must not be fetched twice');
  }

  // Use a cold context so an already decoded image cannot hide the failure.
  await page.close();
  failedAsset='/original-art/logo.png';
  const retryPage=await preparePage();
  const retryBoot=retryPage.locator('#boot-loader');
  const retry=retryPage.getByRole('button',{name:'再読み込み'});
  await retryPage.goto(address,{waitUntil:'commit'});
  await retry.waitFor();
  assert.equal(await retryBoot.getByRole('status').textContent(),'Ne:Laserを読み込めませんでした。');
  assert.equal(await retryPage.getByRole('progressbar').isVisible(),false);
  assert.equal(await retryPage.evaluate(()=>document.body.dataset.titleReady==='true'),false);
  assert.deepEqual(await retryPage.evaluate(()=>window.titleDraws),[]);

  failedAsset='';
  await retry.click();
  await retryBoot.waitFor({state:'hidden'});
  await retryPage.waitForFunction(()=>window.titleDraws.some(frame=>frame.kind==='creator'));
  assert.equal(await retryPage.evaluate(()=>document.body.dataset.titleReady),'true');
  assert.equal(await retryPage.locator('.entry').evaluate(e=>e.classList.contains('title-intro')),true);
  noUnexpectedRequests(requests);
 });
