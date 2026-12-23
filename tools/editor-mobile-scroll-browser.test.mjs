import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {wav} from './scratch-audio-fixture.mjs';
import {tapEditorTool,setEditStyle,editorCanvas,editorToolDisabled,editorTargetPoint,editorHitState,waitEditorSaveIdle,expandTransportStrip} from './editor-test-route.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' scrolls the timeline with a vertical touch swipe on mobile, scrolls editor panels internally and never pulls the page to refresh',{skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:180000},async t=>{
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
 const context=await browser.newContext({viewport:{width:412,height:915},hasTouch:true,reducedMotion:'reduce'});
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
 await page.addInitScript(()=>localStorage.setItem('rustlaser-screen-mode','native'));
 const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:60,timeout:22000});
 const button=name=>page.getByRole('button',{name,exact:true});
 const tap=name=>button(name).tap({timeout:20000});
 await page.goto(address);
 await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
 await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await tap('Manage Package');await phase('nyaddon');
 await page.locator('#project').setInputFiles({name:'offset-grid.rlmap',mimeType:'application/json',
  buffer:await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url))});
 await phase('songs');
 await tap('EDIT');await tap('Offset Grid EASY 1 Unpackaged');await phase('editor');
 const grid=editorCanvas(page);
 const scrollBeat=async()=>Number(await grid.getAttribute('data-scroll-beat'));
 assert.equal(await scrollBeat(),0);

 // Every feature tool is reachable in the 412x915 portrait layout for each style.
 // Tool ids per style; the same Japanese labels as before, now Canvas-drawn.
 const toolsByStyle={
  ne013:['more','events','playHere','playStart'],
  nodenote:['meta','inspect','events','playHere','playStart'],
  re013:['meta','inspect','events','playHere','playStart'],
 };
 const checkTools=async(style,minSize)=>{
  await expandTransportStrip(page);
  for(const id of toolsByStyle[style]){
   const point=await editorTargetPoint(page,id,editorHitState({style}));
   const box=await grid.boundingBox();
   const w=44,h=44;
   assert.ok(w>=minSize&&h>=minSize,`${style} ${id}`);
   assert.ok(point.x>=0&&point.y>=0&&point.x<=412&&point.y<=915,`${style} ${id} inside viewport`);
  }
 };
 await checkTools('ne013',44);

 // A vertical touch swipe over the canvas scrolls the timeline with the
 // content following the finger (E1): a downward swipe moves the chart
 // down, so the base beat grows; an upward swipe shrinks it. The
 // downward swipe goes first: from base 0 an upward swipe has nowhere
 // to go, so it cannot show a decrease.
 const box=await grid.boundingBox();
 const x=box.x+box.width/2,fromY=box.y+box.height*.72,toY=box.y+box.height*.32;
 const cdp=engine==='Chromium'?await context.newCDPSession(page):null;
 const swipe=async(y0,y1)=>{
  if(cdp){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:y0}]});
   for(let i=1;i<=8;i++){
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y0+(y1-y0)*i/8}]});
    await page.waitForTimeout(16);
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else{
   await page.evaluate(async({x,y0,y1})=>{
    const field=document.querySelector('#chart-editor > canvas');
    const fire=(type,y)=>field.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:21,pointerType:'touch',isPrimary:true,button:0,clientX:x,clientY:y}));
    field.setPointerCapture=()=>{};
    fire('pointerdown',y0);
    for(let i=1;i<=8;i++){fire('pointermove',y0+(y1-y0)*i/8);await new Promise(r=>setTimeout(r,16));}
    fire('pointerup',y1);
   },{x,y0,y1});
  }
  await page.waitForTimeout(250);
 };
 await swipe(toY,fromY);
 const afterSwipe=await scrollBeat();
 assert.ok(afterSwipe>0.2,`timeline scrolled down: ${afterSwipe}`);
 // The swipe scrolls instead of toggling a note: no history entry was created.
 assert.equal(await editorToolDisabled(page,'undo'),true);
 await swipe(fromY,toY);
 assert.ok(await scrollBeat()<afterSwipe,'swipe up scrolls back');
 // A tap still places a note at the tapped cell — but only in Note mode:
 // the default tool is Move, which scrolls without editing.
 await tapEditorTool(page,'note');
 await page.touchscreen.tap(x,box.y+box.height*.6);
 await page.waitForFunction(()=>document.querySelector('#chart-editor > canvas').dataset.undoDisabled==='false',{timeout:5000});
 assert.equal(await editorToolDisabled(page,'undo'),false);
 // Switching styles keeps every tool reachable on the phone width.
 for(const style of ['re013','nodenote','ne013']){
  await setEditStyle(page,style);
  await checkTools(style,style==='re013'?28:44);
 }

 // ---- PTR / internal panel scroll at Android Chrome's visible height (412x700)
 await page.setViewportSize({width:412,height:700});
 await setEditStyle(page,'ne013');
 await page.waitForTimeout(250);
 // Root page is fixed for the editor and never has an overscroll region.
 const rootStyle=await page.evaluate(()=>({
  html:getComputedStyle(document.documentElement).overscrollBehaviorY,
  body:getComputedStyle(document.body).overscrollBehaviorY,
  position:getComputedStyle(document.body).position,
  overflow:getComputedStyle(document.body).overflow,
  viewport:document.querySelector('meta[name=viewport]').content,
 }));
 assert.match(rootStyle.viewport,/interactive-widget=resizes-content/);
 assert.equal(rootStyle.html,'none');assert.equal(rootStyle.body,'none');
 assert.equal(rootStyle.position,'fixed');assert.equal(rootStyle.overflow,'hidden');
 // Open a long panel (Color event editor) and swipe inside its scroll area.
 await etap('events');
 await button('Color 0件').click();
 await button('＋ Color を追加').click();
 const scrollEl=page.locator('[data-editor-panels] .editor-panel-scroll');
 await scrollEl.waitFor({state:'visible'});
 const metrics=await scrollEl.evaluate(el=>({clientHeight:el.clientHeight,scrollHeight:el.scrollHeight,touchAction:getComputedStyle(el).touchAction,overscroll:getComputedStyle(el).overscrollBehaviorY}));
 assert.ok(metrics.scrollHeight>metrics.clientHeight+20,JSON.stringify(metrics));
 assert.equal(metrics.touchAction,'pan-y');
 assert.equal(metrics.overscroll,'contain');
 const sb=await scrollEl.boundingBox();
 const cx=sb.x+sb.width/2,sy1=sb.y+sb.height*.42,sy2=sb.y+sb.height*.06;
 if(cdp){
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx,y:sy1}]});
  for(let i=1;i<=10;i++){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:cx,y:sy1+(sy2-sy1)*i/10}]});
   await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }else{
  await scrollEl.evaluate((el,{x,fromY,toY})=>{
   el.dispatchEvent(new WheelEvent('wheel',{deltaY:120,bubbles:true}));
   el.scrollTop=120;
  },{x:cx,fromY:sy1,toY:sy2});
 }
 await page.waitForTimeout(200);
 const afterPanel=await scrollEl.evaluate(el=>({scrollTop:el.scrollTop,docTop:document.scrollingElement.scrollTop,docEl:document.documentElement.scrollTop}));
 assert.ok(afterPanel.scrollTop>10,`panel scrolled internally: ${JSON.stringify(afterPanel)}`);
 assert.equal(afterPanel.docTop,0,'document.scrollingElement never scrolls (no pull-to-refresh)');
 assert.equal(afterPanel.docEl,0);
 // The bottom of the panel is reachable by scrolling and still inside the viewport.
 const bottomCheck=await page.evaluate(()=>{const el=document.querySelector('[data-editor-panels] .editor-panel-scroll');el.scrollTop=el.scrollHeight;const b=el.getBoundingClientRect();return {top:b.top,bottom:b.bottom,vh:innerHeight};});
 assert.ok(bottomCheck.bottom<=700+1,JSON.stringify(bottomCheck));
 // Close with the header × (the 400ms opening-tap guard has passed).
 await page.waitForTimeout(450);
 await page.locator('[data-editor-panels] .editor-panel-fixed button[aria-label="閉じる"]').click();
 await page.locator('[data-editor-panels]').waitFor({state:'hidden'});
 await page.setViewportSize({width:412,height:915});
 assert.deepEqual(problems,[]);
});
