import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {clickCanvasResultAction} from './canvas-button-fixture.mjs';
import {routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const asset='d299e29ce831c8417aa4256b1be64657.wav';
const catalogue=parseProject({targets:[{isStage:true},{name:'main',
 lists:{chart:['songsdata',['#Note Touch Study/120/120','*EASY/3',
  '1/1/0/1/null','2/1/0/1/null','2/1/80/1/null','2/2/0/1/null',
  '3/2/10/1/6','4/4/70/1/null','5/2/10/1/8','6/4/70/1/null','7/4/70/1/null',
  'cam/0/0/abs/-14/130/-200/0/-15/16',
 ]]},sounds:[{name:'Note Touch Study',md5ext:asset}]}]});
assert.deepEqual(catalogue.charts[0].edges,[[4,5],[6,7]]);

const slotCatalogue=parseProject({targets:[{isStage:true},{name:'main',
 lists:{chart:['songsdata',['#Slot Study/120/0','*EASY/1',
  '2/1/0/1/null','4/2/0/1/null',
  'cam/0/0/abs/-14/130/-200/0/-15/16',
 ]]},sounds:[{name:'Slot Study',md5ext:asset}]}]});

for(const [engine,mode] of [['Chromium','scratch'],['WPE WebKit','native']]){
 test(engine+' '+mode+': real touch chooses raised note; moving Long needs x/y tracking; skips, keyboard and replay',{skip:!deps||engine!=='Chromium'&&!wpe,timeout:150_000},async t=>{
  const {createNe013Handler}=await import('../dist/server/index.js');
  const packed=createNe013Handler({mountPath:'/'});
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1'),reference=fixtureOriginal(catalogue,url);
   if(reference){res.setHeader('content-type',reference[1]);res.end(reference[0]);return;}
   const response=await packed.fetch(new Request(url));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const chromiumPath=process.env.RELASER_CHROMIUM_PATH;
  const chrome=engine==='Chromium'&&!chromiumPath?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
  const browser=engine==='Chromium'?await chromium.launch(chromiumPath?{executablePath:chromiumPath,args:['--disable-quic']}:
    {executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:mode==='scratch'?{width:480,height:640}:{width:412,height:840},
   deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await routeScratchFixtureAudio(page);
  await initWithFixtureAudio(page,mode=>{
   localStorage.setItem('rustlaser-screen-mode',mode);
   localStorage.setItem('rustlaser-touch-layout','dynamic'); // legacy preference migrated at actual mount
   localStorage.setItem('rustlaser-offset','25');
   window.sourceTime=t=>{const source=fixtureAudio.music().at(-1);fixtureAudio.time=source.when-source.offset+(t+25)/1000};
  },mode,{playClock:true});
  const wait=phaseWaiter(page);
  const click=name=>page.getByRole('button',{name}).click();
  const at=t=>page.evaluate(t=>{sourceTime(t);fixturePlayClock.paint();},t);
  await page.goto('http://127.0.0.1:'+server.address().port);await wait('title',45000);
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-touch-layout')),'note');
  assert.match(await page.locator('#option-touch-note').textContent(),/ノート/);
  assert.equal(await page.locator('#option-touch-dynamic').count(),0);
  await click('PRESS START');await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');await click('Re:LASER');await wait('songs');
  await click('Note Touch Study');await wait('difficulty');
  const skip=page.locator('#picker-skip-intro');
  await skip.fill('1');await skip.press('Tab');
  await click(/^EASY\b/i);await wait('playing',25000);
  const geometry=await page.evaluate(async()=>{
   const p=await import('/playfield.mjs');
   const canvas=document.querySelector('#canvas'),field=document.querySelector('#game-field');
   const rect=canvas.getBoundingClientRect(),projection=p.cameraProjection([-14,130,-200,0,-15,16],canvas.width,canvas.height);
   window.notePoint=(lane,height,z=0)=>{const [x,y]=projection.point([p.laneX(lane),height*.75,z]);return {x:rect.left+x*rect.width/canvas.width,y:rect.top+y*rect.height/canvas.height};};
   // Playwright's portable touchscreen API is tap-only. Use the actual field
   // PointerEvent handler for drags; only pointer-capture is faked for its synthetic ID.
   const capture=field.setPointerCapture.bind(field);
   field.setPointerCapture=id=>{if(id!==442)capture(id);};
   window.longContact=(kind,p)=>field.dispatchEvent(new PointerEvent('pointer'+kind,{
    bubbles:true,cancelable:true,pointerType:'touch',pointerId:442,clientX:p.x,clientY:p.y,isPrimary:true,
    buttons:kind==='up'?0:1,
   }));
   return {aspect:rect.width/rect.height};
  });
  assert.ok(mode==='scratch'?Math.abs(geometry.aspect-4/3)<.01:geometry.aspect<1,geometry.aspect);
  const point=(lane,height,z=0)=>page.evaluate(args=>notePoint(...args),[lane,height,z]);
  const tap=async(lane,height)=>{const {x,y}=await point(lane,height);await page.touchscreen.tap(x,y)};
  const move=async(kind,lane,height,z=0)=>page.evaluate(({kind,lane,height,z})=>longContact(kind,notePoint(lane,height,z)),{kind,lane,height,z});
  await at(1120);
  await tap(1,80); // physical touchscreen API, same authored lane/time as a second note at Y=0
  await page.keyboard.down('f');await at(1120);await page.keyboard.up('f');await at(1136);
  await at(1300);
  await at(1618);await move('down',2,10,2.8);await at(1618);
  let prior=1618;
  for(let t=1640;t<=2120;t+=20){
   const f=(prior-1620+4/1.4)/500;
   await move('move',2+2*f,10+60*f,4);await at(t);prior=t;
  }
  await move('up',4,70);await at(2200);
  await at(2618);await move('down',2,10,2.8);await at(2618);
  for(let t=2640;t<=3120;t+=20)await at(t); // stationary finger; the next Long changes x AND y
  await move('up',2,10);await at(3200);
  await at(3620);await tap(4,0);await at(3620); // same authored lane at the wrong height: no target
  await at(4210);await wait('ended');
  const counts=await page.evaluate(()=>['just','far','miss'].map(key=>document.querySelector('#result-'+key).textContent));
  await page.waitForFunction(async()=>Boolean((await (await import('/replay-library.mjs')).listReplayHistory()).length),null,{polling:50});
  const replay=await page.evaluate(async()=>{const lib=await import('/replay-library.mjs');return lib.readReplay((await lib.listReplayHistory())[0].id);});
  assert.equal(replay.version,2);
  const trace=replay.frames;
  console.log(JSON.stringify({engine,mode,counts,presses:trace.filter(row=>row[3]?.length),followFrames:trace.filter(row=>row[4]?.[0]===0).length,stationaryFrames:trace.filter(row=>row[4]?.[0]===1).length,errors}));
  assert.deepEqual(counts,['5','0','3']);
  assert.deepEqual(trace.filter(row=>row[3]?.length).flatMap(row=>row[3]),[2,4,6],'one exact note per contact; no lane or wrong-height press');
  assert.ok(trace.some(row=>row[1]===2&&row[2]===2&&row[3]?.[0]===2),'keyboard and exact touch in same WASM frame');
  assert.ok(trace.filter(row=>row[4]?.[0]===0).length>15,'physical position samples for moving link');
  assert.ok(trace.filter(row=>row[4]?.[0]===1).length<8,'stationary finger stops covering the moving link');
  const sourceCount=await page.evaluate(()=>fixtureAudio.music().length);
  await clickCanvasResultAction(page,'replay');await wait('replay');
  await page.waitForFunction(n=>fixtureAudio.music().length>n,sourceCount,{polling:25});
  await page.evaluate(()=>{fixtureAudio.time+=9;});
  await wait('ended');
  assert.equal(await page.locator('#result-replay-status').textContent(),'');
  assert.deepEqual(errors,[]);
 });
}

test('Chromium scratch: a finger slot accepts a near miss and one delayed held pick',{skip:!deps,timeout:120_000},async t=>{
 const {createNe013Handler}=await import('../dist/server/index.js');
 const packed=createNe013Handler({mountPath:'/'});
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),reference=fixtureOriginal(slotCatalogue,url);
  if(reference){res.setHeader('content-type',reference[1]);res.end(reference[0]);return;}
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH,args:['--disable-quic']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:640},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await routeScratchFixtureAudio(page);
 await initWithFixtureAudio(page,()=>{
  localStorage.setItem('rustlaser-screen-mode','scratch');
  localStorage.setItem('rustlaser-touch-layout','dynamic');
  localStorage.setItem('rustlaser-offset','0');
  window.sourceTime=t=>{const source=fixtureAudio.music().at(-1);fixtureAudio.time=source.when-source.offset+t/1000;};
 },'scratch',{playClock:true});
 const wait=phaseWaiter(page);
 await page.goto('http://127.0.0.1:'+server.address().port);await wait('title',45000);
 await page.getByRole('button',{name:'PRESS START'}).click();await wait('songs');
 await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');
 await page.getByRole('button',{name:'Re:LASER'}).click();await wait('songs');
 await page.getByRole('button',{name:'Slot Study'}).click();await wait('difficulty');
 const skip=page.locator('#picker-skip-intro');await skip.fill('0');await skip.press('Tab');
 await page.getByRole('button',{name:/^EASY\b/i}).click();await wait('playing',25000);
 await page.evaluate(async()=>{
  const p=await import('/playfield.mjs');
  const canvas=document.querySelector('#canvas'),field=document.querySelector('#game-field');
  const rect=canvas.getBoundingClientRect(),projection=p.cameraProjection([-14,130,-200,0,-15,16],canvas.width,canvas.height);
  window.notePoint=(lane,height,z=0)=>{const [x,y]=projection.point([p.laneX(lane),height*.75,z]);return {x:rect.left+x*rect.width/canvas.width,y:rect.top+y*rect.height/canvas.height};};
  const capture=field.setPointerCapture.bind(field);
  field.setPointerCapture=id=>{if(id!==443)capture(id);};
  window.longContact=(kind,p)=>field.dispatchEvent(new PointerEvent('pointer'+kind,{
   bubbles:true,cancelable:true,pointerType:'touch',pointerId:443,clientX:p.x,clientY:p.y,isPrimary:true,
   buttons:kind==='up'?0:1,
  }));
 });
 const at=t=>page.evaluate(t=>{sourceTime(t);fixturePlayClock.paint();},t);
 const point=(lane,height)=>page.evaluate(([lane,height])=>notePoint(lane,height),[lane,height]);
 // 1) Tap 10 px above the note centre: outside the exact projected face/pen,
 //    inside the 18-stage-unit finger slot, still judged JUST at t=1000.
 await at(1000);const p0=await point(1,0);
 await page.touchscreen.tap(p0.x,p0.y-10);
 await at(1000.1);
 // 2) Hold the second note's hit position long before the timing window. The
 //    pointerdown must not pick; a single delayed pick happens only once the
 //    moving note enters the slot inside the 133 ms window.
 await at(1700);const p1=await point(2,0);
 await page.evaluate(p=>longContact('down',p),p1);
 await at(1700);
 for(let t=1720;t<=2000;t+=20)await at(t);
 await page.evaluate(()=>longContact('up',{x:1,y:1}));
 await at(2100);await at(2600);await wait('ended');
 assert.deepEqual(await page.evaluate(()=>['just','far','miss'].map(key=>document.querySelector('#result-'+key).textContent)),['2','0','0']);
 const rows=await page.evaluate(async()=>{const lib=await import('/replay-library.mjs');const list=await lib.listReplayHistory();return list.length?lib.readReplay(list[0].id):null;});
 assert.ok(rows);
 const presses=rows.frames.filter(row=>row[3]?.length);
 assert.deepEqual(presses.flatMap(row=>row[3]),[0,1],'one exact note per contact; the near miss and delayed pick each chose once');
 assert.equal(presses.length,2);
 assert.ok(presses[0][0]>=990&&presses[0][0]<=1010,'slot tap press at '+presses[0][0]);
 assert.ok(presses[1][0]>=1867&&presses[1][0]<=2001,'delayed pick only inside the timing window at '+presses[1][0]);
 assert.deepEqual(errors,[]);
});
