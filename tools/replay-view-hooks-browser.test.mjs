// Integration: the fast offscreen replay export renders in fixed steps on a
// hidden Canvas (WebCodecs VP8 + offline Opus), never takes over the full
// screen replay viewer and never mutates the completed result or scores.
import assert from 'node:assert/strict';
import {test} from 'node:test';import {once} from 'node:events';import {createServer} from 'node:http';
import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';import {fixtureOriginal} from './original-pack.mjs';
import {routeScratchFixtureAudio,wav} from './scratch-audio-fixture.mjs';
import {clickCanvasResultAction, resultActionLayoutInPage} from './canvas-button-fixture.mjs';
import {clickOverlay} from './canvas-title-fixture.mjs';
const deps=process.env.RELASER_BROWSER_DEPS;
const song='Replay hooks',asset='d299e29ce831c8417aa4256b1be64657.wav';
const catalogue=parseProject({targets:[{isStage:true},{name:'main',lists:{charts:['songsdata',['#'+song+'/300/0','*EASY/1','0.5/1/0/1/null','1/2/0/1/null','1.5/3/0/1/null']]},sounds:[{name:song,md5ext:asset}]}]});
const fx=Buffer.alloc(16+wav.length*3);fx.write('RSF1',0);
for(let i=0;i<3;i++){fx.writeUInt32LE(wav.length,4+4*i);wav.copy(fx,16+wav.length*i);}
test('Chromium fast offscreen replay export stays in the background, restores the result, and cancels once',{
 skip:!deps,timeout:180000,
},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'),fixture=fixtureOriginal(catalogue,u);
  if(fixture)return res.writeHead(200,{'content-type':fixture[1]}).end(fixture[0]);
  if(u.pathname==='/game-sfx/bank.rsf')return res.writeHead(200,{'content-type':'application/octet-stream'}).end(fx);
  const r=await packed.fetch(new Request(u));res.writeHead(r.status,Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,hasTouch:true,acceptDownloads:true,reducedMotion:'reduce'});
 page.setDefaultTimeout(45000);await routeScratchFixtureAudio(page);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));const downloads=[];page.on('download',d=>downloads.push(d));
 const phase=async p=>{try{await page.waitForFunction(x=>document.body?.dataset.phase===x,p,{timeout:45000});}
  catch(e){throw Error('Expected '+p+'; '+JSON.stringify(await page.evaluate(()=>({phase:document.body?.dataset.phase,status:document.querySelector('#status')?.textContent,notice:document.querySelector('#result-replay-status')?.textContent})))+'; '+errors.join('; '),{cause:e});}};
 const click=name=>page.getByRole('button',{name}).click();
 await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:85000});
 await click('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await phase('packs');await click('Re:LASER');await phase('songs');
 await click(song);await phase('difficulty');await click(/^EASY\b/i);await phase('playing');await phase('ended');
 const history=()=>page.evaluate(async()=>(await(await import('/replay-library.mjs')).listReplayHistory()).length);
 await page.waitForFunction(async()=>(await(await import('/replay-library.mjs')).listReplayHistory()).length===1);
 const normal=await page.locator('#canvas').evaluate(e=>({css:[e.clientWidth,e.clientHeight],pixels:[e.width,e.height]}));
 const resultText=()=>page.evaluate(()=>['just','far','miss','score','rank'].map(k=>document.querySelector('#result-'+k).textContent));
 const before=await resultText();
 // Export through the settings modal. Keep polling the app phase during the
 // whole encode: the full-screen 'replay' phase must never appear.
 await clickCanvasResultAction(page,'download');
 await page.waitForFunction(()=>document.querySelector('#replay-export-dialog')?.open);
 const saved=page.waitForEvent('download',{timeout:60000});void saved.catch(()=>{});
 const seenPhase=new Set();
 const poll=setInterval(()=>{void page.evaluate(()=>document.body.dataset.phase).then(p=>seenPhase.add(p)).catch(()=>{});},25);
 const started=Date.now();
 await clickOverlay(page,'footer|start');
 await page.waitForFunction(()=>document.querySelector('#replay-export-progress')?.open);
 await saved;clearInterval(poll);const elapsed=Date.now()-started;
 await page.waitForFunction(()=>!document.querySelector('#replay-export-progress')?.open);
 assert.deepEqual([...seenPhase],['ended'],'export never replaces the result with the replay viewer');
 assert.equal(downloads.length,1);assert.match(downloads[0].suggestedFilename(),/\.webm$/i);assert.equal(await downloads[0].failure(),null);
 // Real-time replay of this chart would run the full 4 s preroll + notes;
 // the fixed-step off-screen render finishes well before that.
 assert.ok(elapsed<4000,'offscreen export faster than real-time: '+elapsed+'ms');
 assert.deepEqual(await resultText(),before);
 assert.equal(await history(),1);
 const restored=await page.locator('#canvas').evaluate(e=>({css:[e.clientWidth,e.clientHeight],pixels:[e.width,e.height]}));
 assert.deepEqual(restored,normal,'result Canvas backing store restored after offscreen export');
 assert.equal(await page.evaluate(()=>document.getElementById('results').hidden),false);
 assert.equal(await page.locator('#result-replay-status').textContent(),'リプレイ動画を書き出しました。');
 assert.ok((await resultActionLayoutInPage(page)).some(a=>a.id==='download'),'download pill is laid out');
 // Cancellation closes the progress modal, saves no file and restores status.
 await clickCanvasResultAction(page,'download');
 await page.waitForFunction(()=>document.querySelector('#replay-export-dialog')?.open);
 await clickOverlay(page,'footer|start');
 await page.waitForFunction(()=>document.querySelector('#replay-export-progress')?.open);
 await clickOverlay(page,'footer|abort');
 await page.waitForFunction(()=>!document.querySelector('#replay-export-progress')?.open,{timeout:15000});
 await page.waitForFunction(()=>document.querySelector('#result-replay-status').textContent==='動画の書き出しを取り消しました。');
 assert.equal(downloads.length,1,'cancelled export does not download a partial file');
 assert.equal(await page.evaluate(()=>document.body.dataset.phase),'ended');
 assert.deepEqual(await resultText(),before);
 assert.equal(await history(),1);
 assert.deepEqual(await page.locator('#canvas').evaluate(e=>({css:[e.clientWidth,e.clientHeight],pixels:[e.width,e.height]})),normal);
 assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({elapsedMs:elapsed,file:downloads[0].suggestedFilename(),phases:[...seenPhase]}));
});
