import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {tapEditorTool,stubBootAudio} from './editor-test-route.mjs';

// The sheet overlays above the toolbar instead of reserving layout
// space, so the judgement line never moves when the sheet opens,
// closes or changes detent. This test proves it on the live layout:
// the accent judge line's painted row is identical with the sheet
// closed, open at peek, and closed again; the same screen point hits
// the same note before and after opening; and a toolbar tap lands on
// the right tool while the sheet is open (the old reserved layout
// moved the toolbar up by the peek height, so full-height tap
// coordinates went stale). Headless shell is used directly because
// this VM has no @sparticuz/chromium.
const deps=process.env.RELASER_BROWSER_DEPS;
const shell=process.env.CHROME_HEADLESS_SHELL
 ??join(process.env.HOME??'/home/hatch','.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');

async function runSheetFixedLine(t,{width,height}){
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.closeAllConnections());t.after(()=>server.close());await once(server,'listening');
 const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=await chromium.launch({executablePath:shell,args:['--no-sandbox']});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:{width,height},hasTouch:true,reducedMotion:'reduce'});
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
 // Screen point for (beat, lane) from the full-height live layout:
 // the sheet overlays instead of reserving space, so the point is
 // the same whether the sheet is open or closed.
 const cellPoint=(beat,lane)=>page.evaluate(async({beat,lane})=>{
  const {editorViewport}=await import('./editor-stage.mjs');
  const root=document.querySelector('#chart-editor');
  const rect=root.getBoundingClientRect();
  const layout=editorViewport(rect.width,rect.height,document.body.dataset.screenMode||'native','ne013');
  const {grid}=layout,{px,py,sx,sy}=layout;
  const lx=grid.x+(lane-.5)*grid.pitch,ly=grid.y-beat*grid.distance;
  return {x:Math.round(rect.left+px+lx*sx),y:Math.round(rect.top+py+ly*sy)};
 },{beat,lane});
 // Painted judge-line row, read back from the editor canvas: the
 // accent (#6666ff) full-width line is the only row in the lanes with
 // hundreds of accent pixels, so its row is the line's screen row.
 const judgeLine=()=>page.evaluate(async()=>{
  const {editorViewport,editorSheetHeight}=await import('./editor-stage.mjs');
  const root=document.querySelector('#chart-editor');
  const rect=root.getBoundingClientRect();
  const canvas=root.querySelector('canvas');
  const layout=editorViewport(rect.width,rect.height,document.body.dataset.screenMode||'native','ne013');
  const dpr=canvas.width/rect.width;
  const ctx=canvas.getContext('2d');
  const img=ctx.getImageData(0,0,canvas.width,canvas.height);
  const data=img.data,W=canvas.width;
  const x1=Math.floor((layout.width-48)/layout.width*W);
  const y0=Math.floor(layout.lanesTop*layout.sy*dpr),y1=Math.ceil(layout.lanesBottom*layout.sy*dpr);
  let bestRow=-1,bestCount=0;
  for(let y=y0;y<y1;y++){
   let c=0;
   for(let x=0;x<x1;x++){
    const i=(y*W+x)*4,r=data[i],g=data[i+1],b=data[i+2];
    if(r>=82&&r<=122&&g>=82&&g<=122&&b>=235)c++;
   }
   if(c>bestCount){bestCount=c;bestRow=y;}
  }
  return {row:bestRow/dpr,count:bestCount,predicted:layout.grid.y*layout.sy,
   toolbarTop:layout.toolbarY*layout.sy,peekH:editorSheetHeight(rect.width,rect.height,'peek')};
 });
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
 await tapEditorTool(page,'selectNotes');
 // Baseline: sheet closed, the painted line is where the full-height
 // layout says it is.
 const before=await judgeLine();
 assert.ok(before.count>=200,`judge line visible, ${before.count} accent px`);
 assert.ok(Math.abs(before.row-before.predicted)<=3,`line row ${before.row} vs predicted ${before.predicted}`);
 // Tap the note at (beat 2, lane 2): the inspector opens at peek.
 const p=await cellPoint(2,2);
 await page.mouse.click(p.x,p.y);
 await page.waitForTimeout(400);
 const open=await panelsState();
 assert.equal(open.hidden,false,'sheet opens on note tap');
 // Peek height is viewport-dependent (82 at 412x915, 100 at
 // 540x1170), so assert against the layout's own peek height.
 assert.ok(Math.abs(open.height-before.peekH)<=3,'peek height '+open.height+' vs '+before.peekH);
 // The sheet host sits above the toolbar, not at the screen bottom:
 // its top is the toolbar top minus the peek height.
 assert.ok(Math.abs(open.top-(before.toolbarTop-before.peekH))<=3,
  `sheet top ${open.top} vs toolbar top ${before.toolbarTop} minus peek ${before.peekH}`);
 // The line does not move while the sheet is open.
 const during=await judgeLine();
 assert.ok(during.count>=200,`judge line visible while open, ${during.count} accent px`);
 assert.ok(Math.abs(during.row-before.row)<=2,`line row ${during.row} vs closed ${before.row}`);
 // Close the sheet: the line is back exactly where it was.
 await page.keyboard.press('Escape');await page.waitForTimeout(400);
 assert.equal((await panelsState()).hidden,true,'sheet closes on Escape');
 const after=await judgeLine();
 assert.ok(Math.abs(after.row-before.row)<=2,`line row ${after.row} vs closed ${before.row}`);
 // Same screen spot, same beat: tapping the point again re-selects
 // the same note (with the old reserved layout the tap would land a
 // peek height lower, on a different beat). Escape closed the sheet
 // but left the note selected, and a tap on a selected note toggles
 // it off — so first tap empty space to clear the selection, then
 // tap the same point again. (1,4) is empty and on-screen: the
 // fixture's notes sit at (1,1) (2,2) (3,3) (4,4), and a tap's note
 // reach is at most 18 units, far less than the 3-lane gap.
 const empty=await cellPoint(1,4);
 await page.mouse.click(empty.x,empty.y);
 await page.waitForTimeout(300);
 assert.equal((await panelsState()).hidden,true,'empty tap clears the selection');
 await page.mouse.click(p.x,p.y);
 await page.waitForTimeout(400);
 const reopened=await panelsState();
 assert.equal(reopened.hidden,false,'same spot re-opens the inspector');
 // A toolbar tap lands on the right tool while the sheet is open:
 // Erase the note at the same point; the inspector closes because
 // its selection is gone.
 await tapEditorTool(page,'erase');
 await page.mouse.click(p.x,p.y);
 await page.waitForTimeout(400);
 assert.equal((await panelsState()).hidden,true,'sheet closes once its note is erased');
 assert.deepEqual(problems,[]);
}
test('editor sheet open/close leaves the judgement line fixed (412x915)',{skip:!deps,timeout:240000},async t=>{await runSheetFixedLine(t,{width:412,height:915});});
test('editor sheet open/close leaves the judgement line fixed (540x1170)',{skip:!deps,timeout:240000},async t=>{await runSheetFixedLine(t,{width:540,height:1170});});
