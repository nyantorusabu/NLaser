import {test} from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {once} from 'node:events';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
import {writeFile,mkdir} from 'node:fs/promises';import {scratchZip} from './sb3-audio-fixture.mjs';
import {clickCanvasResultBack, clickCanvasResultAction, resultActionLayoutInPage} from './canvas-button-fixture.mjs';
import {clickOverlay,clickOverlayFirst,waitOverlayKeyCount} from './canvas-title-fixture.mjs';
import {wav,routeScratchFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const build=process.env.NE_REPLAY_BUNDLE,root=process.env.NE_REPLAY_PROOF;
const title='EA07 pulse study',asset='dabafacdebbefaaeedeccbedfabccdef.wav',rate=24000;
const music=Buffer.alloc(44+rate*4*2);wav.copy(music,0,0,44);music.writeUInt32LE(music.length-8,4);music.writeUInt32LE(rate,24);music.writeUInt32LE(rate*2,28);music.writeUInt32LE(music.length-44,40);
for(let i=0;i<4*rate;i++)music.writeInt16LE(Math.round(11500*Math.sin(2*Math.PI*220*i/rate)),44+2*i);
const project={targets:[{isStage:true,lists:{a:['譜面データ/charts',['#'+title+'/240/0','*HARD/3','col/-8/0/16777215/13421772/16711935','col/4/0/8437950/13421772/16711935','4/1/0/1/null','8/4/0/1/null']]}},{name:'MUSIC',sounds:[{name:title,md5ext:asset}]}]};
const pack={name:'ea07.sb3',mimeType:'application/zip',buffer:scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify(project))},{name:asset,bytes:music}])};
for(const engine of ['chromium','webkit'])test(engine+' original game controls, real chart/pulses, retention, naturally downloaded WebM', {skip:!deps||!build||!root||engine==='webkit'&&!wpe,timeout:300000},async t=>{
 const {default:app}=await import(pathToFileURL(build));
 const server=createServer(async(req,res)=>{const r=await app.fetch(new Request(new URL(req.url,'http://127.0.0.1')));res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close()});
 const base='http://127.0.0.1:'+server.address().port+'/play/013/';const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=engine==='chromium'?await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH,args:['--disable-quic','--disable-accelerated-2d-canvas']}):await webkit.launch({executablePath:wpe});t.after(()=>browser.close());
 const pc={width:800,height:450},portrait={width:393,height:800},flipped=engine==='webkit';
 const page=await browser.newPage({acceptDownloads:true,hasTouch:true,viewport:flipped?portrait:pc,reducedMotion:'reduce',deviceScaleFactor:1});await routeScratchFixtureAudio(page);page.setDefaultTimeout(15000);
 const errors=[];page.on('pageerror',x=>errors.push(x.message));const report={engine,widths:[],plays:[],exports:[],ua:'',errors};await mkdir(root,{recursive:true});
 // Observe actual sound starts only. No injected input, substitution of built-in samples, fake clocks or storage.
 await page.addInitScript(()=>{window.ev=[];const start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(when,offset){
   const phase=document.body?.dataset.phase,d=this.buffer?.duration;
   if(['starting','playing','replay'].includes(phase)&&Number.isFinite(when)){
    if(Math.abs(d-4)<.001)window.replayQaClock={ctx:this.context,origin:when-(offset??0)};
    ev.push({phase,d,when,offset:offset??0,now:this.context.currentTime});
   }
   return Reflect.apply(start,this,arguments);
  };
 });
 const phase=phaseWaiter(page),settings=async()=>{await page.locator('#picker-settings').click();await phase('settings')},difficulty=async()=>{await page.locator('#settings-close').click();await phase('difficulty')};
 const hist=()=>page.evaluate(async()=>await(await import('./replay-library.mjs')).listReplayHistory());
 const at=async time=>{await page.waitForFunction(ms=>window.replayQaClock&&(()=>{const {ctx,origin}=replayQaClock,at=ctx.currentTime,s=ctx.getOutputTimestamp?.(),age=s?performance.now()-s.performanceTime:Infinity;
   const shown=s&&s.contextTime>0&&s.contextTime<=at&&s.performanceTime>0&&age>=-50&&age<=10000?Math.max(0,Math.min(at,s.contextTime+age/1000)):at;return (shown-origin)*1000>ms;})(),time,{polling:5,timeout:12000});};
 const latest=async()=>page.evaluate(async()=>{const l=await import('./replay-library.mjs'),all=await l.listReplayHistory();return all.length?await l.readReplay(all[0].id):null});
 const stat=async()=>Object.fromEntries(await Promise.all(['just','miss','score','rank'].map(async x=>[x,await page.locator('#result-'+x).textContent()])));
 async function play(n,retain=5){
  const old=await hist();await page.getByRole('button',{name:/^HARD\b/i}).click();await phase('playing');
  if(n===1||n===7){
   for(const [i,code] of [[1,'d'],[2,'k']]){await at(i*1000-14);await page.keyboard.down(code);await at(i*1000+37);await page.keyboard.up(code);}
  }
  await phase('ended');const result=await stat();
  // Bot key events are real, so their timing can differ by device. Verify the
  // recorded judgment is reproduced, rather than requiring a fabricated perfect run.
  if(retain){
   await page.waitForFunction(async id=>{const l=await(await import('./replay-library.mjs')).listReplayHistory();return l[0]&&l[0].id!==id},old[0]?.id??null);
   const rows=await hist();assert.equal(rows.length,Math.min(n,retain));report.plays.push({n,size:rows.length,oldest:rows.at(-1).id,latest:rows[0].id,result});
   return rows[0].id;
  }
  assert.equal((await hist()).length,0);report.plays.push({n,size:0,result});
 }
 async function exportAt(action,returned,height,record,kind){
  const before=(await hist()).map(y=>y.id);const n=await page.evaluate(()=>ev.length);
  const down=page.waitForEvent('download',{timeout:50000}).then(d=>({d}));void down.catch(()=>{});
  await action();
  const maybe=await Promise.race([down,page.waitForFunction(()=>{
    const x=document.querySelector('#result-replay-status').textContent||document.querySelector('#settings-status').textContent;
    return /書き出せません|応答していません|追いつきません|中止しました/.test(x)?x:false;
   },null,{timeout:50000,polling:50}).then(x=>x.jsonValue()).then(error=>({error}))]);
  if(maybe.error){report.exports.push({kind,height,unsupported:maybe.error});throw Error(engine+' '+JSON.stringify(maybe));}
  const d=maybe.d;await phase(returned);assert.match(d.suggestedFilename(),/\.webm$/i);assert.equal(await d.failure(),null);
  const name=engine+'-'+kind+'-'+height+'.webm';await d.saveAs(join(root,name));assert.deepEqual((await hist()).map(y=>y.id),before);
  const sounds=await page.evaluate(n=>ev.slice(n).filter(e=>e.phase==='replay'),n);
  const src=sounds.find(e=>Math.abs(e.d-4)<.001);assert.ok(src);const hits=sounds.filter(e=>Math.abs(e.d-3658/22050)<.001);
  assert.equal(hits.length,2);assert.ok(Math.abs(hits[0].when-src.when-.91)<.0002);
  const attemptFirst=record?.frames.find(x=>x[2])?.[0]??null;
  const lastMs=record?.frames.at(-1)[0]??null;
  report.exports.push({kind,height,name,viewport:page.viewportSize(),logicalOrigin:src.when-src.offset,scheduledHits:hits.map(e=>e.when-src.when),firstPressMs:attemptFirst,lastFrameMs:lastMs,logicalEndSec:lastMs===null?null:1+lastMs/1000+.033333});
  await writeFile(join(root,engine+'-ui.json'),JSON.stringify(report,null,2));return name;
 }
 try{
  await page.goto(base);await phase('title',45000);
  await page.locator('#project').setInputFiles(pack);await phase('songs');
  await settings();await page.locator('#settings-display').click();await page.locator('#option-initial-count').click();
  await page.locator('#settings-system').click();assert.equal(await page.locator('#option-replay-keep').inputValue(),'5');assert.match(await page.locator('#option-replay-video').textContent(),/360p/);
  await page.locator('#settings-close').click();await phase('songs');await page.getByRole('button',{name:title,exact:true}).click();await phase('difficulty');
  report.ua=await page.evaluate(()=>navigator.userAgent);
  const ids=[];ids.push(await play(1));const first=await latest();assert.equal(first.frames.filter(x=>x[2]).length,2);
  await page.setViewportSize(flipped?pc:portrait);await settings();await page.locator('#settings-system').click();await page.locator('#option-replay-video').click();assert.match(await page.locator('#option-replay-video').textContent(),/720p/);
  await clickCanvasResultAction(page,'replay');await phase('replay');await phase('ended');assert.deepEqual(await stat(),report.plays[0].result);
  await exportAt(()=>clickCanvasResultAction(page,'download'),'ended',360,first,'result');
  await clickCanvasResultBack(page);await phase('difficulty');
  // The history list is the Canvas overlay now: download from it, then
  // start the export in the export dialog. The overlay closes after the
  // first export, so the second height reopens it from the settings entry.
  const exportHistory=async()=>{
   await clickOverlayFirst(page,'download|');
   await page.waitForFunction(()=>document.querySelector('#replay-export-dialog')?.open);
   await clickOverlay(page,'footer|start');
  };
  await page.locator('#replay-history-toggle').click();
  await waitOverlayKeyCount(page,'download|',1);
  await exportAt(exportHistory,'settings',720,first,'history');
  await page.setViewportSize(flipped?portrait:pc);await page.locator('#option-replay-video').click();assert.match(await page.locator('#option-replay-video').textContent(),/1080p/);
  await page.locator('#replay-history-toggle').click();
  await waitOverlayKeyCount(page,'download|',1);
  await exportAt(exportHistory,'settings',1080,first,'history');await difficulty();
  for(let i=2;i<=6;i++){ids.push(await play(i));await clickCanvasResultBack(page);await phase('difficulty');}
  assert.deepEqual((await hist()).map(x=>x.id),ids.slice(-5).reverse());
  await settings();await page.locator('#settings-system').click();
  await page.locator('#option-replay-keep').fill('0');await page.locator('#option-replay-keep').press('Tab');
  await page.waitForFunction(async()=>(await(await import('./replay-library.mjs')).listReplayHistory()).length===0);
  await difficulty();await play(7,0);
  assert.deepEqual((await resultActionLayoutInPage(page)).map(a=>a.id),['history','replay','download']);await clickCanvasResultAction(page,'replay');await phase('replay');await phase('ended');assert.equal((await hist()).length,0);
  report.retentionZeroCurrentReplay=true;assert.deepEqual(errors,[]);t.diagnostic(JSON.stringify({engine,files:report.exports.map(x=>x.name),sizes:report.plays.map(x=>x.size)}));
 }finally{await writeFile(join(root,engine+'-ui.json'),JSON.stringify(report,null,2));}
});
