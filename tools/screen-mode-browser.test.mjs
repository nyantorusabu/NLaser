import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {cameraProjection,playfieldViewport,stretchCameraProjection} from '../web/playfield.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const wasm=process.env.RELASER_TEST_WASM;
const engines=[['Chromium',process.env.RELASER_CHROMIUM_PATH],['WPE WebKit',process.env.RELASER_WEBKIT_PATH]];
const origin='http://rustlaser.test';
const sizes=[[960,360],[320,618]];
const modes=['scratch','native','full'];
const selectedMode=process.env.RELASER_SCREEN_MODE,selectedSize=process.env.RELASER_VIEWPORT_SIZE;

test('only Full changes projected axis ratio; its lane anchors still follow the drawn lanes',()=>{
 for(const [width,height] of sizes){
  for(const mode of modes){
   const L=playfieldViewport(width,height,mode);
   const raw=cameraProjection([0,0,0,0,0,0],L.width,L.height);
   const p=stretchCameraProjection(raw,L.x,L.y);
   const a=p.point([0,0,400]),b=p.point([20,20,400]);
   assert.deepEqual(a.slice(0,2),[width/2,height/2]);
   assert.equal(a[2],b[2]);
   const ratio=(b[0]-a[0])/(a[1]-b[1]);
   assert.ok(Math.abs(ratio-(mode==='full'?(width/height)/(4/3):1))<1e-10);
  }
 }
});

for(const [name,exe] of engines)test(name+' keeps browser pixel aspect and modal input across all screen modes',
 {skip:!deps||!wasm||!exe,timeout:240_000},async t=>{
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=await (name==='Chromium'?chromium:webkit).launch({executablePath:exe,headless:true,
  ...(name==='Chromium'?{args:['--no-sandbox','--no-zygote','--disable-dev-shm-usage']}:{}),
 });
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:320,height:618},hasTouch:true,deviceScaleFactor:2,reducedMotion:'reduce'});
 const runtime=await readFile(wasm);
 const mime={mjs:'text/javascript',html:'text/html',css:'text/css',wasm:'application/wasm',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2'};
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin!==origin)return route.abort();
  const path=url.pathname==='/'?'index.html':url.pathname.slice(1);
  const ext=path.split('.').at(-1);
  if(path==='rustlaser.wasm')return route.fulfill({body:runtime,contentType:mime.wasm});
  try{
   const body=await readFile(new URL('../web/'+path,import.meta.url));
   return route.fulfill({body,contentType:mime[ext]??'application/octet-stream'});
  } catch {return route.fulfill({status:404,body:''});}
 });
 await page.addInitScript(()=>{
  const mode=new URL(location.href).searchParams.get('mode');
  if(mode)localStorage.setItem('rustlaser-screen-mode',mode);
  let clock=0, token=0;
  const nativeFrame=requestAnimationFrame,nativeCancel=cancelAnimationFrame,pending=new Map();
  Object.defineProperty(window,'AudioContext',{value:class{get currentTime(){return clock}async resume(){}}});
  window.requestAnimationFrame=fn=>{
   if(!['playing','ended'].includes(document.body?.dataset.phase))return nativeFrame(fn);
   pending.set(--token,fn);return token;
  };
  window.cancelAnimationFrame=id=>id<0?pending.delete(id):nativeCancel(id);
  window.stepModeFrame=seconds=>{
   clock=seconds;
   const frames=[...pending.values()];pending.clear();
   for(const f of frames)f(seconds*1000);
  };
  window.canvasAxes={};
  const capture=(ctx,kind)=>{
   const phase=document.body?.dataset.phase,id=ctx.canvas.id,m=ctx.getTransform();
   const ratio=Math.hypot(m.a,m.c)/Math.hypot(m.b,m.d);
   (window.canvasAxes[phase+':'+id+':'+kind]??=new Set()).add(Number(ratio.toFixed(6)));
  };
  const p=CanvasRenderingContext2D.prototype;
  const nativeArc=p.arc,nativeLine=p.lineTo,nativeImage=p.drawImage;
  p.arc=function(...args){
   if(document.body?.dataset.phase!=='ended'||(args[0]===240&&args[1]===360&&args[2]===115))capture(this,'circle');
   if(this.canvas.id==='settings-canvas'&&args[2]===6){
    const T=this.getTransform();
    window.sliderMark={x:T.a*args[0]+T.e,y:T.d*args[1]+T.f,sx:T.a,sy:T.d};
   }
   return nativeArc.apply(this,args);
  };
  p.lineTo=function(...args){
   if(this.canvas.id==='canvas'&&document.body.dataset.phase==='playing')capture(this,'lane');
   return nativeLine.apply(this,args);
  };
  p.drawImage=function(...args){
   if(this.canvas.id==='title-canvas')capture(this,'art');
   return nativeImage.apply(this,args);
  };
 });
 const chart={targets:[{isStage:true,lists:{c:['譜面データ/charts',[
  '#表示モード /120/140','*NORMAL/3','1/1/0/1/null','3/4/0/1/null',
  ...Array.from({length:24},(_,i)=>['#Scroll fixture '+i+'/120/0','*NORMAL/3','1/1/0/1/null']).flat(),
 ]]}}]};
 const wait=phase=>page.waitForFunction(p=>document.body.dataset.phase===p,phase,{polling:25});
 const bbox=selector=>page.locator(selector).evaluate(c=>{
  const r=c.getBoundingClientRect();
  return {w:r.width,h:r.height,bw:c.width,bh:c.height};
 });
 const axes=key=>page.evaluate(key=>{
  const c=document.getElementById(key.split(':')[1]),b=c.getBoundingClientRect();
  const cssFactor=(b.width/c.width)/(b.height/c.height);
  return [...window.canvasAxes[key]??[]].map(n=>n*cssFactor);
 },key);
 const selectMode=async mode=>page.evaluate(mode=>{
  const radio=document.querySelector('input[name=screen-mode][value="'+mode+'"]');
  radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));
 },mode);
 const checkCanvas=async(selector,w,h,mode)=>{
  const fit=mode==='scratch'?Math.min(w/480,h/360):null;
  const A=await bbox(selector),expected=fit?[480*fit,360*fit]:[w,h];
  assert.ok(Math.abs(A.w-expected[0])<1&&Math.abs(A.h-expected[1])<1,JSON.stringify({mode,selector,A,expected}));
  assert.ok(Math.abs(A.bw-2*A.w)<2&&Math.abs(A.bh-2*A.h)<2,JSON.stringify(A));
 };
 for(const [w,h] of sizes){
  for(const mode of modes){
   if((selectedMode&&selectedMode!==mode)||(selectedSize&&selectedSize!==w+'x'+h))continue;
   await page.setViewportSize({width:w,height:h});
   await page.goto(origin+'/?mode='+mode);
   await page.waitForFunction(mode=>document.body.dataset.screenMode===mode&&!document.querySelector('#start').disabled,mode);
   await page.waitForFunction(()=>window.canvasAxes['title:title-canvas:art']?.size>0);
   const expectedRatio=mode==='full'?(w/480)/(h/360):1;
   await checkCanvas('#title-canvas',w,h,mode);
   assert.ok((await axes('title:title-canvas:art')).every(x=>Math.abs(x-expectedRatio)<.006));
   const title=await page.locator('#title-canvas').boundingBox();
   const volume=await page.locator('[data-title-volume="music"]').boundingBox();
   const volumeScaleY=mode==='full'?title.height/360:Math.min(title.width/480,title.height/360);
   assert.ok(Math.abs(volume.x-title.x)<1&&Math.abs(volume.y+volume.height-title.y-title.height+39*volumeScaleY)<1,
    JSON.stringify({mode,title,volume}));
   const packName=`display-${w}x${h}-${mode}.sb3`;
   await page.locator('#project').setInputFiles(beatmapFixture(packName,chart));
   await wait('songs');
   await page.waitForFunction(()=>window.canvasAxes['songs:picker-canvas:circle']?.size>0);
   await checkCanvas('#picker-canvas',w,h,mode);
   assert.ok((await axes('songs:picker-canvas:circle')).every(x=>Math.abs(x-expectedRatio)<.006));
   const picker=await page.locator('#picker-canvas').boundingBox();
   const rows=await page.locator('#pick-list').boundingBox();
   const pickerX=mode==='full'?picker.width/480:Math.min(picker.width/480,picker.height/360);
   const pickerY=mode==='full'?picker.height/360:pickerX;
   const back=await page.locator('#pick-back').boundingBox();
   assert.ok(Math.abs(back.x-picker.x)<1&&Math.abs(back.width-picker.width)<1&&Math.abs(back.height-95*pickerY)<1);
   const headerPixel=(factor=.8,y=4)=>page.locator('#picker-canvas').evaluate((c,[x,y])=>{
    const r=c.getBoundingClientRect();
    return [...c.getContext('2d').getImageData((x-r.x)*c.width/r.width,(y-r.y)*c.height/r.height,1,1).data];
   },[back.x+back.width*factor,back.y+y*pickerY]);
   for(const factor of [.02,.98]){
    assert.equal(await page.getByRole('button',{name:'Package一覧に戻る',exact:true}).count(),1);
    assert.deepEqual(await headerPixel(factor,75),[170,204,255,255]);
    const point=[back.x+factor*back.width,back.y+75*pickerY];
    assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,point),'pick-back');
    await page.touchscreen.tap(...point);await wait('packs');
    assert.equal(await page.locator('#pick-back').isVisible(),false);
    assert.equal(await page.locator('#pick-title').textContent(),'パック');
    assert.deepEqual(await headerPixel(),[255,255,255,255]);
    await page.getByRole('button',{name:packName,exact:true}).click();await wait('songs');
   }
   assert.ok(Math.abs(rows.x+rows.width-picker.x-picker.width+20*pickerX)<1&&Math.abs(rows.y+rows.height-picker.y-picker.height)<1,
    JSON.stringify({mode,picker,rows}));
   const rail=await page.locator('.pick-scroll-rail').boundingBox();
   await page.waitForFunction(()=>{
    const list=document.querySelector('#pick-list');return list.scrollHeight-list.clientHeight>20;
   });
   const railY=rail.y+22*pickerY+(rail.height-43*pickerY)/2;
   const railPoint=[rail.x+rail.width/2,railY];
   const railHit=await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.className,railPoint);
   assert.equal(railHit,'pick-scroll-rail',JSON.stringify({w,h,mode,railPoint,railHit,rail,rows}));
   await page.touchscreen.tap(...railPoint);
   const scroll=await page.locator('#pick-list').evaluate(el=>({
    top:el.scrollTop,height:el.scrollHeight,viewport:el.clientHeight,phase:document.body.dataset.phase,
   }));
   assert.ok(Math.abs(scroll.top/(scroll.height-scroll.viewport)-.5)<.02,JSON.stringify({mode,scroll}));
   await page.touchscreen.tap(rail.x+rail.width/2,rail.y+10*pickerY);
   assert.equal(await page.locator('#pick-list').evaluate(el=>el.scrollTop),0);
   const gear=await page.locator('#picker-settings').boundingBox();
   const gearPoint=[gear.x+gear.width/2,gear.y+gear.height/2];
   assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,gearPoint),'picker-settings');
   await page.touchscreen.tap(...gearPoint);
   await wait('settings');
   await page.waitForFunction(()=>window.canvasAxes['settings:settings-canvas:circle']?.size>0);
   await checkCanvas('#settings-canvas',w,h,mode);
   assert.ok((await axes('settings:settings-canvas:circle')).every(x=>Math.abs(x-expectedRatio)<.006));
   const settings=await page.locator('#settings-canvas').boundingBox();
   const close=await page.locator('#settings-close').boundingBox();
   const tab=await page.locator('#settings-files').boundingBox();
   const settingsX=mode==='full'?settings.width/480:Math.min(settings.width/480,settings.height/360);
   const settingsY=mode==='full'?settings.height/360:settingsX;
   assert.ok(Math.abs(close.x-settings.x)<1&&Math.abs(close.width-50*settingsX)<1);
   assert.ok(Math.abs(tab.x+tab.width-settings.x-settings.width+11*settingsX)<1&&
    Math.abs(tab.y+tab.height-settings.y-settings.height+22*settingsY)<1,JSON.stringify({mode,settings,tab}));
   // Actual rendered violet rim around the same circular slider marker,
   // sampled horizontally and vertically in the canvas bitmap.
   if(w===320&&mode==='native')assert.deepEqual(await page.evaluate(()=>{
    const {x,y,sx,sy}=window.sliderMark;
    const ctx=document.querySelector('#settings-canvas').getContext('2d');
    const purple=(px,py)=>{
     const [r,g,b]=ctx.getImageData(Math.round(px),Math.round(py),1,1).data;
     return r<151&&g<151&&b>230;
    };
    const r=[-5.1,-4.9,4.9,5.1];
    return [r.some(n=>purple(x+n*sx,y)),r.some(n=>purple(x,y+n*sy))];
   }),[true,true]);
   if(mode==='native'&&w>2*h){
    const speed=await page.locator('#option-speed').boundingBox(),music=await page.locator('#option-music').boundingBox();
    assert.ok(speed.x+speed.width<music.x&&music.y<speed.y,JSON.stringify({speed,music}));
   }
   const keys=await page.locator('#rebind-1').boundingBox();
   assert.ok(keys.width>23&&keys.height>=21);
   await selectMode(mode);
   await page.locator('#settings-close').click();
   await wait('songs');
   await page.locator('#pick-list button').first().click();
   await wait('difficulty');
   assert.equal(await page.locator('#picker-packs, #picker-audio').count(),0);
   assert.equal(await page.getByRole('button',{name:'PACK',exact:true}).count(),0);
   assert.deepEqual(await headerPixel(.98,75),[170,204,255,255]);
   await page.touchscreen.tap(back.x+back.width*.98,back.y+75*pickerY);
   await wait('songs');
   assert.equal(await page.locator('#pick-list button').first().evaluate(el=>document.activeElement===el),true);
   await page.locator('#pick-list button').first().click();await wait('difficulty');
   await page.locator('#pick-list button').first().click();
   await wait('playing');
   await page.waitForFunction(()=>document.querySelector('#canvas').width>10,null,{polling:25});
   await page.evaluate(()=>{delete canvasAxes['playing:canvas:lane'];stepModeFrame(3.9);});
   await checkCanvas('#canvas',w,h,mode);
   const laneRatio=(await axes('playing:canvas:lane'))[0];
   const target=mode==='full'?(w/h)/(4/3):1;
   assert.ok(Math.abs(laneRatio-target)<.006,JSON.stringify({w,h,mode,laneRatio,target}));
   await page.evaluate(()=>stepModeFrame(7));
   await wait('ended');
   await checkCanvas('#canvas',w,h,mode);
   const resultAxes=await axes('ended:canvas:circle');
   assert.ok(resultAxes.length&&resultAxes.every(x=>Math.abs(x-expectedRatio)<.006));
   if(w===320&&mode==='native'){
    const header=await page.locator('#canvas').evaluate(c=>{
     const scale=Math.min(c.width/480,c.height/360);
     return [...c.getContext('2d').getImageData(c.width*.5,12*scale,1,1).data];
    });
    assert.deepEqual(header,[102,102,255,255]);
   }
   const result=await page.locator('#canvas').boundingBox();
   const resultX=mode==='full'?result.width/480:Math.min(result.width/480,result.height/360);
   const resultY=mode==='full'?result.height/360:resultX;
   const point=[result.x+30*resultX,result.y+30*resultY];
   assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,point),'result-back');
   await page.touchscreen.tap(...point);await wait('difficulty');
  }
 }
});
