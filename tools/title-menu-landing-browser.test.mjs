import {routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {clickTitleStart} from './canvas-title-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const dependencies=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' paints the original title landing once through real pack navigation',
 {skip:!dependencies||engine==='WPE WebKit'&&!wpe,timeout:110_000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(dependencies,'playwright-core/index.mjs')));
 const chromePath=process.env.RELASER_CHROMIUM_PATH||(engine==='Chromium' ? await (await import(pathToFileURL(join(dependencies,'@sparticuz/chromium/build/index.js')))).default.executablePath():null);
 const browser=engine==='Chromium'?await chromium.launch({executablePath:chromePath,args:['--no-sandbox','--disable-dev-shm-usage']}):
  await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,reducedMotion:'no-preference'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  localStorage.setItem('rustlaser-screen-mode','scratch');
  const proto=CanvasRenderingContext2D.prototype;
  const originals=Object.fromEntries(['fillRect','beginPath','moveTo','lineTo','translate','stroke','drawImage'].map(k=>[k,proto[k]]));
  let clock=0,points=[],frame=null;
  Object.defineProperty(performance,'now',{value:()=>clock});
  window.landingFrames=[];
  window.landingAdvance=at=>{clock=at;};
  const isPicker=ctx=>ctx.canvas.id==='picker-canvas';
  proto.drawImage=function(asset){
   if(this.canvas.id==='title-canvas'&&(asset.naturalWidth||asset.width)===47)window.landingTitleReady=true;
   if(this.canvas.id==='title-canvas'&&(asset.naturalWidth||asset.width)===656)window.lastIconClock=clock;
   return originals.drawImage.apply(this,arguments);
  };
  proto.fillRect=function(x,y,w,h){
   if(isPicker(this)&&x===0&&y===0&&Math.abs(w-480)<.01&&Math.abs(h-360)<.01){
    frame={at:clock,phase:document.body.dataset.phase,locked:document.querySelector('#song-picker').inert,
     shifts:[],ring:null};window.landingFrames.push(frame);
   }
   return originals.fillRect.apply(this,arguments);
  };
  proto.beginPath=function(){if(isPicker(this))points=[];return originals.beginPath.apply(this,arguments);};
  for(const m of ['moveTo','lineTo'])proto[m]=function(x,y){if(isPicker(this))points.push([x,y]);return originals[m].apply(this,arguments);};
  proto.translate=function(x,y){if(isPicker(this)&&frame&&y===0)frame.shifts.push(x);return originals.translate.apply(this,arguments);};
  proto.stroke=function(){
   if(isPicker(this)&&frame&&points.length===20&&this.strokeStyle==='#aaccff')
    frame.ring={points:points.slice(),diameter:this.lineWidth};
   return originals.stroke.apply(this,arguments);
  };
 });
 const phase=name=>page.waitForFunction(value=>document.body.dataset.phase===value,name,{polling:25,timeout:26000});
 const armed=()=>page.waitForFunction(()=>document.body.dataset.phase==='title'&&!document.querySelector('.entry').classList.contains('title-intro'),null,{polling:25,timeout:20000});
 const advance=at=>page.evaluate(at=>window.landingAdvance(at),at);
 const frame=async at=>{
  await page.waitForFunction(at=>window.landingFrames.some(r=>r.at===at&&r.phase==='songs'),at,{polling:25,timeout:16000});
  return page.evaluate(at=>window.landingFrames.filter(r=>r.at===at&&r.phase==='songs').at(-1),at);
 };
 const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<.001,actual+' ≈ '+expected);
 const hasShift=(frame,value)=>frame.shifts.some(x=>Math.abs(x-value)<.01);
 await routeScratchFixtureAudio(page);
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.waitForFunction(()=>window.landingTitleReady,null,{polling:25,timeout:20000});
 await phase('title');await advance(3000);await armed();
 await clickTitleStart(page);
 // Scratch 2.17 TITLE.draw.sub/l=: at t=.75 s the centered solid interior
 // covers this viewport. Exercise actual pixels, not just the transform.
 await advance(3750);
 await page.waitForFunction(()=>window.lastIconClock===3750,null,{polling:25});
 const samples=await page.locator('#title-canvas').evaluate(c=>{
  const ctx=c.getContext('2d');return [[10,10],[240,180],[470,340],[474,350]].map(
   ([x,y])=>[...ctx.getImageData(x,y,1,1).data].slice(0,3));
 });
 assert.deepEqual(samples,Array.from({length:4},()=>[170,204,255]));
 await advance(3801);await phase('songs');
 let f=await frame(3801);
 assert.equal(f.locked,true);assert.equal(f.ring.diameter,300);assert.equal(f.ring.points.length,20);
 assert.deepEqual(f.ring.points[0],[240,30]);
 near(f.ring.points[1][0]-240,46.35254916);near(180-f.ring.points[1][1],142.658477445);
 // The left operation panel and right scrollbar stay fixed: the only x
 // translations are the forward row shifts (no negative left-rail motion).
 assert.ok(f.shifts.every(x=>x>=0),'no left/right rail translates out of view');
 assert.ok(hasShift(f,360),'rows keep their authored forward shift');
 await page.mouse.click(150,37);
 assert.equal(await page.locator('body').getAttribute('data-phase'),'songs');
 await advance(4001);f=await frame(4001);
 assert.equal(f.ring.diameter,220);near(f.ring.points[0][1],-10);
 assert.ok(f.shifts.every(x=>x>=0));assert.ok(hasShift(f,160));
 await page.setViewportSize({width:960,height:540});
 assert.equal((await frame(4001)).ring.diameter,220);
 await advance(4201);f=await frame(4201);
 assert.equal(f.ring,null);assert.equal(f.locked,true);assert.ok(f.shifts.every(x=>x>=0));assert.ok(hasShift(f,40));
 await advance(4401);assert.equal((await frame(4401)).locked,true);
 await advance(4402);assert.equal((await frame(4402)).locked,false);
 assert.equal(await page.locator('#pick-title').evaluate(el=>el===document.activeElement),true);

 // The title ring is independent of the regular, separately-clocked menu
 // leg. Finish it before trying another user action: into a song's
 // difficulty screen and back to the Map list.
 await page.locator('#pick-list button').filter({hasText:'ライアーダンサー'}).first().click({timeout:20000});
 await advance(5003);await advance(5037);await phase('difficulty');await advance(5638);
 await page.keyboard.press('Escape');
 await advance(6239);await advance(6273);await phase('songs');await advance(6874);
 await page.setViewportSize({width:720,height:450});
 f=await frame(6874);assert.equal(f.ring,null);assert.equal(f.locked,false);
 await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
 assert.equal((await frame(6874)).ring,null);
 assert.deepEqual(errors,[]);

 await page.emulateMedia({reducedMotion:'reduce'});await page.reload();
 await phase('title');await armed();await clickTitleStart(page);await phase('songs');
 assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),false);
 assert.equal(await page.evaluate(()=>window.landingFrames.some(f=>f.ring)),false);
});
