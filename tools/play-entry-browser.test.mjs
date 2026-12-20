import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {playEntryOpacity} from '../web/playback-clock.mjs';

const source=process.env.RELASER_REFERENCE;
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
test('game entry is one quantized linear white fade of 375ms',async()=>{
  assert.deepEqual([-.01,0,.125,.1875,.250,.375,1].map(ms=>playEntryOpacity(ms)*255),[255,255,170,127,85,0,0]);
  if(!source)return;
  const parsed=JSON.parse(await readFile(source,'utf8')),main=parsed.targets.find(x=>x.name==='main');
  assert.equal(Object.values(main.variables).find(([name])=>name==='%PLAYER.fadein.ms')[1],375);
  assert.equal(Number(main.blocks.amt.inputs.NUM1[1][1]),0xffffff);
  assert.deepEqual(['F','G','O','S'].map(k=>Number(main.blocks.amr.inputs[k][1][1])),[0,1,255,0]);
});

for(const engine of ['Chromium','WPE WebKit'])test(engine+' starts the Full game entry once after decode and rejects stale work from Back',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:40_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const scoreRequests=[];
  let releaseScore;
  const scorePending=new Promise(resolve=>{releaseScore=resolve});
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname.startsWith('/api/original-chart/')){scoreRequests.push(url.pathname);await scorePending;}
    const response=await packed.fetch(new Request(url));res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>{releaseScore();server.close();});await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ? await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    : await webkit.launch({executablePath:webkitPath,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:618},hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'});
  await page.route('https://assets.scratch.mit.edu/**',route=>route.fulfill({body:Buffer.alloc(32),contentType:'audio/wav'}));
  await page.addInitScript(()=>{
    localStorage.setItem('rustlaser-screen-mode','full');
    const probe=window.entryProbe={started:[],stop:0,decode:[],fade:[]}, nativeMedia=matchMedia;
    window.matchMedia=(query)=>probe.motion&&query==='(prefers-reduced-motion: reduce)'?{matches:false}:nativeMedia(query);
    const dest=Object.freeze({});
    Object.defineProperty(window,'AudioContext',{value:class{
      get currentTime(){return probe.time??0} get destination(){return dest}
      async resume(){}
      decodeAudioData(bytes){
       if(bytes.byteLength!==32)return Promise.resolve({duration:.2}); // Local SFX, not the deferred music fixture.
       return new Promise(resolve=>probe.decode.push(()=>resolve({duration:99})));
      }
      createGain(){return {gain:{value:1},connect(){}}}
      createBufferSource(){return {connect(){},start(t){probe.started.push(t)},stop(){probe.stop++}}}
    }});
    const originalFrame=requestAnimationFrame,originalCancel=cancelAnimationFrame;
    let token=-1;
    const pending=new Map();
    window.requestAnimationFrame=fn=>{
      if(document.body?.dataset.phase!=='playing')return originalFrame(fn);
      const id=--token;pending.set(id,fn);return id;
    };
    window.cancelAnimationFrame=id=>id<0?pending.delete(id):originalCancel(id);
    const nativeFill=CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
      if(this.canvas.id==='canvas'&&this.fillStyle==='#ffffff'&&w===this.canvas.width&&h===this.canvas.height&&document.body.dataset.phase==='playing'){
        probe.fade.push(this.globalAlpha);
      }
      return nativeFill.call(this,x,y,w,h);
    };
    probe.advance=(time)=>{
      probe.fade=[];probe.time=time;
      const running=[...pending.values()];pending.clear();running.forEach(fn=>fn(time*1000));
      return {fade:probe.fade,scheduledLoops:running.length};
    };
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  const phase=()=>page.locator('body').getAttribute('data-phase');
  const wait=expected=>page.waitForFunction(x=>document.body.dataset.phase===x,expected,{timeout:5000});
  const song=page.getByRole('button',{name:'シャイニングスター',exact:true});
  const easy=page.getByRole('button',{name:/^easy\b/i}), hard=page.getByRole('button',{name:/^hard\b/i});
  await page.getByRole('button',{name:'PRESS START'}).tap();
  await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();
  await song.tap();await easy.tap();
  await page.waitForFunction(()=>document.querySelector('#pick-list').getAttribute('aria-busy')==='true');
  await easy.evaluate(el=>{el.click();el.parentElement.lastElementChild.click();});
  assert.equal(scoreRequests.length,1);
  await page.keyboard.press('Escape');await wait('songs');
  const settled=page.waitForResponse(r=>/original-chart/.test(r.url()));
  releaseScore();await (await settled).finished();
  assert.equal(await phase(),'songs');assert.equal(await page.evaluate(()=>entryProbe.decode.length),0);
  await song.tap();await easy.tap();await wait('starting');
  await page.locator('#status').getByText(/読み込み中/).waitFor();
  await page.waitForFunction(()=>entryProbe.decode.length===1);
  assert.equal(await page.locator('#canvas').isVisible(),false);
  assert.deepEqual(await page.evaluate(()=>entryProbe.started),[]);
  await page.getByRole('button',{name:'プレイを終了して戻る'}).tap();await wait('difficulty');
  await page.evaluate(()=>entryProbe.decode[0]());
  await page.waitForTimeout(80);
  assert.equal(await phase(),'difficulty');assert.deepEqual(await page.evaluate(()=>entryProbe.started),[]);

  await page.evaluate(()=>{entryProbe.motion=true;});
  await easy.evaluate(el=>{el.click();el.click();});
  await page.waitForFunction(()=>entryProbe.decode.length===2);
  await page.evaluate(()=>entryProbe.decode[1]());await wait('playing');
  assert.equal(await page.locator('#play-title').textContent(),'シャイニングスター / easy');
  assert.deepEqual(await page.evaluate(()=>entryProbe.started),[4*60000/158/1000-.16]);
  assert.deepEqual(await page.evaluate(()=>entryProbe.fade),[1,1]);
  assert.equal(await page.locator('#canvas').isVisible(),true);
  const size=()=>page.locator('#canvas').evaluate(el=>[el.clientWidth,el.clientHeight,window.innerWidth,window.innerHeight]);
  assert.deepEqual(await size(),[320,618,320,618]);
  assert.deepEqual(await page.evaluate(()=>entryProbe.advance(.1875)),{fade:[1,127/255],scheduledLoops:1});
  await page.setViewportSize({width:740,height:320});
  assert.deepEqual(await size(),[740,320,740,320]);
  assert.deepEqual(await page.evaluate(()=>entryProbe.advance(.375)),{fade:[1],scheduledLoops:1});
  assert.deepEqual(await page.evaluate(()=>entryProbe.advance(1)),{fade:[1],scheduledLoops:1});
  assert.deepEqual(await page.evaluate(()=>entryProbe.started),[4*60000/158/1000-.16]);

  await page.getByRole('button',{name:'プレイを終了して戻る'}).tap();await wait('difficulty');
  await hard.evaluate(el=>{el.click();el.click();});await wait('playing');
  assert.equal(await page.locator('#play-title').textContent(),'シャイニングスター / hard');
  assert.equal(scoreRequests.length,2);
  assert.deepEqual(await page.evaluate(()=>entryProbe.started),[4*60000/158/1000-.16,1+(4*60000/158/1000-.16)]);
  assert.equal(await page.evaluate(()=>entryProbe.stop),1);
});
