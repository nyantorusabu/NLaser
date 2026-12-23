import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {wav} from './scratch-audio-fixture.mjs';
import {parseRows,readRustLaserMap} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {tapEditorTool,tapSheetButton,editorTargetPoint} from './editor-test-route.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const asset='1'.repeat(32)+'.wav';
const part=title=>writeNativeMap({
 title,charts:parseRows(['#'+title+'/132/10','*EASY/2','1/1/0/1/2','4/3/23/1.2/null','cam/2/1/abs']),
 embeddedAudio:{0:asset},files:new Map([[asset,wav]]),
});
for(const engine of ['Chromium','WPE WebKit'])test(engine+' preview panel: waveform, metronome, jump-to-beat and autosave restore',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:150000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const b=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>b.close());
 const page=await b.newPage({viewport:{width:390,height:780},reducedMotion:'reduce',hasTouch:true,acceptDownloads:true});
 const address='http://127.0.0.1:'+server.address().port,errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>{
  const url=r.request().url();if(url.startsWith(address+'/'))return r.continue();
  if(/(?:^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$|^https:\/\/ne-api\.nyaitter\.jp\/api\/relay\/scratch\/projects\/\d+\/assets\/[a-z0-9]{32}\.(?:wav|mp3)$)/.test(url))
   return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
  return r.abort();
 });
 const btn=name=>page.getByRole('button',{name,exact:true});
 const phase=p=>page.waitForFunction(n=>document.body.dataset.phase===n,p,{polling:40});
 const open=async()=>{
  await page.goto(address);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:45000});
  await btn('PRESS START').tap();await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await btn('Manage Package').tap();await phase('nyaddon');
  await page.locator('#project').setInputFiles({name:'preview.rlmap',mimeType:'application/octet-stream',buffer:Buffer.from(await (await part('Preview QA')).arrayBuffer())});
  await phase('songs');
  await btn('EDIT').tap();await btn('Preview QA EASY 2 Unpackaged').tap();await phase('editor');
 };
 const etap=id=>tapEditorTool(page,id);
 const canvas=()=>page.locator('#chart-editor > canvas');
 await open();
 // Waveform: the embedded recording decodes and the strip is on.
 await page.waitForFunction(()=>document.querySelector('#chart-editor > canvas').dataset.waveform==='true',{timeout:20000});
 // Preview panel via the tool, the metronome toggle, and jump-to-beat.
 await etap('preview');
 const panel=page.getByRole('dialog',{name:'試聴'});
 await panel.waitFor();
 assert.equal(await canvas().evaluate(c=>c.dataset.metronome),'false');
 await btn('メトロノーム').tap();
 assert.equal(await canvas().evaluate(c=>c.dataset.metronome),'true');
 const jump=page.locator('[data-editor-panels] input[type=text]');
 await jump.fill('8');await jump.press('Enter');
 await page.waitForFunction(()=>document.querySelector('#chart-editor > canvas').dataset.scrollBeat==='8',{timeout:5000});
 await jump.fill('4');await btn('移動').tap();
 await page.waitForFunction(()=>document.querySelector('#chart-editor > canvas').dataset.scrollBeat==='4',{timeout:5000});
 await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
 // G opens the panel again, M toggles the metronome off.
 await page.keyboard.press('g');await panel.waitFor();
 await page.keyboard.press('m');
 assert.equal(await canvas().evaluate(c=>c.dataset.metronome),'false');
 await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
 // Autosave: place a note at the grid centre (away from the two existing
 // notes, at beats 1 and 4), wait for the backup, and check it holds the note.
 const gridPoint=await editorTargetPoint(page,'grid');
 await page.touchscreen.tap(gridPoint.x,gridPoint.y);
 const backupNotes=await page.waitForFunction(()=>{
  const key=Object.keys(localStorage).find(k=>k.startsWith('rustlaser-editor-backup:'));
  if(!key)return null;
  return JSON.parse(localStorage.getItem(key)).notes.length;
 },{timeout:10000});
 assert.equal(await backupNotes.jsonValue(),3);
 // Reload without saving, reopen, and restore the note from the backup.
 await page.reload();await btn('PRESS START').tap();await phase('songs');
 await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await btn('ALL').tap();await phase('songs');
 await btn('EDIT').tap();await btn('Preview QA EASY 2 Unpackaged').tap();await phase('editor');
 await etap('save');
 const savePanel=page.getByRole('dialog',{name:'保存'});
 await savePanel.waitFor();
 await btn('バックアップから復元').waitFor();
 await btn('バックアップから復元').tap();
 await savePanel.waitFor({state:'hidden'});
 // Export the restored chart and check the placed note survived.
 // Export lives in the More sheet now (top bar •••), fourth row.
 await etap('more');
 await tapSheetButton(page,3);
 const [download]=await Promise.all([page.waitForEvent('download',{timeout:60000}),btn('Ne:Laser (.rlmap)').tap()]);
 const file=new File([await readFile(await download.path())],download.suggestedFilename());
 const exported=(await readRustLaserMap(file)).charts[0];
 assert.equal(exported.notes.length,3);
 assert.deepEqual(errors,[]);
});
