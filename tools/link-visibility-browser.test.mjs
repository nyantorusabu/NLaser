import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fixtureOriginal} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';
import {originalLiarEasy} from './link-visibility-fixture.mjs';

const ref=process.env.RELASER_REFERENCE,deps=process.env.RELASER_BROWSER_DEPS;
const baseline=process.env.RELASER_BASE_RENDER,output=process.env.RELASER_QA_OUT;
const wk=process.env.RELASER_WEBKIT_PATH,frames=[10800,11125];
for(const engine of ['Chromium','WPE WebKit'])test(engine+' paints the source-selected authored Liar Dancer links', {
 skip:!ref||!deps||(engine==='WPE WebKit'&&!wk),timeout:150_000
},async t=>{
 const original=originalLiarEasy(JSON.parse(readFileSync(ref)));
 const {default:packed}=await import('../dist/server/index.js');
 const server=async old=>{
  const host=createServer(async(req,res)=>{
   try{
    const url=new URL(req.url,'http://127.0.0.1'),fixture=fixtureOriginal(original,url);
    if(fixture){res.setHeader('content-type',fixture[1]);res.end(fixture[0]);return;}
    if(url.pathname==='/app.mjs'||url.pathname==='/playfield.mjs'){
     const file=url.pathname.slice(1),dir=old?baseline:new URL('../web',import.meta.url).pathname;
     let js=readFileSync(join(dir,file),'utf8');
     if(file==='app.mjs'){
      assert.ok(js.includes('spans.push([first,zOf(first),second,zOf(second)]);'));
      js=js.replace('spans.push([first,zOf(first),second,zOf(second)]);',
       'globalThis.__observedLinks?.push([first.id,second.id,zOf(first),zOf(second)]);spans.push([first,zOf(first),second,zOf(second)]);');
     }
     res.setHeader('content-type','text/javascript');res.end(js);return;
    }
    const reply=await packed.fetch(new Request(url));
    res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
   }catch(error){res.writeHead(500);res.end(String(error));}
  }).listen(0,'127.0.0.1');t.after(()=>host.close());await once(host,'listening');
  return 'http://127.0.0.1:'+host.address().port;
 };
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
  :await webkit.launch({executablePath:wk});
 t.after(()=>browser.close());
 const render=async old=>{
  const page=await browser.newPage({viewport:{width:480,height:360},reducedMotion:'reduce'});
  await page.addInitScript(()=>{
   localStorage.setItem('rustlaser-screen-mode','scratch');
   let time=0,id=0;
   const pending=new Map(),nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
   Object.defineProperty(window,'AudioContext',{value:class{
    get currentTime(){return time;}
    async resume(){}
    async decodeAudioData(){return {duration:160};}
    createGain(){return {gain:{value:0},connect(){}};}
    createBufferSource(){return {connect(){},start(){},stop(){}};}
   }});
   window.requestAnimationFrame=fn=>{
    if(document.body?.dataset.phase!=='playing')return nativeRAF(fn);
    pending.set(--id,fn);return id;
   };
   window.cancelAnimationFrame=k=>k<0?pending.delete(k):nativeCancel(k);
   window.sampleVisibility=relative=>{
    window.__observedLinks=[];
    time=(4*60000/170+relative-140)/1000;
    const queue=[...pending.values()];pending.clear();queue.forEach(fn=>fn(time*1000));
    return {links:window.__observedLinks,pixels:document.querySelector('#canvas').toDataURL('image/png')};
   };
  });
  await page.route('https://assets.scratch.mit.edu/**',r=>r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.goto(await server(old));
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:20000});
  const phase=s=>page.waitForFunction(s=>document.body.dataset.phase===s,s,{polling:25,timeout:13000});
  const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).click();
  await click('PRESS START');await phase('packs');await click('Re:LASER');await phase('songs');
  await click('ライアーダンサー');await phase('difficulty');await click(/^easy 3$/i);await phase('playing');
  const results=[];
  for(const ms of frames)results.push(await page.evaluate(m=>sampleVisibility(m),ms));
  await page.close();return results;
 };
 const patched=await render(false);
 const find=(records,a,b)=>records.find(r=>r[0]===a&&r[1]===b);
 assert.ok(!find(patched[0].links,27,28));
 const real=find(patched[1].links,28,29);
 assert.ok(real&&real[2]<-100&&real[3]>1000);
 const before=baseline?await render(true):null;
 if(before){
  assert.ok(find(before[0].links,27,28));
  assert.ok(!find(before[1].links,28,29));
  for(let i=0;i<frames.length;i++)assert.notEqual(before[i].pixels,patched[i].pixels);
 }
 if(output){
  mkdirSync(output,{recursive:true});
  for(const [label,result] of [['patched',patched],['baseline',before]])if(result)
   for(let i=0;i<frames.length;i++){
    const path=join(output,`${engine.split(' ')[0]}-${label}-${frames[i]}`);
    writeFileSync(path+'.png',Buffer.from(result[i].pixels.split(',')[1],'base64'));
    writeFileSync(path+'.json',JSON.stringify(result[i].links));
   }
 }
});
