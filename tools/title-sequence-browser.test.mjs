import {wav} from './scratch-audio-fixture.mjs';
import {tapTitleStart} from './canvas-title-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' only renders each title stage once through START and reload',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:90_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   const response=await packed.fetch(new Request(url));
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  let browser;
  if(engine==='Chromium'){
   const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
   browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  }else browser=await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:780},hasTouch:true,deviceScaleFactor:1,reducedMotion:'no-preference'});
  await page.route(/^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z\d]{32}\.(?:mp3|wav)\/get$/,route=>{
   return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},contentType:'audio/wav',body:wav}).catch(()=>{});
  });
  const problems=[];
  page.on('pageerror',error=>problems.push(error.message));
  page.on('console',entry=>{if(entry.type()==='error')problems.push(entry.text());});
  await page.addInitScript(()=>{
   const nativeRect=CanvasRenderingContext2D.prototype.fillRect,nativeDraw=CanvasRenderingContext2D.prototype.drawImage;
   const nativeText=CanvasRenderingContext2D.prototype.fillText;
   const frames=[];window.titleFrames=frames;
   let clock=0;
   Object.defineProperty(performance,'now',{value:()=>clock});
   window.advanceTitle=(at)=>{clock=at;window.dispatchEvent(new Event('resize'));};
   CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
    if(this.canvas.id==='title-canvas'&&x===0&&y===0&&w===this.canvas.clientWidth&&h===this.canvas.clientHeight)
     frames.push({at:performance.now(),assets:[],starting:document.querySelector('.entry')?.classList.contains('title-intro')});
    return nativeRect.call(this,x,y,w,h);
   };
   CanvasRenderingContext2D.prototype.drawImage=function(asset,...args){
    if(this.canvas.id==='title-canvas'){
     const name=({47:'creator',656:'icon',99:'original-wordmark'})[asset.naturalWidth||asset.width]??
      (args.length===8&&this.fillStyle==='#6666ff'?'wordmark':null);
     if(name)frames.at(-1)?.assets.push({name,alpha:this.globalAlpha,x:this.getTransform().e});
    }
    return nativeDraw.call(this,asset,...args);
   };
   CanvasRenderingContext2D.prototype.fillText=function(...args){
    if(this.canvas.id==='title-canvas'&&this.fillStyle==='#6666ff')frames.at(-1)?.assets.push({name:'wordmark',alpha:this.globalAlpha});
    return nativeText.apply(this,args);
   };
  });
  const address='http://127.0.0.1:'+server.address().port;
  await page.goto(address);
  const waitUntilTitle=()=>page.waitForFunction(()=>document.body.dataset.phase==='title'&&!document.querySelector('.entry')?.classList.contains('title-intro')&&
    window.titleFrames.some(({assets})=>assets.some(({name})=>name==='wordmark')),{}, {timeout:18000});
  const untilCreator=()=>page.waitForFunction(()=>window.titleFrames.some(({assets})=>assets.some(({name})=>name==='creator')),{}, {timeout:18000});
  const advance=async(at,condition)=>{await page.evaluate(at=>window.advanceTitle(at),at);
   await page.waitForFunction(condition,{}, {polling:25,timeout:10000});};
  await untilCreator();
  await advance(1700,()=>window.titleFrames.at(-1)?.assets.filter(a=>a.name==='icon').length>=3);
  const trail=()=>page.evaluate(()=>window.titleFrames.at(-1).assets.filter(a=>a.name==='icon').map(a=>a.x));
  const assertTrail=async expected=>{
   const base=await page.locator('#title-canvas').evaluate(c=>({center:c.width/2,unit:Math.min(c.width/480,c.height/360)}));
   for(const [index,value] of (await trail()).entries())
    assert.ok(Math.abs((value-base.center)/base.unit-expected[index])<1e-5,[value,expected[index]].join('/'));
  };
  // These actually move left to their authored rest point before each delay.
  await assertTrail([-70,30,170]);
  await advance(1950,()=>window.titleFrames.at(-1).at===1950);
  await assertTrail([-150,-145,-105]);
  await advance(2150,()=>window.titleFrames.at(-1).at===2150);
  await advance(2300,()=>window.titleFrames.at(-1).at===2300);
  await advance(2500,()=>window.titleFrames.at(-1)?.assets.some(a=>a.name==='wordmark'));
  await waitUntilTitle();
  assert.equal(await page.title(),'Ne:Laser');
  assert.equal(await page.locator('#game-title').textContent(),'Ne:Laser');
  assert.match(await page.locator('#title-version').textContent(),/^VER /);
  assert.equal(await page.locator('.entry .credit').count(),0);
  assert.ok(await page.evaluate(()=>window.titleFrames.every(({assets})=>!assets.some(a=>a.name==='original-wordmark'))));
  const phases=await page.evaluate(()=>{
   const previous=window.titleFrames;
   const summary=previous.map(({assets})=>{
    const logos=assets.filter(a=>a.name==='icon'),word=assets.some(a=>a.name==='wordmark');
    if(word)return 'wordmark';
    if(assets.some(a=>a.name==='creator'))return 'creator';
    if(logos.length===1&&logos[0].alpha===1)return 'single';
    if(logos.length===3&&logos.every(icon=>icon.alpha===.5))return 'trails';
    if(!logos.length)return 'blank';
    return 'overlap';
   });
   return summary.filter((part,i)=>i===0||part!==summary[i-1]);
  });
  assert.deepEqual(phases.filter(p=>p!=='blank'),['creator','trails','single','wordmark']);
  assert.equal(phases[phases.indexOf('single')+1],'blank','retains the authored white gap');
  const atStart=await page.evaluate(()=>window.titleFrames.length);
  await tapTitleStart(page);
  await page.setViewportSize({width:844,height:390});
  await advance(2750,()=>window.titleFrames.at(-1)?.starting);
  await page.evaluate(()=>window.advanceTitle(3400));
  await page.waitForFunction(()=>document.body.dataset.phase==='songs',{}, {timeout:10000});
  const afterExit=await page.evaluate(at=>window.titleFrames.slice(at),atStart);
  assert.ok(afterExit.some(({starting,assets})=>starting&&assets.some(({name})=>name==='icon')));
  assert.ok(!afterExit.slice(afterExit.findIndex(frame=>frame.starting)).some(({assets})=>assets.some(({name})=>name==='wordmark'||name==='creator')));
  const settled=await page.evaluate(()=>window.titleFrames.length);
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await page.setViewportSize({width:390,height:780});
  assert.equal(await page.evaluate(()=>window.titleFrames.length),settled);
  assert.equal(await page.locator('body').getAttribute('data-phase'),'songs');
  await page.reload();
  await untilCreator();
  await page.evaluate(()=>window.advanceTitle(2500));
  await waitUntilTitle();
  assert.deepEqual(problems,[]);
 });
