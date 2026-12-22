import {routeScratchFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const exact=process.env.RELASER_TITLE_AUDIO_FIXTURE;
const hash='55f806f84774057868313f0b7f7ee00f';
for(const engine of ['Chromium','WPE WebKit'])test(engine+' starts and fades the real title recording once',
 {skip:!deps||!exact||(engine==='WPE WebKit'&&!webkitPath),timeout:200_000},async t=>{
  const raw=await readFile(exact);
  assert.equal(createHash('md5').update(raw).digest('hex'),hash);
  const {default:packed}=await import('../dist/server/index.js');
  const srv=createServer(async(req,res)=>{
   const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>srv.close());await once(srv,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  let browser;
  if(engine==='Chromium'){
   const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
   browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  }else browser=await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:540,height:480},reducedMotion:'no-preference'});
  const issues=[];
  page.on('pageerror',err=>issues.push(err.message));
  let requests=0;
  await routeScratchFixtureAudio(page,new Map([[hash+'.mp3',raw]]));
  page.on('response',res=>{if(res.url().endsWith('/'+hash+'.mp3/get'))requests++;});
  await page.addInitScript(()=>{
   const AC=window.AudioContext??window.webkitAudioContext;
   const logs=window.cues=[];
   const curves=window.fadeCurves=[];
   const curve=AudioParam.prototype.setValueCurveAtTime;
   AudioParam.prototype.setValueCurveAtTime=function(values,at,duration){
    if(values.length===33)curves.push({values:Array.from(values),at,duration});
    return curve.call(this,values,at,duration);
   };
   const source=AC.prototype.createBufferSource;
   const gain=AC.prototype.createGain;
   AC.prototype.createGain=function(...args){
    const node=gain.apply(this,args), set=node.gain.setValueAtTime.bind(node.gain);
    node.members=[];
    node.gain.setValueAtTime=(value,at)=>{node.members.push(value);return set(value,at);};
    return node;
   };
   AC.prototype.createBufferSource=function(...args){
    const node=source.apply(this,args), start=node.start.bind(node), stop=node.stop.bind(node);
    const connect=node.connect.bind(node);
    let bus;
    node.connect=(target,...rest)=>{bus=target;return connect(target,...rest);};
    node.start=(...rest)=>{
     if(node.buffer?.duration>100&&node.buffer.duration<105){
      const i={rate:node.buffer.sampleRate,frames:node.buffer.length,duration:node.buffer.duration,
       state:this.state,loop:node.loop,ended:false,gain:bus.members,time:this.currentTime};
      logs.push(i);
      node.stop=(...stopArgs)=>{i.ended=true;i.endAt=this.currentTime;return stop(...stopArgs);};
     }
     return start(...rest);
    };
    return node;
   };
  });
  await page.goto('http://127.0.0.1:'+srv.address().port);
  await phaseWaiter(page)('title',85_000);
  const control=page.locator('[data-title-volume="music"] button');
  await control.waitFor({state:'visible',timeout:25000});
  // Unlock through a real, trusted interaction, without leaving the title.
  await control.click({position:{x:28,y:8}});
  await page.waitForFunction(()=>window.cues.length===1,null,{timeout:25000,polling:40});
  await page.setViewportSize({width:800,height:390});
  await page.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches),false);
  await page.waitForTimeout(140);
  assert.equal(await page.evaluate(()=>window.cues.length),1);
  await page.locator('#start').click({position:{x:310,y:205}});
  await page.waitForFunction(()=>document.body.dataset.phase==='songs'&&window.cues[0]?.ended,null,{timeout:12000,polling:35});
  const c=await page.evaluate(()=>window.cues[0]);
  assert.ok(c.duration>102&&c.duration<103,c.duration);
  assert.equal(c.state,'running');
  assert.equal(c.loop,true);
  assert.ok(c.endAt>c.time+.7);
  assert.ok(c.gain[0]>.1);
  const curves=await page.evaluate(()=>window.fadeCurves);
  assert.equal(curves.length,1);
  const {values,duration}=curves[0];
  assert.equal(duration,.8);
  assert.equal(values.length,33);
  assert.ok(Math.abs(values[0]/c.gain[0]-.64)<1e-6);
  assert.ok(Math.abs(values[16]/c.gain[0]-.16)<1e-6);
  assert.equal(values.at(-1),0);
  assert.equal(requests,1);
  assert.deepEqual(issues,[]);
 });
