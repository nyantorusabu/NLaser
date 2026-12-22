import {wav,routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const reference=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
 '#Synthetic second song/120/140','*HARD/13','1/1/0/1/null',
]]}}]}));
for(const engine of ['Chromium','WPE WebKit'])test(engine+' draws both source-timed menu transitions and ignores repeated/reversed inputs',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:120_000},async t=>{
  const bundle=process.env.RELASER_PICK_MOTION_BUNDLE;
  const {default:packed}=await import(bundle?pathToFileURL(bundle):'../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   const original=fixtureOriginal(reference,url);
    if(original){ res.setHeader('content-type',original[1]);res.end(original[0]);return; }
   const response=await packed.fetch(new Request(url));
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ? await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    : await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,deviceScaleFactor:1,reducedMotion:'no-preference'});
  page.setDefaultTimeout(15000);
  await routeScratchFixtureAudio(page);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
   let time=0,id=0;const frames=new Map();
   Object.defineProperty(performance,'now',{value:()=>time});
   window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
   window.cancelAnimationFrame=id=>frames.delete(id);
   window.pickerPhases=[];
   new MutationObserver(()=>{
    const phase=document.body?.dataset.phase;
    const last=pickerPhases.at(-1);
    if(phase&&phase!==last)pickerPhases.push(phase);
   }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-phase']});
   const image=CanvasRenderingContext2D.prototype.drawImage;
   CanvasRenderingContext2D.prototype.drawImage=function(asset,...args){
    if(this.canvas.id==='title-canvas'&&(asset.naturalWidth||asset.width)===47)window.pickerTitleReady=true;
    return image.call(this,asset,...args);
   };
   const fill=CanvasRenderingContext2D.prototype.fillRect;
   CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
    if(this.canvas.id==='picker-canvas'){
     const m=this.getTransform();
     if(x===0&&y===0&&w>20&&h>150)window.pickerFrame={rows:[],top:null,right:null};
     else if(window.pickerFrame){
      if(x===0&&y===0&&h===95)pickerFrame.top=m.f/m.d;
      else if(w===20&&h>90)pickerFrame.right=m.e/m.a;
      else if(h===50&&y>0)pickerFrame.rows.push({x:m.e/m.a,color:this.fillStyle});
     }
    }
    return fill.call(this,x,y,w,h);
   };
   window.addUiMs=increment=>{
    time+=increment;
    const old=[...frames.values()];frames.clear();old.forEach(fn=>fn(time));
   };
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  const wait=phase=>page.waitForFunction(phase=>document.body.dataset.phase===phase,phase,{polling:25,timeout:6000});
  await page.waitForFunction(()=>window.pickerTitleReady&&!document.querySelector('#start').disabled,null,{polling:25,timeout:25000});
  const stageOpacity = selector => page.locator(selector).evaluate(el => {
    const style = getComputedStyle(el);
    return { opacity: style.opacity, animation: style.animationName };
  });
  const noExtraFade = {opacity:'1',animation:'none'};
  assert.deepEqual(await stageOpacity('.entry'),noExtraFade,'title runs only its authored Canvas animation');
  await page.evaluate(()=>addUiMs(3000));
  const startBox=await page.locator('#start').boundingBox();
  await page.mouse.click(startBox.x+startBox.width*.5,startBox.y+startBox.height*.64);
  await page.evaluate(()=>addUiMs(801));
  await page.evaluate(()=>addUiMs(0)); // Present the actual terminal title frame before switching.
  await wait('songs');
  assert.deepEqual(await stageOpacity('#song-picker'),noExtraFade,'the Map list does not add a CSS entrance fade');
  await page.waitForFunction(()=>window.pickerFrame,null,{polling:25});
  const move=ms=>page.evaluate(ms=>addUiMs(ms),ms);
  // The title landing ring and Map list entrance finish before interaction.
  await move(620);
  assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),false);
  // Open the secondary Pack list and a Pack's song list through the authored transitions.
  await page.getByRole('button',{name:'Pack一覧',exact:true}).tap();
  await move(600);
  assert.equal(await page.locator('body').getAttribute('data-phase'),'songs');
  await move(1);
  assert.equal(await page.locator('body').getAttribute('data-phase'),'songs');
  await move(33);await wait('packs');
  assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),true);
  await move(601);
  assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),false);
  await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();
  await move(600);
  assert.equal(await page.locator('body').getAttribute('data-phase'),'packs');
  await move(1);
  assert.equal(await page.locator('body').getAttribute('data-phase'),'packs');
  await move(33);await wait('songs');
  assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),true);
  assert.deepEqual(await stageOpacity('#song-picker'),noExtraFade,'row choreography is not multiplied by wrapper opacity');
  assert.equal((await page.evaluate(()=>pickerFrame.rows[0])).x,360);
  await move(601);
  assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),false);
  const song=page.getByRole('button',{name:'ライアーダンサー',exact:true});
  const second=page.getByRole('button',{name:'Synthetic second song',exact:true});
  const difficulty=page.getByRole('button',{name:/^easy/i});
  const locked=()=>page.locator('#song-picker').evaluate(el=>el.inert);
  const phase=()=>page.locator('body').getAttribute('data-phase');
  const frame=()=>page.evaluate(()=>pickerFrame);
  const same=(v,expected)=>assert.ok(Math.abs(v-expected)<1e-3,[v,expected]);
  const {x,y,width,height}=await second.boundingBox();
  await song.tap();
  assert.equal(await phase(),'songs');
  assert.equal(await locked(),true);
  await page.touchscreen.tap(x+width/2,y+height/2);
  await page.keyboard.press('Escape');
  await move(300);
  let f=await frame();
  assert.equal(f.rows.length,2);
  same(f.rows[0].x,45);same(f.rows[1].x,180);same(f.right,0);
  assert.equal(f.rows[0].color,'#6666ff');
  same(f.top,-54);
  await page.setViewportSize({width:800,height:420});
  const wideTravel=(800/(420/360)-20-111)/349;
  const sameWideRow=(v,x)=>same(v,x*wideTravel);
  await move(299);
  assert.equal(await phase(),'songs');
  await move(350); // Delay the next frame past the nominal outgoing boundary.
  assert.equal(await phase(),'songs');
  await move(33);await wait('difficulty');
  assert.equal(await locked(),true);
  f=await frame();sameWideRow(f.rows[0].x,360);same(f.top,-216);same(f.right,0);
  await page.keyboard.press('Escape');
  // A queued activation of a hidden hit target must not start gameplay.
  await difficulty.evaluate(el=>el.click());
  await move(300);
  f=await frame();sameWideRow(f.rows[0].x,90);same(f.top,-54);same(f.right,0);
  await move(299);assert.equal(await locked(),true);
  await move(2);assert.equal(await locked(),false);
  assert.equal(await page.locator('#pick-title').textContent(),'ライアーダンサー');

  await page.locator('#pick-back').tap();
  assert.equal(await phase(),'difficulty');
  await page.keyboard.press('Escape');
  await move(300);
  f=await frame();sameWideRow(f.rows[0].x,180);same(f.top,-54);same(f.right,0);
  await move(301);assert.equal(await phase(),'difficulty');
  await move(33);await wait('songs');
  f=await frame();sameWideRow(f.rows[0].x,360);same(f.right,0);
  same(f.top,-216);
  assert.equal(await locked(),true);
  await move(300);
  f=await frame();sameWideRow(f.rows[0].x,90);same(f.right,0);
  await move(301);
  assert.equal(await locked(),false);
  assert.equal(await song.evaluate(el=>el===document.activeElement),true);
  await page.locator('#pick-back').tap();
  assert.equal(await phase(),'songs');
  await move(601);assert.equal(await phase(),'songs');
  await move(33);await wait('packs');
  assert.equal(await phase(),'packs');
  assert.equal(await page.locator('#pick-back').isVisible(),false);
  f=await frame();sameWideRow(f.rows[0].x,360);same(f.right,0);
  assert.equal(await locked(),true);
  await move(601);assert.equal(await locked(),false);
  await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();
  await move(601);await move(33);await wait('songs');await move(601);
  assert.deepEqual(await page.evaluate(()=>pickerPhases.filter(p=>p==='songs'||p==='difficulty')),
   ['songs','songs','difficulty','songs','songs']);

  // Motion reduction retains direct, keyboard-accessible navigation.
  await page.emulateMedia({reducedMotion:'reduce'});
  await song.tap();await wait('difficulty');
  assert.equal(await locked(),false);
  await page.keyboard.press('Escape');await wait('songs');
  assert.equal(await locked(),false);
  assert.deepEqual(errors,[]);
 });
