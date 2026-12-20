import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:8px}button,label{display:block;width:180px;height:32px;margin:5px 0}#scroller{height:130px;overflow:auto;touch-action:pan-y}#spacer{height:700px}</style>
<div id="song-picker">
<button id="main"><span>Activate</span></button>
<button id="mutating">Hides itself</button>
<button id="guarded">Cancels activation</button>
<button id="disabled" disabled>Disabled</button>
<button id="aria" aria-disabled="true">ARIA disabled</button>
<button id="rail" data-sfx-silent>Scroll rail</button>
<div inert><button id="inert">Inert</button></div>
<div id="plain">Plain text</div>
<div id="scroller"><button id="song">Song in a scrolling list</button><div id="spacer"></div></div>
</div>
<div id="settings"><label id="radio-label" for="radio">Mode radio label</label><input id="radio" type="radio" name="mode"></div>`;

for(const engine of ['Chromium','WPE WebKit'])test(engine+' plays push only on completed real control activations',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:60_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.pathname==='/activation-test'){res.writeHead(200,{'content-type':'text/html'}).end(html);return;}
   const response=await packed.fetch(new Request(url));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
   ?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
   :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:660},hasTouch:true});
  await page.goto('http://127.0.0.1:'+server.address().port+'/activation-test');
  await page.evaluate(async()=>{
   const {bindSfxControls}=await import('/sfx.mjs');
   window.sfx={p:0,sounds:[],clicks:[],input:[]};
   bindSfxControls(document,{prepare:()=>sfx.p++,play:name=>sfx.sounds.push(name)});
   document.addEventListener('click',event=>sfx.clicks.push({id:event.target.closest('button,label,input')?.id,trusted:event.isTrusted,detail:event.detail}));
   for(const type of ['pointerdown','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel']){
    document.addEventListener(type,e=>sfx.input.push({type,id:e.target.closest('button')?.id,trusted:e.isTrusted,pointer:e.pointerType}),true);
   }
   document.getElementById('guarded').addEventListener('click',e=>e.preventDefault());
   document.getElementById('mutating').addEventListener('click',e=>e.target.hidden=true);
  });
  const snapshot=()=>page.evaluate(()=>sfx);
  const pushes=async()=>((await snapshot()).sounds.filter(x=>x==='button_push').length);
  const point=async id=>{
   const b=await page.locator('#'+id).boundingBox();
   return [b.x+b.width/2,b.y+b.height/2];
  };
  let expected=0;
  await page.mouse.move(...await point('main'));
  await page.mouse.down();
  assert.equal(await pushes(),0,'pointerdown prepares but does not play');
  assert.ok((await snapshot()).p>0);
  await page.mouse.up();
  assert.equal(await pushes(),++expected,'genuine nested-target mouse click');
  assert.ok((await snapshot()).sounds.includes('button_over'),'existing hover sound preserved');
  await page.locator('#main').focus();
  await page.keyboard.press('Enter');
  assert.equal(await pushes(),++expected,'trusted focus activation');
  await page.keyboard.press('Space');
  assert.equal(await pushes(),++expected,'trusted keyboard button activation exactly once');

  await page.locator('#radio-label').click();
  assert.equal(await page.locator('#radio').isChecked(),true);
  assert.equal(await pushes(),++expected,'forwarded label activation counted once');

  await page.locator('#mutating').click();
  assert.equal(await page.locator('#mutating').getAttribute('hidden'),'');
  assert.equal(await pushes(),++expected,'button hiding itself still sounded');
  for(const item of ['guarded','disabled','aria','inert','plain','rail'])await page.mouse.click(...await point(item));
  assert.equal(await pushes(),expected,'canceled, disabled, inert, blank and scrollbar clicks are silent');
  const [x,y]=await point('main');
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+35,y,{steps:3});await page.mouse.up();
  assert.equal(await pushes(),expected,'mouse drag on the same control is not a tap');
  await page.evaluate(()=>document.getElementById('main').click());
  await page.locator('#main').dispatchEvent('click');
  assert.equal(await pushes(),expected,'no synthetic double-play');

  const [sx,sy]=await point('song');
  await page.touchscreen.tap(sx,sy);
  assert.equal(await pushes(),++expected,'trusted tap activates the physical song row once');
  await page.mouse.move(sx,sy);await page.mouse.wheel(0,95);
  await page.waitForFunction(()=>document.querySelector('#scroller').scrollTop>0);
  assert.equal(await pushes(),expected,'native wheel scroll is silent');

  if(engine==='Chromium'){
   await page.evaluate(()=>document.querySelector('#scroller').scrollTop=0);
   const cdp=await page.context().newCDPSession(page);
   const send=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:y===undefined?[]:[{x:Math.round(sx),y:Math.round(y),id:0}]});
   await send('touchStart',sy);await delay(40);
   assert.equal(await pushes(),expected,'touchstart on actionable song does not fire SFX');
   for(const d of [10,24,43,63,83]){await send('touchMove',sy-d);await delay(24);}
   await send('touchEnd');
   await page.waitForFunction(()=>document.querySelector('#scroller').scrollTop>0);
   assert.equal(await pushes(),expected,'trusted touch swipe starting on song scrolled without a push sound');
   const r=await snapshot();
   assert.ok(r.input.some(x=>x.type==='pointercancel'&&x.id==='song'&&x.trusted));
  }
 });
