import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixtureOriginal} from './original-pack.mjs';
import {parseProject} from '../web/charts.mjs';
import {clickCanvasBack} from './canvas-button-fixture.mjs';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const chart=parseProject({targets:[{isStage:true,lists:{data:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','0/1/0/1/null','0/2/0/1/null',
 '1/2/0/1/null','2/3/0/1/null','3/4/0/1/null','5/1/0/1/null',
]]}}]});
chart.embeddedAudio[0]='1234567890abcdef1234567890abcdef.wav';

for(const engine of ['Chromium','WPE WebKit'])test(engine+' reserves exact hit sounds on the music clock even without gameplay animation frames',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:130000},async t=>{
  const baseline=process.env.RELASER_SFX_TEST_BUNDLE;
  const {default:bundle}=await import(baseline?pathToFileURL(baseline):'../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   const original=fixtureOriginal(chart,url);
   if(original){res.setHeader('content-type',original[1]);res.end(original[0]);return;}
   const response=await bundle.fetch(new Request(url));
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const chromiumPath=process.env.RELASER_CHROMIUM_PATH;
  const chrome=engine==='Chromium'&&!chromiumPath?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
  const browser=engine==='Chromium'?await chromium.launch(chromiumPath?{executablePath:chromiumPath,args:['--no-sandbox','--disable-quic']}:{executablePath:await chrome.executablePath(),args:chrome.args}):
   await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:720,height:540},reducedMotion:'reduce'});
  t.after(()=>page.close());
  await page.route('https://ne-api.nyaitter.jp/api/relay/scratch/projects/**',route=>route.fulfill({
   headers:{'access-control-allow-origin':'*'},contentType:'audio/wav',body:wav,
  }).catch(()=>{}));
  await page.addInitScript(()=>{
   const nativeFrame=window.requestAnimationFrame.bind(window);
   const trace=window.syncTrace={calls:[],playingFrames:0,stops:[]};
   window.requestAnimationFrame=callback=>nativeFrame(ts=>{
    if(document.body?.dataset.phase==='playing'){trace.playingFrames++;return;}
    callback(ts);
   });
   const begin=AudioBufferSourceNode.prototype.start,end=AudioBufferSourceNode.prototype.stop;
   const cueLength=3658/22050;
   const isCue=node=>Math.abs((node.buffer?.duration??0)-cueLength)<.001;
   AudioBufferSourceNode.prototype.start=function(when,...args){
    const cue=isCue(this),phase=document.body.dataset.phase;
    if(cue||phase==='starting'&&Number.isFinite(when)&&this.buffer?.duration>.9){
     trace.calls.push({cue,when:when??null,now:this.context.currentTime,phase});
    }
    return Reflect.apply(begin,this,arguments);
   };
   AudioBufferSourceNode.prototype.stop=function(){
    if(isCue(this))trace.stops.push(this.context.currentTime);
    return Reflect.apply(end,this,arguments);
   };
  });
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const phase=name=>page.waitForFunction(x=>document.body.dataset.phase===x,name,{polling:25,timeout:14000});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.getByRole('button',{name:'PRESS START'}).click();
  await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  assert.equal(await page.locator('#song-picker header').count(),0);
  assert.equal(await page.locator('#pick-back').isHidden(),true);
  await page.getByRole('button',{name:'Re:LASER',exact:true}).click();
  await phase('songs');
  await page.getByRole('button',{name:'Package一覧に戻る',exact:true}).click();
  await phase('packs');
  await page.getByRole('button',{name:'Re:LASER',exact:true}).click();
  await page.getByRole('button',{name:'ライアーダンサー',exact:true}).click();
  await phase('difficulty');
  for(const [judgeOffset,sfxOffset] of [[0,0],[350,0],[-350,50]]){
   await page.evaluate(async ([judge,sfx])=>{
    const field=document.querySelector('#option-offset');
    field.value=String(judge);field.dispatchEvent(new Event('input'));
    const {sfxTiming}=await import('/audio-preferences.mjs');
    sfxTiming.set(sfx);
    syncTrace.calls.length=0;syncTrace.playingFrames=0;syncTrace.stops.length=0;
   },[judgeOffset,sfxOffset]);
   assert.equal(await page.locator('#offset').inputValue(),String(judgeOffset));
   await page.getByRole('button',{name:/^easy\b/i}).click();
   await phase('playing');
   await page.waitForFunction(()=>syncTrace.calls.filter(x=>x.cue).length>=5&&syncTrace.playingFrames>=1,null,{polling:25,timeout:8500});
   const {calls,playingFrames}=await page.evaluate(()=>syncTrace);
   const music=calls.filter(x=>!x.cue);
   assert.equal(music.length,1,JSON.stringify(calls));
   const hit=calls.filter(x=>x.cue);
   assert.deepEqual(hit.map(x=>Math.round((x.when-music[0].when)*1000)),[50,550,1050,1550,2550].map(ms=>ms+sfxOffset));
   assert.ok(hit.every(x=>x.when-x.now>1),JSON.stringify(hit));
   assert.ok(playingFrames>=1);
   await clickCanvasBack(page);
   await phase('difficulty');
   const after=await page.evaluate(()=>syncTrace.calls.filter(x=>x.cue).length);
   assert.ok(await page.evaluate(()=>syncTrace.stops.length>=5));
   await page.waitForTimeout(600);
   assert.equal(await page.evaluate(()=>syncTrace.calls.filter(x=>x.cue).length),after);
   assert.deepEqual(errors,[]);
   t.diagnostic('judge OFFSET '+judgeOffset+', SFX OFFSET '+sfxOffset+': '+hit.map(x=>Math.round((x.when-music[0].when)*1000)).join(' / ')+' ms, no drawing-frame dependency');
  }
 });
