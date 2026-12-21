import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const cors={'access-control-allow-origin':'*'};
for(const engine of ['Chromium','WPE WebKit'])test(engine+' clears only the game cache then restarts and restores user data',{
 skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:180000,
},async t=>{
 const {default:game}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const r=await game.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>{server.closeAllConnections();server.close();});
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):
  await webkit.launch({executablePath:webkitPath});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:engine==='Chromium'?{width:390,height:780}:{width:844,height:390},hasTouch:true,reducedMotion:'reduce'});
 const address='http://127.0.0.1:'+server.address().port;
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let hold=false,requested=0,release;
 const gate=new Promise(r=>{release=r;});t.after(()=>release());
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin===address)return route.continue();
  if(u.hostname!=='assets.scratch.mit.edu')return route.abort();
  requested++;
  if(hold)await gate;
  return route.fulfill({body:wav,contentType:'audio/wav',headers:cors}).catch(()=>{});
 });
 const ready=()=>page.locator('#boot-loader').waitFor({state:'hidden',timeout:85000});
 const button=name=>page.getByRole('button',{name,exact:true});
 await page.goto(address);await ready();
 await page.evaluate(async()=>{
  const {rememberDownloaded}=await import('/download-cache.mjs');
  const {savePack,saveSongAudio}=await import('/pack-library.mjs');
  const audio=new Blob(['imported audio'],{type:'audio/wav'});
  await savePack({id:'local:kept',title:'Keep me',songs:[{title:'Imported song',charts:[]}]},new Blob(['imported chart']),{
   recordings:new Map([['custom.wav',audio]]),glyphs:new Map([['00000000000000000000000000000000.png',new Uint8Array([1,2,3]).buffer]]),
  });
  await saveSongAudio('fixture',new File(['assigned recording'],'fixture.wav',{type:'audio/wav'}));
  await rememberDownloaded('test:transient',new Uint8Array([1,2,3]).buffer);
  localStorage.setItem('rustlaser-offset','85');
  localStorage.setItem('rustlaser-play-record-v1:fixture','[1000,"AJ",2,100]');
  await new Promise((resolve,reject)=>{
   const request=indexedDB.open('unrelated-site-fixture',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('items');
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{
    const db=request.result,tx=db.transaction('items','readwrite');
    tx.oncomplete=()=>{db.close();resolve();};
    tx.onabort=()=>{db.close();reject(tx.error);};
    tx.objectStore('items').put('kept','unrelated');
   };
  });
 });
 const snapshot=()=>page.evaluate(async()=>{
  const open=name=>new Promise((resolve,reject)=>{
   const request=indexedDB.open(name);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  const read=async(name,stores,key)=>{
   const db=await open(name);
   try{
    const tx=db.transaction(stores);
    return await Promise.all(stores.map(store=>new Promise((resolve,reject)=>{
     const r=key===undefined?tx.objectStore(store).count():tx.objectStore(store).get(key);
     r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    })));
   }finally{db.close();}
  };
  const {readPackGlyphs,readPackArchive,readPackRecording,readSongAudio}=await import('/pack-library.mjs');
  return {
   cache:await read('rustlaser-downloads',['payloads','sizes']),
   imported:(await read('rustlaser-packs',['packs'],'local:kept'))[0]?.title,
   archive:await (await readPackArchive('local:kept')).text(),
   audio:await (await readPackRecording('local:kept','custom.wav')).text(),
   assigned:await (await readSongAudio('fixture')).file.text(),
   glyphs:[...(await readPackGlyphs('local:kept')).keys()],
   offset:localStorage.getItem('rustlaser-offset'),
   score:localStorage.getItem('rustlaser-play-record-v1:fixture'),
   unrelated:(await read('unrelated-site-fixture',['items'],'unrelated'))[0],
  };
 });
 const before=await snapshot();
 assert.ok(before.cache[0]>=2&&before.cache[1]===before.cache[0]);
 assert.deepEqual({...before,cache:[]},{
  cache:[],imported:'Keep me',archive:'imported chart',audio:'imported audio',assigned:'assigned recording',
  glyphs:['00000000000000000000000000000000.png'],offset:'85',score:'[1000,"AJ",2,100]',unrelated:'kept',
 });
 await button('PRESS START').tap();await page.locator('#picker-settings').tap();await button('システム').tap();
 const clear=button('Clear Cache'),confirm=button('削除して再起動');
 await clear.tap();await button('キャンセル').tap();
 assert.ok(await clear.isVisible());assert.deepEqual(await snapshot(),before);
 await clear.tap();
 // Verify rollback if the size table cannot be cleared after the first table.
 await page.evaluate(()=>{
  const original=IDBObjectStore.prototype.clear;
  window.restoreClear=()=>{IDBObjectStore.prototype.clear=original;};
  IDBObjectStore.prototype.clear=function(){
   if(this.name==='sizes')throw Error('fixture failure');
   return original.apply(this,arguments);
  };
 });
 await confirm.tap();
 await page.getByText('削除できませんでした。もう一度お試しください。',{exact:true}).waitFor();
 assert.deepEqual(await snapshot(),before);
 await page.evaluate(()=>window.restoreClear());
 const count=requested;
 hold=true;
 const restarted=page.waitForEvent('framenavigated',{predicate:f=>f===page.mainFrame()});
 await confirm.tap();await restarted;
 await page.waitForFunction(()=>document.body?.dataset.phase==='title'&&!document.querySelector('#boot-loader').hidden);
 assert.deepEqual(await snapshot(),{...before,cache:[0,0]});
 release();
 await ready();assert.ok(requested>count,'boot downloaded the cleared game data again');
 const after=await snapshot();assert.ok(after.cache[0]>0&&after.cache[0]<before.cache[0]);assert.deepEqual({...after,cache:before.cache},before);
 // A prior hash that finishes after a reset cannot write stale bytes back.
 await page.evaluate(async()=>{
  const {rememberDownloaded,clearGameDownloadCache}=await import('/download-cache.mjs');
  const digest=crypto.subtle.digest;
  let resume,started;
  const inFlight=new Promise(resolve=>{started=resolve;});
  crypto.subtle.digest=function(...args){
   const bytes=new Uint8Array(args[1]);
   if(bytes.length!==3||bytes[0]!==17)return digest.apply(this,args);
   return new Promise((resolve,reject)=>{
    resume=()=>digest.apply(this,args).then(resolve,reject);
    started();
   });
  };
  try{
   const stale=rememberDownloaded('test:old-generation',new Uint8Array([17,18,19]).buffer);
   await inFlight;await clearGameDownloadCache();resume();await stale;
  }finally{crypto.subtle.digest=digest;}
 });
 assert.deepEqual((await snapshot()).cache,[0,0]);
 assert.deepEqual(errors,[]);
});
