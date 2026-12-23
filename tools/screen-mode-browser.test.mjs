import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {titleVolumePoint} from './canvas-title-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {wav} from './scratch-audio-fixture.mjs';
import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {parseProject} from '../web/charts.mjs';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {cameraProjection} from '../web/playfield.mjs';
import {editorTargetBox,editorToolAt,editorHitState} from './editor-test-route.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const engines=[['Chromium',process.env.RELASER_CHROMIUM_PATH],['WPE WebKit',process.env.RELASER_WEBKIT_PATH]];
const sizes=[[1280,720],[393,851]];
const reference=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{rows:['譜面データ/charts',[
 '#Boot fixture/120/0','*NORMAL/3','1/1/0/1/null','3/4/0/1/null',
]]}}]}));
const modes=['scratch','native'];
const selectedMode=process.env.RELASER_SCREEN_MODE,selectedSize=process.env.RELASER_VIEWPORT_SIZE;

test('full-aspect projection stays centered and does not stretch the lane axes',()=>{
 for(const [width,height] of sizes){
  const p=cameraProjection([0,0,0,0,0,0],width,height);
  const a=p.point([0,0,400]),b=p.point([20,20,400]);
  assert.deepEqual(a.slice(0,2),[width/2,height/2]);
  assert.equal(a[2],b[2]);
  assert.ok(Math.abs((b[0]-a[0])/(a[1]-b[1])-1)<1e-10);
 }
});

for(const [name,exe] of engines)test(name+' keeps browser pixel aspect and modal input across all screen modes',
 {skip:!deps||!exe,timeout:240_000},async t=>{
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=await (name==='Chromium'?chromium:webkit).launch({executablePath:exe,headless:true,
  ...(name==='Chromium'?{args:['--no-sandbox','--no-zygote','--disable-dev-shm-usage']}:{}),
 });
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:320,height:618},hasTouch:true,deviceScaleFactor:2,reducedMotion:'reduce'});
 const bundle=process.env.RELASER_SCREEN_BUNDLE;
 const {default:packed}=await import(bundle?pathToFileURL(bundle):'../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),original=fixtureOriginal(reference,url);
  if(original){res.setHeader('content-type',original[1]);res.end(original[0]);return;}
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>{server.closeAllConnections();server.close();});
 const origin='http://127.0.0.1:'+server.address().port;
 page.on('console',msg=>{if(msg.type()==='error')t.diagnostic(msg.text());});
 page.on('pageerror',error=>t.diagnostic(error.stack||error.message));
 page.setDefaultTimeout(10000);
 await page.route('https://assets.scratch.mit.edu/**',route=>route.fulfill({
  contentType:'audio/wav',body:wav,headers:{'access-control-allow-origin':'*'},
 }));
 await page.addInitScript(()=>{
  const mode=new URL(location.href).searchParams.get('mode');
  if(mode)localStorage.setItem('rustlaser-screen-mode',mode);
  let clock=0, token=0;
  const nativeFrame=requestAnimationFrame,nativeCancel=cancelAnimationFrame,pending=new Map();
  Object.defineProperty(window,'AudioContext',{value:class{
   get currentTime(){return clock}
   async resume(){}
   async decodeAudioData(){return {duration:16};}
   createGain(){return {gain:{value:1,setTargetAtTime(){}},connect(){}};}
   createBufferSource(){return {connect(){},start(){},stop(){},addEventListener(){}};}
  }});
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
  const nativeArc=p.arc,nativeLine=p.lineTo,nativeImage=p.drawImage,nativeRect=p.fillRect;
  p.fillRect=function(...args){
   if(this.canvas.id==='canvas'&&document.body?.dataset.phase==='playing'&&this.fillStyle==='#aaaaaa'&&Math.abs(args[1])<2)
    window.progressWidth=args[2];
   return nativeRect.apply(this,args);
  };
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
  const expected=fit?[480*fit,360*fit]:[w,h];
  // WebKit can paint one frame with the previous dynamic viewport unit
  // immediately after changing mode or size. Assert the committed frame.
  const matches=A=>Math.abs(A.w-expected[0])<1&&Math.abs(A.h-expected[1])<1&&
   Math.abs(A.bw-2*A.w)<2&&Math.abs(A.bh-2*A.h)<2;
  let A;
  for(let i=0;i<40;i++){
   A=await bbox(selector);
   if(matches(A))return;
   await page.waitForTimeout(25);
  }
  assert.ok(matches(A),JSON.stringify({mode,selector,A,expected}));
 };
 const assertUniformResize=async(canvas,w,h)=>{
  // The Canvas title has no DOM controls to measure: the PRESS START point
  // and the volume pill rects come from the same layout functions the app
  // paints, normalised by the canvas unit exactly as the old DOM boxes were.
  const labels=['start-point','music-pill','sfx-pill'];
  const measure=()=>page.evaluate(async canvas=>{
   const box=document.querySelector(canvas).getBoundingClientRect(),u=Math.min(box.width/480,box.height/360);
   const {titleVolumeLayout}=await import('/title-audio.mjs');
   const {titleStartPoint}=await import('/title-stage.mjs');
   const layout=titleVolumeLayout(window.innerWidth,window.innerHeight,document.body.dataset.screenMode);
   const start=titleStartPoint(window.innerWidth,window.innerHeight,document.body.dataset.screenMode);
   return [
    [(start.x-box.x)/u,(start.y-box.y)/u,0,0],
    ...['music','sfx'].map(channel=>{
     const r=layout[channel].pill;
     return [(r.x-box.x)/u,(r.y-box.y)/u,r.w/u,r.h/u];
    }),
   ];
  },canvas);
  const waitFrames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const before=await measure(),multiple=w>h ? .5 : 2;
  await page.setViewportSize({width:w*multiple,height:h*multiple});await waitFrames();
  const after=await measure();
  for(let i=0;i<labels.length;i++)for(let k=0;k<4;k++)
   assert.ok(Math.abs(before[i][k]-after[i][k])<.035,
    JSON.stringify({label:labels[i],w,h,multiple,before:before[i],after:after[i]}));
  await page.setViewportSize({width:w,height:h});await waitFrames();
 };
 for(const [w,h] of sizes){
  for(const mode of modes){
   if((selectedMode&&selectedMode!==mode)||(selectedSize&&selectedSize!==w+'x'+h))continue;
   await page.setViewportSize({width:w,height:h});
   await page.goto(origin+'/?mode='+mode);
   await page.locator('#boot-loader').waitFor({state:'hidden',timeout:12000});
   assert.equal(await page.locator('body').getAttribute('data-screen-mode'),mode);
   assert.equal(await page.evaluate(()=>document.body.dataset.titleReady),'true');
   await page.waitForFunction(()=>window.canvasAxes['title:title-canvas:art']?.size>0);
   const expectedRatio=1;
   await checkCanvas('#title-canvas',w,h,mode);
   assert.ok((await axes('title:title-canvas:art')).every(x=>Math.abs(x-expectedRatio)<.006));
   const title=await page.locator('#title-canvas').boundingBox();
   const volume=(await titleVolumePoint(page,'music','pill')).rect;
   const volumeScaleY=Math.min(title.width/480,title.height/360);
   const titleLeft=title.x,titleBottom=title.y+title.height;
   assert.ok(Math.abs(volume.x-titleLeft)<1&&Math.abs(volume.y+volume.h-titleBottom+39*volumeScaleY)<1,
    JSON.stringify({mode,title,volume}));
   const shot=label=>process.env.RELASER_SCREENSHOTS&&page.screenshot({
    path:join(process.env.RELASER_SCREENSHOTS,`${name.replaceAll(' ','-')}-${w}x${h}-${mode}-${label}.png`),
   });
   await shot('title');
   assert.equal(await page.locator('#title-account').count(),0,'Account belongs only in settings');
   if(mode==='native')await assertUniformResize('#title-canvas',w,h);
   const packName=`display-${w}x${h}-${mode}.sb3`;
   await page.getByRole('button',{name:'PRESS START',exact:true}).tap();await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');
   await page.getByRole('button',{name:'Manage Package',exact:true}).tap();await wait('nyaddon');
   await page.locator('#project').setInputFiles(beatmapFixture(packName,chart));
   await wait('songs');
   await page.waitForFunction(()=>window.canvasAxes['songs:picker-canvas:circle']?.size>0);
   await checkCanvas('#picker-canvas',w,h,mode);
   assert.ok((await axes('songs:picker-canvas:circle')).every(x=>Math.abs(x-expectedRatio)<.006));
   const picker=await page.locator('#picker-canvas').boundingBox();
   const rows=await page.locator('#pick-list').boundingBox();
   const pickerX=Math.min(picker.width/480,picker.height/360),pickerY=pickerX;
   const pickerLeft=picker.x,pickerBottom=picker.y+picker.height;
   // WS1: no header and no back plate on the picker; the top strip of the
   // canvas is white where the header band used to be.
   assert.equal(await page.locator('#pick-back').count(),0,'no back plate (B1)');
   const headerPixel=(factor=.8,y=4)=>page.locator('#picker-canvas').evaluate((c,[x,y])=>{
    const r=c.getBoundingClientRect();
    return [...c.getContext('2d').getImageData((x-r.x)*c.width/r.width,(y-r.y)*c.height/r.height,1,1).data];
   },[picker.x+picker.width*factor,picker.y+y*pickerY]);
   for(const factor of [.35,.98]){
    assert.deepEqual(await headerPixel(factor,4),[255,255,255,255]);
   }
   assert.ok(Math.abs(rows.x+rows.width-pickerLeft-picker.width+20*pickerX)<1&&Math.abs(rows.y+rows.height-pickerBottom)<1,
    JSON.stringify({mode,picker,rows}));
   await shot('songs');
   if(mode==='native')await assertUniformResize('#picker-canvas',['#pick-list','#pick-list button','.pick-scroll-rail','#picker-edit','#picker-settings'],w,h);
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
   await page.touchscreen.tap(rail.x+rail.width/2,rail.y+rail.height-3*pickerY);
   const ending=await page.locator('#pick-list').evaluate(el=>({top:el.scrollTop,max:el.scrollHeight-el.clientHeight}));
   assert.ok(Math.abs(ending.top-ending.max)<1,'bottom of the Full scroll rail reaches the last row');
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
   const settingsX=Math.min(settings.width/480,settings.height/360),settingsY=settingsX;
   const settingsLeft=settings.x;
   assert.ok(Math.abs(close.x-settingsLeft)<1&&Math.abs(close.width-50*settingsX)<1);
   // File tab is fifth of eight tabs. Surplus logical width is divided equally.
   const logicalWidth=mode==='native'?w/settingsX:480;
   const filesRight=80+35+43+35+49+35+4*4+5*(logicalWidth-480)/8;
   assert.ok(Math.abs(tab.x+tab.width-settingsLeft-filesRight*settingsX)<1&&
    Math.abs(tab.y+tab.height-settings.y-338*settingsY)<1,JSON.stringify({mode,settings,tab}));
   // Actual rendered violet rim around the same circular slider marker,
   // sampled horizontally and vertically in the canvas bitmap.
   if(w===393&&mode==='native')assert.deepEqual(await page.evaluate(()=>{
    const {x,y,sx,sy}=window.sliderMark;
    const ctx=document.querySelector('#settings-canvas').getContext('2d');
    const purple=(px,py)=>{
     const [r,g,b]=ctx.getImageData(Math.round(px),Math.round(py),1,1).data;
     return r<151&&g<151&&b>230;
    };
    const r=[-5.1,-4.9,4.9,5.1];
    return [r.some(n=>purple(x+n*sx,y)),r.some(n=>purple(x,y+n*sy))];
   }),[true,true]);
   if(mode==='native'&&w/h>4/3){
    const speed=await page.locator('#option-speed').boundingBox(),music=await page.locator('#option-music').boundingBox();
    assert.ok(music.y>speed.y&&Math.abs(music.x-speed.x)<1,JSON.stringify({speed,music}));
   }
   const keys=await page.locator('#rebind-1').boundingBox();
   assert.ok(Math.abs(keys.width-40*settingsX)<1&&keys.height>=21);
   assert.ok(Math.abs(keys.x-settings.x-120*settingsX)<1);
   assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,[keys.x+keys.width/2,keys.y+keys.height/2]),'rebind-1');
   await shot('settings');
   if(mode==='native')await assertUniformResize('#settings-canvas',[
    '#settings-close','#rebind-1','#rebind-2','#rebind-3','#rebind-4','#option-speed','#option-music',
    '#option-sfx-offset','#option-mode-native','#settings-display','#settings-files',
   ],w,h);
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
   assert.ok(await page.evaluate(()=>Math.abs(window.progressWidth-document.querySelector('#canvas').width)<2),
    'drawn playback timeline spans the available canvas');
   await shot('play');
   const target=1;
   assert.ok(Math.abs(laneRatio-target)<.006,JSON.stringify({w,h,mode,laneRatio,target}));
   await page.evaluate(()=>stepModeFrame(7));
   await wait('ended');
   await checkCanvas('#canvas',w,h,mode);
   const resultAxes=await axes('ended:canvas:circle');
   assert.ok(resultAxes.length&&resultAxes.every(x=>Math.abs(x-expectedRatio)<.006));
   if(w===393&&mode==='native'){
    const header=await page.locator('#canvas').evaluate(c=>{
     const scale=Math.min(c.width/480,c.height/360);
     return [...c.getContext('2d').getImageData(c.width*.5,12*scale,1,1).data];
    });
    assert.deepEqual(header,[102,102,255,255]);
   }
   const result=await page.locator('#canvas').boundingBox();
   const resultX=Math.min(result.width/480,result.height/360),resultY=resultX;
   const point=[result.x+30*resultX,result.y+30*resultY];
   await shot('result');
   assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,point),'result-back');
   await page.touchscreen.tap(...point);await wait('difficulty');
   await page.getByRole('button',{name:'EDIT',exact:true}).tap();
   await page.locator('#pick-list button').first().tap();await wait('editor');
   await checkCanvas('#chart-editor > canvas',w,h,mode);
   const editCanvas=await page.locator('#chart-editor > canvas').boundingBox();
   const editGrid=await editorTargetBox(page,'grid');
   const nativeWorkspace=mode==='native'&&Math.abs(editCanvas.width/editCanvas.height-4/3)>1e-6;
   const editorScale=nativeWorkspace?Math.min(editCanvas.width,editCanvas.height)/390:Math.min(editCanvas.width/480,editCanvas.height/360);
   if(nativeWorkspace){
    const width=editCanvas.width/editorScale;
    const expectedLeft=editCanvas.width<editCanvas.height?34:Math.max(152,Math.min(.3*width,220))+18;
    assert.ok(Math.abs(editGrid.x-editCanvas.x-expectedLeft*editorScale)<1);
    assert.ok(Math.abs(editGrid.width-(width-expectedLeft-52)*editorScale)<1);
    assert.ok(Math.abs(editGrid.y+editGrid.height-editCanvas.y-editCanvas.height)<1);
    assert.ok(editGrid.width>editCanvas.width*.54&&editGrid.y>editCanvas.y);
   }else{
    assert.ok(Math.abs(editGrid.height-editCanvas.height)<1);
    assert.ok(Math.abs(editGrid.width-200*editorScale)<1);
    assert.ok(Math.abs(editGrid.x+editGrid.width-editCanvas.x-editCanvas.width+40*editorScale)<1);
   }
   const editPoint=[editGrid.x+editGrid.width/8,editGrid.y+editGrid.height-(30+2.25*90)*editorScale];
   const pixelAtEditPoint=()=>page.locator('#chart-editor > canvas').evaluate((c,[x,y])=>{
    const r=c.getBoundingClientRect();
    return [...c.getContext('2d').getImageData((x-r.x)*c.width/r.width,(y-r.y)*c.height/r.height,1,1).data];
   },editPoint);
   assert.equal(await editorToolAt(page,editPoint[0],editPoint[1],editorHitState()),'grid');
   const beforeEdit=await pixelAtEditPoint();
   await page.touchscreen.tap(...editPoint);
   assert.notDeepEqual(await pixelAtEditPoint(),beforeEdit,'note painted where the viewport grid was tapped');
   await shot('editor');
   if(mode==='native'){
    // Editor tools are Canvas-drawn: measure their hit rects from the hit layer.
    const measureEditor=async()=>{
     const box=await page.locator('#chart-editor > canvas').boundingBox(),u=Math.min(box.width/480,box.height/360);
     return Promise.all(['grid','save','note'].map(async id=>{
      const r=await editorTargetBox(page,id);
      return [(r.x-box.x)/u,(r.y-box.y)/u,r.width/u,r.height/u];
     }));
    };
    const waitFrames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const beforeEditor=await measureEditor(),multiple=w>h?.5:2;
    await page.setViewportSize({width:w*multiple,height:h*multiple});await waitFrames();
    const afterEditor=await measureEditor();
    for(let i=0;i<3;i++)for(let k=0;k<4;k++)
     assert.ok(Math.abs(beforeEditor[i][k]-afterEditor[i][k])<.035,JSON.stringify({id:['grid','save','note'][i],w,h,multiple,before:beforeEditor[i],after:afterEditor[i]}));
    await page.setViewportSize({width:w,height:h});await waitFrames();
   }
  }
 }
});
