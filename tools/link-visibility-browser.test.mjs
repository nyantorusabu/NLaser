import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {fixtureOriginal} from './original-pack.mjs';
import {routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {originalLiarEasy} from './link-visibility-fixture.mjs';

const ref=process.env.RELASER_REFERENCE,deps=process.env.RELASER_BROWSER_DEPS;
const baseline=process.env.RELASER_BASE_RENDER,output=process.env.RELASER_QA_OUT;
const wk=process.env.RELASER_WEBKIT_PATH,frames=[10800,11100,11125];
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
      const statement='spans.push([link,first,zOf(first),second,zOf(second)]);';
      assert.ok(js.includes(statement));
      js=js.replace(statement,'globalThis.__observedLinks?.push([first.id,second.id,zOf(first),zOf(second)]);'+statement);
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
 const chromiumPath=process.env.RELASER_CHROMIUM_PATH;
 const chrome=engine==='Chromium'&&!chromiumPath?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
 const browser=engine==='Chromium'?await chromium.launch(chromiumPath?{executablePath:chromiumPath,args:['--no-sandbox']}:{executablePath:await chrome.executablePath(),args:chrome.args})
  :await webkit.launch({executablePath:wk});
 t.after(()=>browser.close());
 const render=async old=>{
  const page=await browser.newPage({viewport:{width:480,height:360},reducedMotion:'reduce'});
  await routeScratchFixtureAudio(page);
  await initWithFixtureAudio(page,()=>{
   localStorage.setItem('rustlaser-screen-mode','scratch');
   window.sampleVisibility=ms=>{
    window.__observedLinks=[];
    fixturePlayClock.setAt(ms);fixturePlayClock.paint();
    return {links:window.__observedLinks,pixels:document.querySelector('#canvas').toDataURL('image/png')};
   };
  },null,{playClock:true});
  await page.goto(await server(old));
  const phase=phaseWaiter(page);
  await phase('title',50000);
  const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).click();
  await click('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await click('Re:LASER');await phase('songs');
  await click('ライアーダンサー');await phase('difficulty');await click(/^easy 3$/i);await phase('playing');
  const results=[];
  for(const ms of frames)results.push(await page.evaluate(m=>sampleVisibility(m),ms));
  await page.close();return results;
 };
 const patched=await render(false);
 const find=(records,a,b)=>records.find(r=>r[0]===a&&r[1]===b);
 assert.ok(!find(patched[0].links,27,28));
 const inside=find(patched[1].links,28,29);
 assert.ok(inside&&inside[2]>=-100&&inside[3]>1000,'crossing the far end is fine while the source is in range');
 assert.ok(!find(patched[2].links,28,29),'the source falling below -100 hides an unhit link');
 const before=baseline?await render(true):null;
 if(before){
  assert.ok(!find(before[0].links,27,28));
  assert.ok(find(before[1].links,28,29),'the in-range control must be present before and after');
  const old=find(before[2].links,28,29);
  assert.ok(old&&old[2]<-100&&old[3]>1000,'old candidate incorrectly drew this crossing');
  assert.notEqual(before[2].pixels,patched[2].pixels,'actual Canvas differs at the hidden-link boundary');
 }
 t.diagnostic(JSON.stringify({engine,withinAt:11100,inside,hiddenAt:11125,previouslyVisible:Boolean(before&&find(before[2].links,28,29))}));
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
