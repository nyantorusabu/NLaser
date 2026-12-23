import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {clickCanvasResultAction, clickCanvasResultBack, resultActionLayoutInPage} from './canvas-button-fixture.mjs';
import {routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const base=process.env.RELASER_REPLAY_BASE;
const asset='d299e29ce831c8417aa4256b1be64657.wav';
const makeCatalogue=changed=>parseProject({targets:[{isStage:true},{name:'main',
 lists:{chart:['songsdata',['#Replay Study/120/120','*EASY/3','1/1/0/1/null','2/1/0/1/null','2/2/0/1/null',
  '3/3/0/1/5','4/3/0/1/null',`6/${changed?3:4}/0/1/null`]]},sounds:[{name:'Replay Study',md5ext:asset}]}]});
for(const engine of ['Chromium','WPE WebKit'])test(engine+' records merged input, replays the result, and keeps only its own exact revisions',{
 skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:180000,
},async t=>{
 const {default:packed}=await import(base?pathToFileURL(base):'../dist/server/index.js');
 let catalogue=makeCatalogue(false);
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),reference=fixtureOriginal(catalogue,url);
  if(reference){res.setHeader('content-type',reference[1]);res.end(reference[0]);return;}
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:engine==='Chromium'?{width:480,height:360}:{width:412,height:915},
  deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',err=>errors.push(err.message));
 await routeScratchFixtureAudio(page);
 await initWithFixtureAudio(page,mode=>{
  localStorage.setItem('rustlaser-screen-mode',mode);
  localStorage.setItem('rustlaser-touch-layout','equal');
  localStorage.setItem('rustlaser-offset','25');
  // Translate an authored judge time through the actually scheduled Web
  // Audio source. Normal capture still consumes the real WASM arguments.
  window.sourceTime=(t)=>{
   const source=fixtureAudio.music().at(-1);
   fixtureAudio.time=source.when-source.offset+(t+25)/1000;
  };
 },engine==='Chromium'?'scratch':'native',{playClock:true});
 const wait=phaseWaiter(page);
 const click=name=>page.getByRole('button',{name}).click();
 const rect=page.locator('#canvas');
 const startApp=async()=>{
  await wait('title',45000);await click('PRESS START');await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');await click('Re:LASER');await wait('songs');
  await click('Replay Study');await wait('difficulty');
 };
 const startAttempt=async()=>{
  const skip=page.locator('#picker-skip-intro');
  await skip.fill('1');await skip.press('Tab');
  await click(/^EASY\b/i);await wait('playing',16000);
 };
 const at=async(t,paint=true)=>page.evaluate(({t,paint})=>{sourceTime(t);if(paint)fixturePlayClock.paint();},{t,paint});
 const summary=()=>page.evaluate(()=>['score','rank','just','far','miss'].map(key=>document.querySelector('#result-'+key).textContent));
 const system=async()=>{
  await page.locator('#picker-settings').click();await wait('settings');
  await page.locator('#settings-system').click();
 };
 const readHistory=()=>page.evaluate(async()=>(await import('/replay-library.mjs')).listReplayHistory());
 const stored=()=>page.evaluate(async()=>{
  const store=await import('/replay-library.mjs');
  const items=await store.listReplayHistory();
  return items.length?{item:items[0],data:await store.readReplay(items[0].id)}:null;
 });
 async function watchFrom(action,returns){
  const count=await page.evaluate(()=>fixtureAudio.music().length);
  await action();await wait('replay');
  await page.waitForFunction(n=>fixtureAudio.music().length>n,count,{polling:25});
  // Browser reads the exact input log even though it renders this replay
  // on just one large clock tick. The scorer must still produce the same run.
  await page.evaluate(()=>{fixtureAudio.time+=9;});
  await wait(returns,12000);
 }
 await page.goto('http://127.0.0.1:'+server.address().port);await startApp();await startAttempt();
 await at(1120,false);
 const box=await rect.boundingBox();
 await page.keyboard.down('d');
 await page.touchscreen.tap(box.x+box.width*.375,box.y+box.height*.73);
 await at(1120);
 await page.keyboard.up('d');await at(1140);
 await at(1620,false);await page.keyboard.down('j');await at(1620);await at(1930);
 await at(2120);await page.keyboard.up('j');await at(2150);
 await page.keyboard.press('Escape');await wait('paused');
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('#pause-status').textContent.includes('拍'));
 await page.evaluate(()=>{fixtureAudio.time=fixtureAudio.music().at(-1).when+.002;});
 await wait('playing');
 await at(3120,false);await page.keyboard.down('k');await at(3120);await page.keyboard.up('k');await at(3720);
 await wait('ended');
 const result=await summary();
 assert.deepEqual(result.slice(2),['5','0','0'],'chord, linked note and final tap judged with pre-skip note omitted');
 assert.ok((await resultActionLayoutInPage(page)).some(a=>a.id==='replay'),'the completed result has a replay action');
 await page.waitForFunction(async()=>{const store=await import('/replay-library.mjs');return (await store.listReplayHistory()).length===1;},null,{polling:50});
 const first=await stored();
 assert.deepEqual(first.data.options,{inputOffsetMs:25,skipMs:1000,skipBeforeMs:1120,sfxOffsetMs:0});
 assert.deepEqual(first.data.result.counts,[5,0,0]);
 assert.ok(first.data.frames.some(([t,held,pressed])=>Math.abs(t-1120)<.001&&held===1&&pressed===3));
 assert.ok(first.data.frames.some(([t,held,pressed])=>Math.abs(t-1140)<.001&&!held&&!pressed));
 assert.ok(first.data.frames.some(([t,held,pressed])=>Math.abs(t-2120)<.001&&held===4&&pressed===0));
 assert.equal(first.data.pauses.length,1);assert.ok(Math.abs(first.data.pauses[0][1]-2150)<.002);
 const scoreKeys=()=>page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.startsWith('rustlaser-play-record-v1:')));
 const prior=await scoreKeys();assert.equal(prior.length,1);
 await watchFrom(()=>clickCanvasResultAction(page,'replay'),'ended');
 assert.deepEqual(await summary(),result);assert.deepEqual(await scoreKeys(),prior);
 assert.equal((await readHistory()).length,1);
 assert.equal(await page.locator('#result-replay-status').textContent(),'');

 assert.equal(await page.locator('#option-replay-keep').inputValue(),'5');
 await click('リプレイ履歴');
 const row=page.getByRole('button',{name:/リプレイ Replay Study/});
 await row.waitFor({state:'visible'});
 await watchFrom(()=>row.click(),'settings');assert.deepEqual(await scoreKeys(),prior);
 await clickCanvasResultBack(page);await wait('difficulty');await system();

 // Exercise the real IndexedDB eviction with the recorded results; the
 // tracks and packs are not owned by replay storage.
 const newer=await page.evaluate(async ({item,data})=>{
  const db=await import('/replay-library.mjs');
  for(let i=1;i<=6;i++)await db.storeReplay({...item,id:'999999999999999'+i,finishedMs:item.finishedMs+i},data);
  return (await db.listReplayHistory()).map(x=>x.id);
 },first);
 assert.deepEqual(newer,[6,5,4,3,2].map(i=>'999999999999999'+i));

 catalogue=makeCatalogue(true);
 await page.reload();await startApp();await system();await click('リプレイ履歴');
 await row.first().click();
 await page.waitForFunction(()=>document.querySelector('#settings-status').textContent.includes('譜面が編集'));
 assert.equal(await page.locator('body').getAttribute('data-phase'),'settings');

 const keep=page.locator('#option-replay-keep');
 await keep.fill('0');await keep.press('Tab');
 await page.waitForFunction(async()=>{const store=await import('/replay-library.mjs');return (await store.listReplayHistory()).length===0;},null,{polling:50});
 await page.locator('#settings-close').click();await wait('difficulty');
 await startAttempt();await at(3720);await wait('ended');
 await watchFrom(()=>clickCanvasResultAction(page,'replay'),'ended');
 assert.equal((await readHistory()).length,0,'retention zero keeps the current result only');
 assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({engine,mode:base?'base':'candidate',result,frames:first.data.frames,pauses:first.data.pauses,
  options:first.data.options,keptAfterSix:newer.length,keptAfterZero:(await readHistory()).length}));
});
