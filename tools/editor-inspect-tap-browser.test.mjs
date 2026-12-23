import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {tapEditorTool,tapSheetButton,stubBootAudio} from './editor-test-route.mjs';

// Tap-to-select opens the inspector at peek (Stance A + refined delta 4):
// tapping a note in Select, Note or Move tool opens its inspector at
// peek, a selection change while the sheet is open keeps the detent,
// a slide-bar tap selects the slide, and the "•••" path still works.
// Note points come from the full-height live layout: the sheet
// overlays above the toolbar instead of reserving space, so a point
// computed while the sheet is closed hits the same beat once it opens.
// Headless shell is used directly because this VM has no
// @sparticuz/chromium.
const deps=process.env.RELASER_BROWSER_DEPS;
const shell=process.env.CHROME_HEADLESS_SHELL
 ??join(process.env.HOME??'/home/hatch','.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');

test('editor tap-to-select opens the inspector at peek',{skip:!deps,timeout:240000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.closeAllConnections());t.after(()=>server.close());await once(server,'listening');
 const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=await chromium.launch({executablePath:shell,args:['--no-sandbox']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width:412,height:915},hasTouch:true,reducedMotion:'reduce'});
 const page=await context.newPage();
 const address='http://127.0.0.1:'+server.address().port,problems=[];
 page.on('pageerror',e=>{problems.push(e.message);t.diagnostic(e.message);});
 page.on('console',m=>{if(m.type()==='error')t.diagnostic(m.text());});
 await page.route('**/*',r=>{const url=r.request().url();if(url.startsWith(address+'/'))return r.continue();return r.abort();});
 await stubBootAudio(page);
 await page.addInitScript(()=>localStorage.setItem('rustlaser-screen-mode','native'));
 const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:60,timeout:22000});
 const button=name=>page.getByRole('button',{name,exact:true});
 const tap=name=>button(name).tap({timeout:20000});
 const panelsState=()=>page.evaluate(()=>{
  const host=document.querySelector('[data-editor-panels]');
  if(!host)return {missing:true};
  const canvas=host.querySelector('canvas');
  const box=canvas?.getBoundingClientRect();
  return {hidden:host.hidden,height:box?Math.round(box.height):null,top:box?Math.round(box.top):null};
 });
 // Current screen point for (beat, lane), from the live layout. The
 // live layout always uses the full height: the sheet overlays above
 // the toolbar instead of reserving space, so the same point hits the
 // same beat whether the sheet is open or closed.
 const cellPoint=(beat,lane)=>page.evaluate(async({beat,lane})=>{
  const {editorViewport}=await import('./editor-stage.mjs');
  const root=document.querySelector('#chart-editor');
  const rect=root.getBoundingClientRect();
  const layout=editorViewport(rect.width,rect.height,document.body.dataset.screenMode||'native','ne013');
  const {grid}=layout,{px,py,sx,sy}=layout;
  const lx=grid.x+(lane-.5)*grid.pitch,ly=grid.y-beat*grid.distance;
  return {x:Math.round(rect.left+px+lx*sx),y:Math.round(rect.top+py+ly*sy)};
 },{beat,lane});
 const notePoints=async()=>{
  const pts=[];
  for(let i=1;i<=4;i++)pts.push(await cellPoint(i,i));
  return pts;
 };
 const closeSheetIfOpen=async()=>{
  if(!(await panelsState()).hidden){
   await page.keyboard.press('Escape');await page.waitForTimeout(300);
   assert.equal((await panelsState()).hidden,true,'sheet closes on Escape');
  }
 };
 const expectPeek=async label=>{
  const s=await panelsState();
  assert.equal(s.hidden,false,label+': sheet opens');
  assert.ok(s.height>=70&&s.height<=95,label+': peek height, got '+s.height);
 };
 const boot=async()=>{
  await page.goto(address);
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  // The title intro must finish before PRESS START works.
  await page.waitForTimeout(8000);
  await tap('PRESS START');await phase('songs');
 };
 await boot();
 await tap('EDIT');
 await tap('Manage Packageを開く');await phase('nyaddon');
 await page.locator('#project').setInputFiles({name:'offset-grid.rlmap',mimeType:'application/json',
  buffer:await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url))});
 await page.waitForTimeout(2000);
 await boot();
 await tap('EDIT');
 const row=page.locator('#pick-list button').filter({has:page.getByText('Offset Grid',{exact:true})}).first();
 await row.tap();
 await page.waitForTimeout(800);
 if(await page.evaluate(()=>document.body.dataset.phase)!=='editor'){
  await page.locator('#pick-list button').filter({has:page.getByText('EASY',{exact:true})}).first().tap();
  await phase('editor');
 }
 // Every tool: tapping each note opens the inspector at peek, and the
 // detent stays peek as the selection changes.
 for(const tool of ['selectNotes','note','move']){
  await closeSheetIfOpen();
  await tapEditorTool(page,tool);
  for(let i=0;i<4;i++){
   const p=(await notePoints())[i];
   if(tool==='move')await page.touchscreen.tap(p.x,p.y);
   else await page.mouse.click(p.x,p.y);
   await page.waitForTimeout(300);
   await expectPeek(`${tool} tap beat ${i+1}`);
  }
 }
 // Slide-bar tap: create a slide with the Slide pill (one drag makes
 // two notes + a link), then tap the bar's midpoint in Select tool.
 await closeSheetIfOpen();
 await tapEditorTool(page,'note');
 await tapEditorTool(page,'noteSlide',{mode:'note'});
 await page.waitForTimeout(200);
 const a=await cellPoint(5,1),b=await cellPoint(6,2);
 await page.mouse.move(a.x,a.y);await page.mouse.down();
 await page.mouse.move(b.x,b.y,{steps:12});await page.mouse.up();
 await page.waitForTimeout(400);
 await closeSheetIfOpen();
 await tapEditorTool(page,'selectNotes');
 await page.mouse.click(Math.round((a.x+b.x)/2),Math.round((a.y+b.y)/2));
 await page.waitForTimeout(300);
 await expectPeek('slide-bar midpoint tap');
 // The "•••" path still opens the selected note's inspector.
 await closeSheetIfOpen();
 await tapEditorTool(page,'more');
 await page.waitForTimeout(300);
 await tapSheetButton(page,1);
 await page.waitForTimeout(300);
 await expectPeek('more -> ノーツ属性・リンク');
 // Sheets stay Canvas-only: one canvas + one invisible textarea bridge.
 const audit=await page.evaluate(()=>{
  const host=document.querySelector('[data-editor-panels]');
  return {children:[...host.children].map(e=>e.tagName).join(','),
   textareaOpacity:getComputedStyle(host.querySelector('textarea')).opacity};
 });
 assert.deepEqual(audit,{children:'CANVAS,TEXTAREA',textareaOpacity:'0'});
 assert.deepEqual(problems,[]);
});
