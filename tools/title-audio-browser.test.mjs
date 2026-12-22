import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createAudioPreferences} from '../web/audio-preferences.mjs';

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
   await page.goto(address);
   const music=page.getByRole('button',{name:'MUSIC',exact:true}),sfx=page.getByRole('button',{name:'SFX',exact:true});
   const musicSlider=page.locator('#title-music-volume'),sfxSlider=page.locator('#title-sfx-volume');
   const row=async locator=>{const b=await locator.boundingBox();return {x:b.x+b.width*.15,y:b.y+b.height*.5};};
   const open=async locator=>{
    const {x,y}=await row(locator);
    if(touch)await page.touchscreen.tap(x,y);else await page.mouse.move(x,y);
   };
   const path=async(locator,n)=>{
    const {x,y,width,height}=await locator.boundingBox();
    return {x:x+width*(1+15*n/100)/17,y:y+height/2};
   };
   const value=async(locator,expected)=>await page.waitForFunction(([id,n])=>Math.abs(document.getElementById(id).value-n)<=1,[await locator.getAttribute('id'),expected]);
   await music.waitFor();
   assert.equal(await music.getAttribute('aria-expanded'),'false');
   assert.equal(await sfx.getAttribute('aria-expanded'),'false');
   assert.deepEqual(await regionPixel(),[255,255,255,255]);
   await open(music);await musicSlider.waitFor();
   assert.equal(await musicSlider.inputValue(),'20');
   await page.waitForFunction(()=>{
    const canvas=document.getElementById('title-canvas');
    const unit=Math.min(canvas.width/480,canvas.height/360);
    const [r,g,b,a]=canvas.getContext('2d').getImageData(260*unit,canvas.height-43*unit,1,1).data;
    return r===170&&g===204&&b===255&&a===255;
   });
   assert.deepEqual(await regionPixel(),[170,204,255,255]);
   const first=await path(musicSlider,touch?65:43);
   if(touch)await page.touchscreen.tap(first.x,first.y);
   else {
    await page.mouse.move(first.x,first.y);await page.mouse.down();
    const end=await path(musicSlider,65);await page.mouse.move(end.x,end.y,{steps:4});await page.mouse.up();
   }
   await value(musicSlider,65);
   assert.equal(await page.locator('body').getAttribute('data-phase'),'title');
   if(!touch){
    await page.mouse.wheel(0,-120);await page.waitForFunction(()=>document.querySelector('#title-music-volume').value==='66');
    await page.mouse.wheel(0,120);await page.waitForFunction(()=>document.querySelector('#title-music-volume').value==='65');
   }
   await open(sfx);await sfxSlider.waitFor();
   assert.equal(await music.getAttribute('aria-expanded'),'false');
   assert.equal(await sfxSlider.inputValue(),'20');
   await sfxSlider.focus();await page.keyboard.press('ArrowRight');
   assert.equal(await sfxSlider.inputValue(),'21');
   if(touch){await open(sfx);await sfxSlider.waitFor({state:'hidden'});}
   else {await page.mouse.move(10,10);await page.locator('#start').focus();await sfxSlider.waitFor({state:'hidden'});}
   await page.reload();
   await music.waitFor();await open(music);await value(musicSlider,65);
   await open(sfx);await value(sfxSlider,21);
   assert.deepEqual(requests.filter(path=>path.startsWith('/api/original-chart/')),[]);
   if(touch)await page.touchscreen.tap(10,10);else await page.mouse.click(10,10);
   await page.waitForFunction(()=>document.body.dataset.phase==='songs');
   await page.close();
  }
 });
