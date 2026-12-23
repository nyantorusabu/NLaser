import {wav,routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {clickTitleStart} from './canvas-title-fixture.mjs';
import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
// The fixture carries a coloured difficulty (abnormal, #ff88ff in the
// built-in data) so the name-colour check has a real target.
const reference=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
 '#ウルトラトレーラー/120/140','*:#ff88ff::r::#:abnormal/13','1/1/0/1/null',
 '#Synthetic second song/120/140','*HARD/13','1/1/0/1/null',
]]}}]}));
for(const engine of ['Chromium','WPE WebKit'])test(engine+' difficulty header shows the title settled and SONG SELECT while going back',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:120_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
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
  const errors=[];const shots=process.env.RELASER_HEADER_SHOTS||'';
  for(const [label,viewport] of [['portrait',{width:540,height:1170}],['landscape',{width:844,height:390}]]){
   const page=await browser.newPage({viewport,hasTouch:true,deviceScaleFactor:1,reducedMotion:'no-preference'});
   page.setDefaultTimeout(15000);
   await routeScratchFixtureAudio(page);
   page.on('pageerror',error=>errors.push(error.message));
   await page.addInitScript(()=>{
    let time=0,id=0;const frames=new Map();
    Object.defineProperty(performance,'now',{value:()=>time});
    window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
    window.cancelAnimationFrame=id=>frames.delete(id);
    const image=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(asset,...args){
     if(this.canvas.id==='title-canvas'&&(asset.naturalWidth||asset.width)===47)window.pickerTitleReady=true;
     return image.call(this,asset,...args);
    };
    const fill=CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
     // The difficulty header bar is the only 100-tall full-width fill on
     // the picker canvas; record its live colour and stage y.
     if(this.canvas.id==='picker-canvas'&&h===100&&w>400)window.pickerHeader={color:this.fillStyle,y};
     return fill.call(this,x,y,w,h);
    };
    window.addUiMs=increment=>{
     time+=increment;
     const old=[...frames.values()];frames.clear();old.forEach(fn=>fn(time));
    };
   });
   const shot=async name=>{
    if(!shots)return;
    const {writeFile}=await import('node:fs/promises');
    await writeFile(join(shots,`${label}-${name}.png`),await page.screenshot());
   };
   const header=()=>page.evaluate(()=>window.pickerHeader);
   const wait=phase=>page.waitForFunction(phase=>document.body.dataset.phase===phase,phase,{polling:25,timeout:6000});
   const move=ms=>page.evaluate(ms=>addUiMs(ms),ms);
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.waitForFunction(()=>window.pickerTitleReady&&document.body.dataset.titleReady==='true',null,{polling:25,timeout:25000});
   await page.evaluate(()=>addUiMs(3000));
   await clickTitleStart(page);
   await page.evaluate(()=>addUiMs(801));
   await page.evaluate(()=>addUiMs(0));
   await wait('songs');
   await move(620);
   assert.equal(await page.locator('#song-picker').evaluate(el=>el.inert),false);
   const song=page.getByRole('button',{name:/ウルトラトレーラー/});
   await song.tap();
   await wait('difficulty');
   await move(601);
   assert.equal(await page.locator('#pick-title').textContent(),'ウルトラトレーラー');
   // Settled: the chosen song's title on the light-blue bar.
   await shot('settled');
   assert.deepEqual(await header(),{color:'#aaccff',y:45});
   // Hovering the back control flips it to SONG SELECT on purple.
   const back=page.locator('#picker-back'),box=await back.boundingBox();
   await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
   await move(16);
   await shot('hover-back');
   assert.deepEqual(await header(),{color:'#6666ff',y:45});
   // Escape starts the difficulty→songs exit: the bar stays SONG SELECT
   // on purple while it rises.
   await page.keyboard.press('Escape');
   await move(300);
   await shot('exit');
   assert.equal((await header()).color,'#6666ff');
   assert.ok((await header()).y<45);
   await move(701);await move(33);
   assert.equal(await page.locator('body').getAttribute('data-phase'),'songs');
   await page.close();
  }
  assert.deepEqual(errors,[]);
 });
