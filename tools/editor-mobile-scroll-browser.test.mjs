import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' scrolls the timeline with a vertical touch swipe on mobile and keeps taps for editing',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:150000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.closeAllConnections());t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:412,height:915},hasTouch:true,reducedMotion:'reduce'});
  const page=await context.newPage();
  const address='http://127.0.0.1:'+server.address().port,problems=[];
  page.on('pageerror',e=>{problems.push(e.message);t.diagnostic(e.message);});
  page.on('console',m=>{if(m.type()==='error')t.diagnostic(m.text());});
  await page.route('**/*',r=>{
   const url=r.request().url();
   if(url.startsWith(address+'/'))return r.continue();
   if(/^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$/.test(url))
    return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
   return r.abort();
  });
  await page.addInitScript(()=>localStorage.setItem('rustlaser-screen-mode','native'));
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:60,timeout:22000});
  const button=name=>page.getByRole('button',{name,exact:true});
  const tap=name=>button(name).tap({timeout:20000});
  await page.goto(address);
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await tap('Manage Package');await phase('nyaddon');
  await page.locator('#project').setInputFiles({name:'offset-grid.rlmap',mimeType:'application/json',
   buffer:await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url))});
  await phase('songs');
  await tap('EDIT');await tap('Offset Grid EASY 1 Unpackaged');await phase('editor');
  const grid=page.locator('[data-tool=grid]');
  const scrollBeat=async()=>Number(await grid.getAttribute('data-scroll-beat'));
  assert.equal(await scrollBeat(),0);

  // Every feature tool is visible and touch-sized in the 412x915 portrait layout.
  for(const name of ['Map情報','ノーツ属性・リンク','イベント編集','この位置から試聴','先頭から試聴']){
   const b=await button(name).boundingBox();
   await button(name).waitFor({state:'visible'});
   assert.ok(b&&b.width>=44&&b.height>=44,`${name} ${JSON.stringify(b)}`);
   assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=412&&b.y+b.height<=915,`${name} inside viewport`);
  }

  // A vertical touch swipe over the canvas scrolls the timeline smoothly...
  const box=await grid.boundingBox();
  const x=box.x+box.width/2,fromY=box.y+box.height*.72,toY=box.y+box.height*.32;
  const cdp=engine==='Chromium'?await context.newCDPSession(page):null;
  if(cdp){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:fromY}]});
   for(let i=1;i<=8;i++){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:fromY+(toY-fromY)*i/8}]});
    await page.waitForTimeout(16);
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else{
   await page.evaluate(async({x,fromY,toY})=>{
    const field=document.querySelector('[data-tool=grid]');
    const fire=(type,y)=>field.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:21,pointerType:'touch',isPrimary:true,button:0,clientX:x,clientY:y,pointerId2:21}));
    field.setPointerCapture=()=>{};
    fire('pointerdown',fromY);
    for(let i=1;i<=8;i++){fire('pointermove',fromY+(toY-fromY)*i/8);await new Promise(r=>setTimeout(r,16));}
    fire('pointerup',toY);
   },{x,fromY,toY});
  }
  await page.waitForTimeout(250);
  const afterSwipe=await scrollBeat();
  assert.ok(afterSwipe>0.2,`timeline scrolled: ${afterSwipe}`);
  // The swipe scrolls instead of toggling a note: no history entry was created.
  assert.equal(await button('元に戻す').isDisabled(),true);
  // Swiping back down returns toward the earlier beats.
  if(cdp){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:toY}]});
   for(let i=1;i<=8;i++){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:toY+(fromY-toY)*i/8}]});
    await page.waitForTimeout(16);
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await page.waitForTimeout(250);
   assert.ok(await scrollBeat()<afterSwipe);
  }
  // A tap still places a note at the tapped cell.
  await page.touchscreen.tap(x,box.y+box.height*.6);
  await page.waitForFunction(()=>!document.querySelector('[data-tool=undo]').disabled,{timeout:5000});
  assert.equal(await button('元に戻す').isDisabled(),false);
  // Switching styles keeps every tool reachable on the phone width.
  for(const style of ['re013','nodenote','ne013']){
   await page.locator('select[data-tool=editStyle]').selectOption(style);
   for(const name of ['Map情報','ノーツ属性・リンク','イベント編集','この位置から試聴','先頭から試聴']){
    const b=await button(name).boundingBox();
    assert.ok(b&&b.width>=44&&b.height>=44,`${style} ${name} ${JSON.stringify(b)}`);
    assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=412&&b.y+b.height<=915,`${style} ${name} inside viewport`);
   }
  }
  assert.deepEqual(problems,[]);
});
