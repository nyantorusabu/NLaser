import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav,routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const asset='1234567890abcdef1234567890abcdef.wav';
const project={targets:[
 {isStage:true,lists:{a:['譜面データ/charts',[
  '#Tap Test/120/0','*NORMAL/3',
  '1/1/0/1/null','3/2/0/1/null','5/3/0/1/null',
 ]]}},
 {name:'MUSIC',sounds:[{name:'Tap Test',md5ext:asset}]},
]};
const setup={name:'tap-through.sb3',mimeType:'application/zip',buffer:scratchZip([
 {name:'project.json',bytes:Buffer.from(JSON.stringify(project))},
 {name:asset,bytes:wav},
])};

for(const engine of ['Chromium','WPE WebKit'])test(engine+' held touch on the play back arrow must not open Settings on return to the picker',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:200_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
    const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
    res.writeHead(r.status,Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  // Landscape phone, real touch: the video is 2340x1080 landscape.
  const page=await browser.newPage({viewport:{width:1170,height:540},hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await routeScratchFixtureAudio(page);
  await initWithFixtureAudio(page,()=>{
    localStorage.setItem('rustlaser-screen-mode','scratch');
    const audio=window.fixtureAudio;
    window.__sources=audio.sources;window.__pending=new Map();window.__nextId=0;
    const nativeFrame=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>{
      if(['playing','paused','ended'].includes(document.body?.dataset.phase)){
        const id=++window.__nextId;window.__pending.set(id,fn);return id;
      }
      return nativeFrame(fn);
    };
    window.cancelAnimationFrame=id=>{
      if(window.__pending.delete(id))return;
      nativeCancel(id);
    };
    window.step=seconds=>{
      audio.time=seconds;
      const queue=[...window.__pending.values()];window.__pending.clear();
      queue.forEach(fn=>fn(seconds*1000));
    };
    window.musicSources=()=>audio.music();
    window.hitCues=()=>audio.cues();
  });
  const phase=phaseWaiter(page);
  await page.goto('http://127.0.0.1:'+server.address().port);
  await phase('title',85_000);
  await page.locator('#project').setInputFiles(setup);
  await phase('songs');
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25,timeout:8000});
  await page.getByRole('button',{name:/^Tap Test\b/}).click();
  await phase('difficulty');
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25,timeout:8000});
  await page.getByRole('button',{name:/^normal\b/i}).click();
  await phase('playing');
  // Back-arrow client point, from the same layout the game hit-tests.
  const backPoint=await page.evaluate(async()=>{
    const m=await import('/pause-stage.mjs');
    const c=document.querySelector('#canvas'),r=c.getBoundingClientRect();
    const ratio=c.width/r.width;
    const L=m.backButtonLayout(c.width,c.height,document.body.dataset.screenMode,{pixelRatio:ratio});
    return {x:r.left+L.cx*r.width/c.width,y:r.top+L.cy*r.height/c.height};
  });
  const gearBoxBefore=await page.locator('#picker-settings').boundingBox();
  assert.equal(gearBoxBefore,null,'the gear is not laid out while the picker is hidden in play');
  // One continuous touch: down on the back arrow, hold while the phase
  // changes under the finger, lift on the gear. Record every pointer/click
  // event so the mechanism is visible if the outcome differs.
  await page.evaluate(()=>{
    window.__events=[];
    for(const type of ['pointerdown','pointerup','pointercancel','click','touchstart','touchend']){
      document.addEventListener(type,e=>window.__events.push(
        {type,target:e.target?.id||e.target?.tagName||'?'}),true);
    }
  });
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:backPoint.x,y:backPoint.y,id:1}]});
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(()=>document.body.dataset.phase),'songs',
    'pointerdown on the back arrow returns to the picker while the finger is still down');
  const gearBox=await page.locator('#picker-settings').boundingBox();
  t.after(()=>{console.log('back point',backPoint,'gear box',gearBox);});
  // The video's geometry: the play back arrow and the picker gear sit at the
  // same top-left spot, so a held finger is over the gear when the picker lands.
  assert.ok(backPoint.x>=gearBox.x&&backPoint.x<=gearBox.x+gearBox.width
    &&backPoint.y>=gearBox.y&&backPoint.y<=gearBox.y+gearBox.height,
    `back arrow ${JSON.stringify(backPoint)} must overlap the gear ${JSON.stringify(gearBox)} for this repro`);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForTimeout(400);
  const events=await page.evaluate(()=>window.__events);
  t.after(()=>console.log('events',JSON.stringify(events)));
  assert.equal(await page.evaluate(()=>document.body.dataset.phase),'songs',
    `lifting a touch that started on the play back arrow must stay on the picker, got ${await page.evaluate(()=>document.body.dataset.phase)}`);
  assert.equal(await page.evaluate(()=>document.querySelector('#settings').hidden),true,
    'Settings must not open from the held touch');
  // The gear itself must still work with a normal tap.
  await page.locator('#picker-settings').click();
  await phase('settings');
  assert.deepEqual(errors,[],'no page errors');
 });
