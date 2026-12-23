import {wav} from './scratch-audio-fixture.mjs';
import {tapTitleStart} from './canvas-title-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {stageViewport,titleWipeScale} from '../web/picker-stage.mjs';

test('wipe viewport expansion preserves authored dimensions outside Native',()=>{
 assert.equal(titleWipeScale(480,360,'native'),1);
 assert.equal(titleWipeScale(780,360,'scratch'),1);
 assert.equal(titleWipeScale(780,360,'full'),1);
 for(const [w,h] of [[780,360],[480,790]]){
  const scale=titleWipeScale(w,h,'native');
  assert.ok(300*scale*Math.cos(Math.PI/20)>=Math.hypot(w,h)/2-1e-9);
 }
});
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' presents the actual title endpoint then the authored picker ring when a frame is late',
 // Four independent cold boots; keep the per-phase deadlines strict.
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:240_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.closeAllConnections());t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  for(const [savedMode,w,h,ui,edit] of [
   ['native',844,390,'nelaser','ne013'],['native',390,760,'nodenote','nodenote'],
   ['full',844,390,'nelaser','ne013'],['scratch',844,390,'nelaser','re013'],
  ]){
   // Older browser profiles saved Full as "full". Test the actual boot
   // migration, then check the same geometry as a fresh Full selection.
   const mode=savedMode==='full'?'native':savedMode;
   const page=await browser.newPage({viewport:{width:w,height:h},hasTouch:true,reducedMotion:'no-preference'});
   await page.route(/^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z\d]{32}\.(?:mp3|wav)\/get$/,route=>
    route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},contentType:'audio/wav',body:wav}).catch(()=>{}));
   const problems=[];page.on('pageerror',e=>problems.push(e.message));
   await page.addInitScript(({savedMode,ui,edit})=>{
    localStorage.setItem('rustlaser-screen-mode',savedMode);
    localStorage.setItem('rustlaser-ui-style',ui);
    localStorage.setItem('rustlaser-editor-style',edit);
    window.wipeTrace=[];
    let clock=0;
    Object.defineProperty(performance,'now',{value:()=>clock});
    window.advanceClock=value=>{clock=value;};
    const phase=()=>document.body.dataset.phase;
    const edgeColors=ctx=>{
     const {width:w,height:h}=ctx.canvas,corners=[[2,2],[w-3,2],[2,h-3],[w-3,h-3]];
     return corners.map(([x,y])=>[...ctx.getImageData(x,y,1,1).data].slice(0,3));
    };
    const draw=CanvasRenderingContext2D.prototype.drawImage,stroke=CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
     const out=draw.call(this,img,...args);
     if(this.canvas.id==='title-canvas'&&img.width===656&&args.length===4&&
        this.canvas.closest('.entry')?.classList.contains('title-intro')&&clock>=2600)
      window.wipeTrace.push({effect:'out',phase:phase(),time:clock,size:args[2],
        width:this.canvas.clientWidth,height:this.canvas.clientHeight,colors:edgeColors(this)});
     return out;
    };
    CanvasRenderingContext2D.prototype.stroke=function(...args){
     const out=stroke.apply(this,args);
     if(this.canvas.id==='picker-canvas'&&this.strokeStyle==='#aaccff'&&this.lineWidth>100)
      window.wipeTrace.push({effect:'in',phase:phase(),time:clock,size:this.lineWidth,
        width:this.canvas.clientWidth,height:this.canvas.clientHeight,colors:edgeColors(this)});
     return out;
    };
   },{savedMode,ui,edit});
   const phase=value=>page.waitForFunction(p=>document.body.dataset.phase===p,value,{timeout:25000,polling:55});
   const at=(time,effect='out')=>page.waitForFunction(({time,effect})=>wipeTrace.some(f=>f.effect===effect&&f.time===time),
    {time,effect},{timeout:12000,polling:25});
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.locator('#boot-loader').waitFor({state:'hidden',timeout:45000});
   await page.evaluate(()=>advanceClock(2600));
   await page.waitForFunction(()=>!document.querySelector('.entry')?.classList.contains('title-intro'));
   await tapTitleStart(page);
   await at(2600);
   await page.evaluate(()=>advanceClock(2950));await at(2950);
   await page.evaluate(()=>advanceClock(3240));await at(3240);
   // Jump over 3400 (the actual end). Exactly the original 800ms pose
   // must still be painted, not handed straight to the next view.
   await page.evaluate(()=>advanceClock(3450));await at(3450);
   await phase('songs');await at(3450,'in');
   const trace=await page.evaluate(()=>wipeTrace);
   const final=trace.find(f=>f.effect==='out'&&f.time===3450);
   const incoming=trace.find(f=>f.effect==='in');
   const viewport=stageViewport(final.width,final.height,mode);
   const native=titleWipeScale(viewport.width,viewport.height,mode);
   assert.ok(Math.abs(final.size-656*(50+(1330-50)*native)/200)<.015,{mode,final});
   assert.ok(Math.abs(incoming.size-300*native)<.002,{mode,incoming});
   assert.ok(trace.indexOf(final)<trace.indexOf(incoming),'terminal title canvas before first picker ring');
   if(mode==='native')assert.ok(incoming.colors.every(([r,g,b])=>r>=166&&r<=175&&g===204&&b===255),JSON.stringify(incoming));
   assert.equal(await page.locator('body').getAttribute('data-screen-mode'),mode);
   assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-screen-mode')),mode);
   assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-editor-style')),edit);
   assert.deepEqual(problems,[]);
   t.diagnostic(`${mode} ${w}×${h} ${ui}/${edit}: outgoing edge ${JSON.stringify(final.colors)}, incoming edge ${JSON.stringify(incoming.colors)}`);
   await page.close();
  }
 });
