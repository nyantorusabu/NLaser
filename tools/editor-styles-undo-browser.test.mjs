import {enterEditorFromAll} from './editor-test-route.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {readRustLaserMap} from '../web/charts.mjs';
import {snapGraphLane} from '../web/editor-stage.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const fixture=Buffer.from(JSON.stringify({kind:'rustlaser-map',version:1,title:'Link Fixture',project:{targets:[
 {isStage:true,lists:{charts:['譜面データ/charts',['#Link Fixture/120/0','*EASY/1',
  '1/1/0/1/3','2/2/0/1/null','3/1/0/1/null','4/3/0/1/null']]}},
]}}));

for(const engine of ['Chromium','WPE WebKit'])test(engine+' edits with Edit Styles, undo/redo, selection copy/paste, links and persists across reload',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:180000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const chrome=engine==='Chromium'&&!process.env.RELASER_CHROMIUM_PATH?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
  const browser=engine==='Chromium'?await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH||await chrome.executablePath(),args:chrome?.args??['--no-sandbox','--disable-dev-shm-usage']}):await webkit.launch({executablePath:wpe});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,reducedMotion:'reduce',acceptDownloads:true});
  if(engine==='Chromium')await page.context().grantPermissions(['clipboard-read','clipboard-write']).catch(()=>{});
  const address='http://127.0.0.1:'+server.address().port,problems=[];
  page.on('pageerror',e=>{problems.push(e.message);t.diagnostic(e.message);});
  page.on('console',m=>{if(m.type()==='error')t.diagnostic(m.text());});
  await routeScratchFixtureAudio(page);
  await page.addInitScript(()=>{
   if(!localStorage.getItem('rustlaser-screen-mode'))localStorage.setItem('rustlaser-screen-mode','scratch');
  });
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:60,timeout:22000});
  const button=name=>page.getByRole('button',{name,exact:true});
  const tap=name=>button(name).tap({timeout:20000});
  const styleSelect=page.locator('select[data-tool=editStyle]');
  const grid=page.locator('[data-tool=grid]');
  let box=null;
  const cell=(x,y)=>({x:box.x+x/480*box.width,y:box.y+y/360*box.height});
  const clickCell=async(x,y)=>{const p=cell(x,y);await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.up();};
  // NODENOTE now has its own structure (ink header, grid rows, bands, info bar,
  // 7 slots and craft); take its real 480×360 geometry from the app layout.
  const {editorViewport}=await import('../web/editor-stage.mjs');
  const nd=editorViewport(480,360,'scratch','nodenote');
  const graphDistance=()=>nd.grid.distance;
  const laneX=lane=>nd.grid.x+(lane-.5)*nd.grid.pitch;
  const beatY=beat=>nd.grid.y-beat*nd.grid.distance;
  const editedEditor=()=>page.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('rustlaser-packs');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
   });
   try{return await new Promise((resolve,reject)=>{
    const r=db.transaction('packs').objectStore('packs').getAll();
    r.onsuccess=()=>{const pack=r.result.find(p=>p.edited);const chart=pack?.songs[0].charts[0];
     resolve(chart?{notes:chart.notes,edges:chart.edges}:null);};
    r.onerror=()=>reject(r.error);
   });}finally{db.close();}
  });
  const exportNative=async()=>{
   await page.locator('[data-editor-export] summary').tap();
   const [download]=await Promise.all([page.waitForEvent('download',{timeout:60000}),tap('Ne:Laser (.rlmap)')]);
   const file=new File([await readFile(await download.path())],download.suggestedFilename());
   assert.match(file.name,/\.rlmap$/);
   return (await readRustLaserMap(file)).charts[0];
  };
  await page.goto(address);
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await tap('Manage Package');await phase('nyaddon');
  await page.locator('#project').setInputFiles({name:'link-fixture.rlmap',mimeType:'application/json',buffer:fixture});
  await phase('songs');
  await tap('EDIT');await enterEditorFromAll(page,{title:'Link Fixture',level:1});await phase('editor');
  box=await page.locator('#chart-editor').boundingBox();
  assert.equal(await styleSelect.inputValue(),'ne013');

  // Three Edit Styles switch in place and persist their choice.
  await styleSelect.selectOption('nodenote');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-edit-style')),'nodenote');
  assert.equal(await page.locator('[data-tool=xGrid]').evaluate(el=>el.hidden),false);
  assert.equal(await page.locator('[data-tool=link]').evaluate(el=>el.hidden),false);
  await styleSelect.selectOption('re013');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-edit-style')),'re013');
  assert.equal(await page.locator('[data-tool=xGrid]').evaluate(el=>el.hidden),true);
  assert.equal(await button('ノーツ・ガイドをつなぐ').isVisible(),true);
  await styleSelect.selectOption('nodenote');
  assert.equal(await page.locator('[data-tool=xGrid]').evaluate(el=>el.hidden),false);

  // Per-axis grid division: X grid 8 places a node at the fractional lane closest to lane 2.
  await page.locator('[data-tool=xGrid]').evaluate(el=>{el.value='8';el.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await page.locator('[data-tool=xGrid]').getAttribute('aria-valuetext'),'X 8分割');
  await clickCell(laneX(2),beatY(.5));
  await page.waitForFunction(()=>!document.querySelector('[data-tool=undo]').disabled);
  assert.equal(await button('元に戻す').isDisabled(),false);
  await tap('元に戻す');
  assert.equal(await button('元に戻す').isDisabled(),true);
  assert.equal(await button('やり直す').isDisabled(),false);
  await tap('やり直す');
  assert.equal(await button('やり直す').isDisabled(),true);
  await page.locator('[data-tool=xGrid]').evaluate(el=>{el.value='4';el.dispatchEvent(new Event('input',{bubbles:true}));});

  // Undo/redo shortcuts: add lane4 beat2, undo both edits with Ctrl+Z,
  // redo them with Ctrl+Shift+Z / Ctrl+Y, then add lane4 beat1.
  await grid.focus();
  await clickCell(laneX(4),beatY(2));
  await page.keyboard.press('Control+z');
  assert.ok(!(await button('元に戻す').isDisabled())); // the earlier fractional node can still be undone
  await page.keyboard.press('Control+z');
  assert.ok(await button('元に戻す').isDisabled());
  assert.ok(!(await button('やり直す').isDisabled()));
  await page.keyboard.press('Control+Shift+z');
  assert.ok(!(await button('元に戻す').isDisabled()));
  assert.ok(!(await button('やり直す').isDisabled()));
  await page.keyboard.press('Control+y');
  assert.ok(await button('やり直す').isDisabled());
  await clickCell(laneX(4),beatY(1));
  assert.ok(!(await button('元に戻す').isDisabled()));
  // Undo and re-apply the last edit: the new edit clears the redo branch.
  await page.keyboard.press('Control+z');
  assert.ok(!(await button('やり直す').isDisabled()));
  await clickCell(laneX(4),beatY(1));
  assert.ok(await button('やり直す').isDisabled());
  // Save commits a history boundary.
  await tap('Mapを保存');await tap('上書き保存');
  await page.waitForFunction(()=>!document.querySelector('[data-tool=save]').disabled);
  await page.waitForFunction(()=>document.querySelectorAll('[data-tool=undo]').length&&document.querySelector('[data-tool=undo]').disabled);
  assert.ok(await button('元に戻す').isDisabled());
  assert.ok(await button('やり直す').isDisabled());
  let saved=await editedEditor();
  assert.ok(saved);assert.equal(saved.notes.length,7);assert.equal(saved.edges.length,1);

  // Rectangular selection over beats 1..3 / lanes 1..2 picks exactly the three
  // original notes (including both linked notes).
  await tap('選択');
  assert.equal(await button('選択').getAttribute('aria-pressed'),'true');
  const from=cell(laneX(.7),beatY(3.05)),to=cell(laneX(2.7),beatY(.7));
  await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:5});await page.mouse.up();
  assert.equal(await button('コピー').isDisabled(),false);
  // Ctrl+C writes both the editor clipboard and the system clipboard.
  await page.keyboard.press('Control+c');
  await page.waitForTimeout(150);
  const systemText=await page.evaluate(()=>navigator.clipboard.readText().catch(()=>''));
  if(systemText)assert.match(systemText,/"format":"nlaser-editor-notes"/);
  // Ctrl+V pastes the copied notes at the hovered cell (lane 1, beat 0).
  const target=cell(laneX(1),beatY(0));
  await page.mouse.move(target.x,target.y);
  await page.keyboard.press('Control+v');
  await page.waitForTimeout(250);
  // Undo/redo the paste. A selection made only of linked notes is protected;
  // the Delete shortcut removes a standalone note and undo restores it.
  await tap('元に戻す');
  await tap('やり直す');
  await page.waitForTimeout(120);
  // Linked notes are editable: Delete removes the selected (linked) notes and
  // cleans their connections; undo restores all of them and redo removes them again.
  await grid.focus();
  await page.keyboard.press('Delete');
  await page.waitForTimeout(150);
  await tap('元に戻す');
  await page.waitForTimeout(120);
  await tap('やり直す');
  await page.waitForTimeout(120);
  await tap('元に戻す');
  await page.waitForTimeout(120);

  // NODENOTE node/link operation: link the two standalone nodes at lane 4.
  await tap('ノードをリンク');
  assert.equal(await button('ノードをリンク').getAttribute('aria-pressed'),'true');
  await clickCell(laneX(4),beatY(2));
  await clickCell(laneX(4),beatY(1));
  await page.waitForTimeout(100);

  // Export the current draft as .rlmap and verify links, ids, order and the
  // fractional NODENOTE lane survived every operation.
  const exported=await exportNative();
  assert.equal(exported.notes.length,10);
  assert.equal(exported.edges.length,3);
  const at=(beat,lane)=>exported.notes.find(n=>Math.abs(n.beat-beat)<1e-6&&Math.abs(n.lane-lane)<1e-6);
  const fractionalLane=snapGraphLane(2,8);
  assert.ok(at(.5,fractionalLane));assert.ok(Math.abs(fractionalLane-2)>1e-6);
  const originalHead=at(1,1),originalTail=at(3,1),pastedHead=at(0,1),pastedTail=at(2,1);
  assert.ok(originalHead&&originalTail&&pastedHead&&pastedTail);
  assert.ok(originalHead.links.includes(originalTail.id));
  assert.ok(pastedHead.links.includes(pastedTail.id));
  assert.equal(new Set(exported.notes.map(n=>n.id)).size,exported.notes.length);
  const byId=new Map(exported.notes.map(n=>[n.id,n]));
  for(const note of exported.notes)for(const id of note.links)assert.ok(byId.has(id));
  const linkA=at(2,4),linkB=at(1,4);assert.ok(linkA&&linkB);assert.ok(linkA.links.includes(linkB.id));
  assert.deepEqual(exported.notes.map(n=>n.beat),[...exported.notes].map(n=>n.beat).sort((a,b)=>a-b));

  // Save again after the link edit and confirm the stored copy matches.
  await tap('Mapを保存');await tap('上書き保存');
  await page.waitForFunction(()=>!document.querySelector('[data-tool=save]').disabled);
  for(let retry=0;retry<30;retry++){saved=await editedEditor();if(saved?.notes.length===10&&saved.edges.length===3)break;await page.waitForTimeout(100);}
  assert.equal(saved.notes.length,10);assert.equal(saved.edges.length,3);

  // Style preference and saved edits survive a reload.
  await styleSelect.selectOption('nodenote');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-edit-style')),'nodenote');
  await page.reload();
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await tap('ALL');await phase('songs');
  await tap('EDIT');await enterEditorFromAll(page,{title:'Link Fixture',level:1,copy:true});await phase('editor');
  assert.equal(await styleSelect.inputValue(),'nodenote');
  assert.equal(await page.locator('[data-tool=xGrid]').evaluate(el=>el.hidden),false);
  assert.equal(await page.locator('[data-tool=link]').evaluate(el=>el.hidden),false);
  const reopened=await exportNative();
  assert.equal(reopened.notes.length,10);assert.equal(reopened.edges.length,3);
  assert.deepEqual(problems,[]);
});
