// Integration: both input replay and the exporter must be present in the packed
// candidate. Real Web Audio / WASM / result controls, no fake clocks.
import assert from 'node:assert/strict';
import {test} from 'node:test';import {once} from 'node:events';import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {parseProject} from '../web/charts.mjs';import {fixtureOriginal} from './original-pack.mjs';
import {clickCanvasResultBack} from './canvas-button-fixture.mjs';
import {routeScratchFixtureAudio,wav} from './scratch-audio-fixture.mjs';
const deps=process.env.RELASER_BROWSER_DEPS,wp=process.env.RELASER_WEBKIT_PATH;
const song='Replay export test',asset='d299e29ce831c8417aa4256b1be64657.wav';
const catalogue=parseProject({targets:[{isStage:true},{name:'main',lists:{charts:['songsdata',['#'+song+'/240/0','*EASY/1','0.5/1/0/1/null','1/2/0/1/null','1.5/3/0/1/null']]},sounds:[{name:song,md5ext:asset}]}]});
const fx=Buffer.alloc(16+wav.length*3);fx.write('RSF1',0);
for(let i=0;i<3;i++){fx.writeUInt32LE(wav.length,4+4*i);wav.copy(fx,16+wav.length*i);}
for(const engine of ['chromium','webkit'])test(engine+' packed game: result → real fixture replay → downloadable WebM, no added score/history',{skip:!deps||!process.env.NELASER_INTEGRATED_WEBM_BUILD||(engine==='webkit'&&!wp),timeout:220000},async t=>{
 const {default:game}=await import(pathToFileURL(process.env.NELASER_INTEGRATED_WEBM_BUILD));
 const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'),fixture=fixtureOriginal(catalogue,u);
  if(fixture)return res.writeHead(200,{'content-type':fixture[1]}).end(fixture[0]);
  if(u.pathname==='/game-sfx/bank.rsf')return res.writeHead(200,{'content-type':'application/octet-stream'}).end(fx);
  const r=await game.fetch(new Request(u));res.writeHead(r.status,Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs'))),{default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wp});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,hasTouch:true,acceptDownloads:true,reducedMotion:'reduce'});
 page.setDefaultTimeout(45000);await routeScratchFixtureAudio(page);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));const downloads=[];page.on('download',d=>downloads.push(d));
 const phase=async p=>{
  try{await page.waitForFunction(p=>document.body?.dataset.phase===p,p,{timeout:45000});}
  catch(e){throw Error('Expected '+p+'; '+JSON.stringify(await page.evaluate(()=>({phase:document.body?.dataset.phase,status:document.querySelector('#status')?.textContent,notice:document.querySelector('#result-replay-status')?.textContent})))+'; '+errors.join('; '),{cause:e});}
 };
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:85000});
 await click('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await click('Re:LASER');await phase('songs');
 await click(song);await phase('difficulty');await page.getByRole('button',{name:/^EASY\b/i}).click();
 await phase('playing');await phase('ended');const score=()=>page.locator('#result-score').textContent();
 const a=await score();const history=()=>page.evaluate(async()=>(await (await import('/replay-library.mjs')).listReplayHistory()).length);
 await page.waitForFunction(async()=>(await (await import('/replay-library.mjs')).listReplayHistory()).length===1);assert.equal(await history(),1);
 assert.ok((await resultActionLayoutInPage(page)).some(a=>a.id==='download'),'download pill is laid out');
 assert.equal(await control.getAttribute('aria-label'),'リプレイを書き出す');
 const saved=page.waitForEvent('download',{timeout:90000});void saved.catch(()=>{});
 await control.click();
 // The download icon opens the export settings modal; the default frame is 4:3.
 await page.waitForFunction(()=>document.querySelector('#replay-export-dialog')?.open);
 assert.equal(await page.locator('[data-export-aspect][aria-pressed=true]').getAttribute('data-export-aspect'),'4:3');
 assert.equal(await page.locator('[data-export-hud][aria-pressed=true]').count(),5);
 assert.equal(await page.locator('[data-export-quality][aria-pressed=true]').getAttribute('data-export-quality'),'360');
 await page.locator('#replay-export-start').click();
 await page.waitForFunction(()=>document.querySelector('#replay-export-progress')?.open);
 // Fast background render: the result screen is never replaced by a full-screen replay.
 assert.equal(await page.evaluate(()=>document.body.dataset.phase),'ended');
 const outcome=await Promise.race([saved.then(()=>null),
  page.waitForFunction(()=>{const msg=document.querySelector('#result-replay-status').textContent;return msg&&!['動画を書き出しています…','リプレイ動画を書き出しました。'].includes(msg)?msg:null;},null,{timeout:90000}).then(h=>h.jsonValue())]);
 assert.equal(outcome,null);assert.equal(downloads.length,1);assert.equal(await score(),a);assert.equal(await history(),1);
 assert.equal(await page.evaluate(()=>document.body.dataset.phase),'ended');
 const dir=await mkdtemp(join(tmpdir(),'ne-result-webm-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const dest=join(dir,'synthetic.webm');await downloads[0].saveAs(dest);
 const p=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',dest]));
 assert.equal(p.streams.find(t=>t.codec_name==='vp8').height,360);assert.equal(p.streams.find(t=>t.codec_name==='opus').channels,2);
 const expected=await page.evaluate(async()=>{
  const lib=await import('/replay-library.mjs'),row=(await lib.listReplayHistory())[0],r=await lib.readReplay(row.id);
  return 4+(r.frames.at(-1)[0]+r.options.inputOffsetMs)/1000+.033333;
 });
 assert.ok(Math.abs(Number(p.format.duration)-expected)<.008,'logical song end '+expected+' vs '+p.format.duration);

 // Repeat through System → saved history after leaving the original result.
 // This exercises a fresh seek/schedule and the selected 720p setting.
 await page.locator('#picker-settings').click();await phase('settings');await page.locator('#settings-system').click();
 await page.locator('#option-replay-video').click();await page.locator('#replay-history-toggle').click();
 const historySave=page.getByRole('button',{name:'リプレイを書き出す '+song+' / EASY',exact:true});
 await clickCanvasResultBack(page);await phase('difficulty');
 const again=page.waitForEvent('download',{timeout:90000});void again.catch(()=>{});
 await historySave.click();
 await page.waitForFunction(()=>document.querySelector('#replay-export-dialog')?.open);
 assert.equal(await page.locator('[data-export-quality][aria-pressed=true]').getAttribute('data-export-quality'),'720');
 await page.locator('#replay-export-start').click();
 await page.waitForFunction(()=>document.querySelector('#replay-export-progress')?.open);
 assert.equal(await page.evaluate(()=>document.body.dataset.phase),'settings');
 const h=await again;const hd=join(dir,'synthetic-history.webm');await h.saveAs(hd);
 await page.waitForFunction(()=>!document.querySelector('#replay-export-progress')?.open);
 assert.equal(await page.evaluate(()=>document.body.dataset.phase),'settings');
 await page.waitForFunction(()=>document.querySelector('#settings-status').textContent==='リプレイ動画を書き出しました。');
 const meta=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',hd]));
 assert.equal(meta.streams.find(t=>t.codec_name==='vp8').height,720);
 assert.equal(meta.streams.find(t=>t.codec_name==='opus').channels,2);
 assert.ok(Math.abs(Number(meta.format.duration)-expected)<.008,'history against the same saved timeline');
 assert.equal(await history(),1);assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({historyHeight:720,historyDuration:meta.format.duration,files:downloads.length}));
 assert.deepEqual(errors,[]);t.diagnostic(JSON.stringify({engine,score:a,history:await history(),duration:p.format.duration,expected,bytes:p.format.size}));
});
