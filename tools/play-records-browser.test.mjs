import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {scratchZip,wavA} from './sb3-audio-fixture.mjs';
import {wav} from './scratch-audio-fixture.mjs';
import {clickCanvasBack, clickCanvasResultBack} from './canvas-button-fixture.mjs';

const filename='Local Records.sb3';
const rows=['#Local Count/120/0','*EASY/2','1/1/0/1/null','2/2/0/1/null',
 '*HARD/4','1/3/0/1/null','2/4/0/1/null'];
const project={targets:[{isStage:true,lists:{a:['譜面データ/charts',rows]}},
 {name:'MUSIC',sounds:[{name:'Local Count',md5ext:wavA}]}]};
const setup={
 name:filename,mimeType:'application/zip',
 buffer:scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify(project))},{name:wavA,bytes:wav}])
};
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' saves record on result once, separates difficulties, and restores it on restart',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:95000},async t=>{
  const {default:bundle}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   try{
    const url=new URL(req.url,'http://127.0.0.1'), reply=await bundle.fetch(new Request(url));
    res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
   }catch(error){res.writeHead(500);res.end(String(error));}
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
   :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:480,height:360},reducedMotion:'reduce'});
  // Deterministic gameplay clock, but real button/key events and integrated WASM.
  await context.addInitScript(()=>{
   localStorage.setItem('rustlaser-screen-mode','scratch');
   let time=0,id=0,origin=0;
   const pending=new Map();
   Object.defineProperty(window,'AudioContext',{value:class{
    get currentTime(){return time;}
    async resume(){}
    async decodeAudioData(){return {duration:40};}
    createGain(){return {gain:{value:0},connect(){}};}
    createBufferSource(){return {connect(){},start(){},stop(){}};}
   }});
   const requestFrame=window.requestAnimationFrame.bind(window),cancelFrame=window.cancelAnimationFrame.bind(window);
   window.requestAnimationFrame=fn=>{
    if(!['playing','ended'].includes(document.body?.dataset.phase))return requestFrame(fn);
    pending.set(--id,fn);return id;
   };
   window.cancelAnimationFrame=k=>k<0?pending.delete(k):cancelFrame(k);
   window.rebase=()=>{origin=time;};
   window.drawAt=ms=>{
    time=origin+(4000+ms)/1000;
    const queue=[...pending.values()];pending.clear();queue.forEach(fn=>fn(time*1000));
   };
  });
  await context.route('**/*',r=>{
   const host=new URL(r.request().url()).hostname;
   if(host==='127.0.0.1')return r.continue();
   if(host==='assets.scratch.mit.edu')return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
   return r.abort();
  });
  let page=await context.newPage();
  const base='http://127.0.0.1:'+server.address().port;
  const phase=s=>page.waitForFunction(s=>document.body.dataset.phase===s,s,{polling:25,timeout:13000});
  const go=async()=>{
   const errors=[];
   page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
   page.on('pageerror',error=>errors.push(error.message));
   await page.goto(base);
   try{await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:20000});}
   catch(error){throw Error(`Boot: ${await page.locator('#boot-message').textContent()} / ${errors.join(' | ')}`,{cause:error});}
  };
  const tap=name=>page.getByRole('button',{name,exact:true}).click();
  const record=label=>page.getByRole('button',{name:label,exact:true}).getAttribute('data-record');
  const summary=()=>page.locator('#result-score').textContent();
  const begin=async label=>{
   await page.evaluate(()=>window.rebase());
   await tap(label);await phase('playing');
  };
  const tick=ms=>page.evaluate(ms=>window.drawAt(ms),ms);
  const result=async()=>{await tick(1800);await phase('ended');};
  const back=async()=>{await clickCanvasResultBack(page);await phase('difficulty');};
  await go();await page.locator('#project').setInputFiles(setup);
  await phase('songs');await tap('Local Count');await phase('difficulty');
  assert.equal(await record('EASY 2'),'NODATA');
  assert.equal(await record('HARD 4'),'NODATA');
  await begin('EASY 2');
  await tick(492);await page.keyboard.down('d');await tick(500);await page.keyboard.up('d');
  await tick(992);await page.keyboard.down('f');await tick(1000);await page.keyboard.up('f');
  await result();assert.equal(await summary(),'1000000');
  await tick(2200);await tick(2600); // Result redraws cannot double-count.
  await back();assert.equal(await record('EASY 2'),'1000000 AJ · 1回');
  assert.equal(await record('HARD 4'),'NODATA');
  await begin('EASY 2');await result();assert.equal(await summary(),'000000');await back();
  assert.equal(await record('EASY 2'),'1000000 AJ · 2回');
  await begin('HARD 4');await clickCanvasBack(page);await phase('difficulty');
  assert.equal(await record('HARD 4'),'NODATA','back during play is not a completion');
  await begin('HARD 4');await result();await back();
  assert.equal(await record('HARD 4'),'0 F · 1回');
  await page.close();page=await context.newPage();
  await go();await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await tap(filename);await phase('songs');await tap('Local Count');await phase('difficulty');
  assert.equal(await record('EASY 2'),'1000000 AJ · 2回');
  assert.equal(await record('HARD 4'),'0 F · 1回');
 });
