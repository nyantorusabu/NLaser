import {tapCanvasBack} from './canvas-button-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const asset='1234567890abcdef1234567890abcdef.wav';
const score=parseProject({targets:[
 {isStage:true,lists:{a:['譜面データ/charts',[
  '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
  '*HARD/11','1/3/0/1/null','8/2/0/1/null',
 ]]}},
 {name:'MUSIC',sounds:[{name:'ライアーダンサー',md5ext:asset}]},
]});
const wav=Buffer.from('524946462c00000057415645666d74201000000001000100401f0000803e00000200100064617461080000000010001000100010','hex');
for(const engine of ['Chromium','WPE WebKit'])test(engine+' animates nanido_out during loading, cancels a load, and starts once',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:55_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  let releaseChart,releaseCancelledAudio,chartCalls=0,audioCalls=0;
  const chartReady=new Promise(resolve=>{releaseChart=resolve;});
  const cancelledAudio=new Promise(resolve=>{releaseCancelledAudio=resolve;});
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   const original=fixtureOriginal(score,url);
   if(original){
     if(url.pathname.startsWith('/api/original-chart/')){chartCalls++;await chartReady;}
     res.setHeader('content-type',original[1]);res.end(original[0]);return;
   }
   const response=await packed.fetch(new Request(url));
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>{releaseChart();releaseCancelledAudio();server.close();});await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ? await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    : await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,deviceScaleFactor:1});
  // The boot loads the built-in song audio through the Scratch relay, not
  // the direct asset host; without this route the boot fails in this
  // environment and #start stays disabled.
  await page.route('https://ne-api.nyaitter.jp/api/relay/scratch/projects/*/assets/*',route=>
    route.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.route('https://assets.scratch.mit.edu/**',async route=>{
    if(route.request().url().endsWith('/55f806f84774057868313f0b7f7ee00f.mp3/get'))return route.abort();
    const attempt=++audioCalls;
    if(attempt===1)await cancelledAudio;
    const origin={'Access-Control-Allow-Origin':'*'};
    if(attempt===2)return route.fulfill({status:503,body:'',headers:origin});
    await route.fulfill({body:wav,contentType:'audio/wav',headers:origin}).catch(()=>{});
  });
  await page.addInitScript(()=>{
    let time=0,id=0;const frames=new Map();
    Object.defineProperty(performance,'now',{value:()=>time});
    window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
    window.cancelAnimationFrame=id=>frames.delete(id);
    window.stepUi=increment=>{
      time+=increment;
      const old=[...frames.values()];frames.clear();old.forEach(fn=>fn(time));
    };
    const starts=window.chartStarts=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(when,...rest){
      if(this.buffer?.duration<.01&&Number.isFinite(when))starts.push(when-this.context.currentTime);
      return start.call(this,when,...rest);
    };
    const decode=AudioContext.prototype.decodeAudioData;
    AudioContext.prototype.decodeAudioData=async function(bytes,...rest){
      const isChart=bytes.byteLength===52;
      const buffer=await decode.call(this,bytes,...rest);
      if(isChart)window.chartDecoded=true;
      return buffer;
    };
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForLoadState('networkidle');
  const step=ms=>page.evaluate(ms=>window.stepUi(ms),ms);
  const wait=phase=>page.waitForFunction(x=>document.body.dataset.phase===x,phase,{polling:25,timeout:7000});
  const picker=page.locator('#song-picker');
  // WS1: in ALL the song list has one row per song with every chart in
  // its label; tapping it opens the difficulty screen, whose rows are the
  // charts (first EASY, last HARD).
  const song=page.getByRole('button',{name:'ライアーダンサー EASY 3 HARD 11 Re:LASER',exact:true});
  const pixel=()=>page.locator('#picker-canvas').evaluate(c=>
    // Difficulty rows start below the back header (first centre 177,
    // second 237); the samples sit 6 units below each row centre.
    [183,243].map(y=>[...c.getContext('2d').getImageData(142,y,1,1).data].slice(0,3)));
  await step(2600);await step(400);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:10000});
  await page.locator('#start').tap();
  await step(801);await step(0);await wait('songs');
  await step(650); // finish the title landing ring and Map list entrance

  // WS1: in ALL the chart and the song audio are already in the prepared
  // catalogue, so the launch makes no /api/original-chart/ or audio
  // request — the old chart/audio gates are dead. The exit animation and
  // the starts-once/cancel behaviour are observed through phase, pixels
  // and the mocked clock instead. The 503 audio-failure recovery cannot
  // be exercised any more: the audio is preloaded at boot and no play-time
  // fetch exists to fail.
  await song.tap();await wait('difficulty');await step(650);
  await picker.locator('#pick-list').evaluate(list=>{list.firstElementChild.click();list.lastElementChild.click();});
  await wait('starting');
  assert.deepEqual(await pixel(),[[102,102,255],[170,204,255]]);
  await step(150);
  assert.deepEqual(await pixel(),[[102,102,255],[255,255,255]]);
  assert.equal(await picker.evaluate(el=>el.inert),true);
  assert.equal(await picker.isVisible(),true);
  // The back button lives on the game Canvas inside .field, so its
  // visibility follows the field: hidden while the picker exit animates,
  // shown once the field appears.
  const fieldHidden=()=>page.evaluate(()=>getComputedStyle(document.querySelector('.field')).display==='none');
  assert.equal(await fieldHidden(),true);
  assert.deepEqual(await page.evaluate(()=>chartStarts),[]);
  await step(850);
  assert.equal(await picker.isVisible(),false);
  assert.equal(await fieldHidden(),false);
  await tapCanvasBack(page);await wait('difficulty');releaseCancelledAudio();
  // 2026-12-23 voice item 8: a mid-load exit returns to the song's
  // difficulty screen (the launch came from there), not the Map list.
  const difficultyRows=await picker.locator('#pick-list').evaluate(list=>
    [...list.children].map(row=>row.textContent));
  assert.equal(difficultyRows.length,2);
  assert.match(difficultyRows[0],/EASY/);
  assert.match(difficultyRows[1],/HARD/);
  // The new header bar is the way back to the Map list. The entrance
  // disables button pointer events until it finishes, so advance past it.
  await step(650);
  await page.locator('#picker-back').tap();
  // The back starts an adjacent transition whose frames only fire when
  // the mocked clock advances, and it needs several frames spread over
  // the 600ms outgoing + 600ms incoming motion, so pump it in steps.
  for(let i=0;i<10;i++)await step(150);
  await wait('songs');
  // The first launch started its audio once (the cached load is not held
  // any more); the second click added no further start.
  assert.equal((await page.evaluate(()=>chartStarts)).length,1);
  await page.evaluate(()=>{window.chartStarts.length=0;});

  await step(600);await song.tap();await wait('difficulty');await step(650);
  await picker.locator('#pick-list').evaluate(list=>{list.lastElementChild.click();});
  assert.equal(audioCalls,0);assert.equal(chartCalls,0);
  assert.equal(await picker.isVisible(),true);
  await step(999);
  assert.equal(await picker.isVisible(),true);
  await step(1);await wait('playing');
  assert.equal(await picker.isVisible(),false);
  const audio=await page.evaluate(()=>chartStarts);
  assert.equal(audio.length,1);assert.ok(audio[0]>3.7&&audio[0]<3.95);
  assert.equal(await page.locator('#play-title').textContent(),'ライアーダンサー / HARD');
  await step(500);assert.equal(await page.evaluate(()=>chartStarts.length),1);
});
