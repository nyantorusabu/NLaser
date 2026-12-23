import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseRows} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {packageZipFixture} from './package-format-fixture.mjs';
import {tapCanvasResultBack} from './canvas-button-fixture.mjs';
import {routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter,wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const name='同名録音',asset='4'.repeat(32)+'.wav';
const alternate=Buffer.from(wav);alternate.writeInt16LE(-12345,2000); // same length, ID, title; different bytes
const replacement=Buffer.from(wav);replacement.writeInt16LE(14321,2000);
async function pack(title,{music=wav,lane=1,author='Composer'}={}){
 const rows=[`#${name}/120/0`,'*HARD/8',`2/${lane}/0/1/null`];
 const charts=parseRows(rows).map(chart=>({...chart,author,artist:'Composer'}));
 const map=Buffer.from(await (await writeNativeMap({title:name,charts,embeddedAudio:{0:asset},files:new Map([[asset,music]])})).arrayBuffer());
 return packageZipFixture([
  {name:'package.json',body:Buffer.from(JSON.stringify({kind:'rustlaser-package',version:1,title,maps:['chart.rlmap']}))},
  {name:'chart.rlmap',body:map},
 ]);
}
for(const engine of ['Chromium','WPE WebKit'])test(engine+': ALL merges only verified recordings and runs the two exact HARD versions',{
 skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:180000,
},async t=>{
 const {createNe013Handler,GAME_FAMILY_MOUNT}=await import('../dist/server/index.js');
 const packed=createNe013Handler({mountPath:GAME_FAMILY_MOUNT});
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH??'/tmp/chromium'}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const viewport=engine==='Chromium'?{width:393,height:851}:{width:1280,height:720};
 const page=await browser.newPage({viewport,deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
 const issues=[];page.on('pageerror',error=>issues.push(error.message));
 const downloads=[];page.on('request',request=>{if(new URL(request.url()).origin==='https://ne-api.nyaitter.jp')downloads.push(request.url());});
 await routeScratchFixtureAudio(page);
 await initWithFixtureAudio(page,()=>{
  localStorage.setItem('rustlaser-screen-mode','native');
  window.chartAt=(time,paint=true)=>{
   const source=fixtureAudio.music().at(-1);
   fixtureAudio.time=source.when-source.offset+time/1000;
   if(paint)fixturePlayClock.paint();
  };
 },null,{playClock:true});
 const phase=phaseWaiter(page),button=(name)=>page.getByRole('button',{name,exact:typeof name==='string'});
 const tap=(name)=>button(name).tap({timeout:22000});
 const list=page.locator('#pick-list');
 const boot=async()=>{
  await phase('title',95000);await tap('PRESS START');await phase('songs');
  assert.equal(await page.locator('#pick-title').textContent(),'ALL');
 };
 const local=async(title,data)=>{
  if(await page.locator('body').getAttribute('data-phase')==='songs'){await tap('Pack一覧');await phase('packs');}
  await tap('Manage Package');await phase('nyaddon');
  await page.locator('#project').setInputFiles({name:title+'.rmpack',mimeType:'application/zip',buffer:data});
  try{await phase('songs',20000);}catch(e){t.diagnostic(await page.locator('#nyaddon').innerText().catch(()=>''));throw e;}
  await tap('Package一覧に戻る');await phase('packs');
 };
 const history=()=>page.evaluate(async()=>{
  const lib=await import('/play/013/replay-library.mjs');
  return Promise.all((await lib.listReplayHistory()).map(async row=>({locator:row.locator,replay:await lib.readReplay(row.id)})));
 });
 const version=async(packTitle,lane)=>{
  const choice=button(new RegExp('^同名録音 HARD 8 '+packTitle+'$'));
  await choice.waitFor();
  const key=await choice.getAttribute('data-map-key');
  const before=await history();
  const oldAudio=await page.evaluate(()=>fixtureAudio.music().length);
  await choice.tap();await phase('playing');
  await page.waitForFunction(n=>fixtureAudio.music().length>n,oldAudio);
  await page.evaluate(()=>chartAt(1000,false));
  const noteKey={1:'d',2:'f',3:'j',4:'k'}[lane];
  await page.keyboard.down(noteKey);
  await page.evaluate(()=>chartAt(1000));
  await page.keyboard.up(noteKey);
  await page.evaluate(()=>chartAt(6000));
  await phase('ended');
  await page.waitForFunction(async n=>(await (await import('/play/013/replay-library.mjs')).listReplayHistory()).length>n,before.length);
  const [result]=await history();
  assert.equal(result.locator.packId,JSON.parse(key)[0]);
  assert.equal(result.locator.difficulty,'HARD');
  assert.equal(result.replay.result.counts[0],1);
  await tapCanvasResultBack(page);await phase('songs');
  assert.equal(await list.locator('button[data-map-key]').evaluateAll((items,k)=>items.find(button=>button.dataset.mapKey===k)===document.activeElement,key),true);
  return {result,key};
 };
 const entry='http://127.0.0.1:'+server.address().port+'/play/013/';
 // Seed only built-in startup recordings in this private fixture profile.
 // Neither the generated user Packs nor their recording hashes are stubbed.
 await page.route(entry+'__all-test-cache',r=>r.fulfill({body:'<!doctype html>',contentType:'text/html'}));
 await page.goto(entry+'__all-test-cache');
 assert.ok((await page.evaluate(async bytes=>{
    const {default:entries}=await import('./original-index.mjs');
    const {cataloguePlan}=await import('./prepared-assets.mjs');
    const {approvedAudio}=await import('./original-audio.mjs');
    const {audioDownloadKey,rememberDownloaded}=await import('./download-cache.mjs');
    const recordings=cataloguePlan(entries,approvedAudio).recordings;
    for(const asset of recordings.keys())await rememberDownloaded(audioDownloadKey(asset),new Uint8Array(bytes).buffer);
    return recordings.size;
   },[...wav]))>10);
 await page.goto(entry);await boot();
 const initialRequests=downloads.length;
 await local('Blue Pack',await pack('Blue Pack',{lane:1,author:'Blue Author'}));
 await local('Violet Pack',await pack('Violet Pack',{lane:3,author:'Violet Author'}));
 await local('Green Pack',await pack('Green Pack',{music:alternate,lane:4,author:'Blue Author'}));
 await tap('ALL');await phase('songs');
 const sameTitle=()=>list.locator('button').evaluateAll(nodes=>nodes.filter(n=>n.getAttribute('aria-label')?.startsWith('同名録音 HARD 8 ')).map(n=>n.getAttribute('aria-label')));
 await page.waitForFunction(()=>[...document.querySelectorAll('#pick-list button')].filter(n=>n.getAttribute('aria-label')?.startsWith('同名録音 HARD 8 ')).length===3);
 assert.deepEqual((await sameTitle()).sort(),[
  '同名録音 HARD 8 Blue Pack','同名録音 HARD 8 Green Pack','同名録音 HARD 8 Violet Pack',
 ]);
 // One row per Map: same-title Maps from different Packs stay separate and
 // launch their own verified recording without external requests.
 const blue=await version('Blue Pack',1),violet=await version('Violet Pack',3),green=await version('Green Pack',4);
 assert.equal(blue.result.locator.audioDigest,violet.result.locator.audioDigest);
 assert.notEqual(blue.result.replay.chartDigest,violet.result.replay.chartDigest);
 assert.notEqual(blue.result.locator.packId,violet.result.locator.packId);
 assert.notEqual(green.result.locator.audioDigest,violet.result.locator.audioDigest,'different recording bytes stay distinct');
 // The Pack's own secondary song/difficulty screen still exposes its audio context.
 await tap('Pack一覧');await phase('packs');
 await tap('Violet Pack');await phase('songs');
 await tap('同名録音');await phase('difficulty');
 assert.equal(await page.locator('#pick-title').textContent(),name);
 await page.locator('#picker-settings').tap();await phase('settings');
 await page.locator('#settings-files').tap();
 assert.equal(await page.locator('#music-context').textContent(),'同名録音');
 await page.locator('#music').setInputFiles({name:'Override.wav',mimeType:'audio/wav',buffer:replacement});
 await page.waitForFunction(()=>document.querySelector('#music-name')?.textContent==='Override.wav');
 await page.locator('#settings-close').tap();await phase('difficulty');
 assert.equal(await page.locator('#pick-title').textContent(),name);
 await page.keyboard.press('Escape');await phase('songs');
 await page.keyboard.press('Escape');await phase('packs');
 await tap('ALL');await phase('songs');
 await page.locator('#picker-filter').tap();
 assert.equal(await page.getByRole('dialog',{name:'Pack別に絞り込む'}).isVisible(),true);
 await page.getByRole('checkbox',{name:'Violet Pack',exact:true}).check();await tap('適用');
 await page.waitForFunction(()=>!document.querySelector('#picker-filter-dialog').open);
 assert.deepEqual(await sameTitle(),['同名録音 HARD 8 Violet Pack']);
 assert.equal(downloads.length,initialRequests,'listing, filtering and selection never request external recordings');
 assert.deepEqual(issues,[]);
 console.log(engine,viewport,'flat Map rows keep same-title Packs separate, judge/replay independently, filter and focus PASS');
});
