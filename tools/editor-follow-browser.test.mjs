import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {editorCanvas,tapEditorTool,setEditStyle,editorHitState,expandTransportStrip} from './editor-test-route.mjs';
const deps=process.env.RELASER_BROWSER_DEPS;
test('mobile editor follows Web Audio, holds on stop and pans all event tracks',{skip:!deps},async t=>{
 const {chromium}=createRequire(import.meta.url)(join(deps,'playwright'));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 page.setDefaultTimeout(3500);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(!/^\/[a-z0-9-]+\.(mjs|css|html)$/.test(path)||path==='/main.mjs')return route.abort();
  try{
   const body=await readFile(new URL('../web'+path,import.meta.url));
   await route.fulfill({body,contentType:path.endsWith('mjs')?'text/javascript':path.endsWith('css')?'text/css':'text/html'});
  }catch{await route.abort();}
 });
 await page.goto('http://localhost/index.html');
 await page.evaluate(async()=>{
  document.body.dataset.phase='editor';
  document.body.dataset.screenMode='full';
  document.querySelector('#boot-loader').hidden=true;
  const {mountChartEditor}=await import('./editor-stage.mjs');
  const editor=mountChartEditor(document.querySelector('#chart-editor'));
  editor.open({title:'test',difficulty:'easy',bpm:120,offset:100,tempo:[[1,60]],notes:[]},{
   preview:async()=>{
    const audio=new AudioContext();await audio.resume();
    const start=audio.currentTime;
    return {getTime:()=>audio.currentTime-start,stop:()=>audio.close()};
   }
  });
 });
 const grid=editorCanvas(page);
 await expandTransportStrip(page);
 await tapEditorTool(page,'playHere');
 await page.waitForFunction(()=>Number(document.querySelector('#chart-editor > canvas').dataset.previewBeat)>1.05);
 await tapEditorTool(page,'playHere');
 const stopped=await grid.getAttribute('data-scroll-beat');
 await page.waitForTimeout(120);
 assert.equal(await grid.getAttribute('data-scroll-beat'),stopped);
 assert.ok(Number(stopped)>1);
 await setEditStyle(page,'nodenote');
 await setEditStyle(page,'re013');
 await tapEditorTool(page,'events',editorHitState({style:'re013',mode:'addevent'}));
 const session=await page.context().newCDPSession(page);
 // Event tracks are Canvas-drawn hit targets now; take their rects from the
 // same hit layer the canvas paints and drag them with touch input.
 const tracks=await page.evaluate(async()=>{
  const {editorViewport,editorHitTargets}=await import('./editor-stage.mjs');
  const root=document.querySelector('#chart-editor');
  const rect=root.getBoundingClientRect();
  const layout=editorViewport(rect.width,rect.height,document.body.dataset.screenMode||'scratch','re013');
  const {px,py,sx,sy}=layout;
  return editorHitTargets(layout,{style:'re013',mode:'addevent',guideActive:false,previewing:false,
   confirming:false,saving:false,modVisible:false,exportOpen:false,recordingBusy:false,
   canUndo:true,canRedo:true,selectedCount:99,recordingAvailable:true,
   eventCounts:{tempo:1,speed:1,camera:1,colors:1}})
   .filter(t=>t.kind==='event-track')
   .map(t=>{const [x,y,w,h]=t.rect;return {id:t.id,x:rect.left+px+(x+w/2)*sx,y:rect.top+py+(y+h*.7)*sy};});
 });
 assert.equal(tracks.length,4);
 for(const track of tracks){
  const before=Number(await grid.getAttribute('data-scroll-beat'));
  const send=(type,dy)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:track.x,y:track.y-dy}]});
  await send('touchStart',0);await send('touchMove',35);await send('touchMove',75);await send('touchEnd',75);
  assert.ok(Number(await grid.getAttribute('data-scroll-beat'))>before);
 }
 assert.deepEqual(errors,[]);
});
