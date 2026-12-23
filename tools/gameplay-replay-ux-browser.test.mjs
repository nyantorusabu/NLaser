// Gameplay/replay UX: Auto Play (all JUST, no saved score/replay), Full HUD
// anchored to the real viewport/safe-area, direct replay history shortcuts,
// download icon + export settings modal, and fast off-screen WebM output.
import assert from 'node:assert/strict';
import {test} from 'node:test';import {once} from 'node:events';import {createServer} from 'node:http';
import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';
import {parseProject} from '../web/charts.mjs';import {fixtureOriginal} from './original-pack.mjs';
import {routeScratchFixtureAudio,wav} from './scratch-audio-fixture.mjs';
import {canvasBackLayoutInPage, clickCanvasResultAction, clickCanvasResultBack, resultActionLayoutInPage} from './canvas-button-fixture.mjs';
const deps=process.env.RELASER_BROWSER_DEPS;
const song='UX map',asset='d299e29ce831c8417aa4256b1be64657.wav';
// 5 notes at 100..500 ms (bpm 300); real 1-second WAV fixture.
const catalogue=parseProject({targets:[{isStage:true},{name:'main',lists:{charts:['songsdata',['#'+song+'/300/0','*EASY/1','0.5/1/0/1/null','1/2/0/1/null','1.5/2/0/1/null','2/3/0/1/null','2.5/4/0/1/null']]},sounds:[{name:song,md5ext:asset}]}]});
const fx=Buffer.alloc(16+wav.length*3);fx.write('RSF1',0);
for(let i=0;i<3;i++){fx.writeUInt32LE(wav.length,4+4*i);wav.copy(fx,16+wav.length*i);}
const grayCount=(file,ss,crop)=>{
 const out=execFileSync('ffmpeg',['-v','error','-ss',String(ss),'-i',file,'-frames:v','1','-vf','crop='+crop+',format=gray','-f','rawvideo','-'],{maxBuffer:4*1024*1024});
 let dark=0;for(const v of out)if(v<235)dark++;
 return dark;
};
test('Chromium Auto Play, Full HUD, replay history shortcuts and fast export modal',{skip:!deps,timeout:240000},async t=>{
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
 await page.addInitScript(()=>localStorage.setItem('rustlaser-screen-mode','scratch'));
 const errors=[];page.on('pageerror',e=>errors.push(e.message));const downloads=[];page.on('download',d=>downloads.push(d));
 const phase=async p=>{try{await page.waitForFunction(x=>document.body?.dataset.phase===x,p,{timeout:45000});}
  catch(e){throw Error('Expected '+p+'; '+JSON.stringify(await page.evaluate(()=>({phase:document.body?.dataset.phase,status:document.querySelector('#status')?.textContent,notice:document.querySelector('#result-replay-status')?.textContent})))+'; '+errors.join('; '),{cause:e});}};
 const click=name=>page.getByRole('button',{name}).click();
 const counts=()=>page.evaluate(()=>['just','far','miss','score'].map(k=>document.querySelector('#result-'+k).textContent));
 const history=()=>page.evaluate(async()=>(await(await import('/replay-library.mjs')).listReplayHistory()).length);
 const playRecords=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith('rustlaser-play-record'))));
 const dir=await mkdtemp(join(tmpdir(),'ne-ux-export-'));t.after(()=>rm(dir,{recursive:true,force:true}));

 await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:85000});
 await click('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await click('Re:LASER');await phase('songs');
 await click(song);await phase('difficulty');

 // 1. Normal attempt: saved best + one replay history row.
 await click(/^EASY\b/i);await phase('playing');await phase('ended');
 assert.deepEqual(await counts(),['0','0','5','000000']);
 await page.waitForFunction(async()=>(await(await import('/replay-library.mjs')).listReplayHistory()).length===1);
 const recordsAfterNormal=await playRecords();
 assert.equal(Object.keys(recordsAfterNormal).length,1);
 // Result actions are icon-only pills (download icon among them); the Canvas
 // layout for a completed attempt is history, replay, download, right-aligned.
 // The download pill's label lived only in its aria-label — icon-only Canvas
 // pills carry no DOM text (see plan WS7 for the a11y note).
 const resultActions=await resultActionLayoutInPage(page);
 assert.deepEqual(resultActions.map(a=>a.id),['history','replay','download']);
 assert.ok(resultActions[0].cx<resultActions[1].cx&&resultActions[1].cx<resultActions[2].cx,'result pills are laid out left to right');

 // 2. Picker: AUTO toggle + direct replay history shortcut; portrait Full.
 await clickCanvasResultBack(page);await phase('difficulty');
 await page.setViewportSize({width:393,height:851});
 await page.evaluate(()=>{const radio=document.querySelector('input[name=screen-mode][value=native]');radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.waitForTimeout(150);
 const autoBox=await page.locator('#picker-auto').boundingBox();
 assert.ok(autoBox&&autoBox.width>=30&&autoBox.x<40&&autoBox.y<120,'AUTO control is visible in the picker left toolbar');
 assert.equal(await page.locator('#picker-auto').getAttribute('aria-pressed'),'false');
 await page.locator('#picker-auto').click();
 assert.equal(await page.locator('#picker-auto').getAttribute('aria-pressed'),'true');
 assert.match(await page.locator('#picker-auto').getAttribute('aria-label'),/オン/);
 // Direct history shortcut opens the existing list from the picker.
 await page.locator('#picker-replay-history').click();
 await page.waitForFunction(()=>document.querySelector('#replay-history-dialog')?.open);
 await page.waitForFunction(()=>document.querySelectorAll('#replay-history-dialog-list .replay-history-play').length===1);
 await page.locator('#replay-history-dialog-close').click();

 // 3. Auto Play in portrait Full: all JUST, AUTO visible, no saved score/replay.
 await click(/^EASY\b/i);await phase('playing');
 await page.waitForTimeout(1200); // preroll READY phase in portrait Full
 const back=await canvasBackLayoutInPage(page);
 assert.ok(back.cx<70&&back.cy<70,'back button is anchored to the top-left corner');
 assert.ok(back.halfX*2>=44&&back.halfY*2>=44,'44px touch target');
 const layout=await page.evaluate(async()=>{
  const c=document.querySelector('#canvas'),r=c.getBoundingClientRect(),ratio=c.width/r.width;
  const {pauseButtonLayout,backButtonLayout}=await import('/pause-stage.mjs');
  const {progressHover}=await import('/playfield.mjs');
  const p=pauseButtonLayout(c.width,c.height,'native',{pixelRatio:ratio});
  const hover=(y)=>progressHover(r.left+r.width/2,r.top+y,r,'native',{top:0,right:0,bottom:0,left:0});
  const b=backButtonLayout(c.width,c.height,'native',{pixelRatio:ratio});
  const stopBottom=b.cy+b.halfY;
  return {pause:p,canvas:[c.width,c.height],ratio,topHit:hover(5),topEdge:hover(0.5),below:hover(40),stopBottom};
 });
 assert.ok(layout.pause.cx+layout.pause.halfX<=layout.canvas[0]*.25,'pause button sits in the left column');
 assert.ok(layout.pause.cy-layout.pause.halfY>=layout.stopBottom,'pause button sits below the back button');
 assert.ok(layout.pause.cy<layout.canvas[1]*.25,'pause button stays in the upper HUD area');
 assert.ok(Math.abs(layout.topHit)<10,'READY/progress strip is anchored at the real viewport top');
 assert.equal(layout.topEdge,null,'READY strip is offset below the top edge (not clipped)');
 await page.waitForTimeout(3000);
 await phase('ended');
 assert.deepEqual(await counts(),['5','0','0','1000000'],'Auto Play hits every note as JUST');
 assert.equal(await page.locator('#result-replay-status').textContent(),'オートプレイ — 記録は保存されません。');
 // AUTO hides the replay/download pills: tapping where they would sit is a
 // no-op (phase stays ended, no dialog opens), while history stays live
 // (section 4 clicks it open right after this).
 await clickCanvasResultAction(page,'replay');
 await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>document.body.dataset.phase),'ended');
 assert.equal(await page.evaluate(()=>!!(document.querySelector('#replay-history-dialog')?.open||document.querySelector('#replay-export-dialog')?.open)),false);
 assert.equal(await history(),1,'Auto Play adds no replay history');
 assert.deepEqual(await playRecords(),recordsAfterNormal,'Auto Play never overwrites the saved best record');
 assert.ok((await resultActionLayoutInPage(page)).some(a=>a.id==='history'),'result history shortcut remains available');

 // 4. Result history shortcut → dialog → download icon → export modal (all HUD off, 16:9).
 await page.setViewportSize({width:480,height:360});
 await clickCanvasResultAction(page,'history');
 await page.waitForFunction(()=>document.querySelector('#replay-history-dialog')?.open);
 await page.waitForFunction(()=>document.querySelectorAll('#replay-history-dialog-list .replay-history-play').length===1);
 await page.locator('#replay-history-dialog-list .replay-download-icon').click();
 await page.waitForFunction(()=>document.querySelector('#replay-export-dialog')?.open);
 assert.equal(await page.locator('[data-export-aspect][aria-pressed=true]').getAttribute('data-export-aspect'),'4:3');
 assert.equal(await page.locator('[data-export-hud][aria-pressed=true]').count(),5);
 assert.equal(await page.locator('[data-export-quality][aria-pressed=true]').getAttribute('data-export-quality'),'360');
 assert.equal(await page.locator('#replay-export-detail').textContent(),'出力サイズ：480×360 / 軽量 360p・WebM（VP8 + Opus）');
 await page.locator('[data-export-aspect="9:16"]').click();
 assert.match(await page.locator('#replay-export-detail').textContent(),/360×640/);
 await page.locator('[data-export-aspect="16:9"]').click();
 assert.match(await page.locator('#replay-export-detail').textContent(),/640×360/);
 for(const group of ['titleDifficulty','scoreCombo','justPercent','keyGuide','timingBar'])
  await page.locator('[data-export-hud="'+group+'"]').click();
 assert.equal(await page.locator('[data-export-hud][aria-pressed=true]').count(),0);
 const dl1=page.waitForEvent('download',{timeout:60000});void dl1.catch(()=>{});
 await page.locator('#replay-export-start').click();
 await page.waitForFunction(()=>document.querySelector('#replay-export-progress')?.open);
 assert.equal(await page.evaluate(()=>document.body.dataset.phase),'ended','background export keeps the result screen');
 const first=await dl1;
 await page.waitForFunction(()=>!document.querySelector('#replay-export-progress')?.open);
 const file1=join(dir,'hud-off-16x9.webm');await first.saveAs(file1);
 const p1=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file1]));
 assert.equal(p1.streams.find(s=>s.codec_name==='vp8').width,640);
 assert.equal(p1.streams.find(s=>s.codec_name==='vp8').height,360);
 assert.equal(p1.streams.find(s=>s.codec_name==='opus').channels,2);
 // With every HUD group off the top-right title area stays empty in the exported frame.
 assert.ok(grayCount(file1,4.05,'140:33:430:12')<8,'HUD-off export has no title glyphs');
 assert.equal(await history(),1);assert.deepEqual(await playRecords(),recordsAfterNormal);
 await page.locator('#replay-history-dialog-close').click();

 // 5. Re-open the export modal: the last choice persisted, then switch back to
 //    the 4:3 default and all HUD groups on. This time from the history row.
 await clickCanvasResultAction(page,'history');
 await page.waitForFunction(()=>document.querySelector('#replay-history-dialog')?.open);
 await page.waitForFunction(()=>document.querySelectorAll('#replay-history-dialog-list .replay-history-play').length===1);
 await page.locator('#replay-history-dialog-list .replay-download-icon').click();
 await page.waitForFunction(()=>document.querySelector('#replay-export-dialog')?.open);
 assert.equal(await page.locator('[data-export-aspect][aria-pressed=true]').getAttribute('data-export-aspect'),'16:9','previous export settings persist');
 assert.equal(await page.locator('[data-export-hud][aria-pressed=true]').count(),0);
 await page.locator('[data-export-aspect="4:3"]').click();
 for(const group of ['titleDifficulty','scoreCombo','justPercent','keyGuide','timingBar'])
  await page.locator('[data-export-hud="'+group+'"]').click();
 assert.match(await page.locator('#replay-export-detail').textContent(),/480×360/);
 assert.equal(await page.locator('[data-export-hud][aria-pressed=true]').count(),5);
 const dl2=page.waitForEvent('download',{timeout:60000});void dl2.catch(()=>{});
 await page.locator('#replay-export-start').click();
 await page.waitForFunction(()=>document.querySelector('#replay-export-progress')?.open);
 const second=await dl2;
 await page.waitForFunction(()=>!document.querySelector('#replay-export-progress')?.open);
 const file2=join(dir,'hud-on-4x3.webm');await second.saveAs(file2);
 const p2=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file2]));
 assert.equal(p2.streams.find(s=>s.codec_name==='vp8').width,480);
 assert.equal(p2.streams.find(s=>s.codec_name==='vp8').height,360);
 // The same top-right title area now contains the drawn title/difficulty glyphs.
 assert.ok(grayCount(file2,4.05,'130:33:280:12')>20,'HUD-on 4:3 export draws the title/difficulty rows');
 assert.equal(await page.evaluate(()=>document.body.dataset.phase),'ended');
 assert.equal(await page.locator('#result-replay-status').textContent(),'リプレイ動画を書き出しました。');
 assert.equal(await history(),1);assert.deepEqual(await playRecords(),recordsAfterNormal);
 await page.locator('#replay-history-dialog-close').click();
 await page.waitForFunction(()=>!document.querySelector('#replay-history-dialog')?.open);

 // 6. Picker history shortcut can also play a saved replay and return to the picker.
 await clickCanvasResultBack(page);await phase('difficulty');
 await page.locator('#picker-replay-history').click();
 await page.waitForFunction(()=>document.querySelector('#replay-history-dialog')?.open);
 await page.waitForFunction(()=>document.querySelectorAll('#replay-history-dialog-list .replay-history-play').length===1);
 await page.locator('#replay-history-dialog-list .replay-history-play').click();
 await phase('replay');
 await page.waitForFunction(()=>['songs','difficulty','packs'].includes(document.body.dataset.phase)&&!document.querySelector('#song-picker').hidden,null,{timeout:20000});
 assert.equal(await page.locator('#song-picker').isVisible(),true);
 assert.equal(await history(),1);assert.deepEqual(await playRecords(),recordsAfterNormal);
 assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({downloads:downloads.map(d=>d.suggestedFilename()),files:[p1.format.duration,p2.format.duration],errors}));
});
