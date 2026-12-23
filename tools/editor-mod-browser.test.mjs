import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {wav} from './scratch-audio-fixture.mjs';
import {spriteFile} from './mod-source-fixture.mjs';
import {tapEditorTool,tapSheetButton,editorCanvas,waitEditorSaveIdle} from './editor-test-route.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const sourceFiles=[
 ['Sprite3 (.sprite3)','special.sprite3','sprite3',spriteFile()],
 ['TSMod (.ts)','first.ts','tsmod',Buffer.from("import { Project } from 'tsmod';\nimport { whenFlagClicked, say } from 'tsmod/blocks';\nconst project = new Project();\nconst sprite = project.createSprite('MOD-first');\nsprite.run(() => { whenFlagClicked(() => { say('hello'); }); });\nexport default project;\n")],
 ['専用API (.ts)','second.ts','rustlaser-ts',Buffer.from("import { onFrame, draw } from 'rustlaser';\nonFrame(() => { draw.line(0, 0, 10, 10, 1, '#ffffff'); });\n")],
];
const chartFile=Buffer.from(JSON.stringify({kind:'rustlaser-map',version:1,title:'Mod isolation',project:{targets:[
 {isStage:true,lists:{charts:['譜面データ/charts',[
  '#Same track/120/0','*EASY/1','1/1/0/1/null','2/2/0/1/null','*HARD/3','1/1/0/1/null','2/2/0/1/null',
 ]]}}
]}}));

for(const engine of ['Chromium','WPE WebKit'])test(engine+' imports and removes original Mod bytes only in the edited chart',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:120000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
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
 const errors=[],httpFaults=[];
 page.on('pageerror',e=>{errors.push(e.message);t.diagnostic(e.message);});
 page.on('response',r=>{if(r.status()>=400)httpFaults.push([r.status(),r.url()]);});
 await page.addInitScript(()=>localStorage.setItem('rustlaser-screen-mode','native'));
 const button=name=>page.getByRole('button',{name,exact:true});
 const tap=name=>button(name).tap({timeout:18000});
 // Editor tools are Canvas-drawn on the one hit layer; drive them by dock rect.
 const etap=id=>tapEditorTool(page,id);
 const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:70,timeout:20000});
 const packs=()=>page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{
   const r=indexedDB.open('rustlaser-packs');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
  });
  try{
   const rows=await new Promise((resolve,reject)=>{
    const r=db.transaction('packs').objectStore('packs').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
   });
   return rows.map(pack=>({id:pack.id,edited:pack.edited,songs:pack.songs.map(song=>song.charts.map(chart=>({
    difficulty:chart.difficulty,mods:(chart.modSources??[]).map(({name,language,bytes})=>({name,language,bytes:[...new Uint8Array(bytes)]}))
   })))}));
  }finally{db.close();}
 });
 await page.goto(address);
 try{await page.locator('#boot-loader').waitFor({state:'hidden',timeout:30000});}
 catch(error){t.diagnostic(JSON.stringify({message:await page.locator('#boot-message').textContent(),httpFaults,errors}));throw error;}
 await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await tap('Manage Package');await phase('nyaddon');
 await page.locator('#project').setInputFiles({name:'feature.rlmap',mimeType:'application/json',buffer:chartFile});
 await phase('songs');
 await tap('EDIT');await tap('Same track EASY 1 Unpackaged · Mod isolation');await phase('editor');
 // Meta / Mods / export / recording moved off the canvas into the More
 // sheet (top bar •••): the canvas keeps only back / title / Saved /
 // more up top, so the old recording-vs-Mods overlap check is gone.
 // The Mod entry is the third row of the More sheet.
 assert.equal(await page.evaluate(()=>document.querySelector('#chart-editor > canvas').dataset.visibleTools.split(',').includes('more')),true);
 assert.equal(await page.evaluate(()=>document.querySelector('#chart-editor > canvas').dataset.visibleTools.split(',').includes('mods')),false);
 await etap('more');
 await tapSheetButton(page,2);
 // Mod management is a dock panel in the editor screen now, not a
 // separate dialog section; the panel host is the dialog.
 const manager=page.getByRole('dialog',{name:'MapのMod'});
 await manager.waitFor();
 for(const [label,name,language,buffer] of sourceFiles){
  const [chooser]=await Promise.all([page.waitForEvent('filechooser',{timeout:8000}),tap(label)]);
  await chooser.setFiles({name,mimeType:language==='sprite3'?'application/zip':'text/plain',buffer});
  await button(name+' 再生未対応 · Mapから削除').waitFor();
  if(language==='sprite3'){
   await page.setViewportSize({width:760,height:390});
   assert.ok(await manager.isVisible());
   assert.equal(await page.evaluate(()=>{const c=document.querySelector('#chart-editor > canvas');return c.dataset.visibleTools.split(',').includes('recording');}),false);
  }
 }
 // A hostile TypeScript source is rejected with an explicit message, never added or executed.
 // The message reaches the editor's live region (the panel shows it too).
 const [hostileChooser]=await Promise.all([page.waitForEvent('filechooser',{timeout:8000}),tap('専用API (.ts)')]);
 await hostileChooser.setFiles({name:'hostile.ts',mimeType:'text/plain',buffer:Buffer.from('globalThis.__rustLaserModExecuted = true;\n')});
 await page.waitForFunction(()=>document.querySelector('#chart-editor [role=status]').textContent.includes('globalThis'));
 assert.equal(await button('hostile.ts 再生未対応 · Mapから削除').count(),0);
 assert.equal(await button('second.ts 再生未対応 · Mapから削除').count(),1);
 assert.equal(await manager.getByRole('checkbox').count(),0);
 assert.equal(await manager.getByRole('switch').count(),0);
 assert.equal(await page.evaluate(()=>globalThis.__rustLaserModExecuted),undefined);
 assert.equal((await packs()).length,1);
 await page.keyboard.press('Escape');await manager.waitFor({state:'hidden'});
 assert.equal(await editorCanvas(page).evaluate(c=>document.activeElement===c),true);
 await etap('save');await tap('上書き保存');
 await waitEditorSaveIdle(page);
 const saved=await packs();
 assert.deepEqual(saved.find(x=>!x.edited).songs[0],[{difficulty:'EASY',mods:[]},{difficulty:'HARD',mods:[]}]);
 const expected=sourceFiles.map(([,name,language,buffer])=>({name,language,bytes:[...buffer]}));
 assert.deepEqual(saved.find(x=>x.edited).songs[0],[{difficulty:'EASY',mods:expected}]);
 await page.reload();await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await tap('ALL');await phase('songs');
 await tap('EDIT');await tap('Same track EASY 1 Unpackaged · Same track（編集コピー）');await phase('editor');
 // Mods live in the More sheet now (top bar •••), third row.
 await etap('more');await tapSheetButton(page,2);
 await manager.waitFor();
 await tap('first.ts 再生未対応 · Mapから削除');
 assert.equal(await button('first.ts 再生未対応 · Mapから削除').count(),0);
 assert.deepEqual((await packs()).find(x=>x.edited).songs[0][0].mods,expected);
 // The panel closes with its own 閉じる button (the dock's fixed × is the second one).
 await manager.getByRole('button',{name:'閉じる',exact:true}).first().tap({timeout:18000});
 await etap('save');await tap('上書き保存');
 await waitEditorSaveIdle(page);
 assert.deepEqual((await packs()).find(x=>x.edited).songs[0][0].mods,expected.filter(x=>x.name!=='first.ts'));
 assert.deepEqual(errors,[]);
});
