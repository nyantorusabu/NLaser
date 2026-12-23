import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createAudioPreferences} from '../web/audio-preferences.mjs';
import {titleVolumePoint,titleVolumeValue,waitTitleReady} from './canvas-title-fixture.mjs';

test('audio preferences match defaults, clamp, restore, and work without storage',()=>{
 const data=new Map(),storage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
 const config=createAudioPreferences(storage);
 assert.deepEqual(['music','sfx'].map(channel=>config.get(channel)),[20,20]);
 const observed=[],off=config.subscribe((...change)=>observed.push(change));
 config.set('music',79.6);config.set('music',Infinity);config.set('sfx',-3);config.set('bogus',5);
 assert.deepEqual(observed,[['music',80],['sfx',0]]);
 off();config.set('music',101);
 assert.deepEqual(observed,[['music',80],['sfx',0]]);
 assert.equal(createAudioPreferences(storage).gain('music'),1);
 assert.equal(createAudioPreferences(storage).gain('sfx'),0);
 const disabled=createAudioPreferences({getItem(){throw Error('unavailable')},setItem(){throw Error('unavailable')}});
 disabled.set('sfx',50);assert.equal(disabled.gain('sfx'),.5);
});

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' operates title volume by mouse, touch, and keyboard without starting the game',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:35_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const requests=[];
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   requests.push(url.pathname);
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
  for(const touch of [false,true]){
   const page=await browser.newPage({viewport:touch?{width:390,height:780}:{width:1000,height:465},hasTouch:touch,deviceScaleFactor:1,reducedMotion:'reduce'});
   const address='http://127.0.0.1:'+server.address().port;
   const regionPixel=()=>page.locator('#title-canvas').evaluate(canvas=>{
    const unit=Math.min(canvas.width/480,canvas.height/360);
    return [...canvas.getContext('2d').getImageData(260*unit,canvas.height-43*unit,1,1).data];
   });
   // The pill centre is on the #aaccff stroke only while that pill is open.
   const pillPixel=async channel=>{
    const {x,y}=await titleVolumePoint(page,channel,'pill');
    return page.locator('#title-canvas').evaluate((canvas,{x,y})=>{
     const r=canvas.getBoundingClientRect();
     const px=Math.round((x-r.left)*canvas.width/r.width),py=Math.round((y-r.top)*canvas.height/r.height);
     return [...canvas.getContext('2d').getImageData(px,py,1,1).data];
    },{x,y});
   };
   const waitPill=async(channel,expected)=>{
    for(let i=0;i<40;i++){
     if(JSON.stringify(await pillPixel(channel))===JSON.stringify(expected))return;
     await page.waitForTimeout(25);
    }
    assert.deepEqual(await pillPixel(channel),expected);
   };
   const open=async channel=>{
    const {rect}=await titleVolumePoint(page,channel,'pill');
    const x=rect.x+rect.w*.15,y=rect.y+rect.h/2;
    if(touch)await page.touchscreen.tap(x,y);else await page.mouse.move(x,y);
   };
   // A point on the slider track for value n (same fraction the old range
   // input used: the track spans -90..60 inside the -100..70 hit region).
   const sliderPoint=async(channel,n)=>{
    const {rect}=await titleVolumePoint(page,channel,'slider');
    return {x:rect.x+rect.w*(1+.15*n)/17,y:rect.y+rect.h/2};
   };
   const value=async(channel,expected)=>await page.waitForFunction(([channel,expected])=>{
    const saved=JSON.parse(localStorage.getItem('rustlaser-audio-volume')??'null');
    return Math.abs((saved?.[channel]??20)-expected)<=1;
   },[channel,expected]);
   await page.goto(address);
   await waitTitleReady(page);
   assert.deepEqual(await pillPixel('music'),[255,255,255,255]);
   assert.deepEqual(await pillPixel('sfx'),[255,255,255,255]);
   assert.deepEqual(await regionPixel(),[255,255,255,255]);
   await open('music');
   assert.equal(await titleVolumeValue(page,'music'),20);
   await page.waitForFunction(()=>{
    const canvas=document.getElementById('title-canvas');
    const unit=Math.min(canvas.width/480,canvas.height/360);
    const [r,g,b,a]=canvas.getContext('2d').getImageData(260*unit,canvas.height-43*unit,1,1).data;
    return r===170&&g===204&&b===255&&a===255;
   });
   assert.deepEqual(await regionPixel(),[170,204,255,255]);
   assert.deepEqual(await pillPixel('music'),[170,204,255,255]);
   const first=await sliderPoint('music',touch?65:43);
   if(touch)await page.touchscreen.tap(first.x,first.y);
   else {
    await page.mouse.move(first.x,first.y);await page.mouse.down();
    const end=await sliderPoint('music',65);await page.mouse.move(end.x,end.y,{steps:4});await page.mouse.up();
   }
   await value('music',65);
   assert.equal(await page.locator('body').getAttribute('data-phase'),'title');
   if(!touch){
    await page.mouse.wheel(0,-120);await value('music',66);
    await page.mouse.wheel(0,120);await value('music',65);
   }
   await open('sfx');
   await waitPill('music',[255,255,255,255]);
   await waitPill('sfx',[170,204,255,255]);
   assert.equal(await titleVolumeValue(page,'sfx'),20);
   // Keyboard: focus the canvas, Tab to the open SFX slider, ArrowRight +1.
   await page.locator('#title-canvas').focus();
   await page.keyboard.press('Tab');await page.keyboard.press('Tab');await page.keyboard.press('Tab');
   await page.keyboard.press('ArrowRight');
   await value('sfx',21);
   if(touch){await open('sfx');await waitPill('sfx',[255,255,255,255]);}
   else {
    await page.mouse.move(10,10);
    await page.keyboard.press('Tab');
    await waitPill('sfx',[255,255,255,255]);
   }
   await page.reload();
   await waitTitleReady(page);
   await open('music');await value('music',65);
   await open('sfx');await value('sfx',21);
   assert.deepEqual(requests.filter(path=>path.startsWith('/api/original-chart/')),[]);
   if(touch)await page.touchscreen.tap(10,10);else await page.mouse.click(10,10);
   await page.waitForFunction(()=>document.body.dataset.phase==='songs');
   await page.close();
  }
 });
