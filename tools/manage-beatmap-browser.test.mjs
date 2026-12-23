import {wav} from './scratch-audio-fixture.mjs';
import {tapNya,waitNya,nyaItem} from './canvas-title-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const deps=process.env.RELASER_BROWSER_DEPS;
test('Chromium manages installed Packages and only removes their own records and sources',
 {skip:!deps,timeout:180_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const origin='http://127.0.0.1';
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,origin);
   if(url.pathname==='/seed'){res.writeHead(200,{'content-type':'text/html'});res.end('<title>Isolated Package storage fixture</title>');return;}
   const response=await packed.fetch(new Request(url));res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:370},hasTouch:true,reducedMotion:'reduce'});
  const address=origin+':'+server.address().port;
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.route('https://assets.scratch.mit.edu/**',r=>r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.goto(address+'/seed');
  await page.evaluate(async()=>{
   const stores=['packs','song-audio','pack-archives','pack-recordings'];
   const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('rustlaser-packs',3);
    // Include the future optional same-key sidecar at this fixture revision.
    r.onupgradeneeded=()=>{for(const name of stores)r.result.createObjectStore(name,{keyPath:'id'});};
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
   });
   try{await new Promise((resolve,reject)=>{
    const tx=db.transaction(stores,'readwrite');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    const bytes=new Uint8Array([1,3,5]).buffer;
    const asset='a'.repeat(32)+'.wav';
    for(const [id,title] of [['original','Built-in sentinel'],['local:a','Fixture A'],['local:ab','Fixture B'],['studio:200','Fixture Studio']]){
     tx.objectStore('packs').put({id,title,songs:[{title:'Shared title',charts:[]}],remoteAudio:{0:asset}});
     tx.objectStore('pack-archives').put({id,bytes});
     tx.objectStore('pack-recordings').put({id,recordings:[[asset,bytes]]});
     tx.objectStore('song-audio').put({id:JSON.stringify([id,0,'Shared title',120,0]),bytes,name:'shared.wav',type:'audio/wav'});
    }
    for(let i=0;i<5;i++)tx.objectStore('packs').put({id:'local:extra'+i,title:'Scroll '+i,songs:[{title:'Scroll',charts:[]}]});
    tx.objectStore('pack-archives').put({id:'local:orphan',bytes});
    tx.objectStore('pack-recordings').put({id:'studio:orphan',recordings:[[asset,bytes]]});
    tx.objectStore('song-audio').put({id:'unrelated-key',bytes,name:'not-owned.wav'});
   });}finally{db.close();}
   const independent=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('rustlaser-downloads',1);
    r.onupgradeneeded=()=>{for(const name of ['payloads','sizes'])r.result.createObjectStore(name,{keyPath:'key'});};
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
   });
   try{await new Promise((resolve,reject)=>{
    const tx=independent.transaction('payloads','readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    tx.objectStore('payloads').put({key:'baseline-fixture',sentinel:true});
   });}finally{independent.close();}
  });
  const storage=()=>page.evaluate(async()=>{
   async function inspect(name,stores){
    const db=await new Promise((resolve,reject)=>{
     const r=indexedDB.open(name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    try{return await new Promise((resolve,reject)=>{
     const tx=db.transaction(stores,'readonly'),out={};tx.oncomplete=()=>resolve(out);tx.onabort=()=>reject(tx.error);
     for(const name of stores){const r=tx.objectStore(name).getAllKeys();r.onsuccess=()=>out[name]=r.result;}
    });}finally{db.close();}
   }
   return {...await inspect('rustlaser-packs',['packs','song-audio','pack-archives','pack-recordings']),
    ...await inspect('rustlaser-downloads',['payloads'])};
  });
  await page.addInitScript(()=>{
   window.manageFx=[];window.manageMotion=[];
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){
    if(this.buffer)manageFx.push(this.buffer.duration);
    return start.apply(this,args);
   };
   new MutationObserver(records=>{
    for(const {target} of records)if(target.matches?.('.nya-lane'))manageMotion.push(Number.parseFloat(target.style.translate)||0);
   }).observe(document,{subtree:true,attributes:true,attributeFilter:['style']});
  });
  await page.goto(address);
  const button=name=>page.getByRole('button',{name,exact:true});
  // Nyaddon headings are Canvas now: the page title is the sr-only h2,
  // the section headings are painted labels in the scene dataset.
  const heading=name=>({waitFor:()=>page.waitForFunction(name=>{
   if(document.querySelector('#nyaddon-title')?.textContent===name)return true;
   const scene=JSON.parse(document.querySelector('#nyaddon canvas')?.dataset.nyaScene||'{}');
   return (scene.labels||[]).some(l=>l.text===name);
  },name,{polling:25})});
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:30});
  try{await page.locator('#boot-loader').waitFor({state:'hidden',timeout:95000});}
  catch(error){t.diagnostic(JSON.stringify(await page.evaluate(()=>({label:document.querySelector('#boot-message')?.textContent,progress:document.querySelector('#boot-progress')?.value,error:document.querySelector('#boot-retry')?.hidden}))));throw error;}
  await button('PRESS START').tap();await phase('songs');await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await phase('packs');
  await page.getByRole('group',{name:'Package一覧',exact:true}).waitFor();
  assert.equal(await page.locator('#pick-back').isHidden(),true);
  await button('Re:LASER').tap();await phase('songs');
  await page.getByRole('group',{name:'曲一覧',exact:true}).waitFor();
  await button('ライアーダンサー').tap();await phase('difficulty');
  await page.getByRole('group',{name:'Map一覧',exact:true}).waitFor();
  await button('戻る').tap();await phase('songs');
  const header=await button('Package一覧に戻る').boundingBox();
  await page.touchscreen.tap(header.x+header.width*.8,header.y+header.height*.52);await phase('packs');
  assert.equal(await page.locator('#pick-back').isHidden(),true);
  const sharedCache=(await storage()).payloads;
  assert.ok(sharedCache.includes('baseline-fixture'));
  const nonReduced=async()=>{
   await page.emulateMedia({reducedMotion:'no-preference'});
   await button('Manage Package').tap();await phase('nyaddon');
   await page.waitForFunction(()=>manageMotion.length&&manageMotion.at(-1)===0);
   const samples=await page.evaluate(()=>new Promise(resolve=>{
    const start=performance.now(),samples=[];
    const frame=()=>{samples.push(...manageMotion.splice(0));
     if(performance.now()-start<370)requestAnimationFrame(frame);else resolve(samples);
    };
    requestAnimationFrame(frame);
   }));
   assert.ok(samples.length&&samples.every(x=>x===0),'Manage Package does not add a slide');
   await page.emulateMedia({reducedMotion:'reduce'});
  };
  await nonReduced();
  assert.equal(await page.locator('#pick-list button').first().getAttribute('aria-label'),'ALL');
  for(const name of ['Manage Package','追加する','削除する'])await heading(name).waitFor();
  // The store row is '譜面を探す' now; '公式スタジオ' was its old name.
  for(const id of ['file','store','id'])await waitNya(page,id);
  assert.equal((await nyaItem(page,'reset')).detail,'すべてのPackageを削除し初期状態に戻します');
  assert.equal((await nyaItem(page,'select-delete')).detail,'選択したPackageを削除します');

  const fx=()=>page.evaluate(()=>manageFx.filter(v=>v>.210&&v<.212).length);
  const beforeClick=await fx();
  await tapNya(page,'select-delete');await heading('選択して削除').waitFor();
  await page.waitForFunction(before=>manageFx.filter(v=>v>.210&&v<.212).length===before+1,beforeClick);
  assert.equal(await fx(),beforeClick+1);
  await page.mouse.move(3,180);await page.mouse.wheel(0,200);
  await page.waitForFunction(()=>document.querySelector('.nya-scroll').scrollTop>0);
  await page.mouse.click(3,145);
  assert.equal(await fx(),beforeClick+1,'wheel and blank click do not play button_push');

  await tapNya(page,'installed-local:a');
  assert.equal((await nyaItem(page,'installed-local:a')).selected,true);
  await tapNya(page,'review-delete');await heading('削除の確認').waitFor();
  await tapNya(page,'cancel-delete');await heading('選択して削除').waitFor();
  assert.ok((await storage()).packs.includes('local:a'),'cancel keeps the pack and files');
  await tapNya(page,'review-delete');await tapNya(page,'apply-delete');await heading('Manage Package').waitFor();
  const selective=await storage();
  assert.deepEqual(selective.packs,['local:ab',...Array.from({length:5},(_,i)=>'local:extra'+i),'original','studio:200']);
  assert.deepEqual(selective['pack-archives'],['local:ab','local:orphan','original','studio:200']);
  assert.deepEqual(selective['pack-recordings'],['local:ab','original','studio:200','studio:orphan']);
  const track=id=>JSON.stringify([id,0,'Shared title',120,0]);
  assert.ok(!selective['song-audio'].includes(track('local:a')));
  for(const id of ['local:ab','original','studio:200'])assert.ok(selective['song-audio'].includes(track(id)));
  assert.deepEqual(selective.payloads,sharedCache);

  await page.evaluate(async()=>{const m=await import('/audio-preferences.mjs');m.audioPreferences.set('sfx',0);});
  const beforeMute=await fx();
  await tapNya(page,'reset');await heading('削除の確認').waitFor();
  await tapNya(page,'apply-delete');await heading('Manage Package').waitFor();
  assert.equal(await fx(),beforeMute,'mute applies to the management actions');
  const reset=await storage();
  for(const name of ['packs','pack-archives','pack-recordings'])assert.deepEqual(reset[name],['original']);
  assert.deepEqual(reset['song-audio'],[track('original'),'unrelated-key']);
  assert.deepEqual(reset.payloads,sharedCache);
  assert.equal((await nyaItem(page,'select-delete')).disabled,true);
  await page.keyboard.press('Escape');await phase('packs');
  assert.equal(await button('Re:LASER').count(),1);
  assert.equal(await button('Fixture B').count(),0);
  await page.reload();await button('PRESS START').tap();await phase('songs');await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await phase('packs');
  assert.equal(await button('Re:LASER').count(),1);
  assert.equal(await button('Fixture Studio').count(),0);
  assert.deepEqual(errors,[]);
 });
