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
for(const engine of ['Chromium','WPE WebKit'])test(engine+' animates nanido_out during loading, recovers a failed remote song, and starts once',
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
  const picker=page.locator('#song-picker'), stop=page.locator('#stop');
  const easy=page.getByRole('button',{name:/^easy/i}),hard=page.getByRole('button',{name:/^hard/i});
  const pixel=()=>page.locator('#picker-canvas').evaluate(c=>
    [136,196].map(y=>[...c.getContext('2d').getImageData(142,y,1,1).data].slice(0,3)));
  await step(2600);
  await page.locator('#start').tap();
  await step(801);await wait('packs');
  await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();await wait('songs');
  await step(600);await page.getByRole('button',{name:'ライアーダンサー',exact:true}).tap();await step(600);await wait('difficulty');
  await step(600);

  const chartRequested=page.waitForRequest(r=>r.url().includes('/api/original-chart/'));
  await easy.tap();await chartRequested;
  await picker.locator('#pick-list').evaluate(list=>{list.firstElementChild.click();list.lastElementChild.click();});
  assert.equal(chartCalls,1);
  assert.deepEqual(await pixel(),[[102,102,255],[170,204,255]]);
  await step(150);
  assert.deepEqual(await pixel(),[[102,102,255],[255,255,255]]);
  assert.equal(await picker.evaluate(el=>el.inert),true);
  const audioRequested=page.waitForRequest(r=>r.url().endsWith(asset+'/get'));
  releaseChart();await audioRequested;await wait('starting');
  assert.equal(await picker.isVisible(),true);
  assert.equal(await stop.isVisible(),false);
  assert.deepEqual(await page.evaluate(()=>chartStarts),[]);
  await step(850);
  assert.equal(await picker.isVisible(),false);
  assert.equal(await stop.isVisible(),true);
  assert.equal(await page.locator('#status').textContent(),'音源を読み込み中…');
  await stop.tap();await wait('difficulty');releaseCancelledAudio();
  assert.deepEqual(await page.evaluate(()=>chartStarts),[]);

  await step(600);
  const failed=page.waitForResponse(r=>r.url().endsWith(asset+'/get')&&r.status()===503);
  await easy.tap();await failed;await wait('difficulty');
  await page.locator('#status').getByText('再生できません', {exact:false}).waitFor();
  assert.equal(await picker.evaluate(el=>el.inert),false);
  assert.deepEqual(await page.evaluate(()=>chartStarts),[]);

  await step(600);await hard.tap();
  await page.waitForFunction(()=>window.chartDecoded===true,{},{polling:25,timeout:7000});
  assert.equal(audioCalls,3);assert.equal(chartCalls,2);
  assert.equal(await picker.isVisible(),true);
  await step(999);
  assert.deepEqual(await page.evaluate(()=>chartStarts),[]);
  assert.equal(await picker.isVisible(),true);
  await step(1);await wait('playing');
  assert.equal(await picker.isVisible(),false);
  const audio=await page.evaluate(()=>chartStarts);
  assert.equal(audio.length,1);assert.ok(audio[0]>3.7&&audio[0]<3.95);
  assert.equal(await page.locator('#play-title').textContent(),'ライアーダンサー / HARD');
  await step(500);assert.equal(await page.evaluate(()=>chartStarts.length),1);
});
