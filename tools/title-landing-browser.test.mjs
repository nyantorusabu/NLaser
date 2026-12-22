import {routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';

// WS2: the title landing is the original's blue ring (senkyoku_init_fromtitle,
// pen 300 → 0 over 0.4s) with the rows sliding in over 0.6s, not a white
// circular wipe. The ring is the only blue stroke wider than 200 on the
// picker canvas: the left operation panel also paints blue pen strokes
// (15 and 125 wide) on every frame. Chromium only; the same Canvas code is
// covered in WebKit by the picker-motion browser test.
const deps=process.env.RELASER_BROWSER_DEPS;
const reference=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
 '#Synthetic second song/120/140','*HARD/13','1/1/0/1/null',
]]}}]}));

async function boot(t,reduced){
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    const original=fixtureOriginal(reference,url);
    if(original){res.setHeader('content-type',original[1]);res.end(original[0]);return;}
    const response=await packed.fetch(new Request(url));
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,deviceScaleFactor:1,
    reducedMotion:reduced?'reduce':'no-preference'});
  page.setDefaultTimeout(15000);
  await routeScratchFixtureAudio(page);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    let time=0,id=0;const frames=new Map();
    Object.defineProperty(performance,'now',{value:()=>time});
    window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
    window.cancelAnimationFrame=id=>frames.delete(id);
    window.ringStrokes=[];
    const image=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(asset,...args){
      if(this.canvas.id==='title-canvas'&&(asset.naturalWidth||asset.width)===47)window.pickerTitleReady=true;
      return image.call(this,asset,...args);
    };
    const stroke=CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.stroke=function(){
      if(this.canvas.id==='picker-canvas'&&this.strokeStyle==='#aaccff'&&this.lineWidth>200)
        window.ringStrokes.push({width:this.lineWidth,t:performance.now()});
      return stroke.call(this);
    };
    window.addUiMs=increment=>{
      time+=increment;
      const old=[...frames.values()];frames.clear();old.forEach(fn=>fn(time));
    };
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  const wait=phase=>page.waitForFunction(phase=>document.body.dataset.phase===phase,phase,{polling:25,timeout:6000});
  await page.waitForFunction(()=>window.pickerTitleReady&&!document.querySelector('#start').disabled,null,{polling:25,timeout:25000});
  const move=ms=>page.evaluate(ms=>addUiMs(ms),ms);
  return {page,errors,wait,move};
}

test('title entry draws the original blue ring and locks the picker until the landing ends',
  {skip:!deps,timeout:120_000},async t=>{
    const {page,errors,wait,move}=await boot(t,false);
    await page.evaluate(()=>addUiMs(3000));
    const startBox=await page.locator('#start').boundingBox();
    await page.mouse.click(startBox.x+startBox.width*.5,startBox.y+startBox.height*.64);
    await page.evaluate(()=>addUiMs(801));
    await page.evaluate(()=>addUiMs(0));
    await wait('songs');
    const strokes=()=>page.evaluate(()=>ringStrokes);
    const at0=await strokes();
    assert.ok(at0.some(s=>Math.abs(s.width-300)<1),`ring pen starts at 300, got ${JSON.stringify(at0)}`);
    assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),true);
    const before=(await strokes()).length;
    await move(100);
    const at100=(await strokes()).slice(before);
    assert.ok(at100.some(s=>Math.abs(s.width-280)<1),`ring pen is 280 at 100ms, got ${JSON.stringify(at100)}`);
    await move(100);
    const at200=(await strokes()).slice(before+at100.length);
    assert.ok(at200.some(s=>Math.abs(s.width-220)<1),`ring pen is 220 at 200ms, got ${JSON.stringify(at200)}`);
    const mid=(await strokes()).length;
    await move(200);
    assert.equal((await strokes()).length,mid,'the ring is gone from 400ms');
    await move(201);
    assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),false);
    assert.deepEqual(errors,[]);
  });

test('reduced motion skips the title landing ring entirely',
  {skip:!deps,timeout:120_000},async t=>{
    const {page,errors,wait}=await boot(t,true);
    await page.evaluate(()=>addUiMs(3000));
    const startBox=await page.locator('#start').boundingBox();
    await page.mouse.click(startBox.x+startBox.width*.5,startBox.y+startBox.height*.64);
    await page.evaluate(()=>addUiMs(801));
    await page.evaluate(()=>addUiMs(0));
    await wait('songs');
    assert.deepEqual(await page.evaluate(()=>ringStrokes),[]);
    assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),false);
    assert.deepEqual(errors,[]);
  });
