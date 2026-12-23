import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject,parseRows} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {clickCanvasResultBack} from './canvas-button-fixture.mjs';
import {initWithFixtureAudio,routeScratchFixtureAudio,phaseWaiter,wav} from './scratch-audio-fixture.mjs';
import {packageZipFixture} from './package-format-fixture.mjs';
import {createHash} from 'node:crypto';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const original=parseProject({targets:[{isStage:true},{name:'main',lists:{chart:['songsdata',
 ['#Original/120/0','*EASY/2','1/1/0/1/null']]},sounds:[{name:'Original',md5ext:'d299e29ce831c8417aa4256b1be64657.wav'}]}]});
const rows=['#Migrating Song/120/0','*NORMAL/3','1/1/0/1/null','2/2/0/1/null'];
const legacy=packageZipFixture([{name:'chart.txt',body:Buffer.from(rows.join('\r\n'))},
 {name:'Migrating Song.wav',body:wav}]);
const asset='1'.repeat(32)+'.wav';
const native=await writeNativeMap({title:'Moving Map',charts:parseRows(rows),embeddedAudio:{0:asset},files:new Map([[asset,wav]])});
const rmpack=packageZipFixture([{name:'package.json',body:Buffer.from(JSON.stringify({
 kind:'rustlaser-package',version:1,title:'Moving Pack',maps:['one.rlmap'],
}))},{name:'one.rlmap',body:Buffer.from(await native.arrayBuffer())}]);
const override=Buffer.from(wav);override[override.length-1]=97;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const matches=override.toString('base64');
for(const engine of ['Chromium','WPE WebKit'])test(engine+' transfers a Package, physically restores its assigned audio and judges the exact earlier replay',{
 skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:270000,
},async t=>{
 const archive=engine==='WPE WebKit'?rmpack:legacy;
 const {createNe013Handler,GAME_FAMILY_MOUNT}=await import('../dist/server/index.js');
 const routes=[];
 const serve=async root=>{
  const app=createNe013Handler({mountPath:root});
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1'),local=new URL(url);
   if(!url.pathname.startsWith(root)){res.writeHead(404);res.end();return;}
   local.pathname=url.pathname.slice(root.length-1);
   const fixture=fixtureOriginal(original,local);
   if(fixture){res.setHeader('content-type',fixture[1]);res.end(fixture[0]);return;}
   routes.push(req.method);
   const response=await app.fetch(new Request(url,{method:req.method}));
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
  return 'http://127.0.0.1:'+server.address().port+root;
 };
 const [old,future]=await Promise.all([serve('/'),serve(GAME_FAMILY_MOUNT)]);
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:480,height:760},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await routeScratchFixtureAudio(page);
 await initWithFixtureAudio(page,()=>{
  const before=AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData=async function(bytes){
   const buffer=await before.call(this,bytes);buffer.marker=new Uint8Array(bytes).at(-1);return buffer;
  };
  window.setPlayMs=(t,draw)=>{
   const source=fixtureAudio.music().at(-1);fixtureAudio.time=source.when-source.offset+t/1000;
   if(draw)fixturePlayClock.paint();
  };
 },null,{playClock:true});
 const wait=phaseWaiter(page),click=(name)=>page.getByRole('button',{name,exact:true}).click();
 const port=(id)=>page.locator('#migration-profile-'+id),context=()=>{
  return page.evaluate(()=>new URL('./pack-library.mjs',location.href).href);
 };
 const init=async(url)=>{await page.goto(url);await wait('title',60000);await click('PRESS START');await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');};
 const settings=async(tab='system')=>{await page.locator('#picker-settings').click();await wait('settings');await page.locator('#settings-'+tab).click();};
 const download=async(control)=>{
  await control.click();await port('download').waitFor({state:'visible'});
  const done=page.waitForEvent('download');await port('download').click();
  return readFile(await (await done).path());
 };
 const upload=(name,buffer)=>port('file').setInputFiles({name,buffer,mimeType:'application/octet-stream'});
 const apply=async()=>{await port('apply').click();await port('reload').waitFor({state:'visible'});};
 const arrive=async expected=>page.waitForFunction(message=>document.querySelector('#migration-profile-summary').textContent.includes(message),expected,{polling:25});
 await init(old);
 await click('Manage Package');await wait('nyaddon');
 await page.locator('#project').setInputFiles({name:'Moving Pack.'+(engine==='WPE WebKit'?'rmpack':'zip'),buffer:archive,mimeType:'application/zip'});
 await wait('songs');await click('Migrating Song');await wait('difficulty');await settings('files');
 await page.locator('#music').setInputFiles({name:'new-override.wav',buffer:override,mimeType:'audio/wav'});
 const pack=await page.evaluate(async base=>(await (await import(base)).readPacks())[0],await context());
 const key=JSON.stringify([pack.id,0,'Migrating Song',120,0]);
 await page.waitForFunction(async({base,key})=>Boolean(await (await import(base)).readSongAudio(key)),
  {base:await context(),key},{polling:25});
 await page.locator('#settings-close').click();await wait('difficulty');await click('NORMAL 3');await wait('playing');
 assert.equal(await page.evaluate(()=>fixtureAudio.music().at(-1).buffer.marker),97);
 async function note(t,key){
  await page.evaluate(t=>window.setPlayMs(t,false),t);await page.keyboard.down(key);
  await page.evaluate(t=>window.setPlayMs(t,true),t);await page.keyboard.up(key);
 }
 await note(500,'d');await note(1000,'f');await page.evaluate(()=>window.setPlayMs(1600,true));await wait('ended');
 assert.equal(await page.locator('#result-just').textContent(),'2');
 await page.waitForFunction(async()=>Boolean((await (await import('./replay-library.mjs')).listReplayHistory()).length),null,{polling:25});
 await page.locator('#migration-package-export').click();
 const backup=await download(page.locator('#migration-package-choices button').filter({hasText:'Moving Pack'}));
 const profile=await download(port('export'));
 await clickCanvasResultBack(page);await wait('difficulty');await settings();
 assert.equal(JSON.parse(profile).packageProofs[0][0],pack.id);
 assert.equal(JSON.parse(profile).replays[0].item.locator.audioDigest,digest(override));
 await init(future);await settings();
 await upload('Ne013-local-profile.json',profile);await port('apply').waitFor({state:'visible'});
 assert.match(await port('details').textContent(),/未移行 2/);await port('cancel').click();
 const broken=Buffer.from(backup);broken[broken.length-1]^=1;
 await upload('Ne013-package.ne013package',broken);await arrive('目次と一致しません');
 assert.equal(await port('apply').isVisible(),false);
 await upload('Ne013-package.ne013package',backup);await port('apply').waitFor({state:'visible'});
 assert.match(await port('summary').textContent(),/Map 1件 \/ 割当音源 1件/);
 assert.equal(await page.evaluate(async base=>(await (await import(base)).readPacks()).length,await context()),0);
 await apply();
 const proof=await page.evaluate(async({base,id})=>{
  const s=await (await import(base)).readPackageTransferSnapshot(id);
  const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
  return {archive:await sha(s.archive),audio:await sha(s.assigned[0].bytes),name:s.assigned[0].name,id:s.pack.id};
 },{base:await context(),id:pack.id});
 assert.deepEqual(proof,{archive:digest(archive),audio:digest(override),name:'new-override.wav',id:pack.id});
 await upload('Ne013-package.ne013package',backup);await arrive('同じ版のPackage');assert.equal(await port('apply').isVisible(),false);
 await upload('Ne013-local-profile.json',profile);await port('apply').waitFor({state:'visible'});
 assert.match(await port('summary').textContent(),/スコア 1 .*リプレイ 1/);
 await apply();
 // Reload so the real Package picker also hydrates the restored indexed row.
 await init(future);await click('Moving Pack');await wait('songs');await click('Migrating Song');await wait('difficulty');await settings();
 await click('リプレイ履歴');const mark=await page.evaluate(()=>fixtureAudio.music().length);
 await page.getByRole('button',{name:/リプレイ Migrating Song \/ NORMAL/}).click();await wait('replay');
 await page.waitForFunction(n=>fixtureAudio.music().length>n,mark,{polling:25});
 assert.equal(await page.evaluate(()=>fixtureAudio.music().at(-1).buffer.marker),97);
 await page.evaluate(()=>{fixtureAudio.time+=10;});await wait('settings');
 assert.equal(await page.locator('#settings-status').textContent(),'');
 await page.evaluate(async({base,key,wave})=>{
  const raw=Uint8Array.from(atob(wave),x=>x.charCodeAt(0));raw[raw.length-1]=95;
  await (await import(base)).saveSongAudio(key,new File([raw],'different.wav',{type:'audio/wav'}));
 },{base:await context(),key,wave:matches});
 await upload('Ne013-package.ne013package',backup);await arrive('別のPackage');assert.equal(await port('apply').isVisible(),false);
 const same=await page.evaluate(async({base,key})=>(await (await import(base)).readSongAudio(key)).name,{base:await context(),key});
 assert.equal(same,'different.wav','a conflicting destination override must not be replaced');
 await upload('Ne013-local-profile.json',profile);await port('apply').waitFor({state:'visible'});
 assert.match(await port('details').textContent(),/未移行 2/);await port('cancel').click();
 assert.ok(routes.every(method=>method==='GET'||method==='HEAD'));
 assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({engine,sourceFormat:engine==='WPE WebKit'?'rmpack':'legacy_zip',physicalDB:true,assignedAudio:true,historyReplayed:true,confirmedConflict:true,noPOST:true}));
});
