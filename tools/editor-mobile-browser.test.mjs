import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {wav} from './scratch-audio-fixture.mjs';
import {tapEditorTool,editorCanvas,editorMode,editorTargetPoint,editorHitState,waitEditorSaveIdle} from './editor-test-route.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' reflows Native Edit and preserves touch and keyboard edits across orientation',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:100000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.closeAllConnections());
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:760},hasTouch:true,reducedMotion:'reduce'});
  const address='http://127.0.0.1:'+server.address().port;
  await page.route('**/*',r=>{
   const url=r.request().url();
   if(url.startsWith(address+'/'))return r.continue();
   if(/(?:^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$|^https:\/\/ne-api\.nyaitter\.jp\/api\/relay\/scratch\/projects\/\d+\/assets\/[a-z0-9]{32}\.(?:wav|mp3)$)/.test(url))
    return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
   return r.abort();
  });
  const problems=[];page.on('pageerror',e=>{problems.push(e.message);t.diagnostic(e.message);});
  await page.addInitScript(()=>localStorage.setItem('rustlaser-screen-mode','native'));
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:80,timeout:16000});
  const button=name=>page.getByRole('button',{name,exact:true});
  const tap=name=>button(name).tap();
  // Editor tools are Canvas-drawn on the one hit layer; drive them by dock rect.
  const etap=id=>tapEditorTool(page,id);
  const viewportTools=async()=>{
   const field=editorCanvas(page);
   const bounds=await field.boundingBox(),editor=await page.locator('#chart-editor').boundingBox();
   const backPoint=await editorTargetPoint(page,'back'),nextPoint=await editorTargetPoint(page,'later');
   const back={x:backPoint.x-22,y:backPoint.y-22,width:44,height:44},next={x:nextPoint.x-22,y:nextPoint.y-22,width:44,height:44};
   assert.ok(bounds.width>editor.width*.54);
   assert.ok(next.x>=bounds.x+bounds.width-1);
   assert.ok(back.width>=44&&next.height>=44);
   assert.equal(await editorToolAtPoint(bounds.x+bounds.width*.2,bounds.y+bounds.height*.55),'grid');
   return {bounds,editor,back,next,field};
  };
  const editorToolAtPoint=async(x,y)=>{
   const {editorToolAt}=await import('./editor-test-route.mjs');
   return editorToolAt(page,x,y);
  };
  const pressLane=(bounds,lane,beatFromBase,scale)=>page.touchscreen.tap(
   bounds.x+bounds.width*(lane-.5)/4,bounds.y+bounds.height-(30+beatFromBase*90)*scale);
  await page.goto(address);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:45000});
  await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await tap('Manage Package');await phase('nyaddon');
  await page.locator('#project').setInputFiles(fileURLToPath(new URL('fixtures/rustlaser-example.rlmap',import.meta.url)));
  await phase('songs');
  await tap('EDIT');await tap('Offset Grid EASY 1 Unpackaged');await phase('editor');
  const portrait=await viewportTools();
  assert.ok(portrait.bounds.y>portrait.back.y+portrait.back.height);
  assert.equal(portrait.bounds.x,34);
  await pressLane(portrait.bounds,2,1.25,portrait.back.width/44);
  await etap('move');
  await pressLane(portrait.bounds,2,1.25,portrait.back.width/44);
  await page.setViewportSize({width:760,height:390});
  await page.waitForFunction(()=>document.querySelector('#chart-editor > canvas').getBoundingClientRect().top<100);
  const landscape=await viewportTools();
  assert.ok(landscape.bounds.y>landscape.editor.y);
  assert.ok(landscape.bounds.y<landscape.editor.y+landscape.editor.height*.25);
  assert.ok(landscape.bounds.x>landscape.back.x+landscape.back.width+100);
  await pressLane(landscape.bounds,3,1.75,landscape.back.width/44);
  await etap('note');
  await etap('later'); // use the real rail to reset the keyboard cursor at beat 1
  await landscape.field.focus();
  await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
  assert.match(await landscape.field.getAttribute('aria-label'),/4レーン · 1\.75拍/);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog',{name:'未保存の変更'}).waitFor();
  await page.keyboard.press('Tab');assert.equal(await button('保存せずに戻る').evaluate(b=>b===document.activeElement),true);
  await page.keyboard.press('Escape');
  // Focus returns to the canvas hit layer, with the back tool focused.
  assert.equal(await editorCanvas(page).evaluate(c=>document.activeElement===c),true);
  assert.match(await editorCanvas(page).getAttribute('aria-label'),/エディターから戻る/);
  await etap('save');await tap('上書き保存');
  await waitEditorSaveIdle(page);
  const notes=await page.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('rustlaser-packs');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
   });
   try{return await new Promise((resolve,reject)=>{
    const r=db.transaction('packs').objectStore('packs').getAll();
    r.onsuccess=()=>resolve(r.result.find(p=>p.edited)?.songs[0].charts[0].notes);r.onerror=()=>reject(r.error);
   });}finally{db.close();}
  });
  assert.ok(notes.some(n=>n.lane===3&&n.beat===1.75));
  assert.ok(notes.some(n=>n.lane===4&&n.beat===1.75));
  assert.ok(!notes.some(n=>n.lane===2&&n.beat===1.25));
  assert.deepEqual(problems,[]);
 });
