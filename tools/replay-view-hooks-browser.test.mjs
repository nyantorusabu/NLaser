import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const startup=`
 await mountGame({onBootStep,replayExporter:(record,{startReplay,signal})=>new Promise((resolve,reject)=>{
  const log=window.exportHooks??=([]);
  startReplay(record,{signal,captureHeight:1080,
   beforeStart({canvas,audioContext,audioOutputs,hasAudio}){
    log.push({call:'before',phase:document.body.dataset.phase,hasAudio,outputs:audioOutputs.length,
      css:[canvas.clientWidth,canvas.clientHeight],pixels:[canvas.width,canvas.height]});
    if(audioContext.state!=='running')throw Error('suspended');
   },
   onSound({buffer,when,offset,gain}){log.push({call:'sound',seconds:buffer.duration,when,offset,gain});},
   onFrame(audioTime){log.push({call:'frame',phase:document.body.dataset.phase,audioTime});},
   onEnd(){log.push({call:'end',phase:document.body.dataset.phase});resolve();},
   onAbort(error){log.push({call:'abort',phase:document.body.dataset.phase});reject(error);},
  }).catch(reject);
 })});
`;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' recorder hooks see the actual final Canvas before returning, and abort once',{
 skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:125000,
},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const catalogue=parseProject({targets:[{isStage:true},{name:'main',lists:{chart:['songsdata',[
  '#Replay Hooks/120/0','*EASY/1','2/1/0/1/null',
 ]]},sounds:[{name:'Replay Hooks',md5ext:'d299e29ce831c8417aa4256b1be64657.wav'}]}]});
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),reference=fixtureOriginal(catalogue,url);
  if(reference){res.setHeader('content-type',reference[1]);res.end(reference[0]);return;}
  const response=await packed.fetch(new Request(url));
  if(url.pathname==='/main.mjs'){
   res.setHeader('content-type','text/javascript');
   res.end("import {mountGame} from './app.mjs';const onBootStep=()=>{};"+startup+
    "document.getElementById('boot-loader').hidden=true;");
   return;
  }
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,reducedMotion:'reduce'});
 await routeScratchFixtureAudio(page);
 await initWithFixtureAudio(page,()=>localStorage.setItem('rustlaser-screen-mode','scratch'),null,{playClock:true});
 const wait=phaseWaiter(page),click=name=>page.getByRole('button',{name}).click();
 await page.goto('http://127.0.0.1:'+server.address().port);await wait('title',45000);
 await click('PRESS START');await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await click('Re:LASER');await wait('songs');
 await click('Replay Hooks');await wait('difficulty');await click(/^EASY\b/i);await wait('playing');
 await page.evaluate(()=>{fixturePlayClock.setAt(1600);fixturePlayClock.paint();});await wait('ended');
 const normal=await page.locator('#canvas').evaluate(e=>({css:[e.clientWidth,e.clientHeight],pixels:[e.width,e.height]}));
 const clickExport=()=>page.locator('#result-download').click();
 await clickExport();await wait('replay');await page.waitForFunction(()=>window.exportHooks?.some(x=>x.call==='frame'),null,{polling:25});
 await page.evaluate(()=>{fixtureAudio.time+=8;});
 await wait('ended');
 const restored=await page.locator('#canvas').evaluate(e=>({css:[e.clientWidth,e.clientHeight],pixels:[e.width,e.height]}));
 const completed=await page.evaluate(()=>window.exportHooks.slice());
 assert.deepEqual(restored,normal);
 const {outputs,...surface}=completed[0];
 assert.ok(outputs>=1&&outputs<=2,'music and, if integrated, the effects output');
 assert.deepEqual(surface,{call:'before',phase:'replay',hasAudio:true,css:normal.css,pixels:[1440,1080]});
 const sounds=completed.filter(e=>e.call==='sound');
 assert.equal(sounds.length,1);
 assert.equal(sounds[0].offset,0);
 assert.equal(sounds[0].gain,.2);
 assert.ok(sounds[0].seconds>0&&Number.isFinite(sounds[0].when));
 assert.ok(completed.at(-2).call==='frame'&&Number.isFinite(completed.at(-2).audioTime));
 assert.deepEqual(completed.at(-1),{call:'end',phase:'replay'});
 await clickExport();await wait('replay');await page.waitForFunction(()=>window.exportHooks.filter(x=>x.call==='before').length===2);
 await page.keyboard.press('Escape');await wait('ended');
 const cancelled=await page.evaluate(()=>window.exportHooks.slice());
 assert.equal(cancelled.filter(e=>e.call==='end').length,1);
 assert.equal(cancelled.filter(e=>e.call==='abort').length,1);
 t.diagnostic(JSON.stringify({engine,normal,lastFrame:completed.at(-2),begin:completed[0],cancel:cancelled.at(-1)}));
});
