import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
const deps=process.env.RELASER_BROWSER_DEPS;
test('mobile editor follows Web Audio, holds on stop and pans all event tracks',{skip:!deps},async t=>{
 const {chromium}=createRequire(import.meta.url)(join(deps,'playwright'));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 page.setDefaultTimeout(3500);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(!/^\/[a-z0-9-]+\.(mjs|css|html)$/.test(path)||path==='/main.mjs')return route.abort();
  try{
   const body=await readFile(new URL('../web'+path,import.meta.url));
   await route.fulfill({body,contentType:path.endsWith('mjs')?'text/javascript':path.endsWith('css')?'text/css':'text/html'});
  }catch{await route.abort();}
 });
 await page.goto('http://localhost/index.html');
 await page.evaluate(async()=>{
  document.body.dataset.phase='editor';
  document.body.dataset.screenMode='full';
  document.querySelector('#boot-loader').hidden=true;
  const {mountChartEditor}=await import('./editor-stage.mjs');
  const editor=mountChartEditor(document.querySelector('#chart-editor'));
  window.openTest=style=>{
   document.querySelector('[data-tool=editStyle]').value=style;
   document.querySelector('[data-tool=editStyle]').dispatchEvent(new Event('change'));
  };
  editor.open({title:'test',difficulty:'easy',bpm:120,offset:100,tempo:[[1,60]],notes:[]},{
   preview:async()=>{
    const audio=new AudioContext();await audio.resume();
    const start=audio.currentTime;
    return {getTime:()=>audio.currentTime-start,stop:()=>audio.close()};
   }
  });
 });
 const play=page.locator('[data-tool=playHere]'),grid=page.locator('[data-tool=grid]');
 await play.tap();
 await page.waitForFunction(()=>Number(document.querySelector('[data-tool=grid]').dataset.previewBeat)>1.05);
 await play.tap();
 const stopped=await grid.getAttribute('data-scroll-beat');
 await page.waitForTimeout(120);
 assert.equal(await grid.getAttribute('data-scroll-beat'),stopped);
 assert.ok(Number(stopped)>1);
 await page.evaluate(()=>window.openTest('nodenote'));
 await page.evaluate(()=>window.openTest('re013'));
 await page.locator('[data-tool=events]').tap();
 const session=await page.context().newCDPSession(page);
 const tracks=page.locator('[data-event-track]');
 assert.equal(await tracks.count(),4);
 for(const track of await tracks.all()){
  const box=await track.boundingBox();
  assert.ok(box);
  const before=Number(await grid.getAttribute('data-scroll-beat'));
  const send=(type,dy)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:box.x+box.width/2,y:box.y+box.height*.7-dy}]});
  await send('touchStart',0);await send('touchMove',35);await send('touchMove',75);await send('touchEnd',75);
  assert.ok(Number(await grid.getAttribute('data-scroll-beat'))>before);
 }
 assert.deepEqual(errors,[]);
});
