import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {wav} from './scratch-audio-fixture.mjs';
import {clickCanvasResultBack} from './canvas-button-fixture.mjs';
import {noteLayoutHash} from '../web/play-records.mjs';
import {waitEditorSaveIdle} from './editor-test-route.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' keeps edited-chart records separate by note layout hash and preserves source records',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:200000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.closeAllConnections());t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:480,height:360},reducedMotion:'reduce'});
  await context.addInitScript(()=>{
   if(!localStorage.getItem('rustlaser-screen-mode'))localStorage.setItem('rustlaser-screen-mode','scratch');
   let time=0,id=0,origin=0;const pending=new Map();
   Object.defineProperty(window,'AudioContext',{value:class{
    get currentTime(){return time;}
    async resume(){}
    async decodeAudioData(){return {duration:40};}
    createGain(){return {gain:{value:0},connect(){}};}
    createBufferSource(){return {connect(){},start(){},stop(){}};}
   }});
   const requestFrame=window.requestAnimationFrame.bind(window),cancelFrame=window.cancelAnimationFrame.bind(window);
   window.requestAnimationFrame=fn=>{
    if(!['playing','ended'].includes(document.body?.dataset?.phase))return requestFrame(fn);
    pending.set(--id,fn);return id;
   };
   window.cancelAnimationFrame=k=>k<0?pending.delete(k):cancelFrame(k);
   window.rebase=()=>{origin=time;};
   window.drawAt=ms=>{time=origin+(4000+ms)/1000;const queue=[...pending.values()];pending.clear();queue.forEach(fn=>fn(time*1000));};
  });
  const page=await context.newPage();
  const address='http://127.0.0.1:'+server.address().port,problems=[];
  page.on('pageerror',e=>{problems.push(e.message);t.diagnostic(e.message);});
  page.on('console',m=>{if(m.type()==='error')t.diagnostic(m.text());});
  await page.route('**/*',r=>{
   const url=r.request().url();
   if(url.startsWith(address+'/'))return r.continue();
   if(/(?:^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$|^https:\/\/ne-api\.nyaitter\.jp\/api\/relay\/scratch\/projects\/\d+\/assets\/[a-z0-9]{32}\.(?:wav|mp3)$)/.test(url))
    return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
   return r.abort();
  });
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:40,timeout:18000});
  const button=name=>page.getByRole('button',{name,exact:true});
  const tap=async name=>{await button(name).click();};
  const sheet=page.locator('[data-editor-panels]');
  const cell=async(x,y,box)=>{await page.mouse.click(box.x+x,box.y+y);};
  const addNoteAndSave=async(box,x,y)=>{
   await page.mouse.click(box.x+x,box.y+y);
   await tap('Mapを保存');await sheet.waitFor({state:'visible'});
   await page.getByRole('button',{name:'上書き保存',exact:true}).click();
   await sheet.waitFor({state:'hidden'});
   await waitEditorSaveIdle(page);
  };
  const storedPacks=()=>page.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('rustlaser-packs');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
   });
   try{return await new Promise((resolve,reject)=>{
    const r=db.transaction('packs').objectStore('packs').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
   });}finally{db.close();}
  });
  const recordKeys=()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('rustlaser-play-record-v1:')));
  const finishPlay=async()=>{
   await page.evaluate(()=>window.rebase());
   await phase('playing');
   await page.evaluate(()=>window.drawAt(6000));
   await phase('ended');
   await page.evaluate(()=>window.drawAt(8000));
  };
  const ensureAll=async()=>{
   if(await page.locator('#pick-title').textContent()!=='ALL'){
    if(await page.evaluate(()=>document.body.dataset.phase)==='songs'){await page.keyboard.press('Escape');await phase('packs');}
    await page.getByRole('button',{name:'ALL',exact:true}).click();await phase('songs');
   }
  };
  await page.goto(address);
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await tap('Manage Package');await phase('nyaddon');
  await page.locator('#project').setInputFiles({name:'record-sep.rlmap',mimeType:'application/json',
   buffer:await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url))});
  await phase('songs');
  // Edit the unpackaged source chart: add one note and save the first local copy.
  await ensureAll();
  await tap('EDIT');
  await page.locator('#pick-list button',{hasText:'Offset Grid'}).first().click();
  await phase('editor');
  const box=await page.locator('#chart-editor').boundingBox();
  await addNoteAndSave(box,315,195); // lane 2, beat 1.5 in the 480x360 scratch stage
  let packs=await storedPacks();
  let edited=packs.find(p=>p.edited);
  assert.ok(edited);assert.equal(edited.songs[0].charts[0].notes.length,5);
  const firstHash=noteLayoutHash(edited.songs[0].charts[0]);
  await tap('エディターから戻る');await phase('songs');
  await ensureAll();
  // Play the edited copy to completion: its record key carries the note layout hash.
  await page.locator('#pick-list button[aria-label*="編集コピー"]').first().click();
  await finishPlay();
  let keys=await recordKeys();
  const editedKey1=keys.find(k=>k.includes('"edited"')&&k.includes(firstHash));
  assert.ok(editedKey1,JSON.stringify(keys));
  assert.ok(!keys.some(k=>!k.includes('"edited"')),'source record must not be written by the edited copy play');
  await clickCanvasResultBack(page);
  await phase('songs');await ensureAll();
  // Play the untouched source chart: it keeps the legacy (non-edited) record key.
  await page.locator('#pick-list button[aria-label*="Offset Grid EASY 1 Unpackaged"]:not([aria-label*="編集コピー"])').first().click();
  await finishPlay();
  keys=await recordKeys();
  const sourceKey=keys.find(k=>!k.includes('"edited"')&&k.includes('"Offset Grid"'));
  assert.ok(sourceKey,JSON.stringify(keys));
  assert.ok(keys.includes(editedKey1));
  await clickCanvasResultBack(page);
  await phase('songs');await ensureAll();
  // Change the edited layout again (add another note), save and play: a new layout key appears.
  await tap('EDIT');
  await page.locator('#pick-list button[aria-label*="編集コピー"]').first().click();
  await phase('editor');
  const box2=await page.locator('#chart-editor').boundingBox();
  await addNoteAndSave(box2,365,262); // lane 3, beat ~0.75
  packs=await storedPacks();edited=packs.find(p=>p.edited);
  const secondHash=noteLayoutHash(edited.songs[0].charts[0]);
  assert.notEqual(secondHash,firstHash);
  await tap('エディターから戻る');await phase('songs');
  await ensureAll();
  await page.locator('#pick-list button[aria-label*="編集コピー"]').first().click();
  await finishPlay();
  keys=await recordKeys();
  assert.ok(keys.some(k=>k.includes('"edited"')&&k.includes(secondHash)),JSON.stringify(keys));
  assert.ok(keys.includes(editedKey1));assert.ok(keys.includes(sourceKey));
  assert.equal(keys.filter(k=>k.includes('"edited"')).length,2);
  assert.deepEqual(problems,[]);
});
