import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {parseProject} from '../web/charts.mjs';
import {routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {tapSettingsControl,tapSettingsRow,settingsRow,neSettings} from './settings-canvas-helper.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const catalogue=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
 ...['ウルトラトレーラー','イレギュラーマン','オーバーライド','Reference','Archive'].flatMap(name=>
 ['#'+name+'/120/0','*HARD/5','1/1/0/1/null','4/4/0/1/null']),
]]}}]}));

for(const engine of ['Chromium','WPE WebKit'])test(engine+' preserves original picker contours and expands both settings rows in Full',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:110_000},async t=>{
 const {default:app}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1'),original=fixtureOriginal(catalogue,u);
  if(original){res.setHeader('content-type',original[1]);res.end(original[0]);return;}
  const reply=await app.fetch(new Request(u));res.writeHead(reply.status,Object.fromEntries(reply.headers));
  res.end(Buffer.from(await reply.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=engine==='Chromium'?await chromium.launch({
  executablePath:process.env.RELASER_CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox','--disable-dev-shm-usage'],
 }):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:393,height:851},reducedMotion:'reduce',hasTouch:true,deviceScaleFactor:1});
 page.setDefaultTimeout(15_000);
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await routeScratchFixtureAudio(page);
 await page.addInitScript(()=>{
  localStorage.setItem('rustlaser-screen-mode','native');
  const draw=CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
   if(this.canvas.id==='picker-canvas'&&image.width===16&&image.height===16
     &&args.length===4&&args[0]===-24&&args[2]===48){
    window.editAngle=Math.atan2(this.getTransform().b,this.getTransform().a);
   }
   return draw.call(this,image,...args);
  };
 });
 const phase=p=>page.waitForFunction(p=>document.body.dataset.phase===p,p,{polling:40});
 const btn=name=>page.getByRole('button',{name,exact:true});
 const canvas=page.locator('#picker-canvas');
 const rgb=at=>canvas.evaluate((c,points)=>{
  const s=Math.min(c.width/480,c.height/360),ctx=c.getContext('2d');
  return points.map(([x,y])=>[...ctx.getImageData(Math.round(x*s),Math.round(y*s),1,1).data].slice(0,3));
 },at);
 const shot=async name=>{
  if(process.env.RELASER_SCREENSHOTS)await page.screenshot({path:join(process.env.RELASER_SCREENSHOTS,engine.replaceAll(' ','-')+'-'+name+'.png')});
 };
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.locator('#boot-loader').waitFor({state:'hidden'});
 await btn('PRESS START').tap();await phase('songs');
 await page.getByRole('button',{name:'ライアーダンサー EASY 3 Re:LASER',exact:true}).waitFor();
 assert.equal(await page.locator('#picker-account').count(),0,'no invisible Account shortcut either');
 // WS1: no header and no back plate anywhere on the picker. The point that
 // used to be the back plate (40,52) now hits no button at all.
 assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('button')?.id,[40,52]),undefined);
 // FILTER and sort live in the left rail (2026-12-23 voice decision,
 // supersedes B3): FILTER above sort, both left of the list, none floating.
 const sortBox=await page.locator('#picker-sort-type').boundingBox(),filterBox=await page.locator('#picker-filter').boundingBox(),canvasBox=await canvas.boundingBox();
 assert.ok(filterBox&&sortBox&&canvasBox);
 assert.ok(filterBox.y+filterBox.height<=sortBox.y);
 assert.ok(filterBox.x+filterBox.width<=canvasBox.x+canvasBox.width/2);
 assert.ok(sortBox.x+sortBox.width<=canvasBox.x+canvasBox.width/2);
 assert.ok(filterBox.y+filterBox.height<=canvasBox.y+canvasBox.height+1);
 // Samples are stage units. The original slopes into the vertical rail over
 // several pixels. The sort chip left the top-right corner for the rail, so
 // the corner now shows the first row's capsule (blue) to the scroll rail.
 // The rail starts at the original's height: (2,111) is white under the
 // original's round-capped strokes, blue under the old angular polygon.
 const [outside,inside,vertical,cornerA,cornerB,cornerC,railStart]=await rgb([[87,142],[79,142],[85,154],[422,24],[427,31],[426,26],[2,111]]);
 assert.deepEqual(railStart,[255,255,255]);
 assert.deepEqual(outside,[255,255,255]);
 assert.deepEqual(inside,[170,204,255]);
 assert.deepEqual(vertical,[170,204,255]);
 assert.deepEqual(cornerA,[170,204,255]);
 assert.deepEqual(cornerB,[170,204,255]);
 assert.deepEqual(cornerC,[170,204,255]);
 // Option is 60×50, centred at (30,25); in the old 55×55 box this blue-gray
 // plate point activated the Back header and lost the selected package.
 const edge=await canvas.evaluate(c=>{const b=c.getBoundingClientRect(),u=Math.min(b.width/480,b.height/360);
  return [b.x+58*u,b.y+12*u,b.x+40*u,b.y+52*u];});
 assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('button')?.id,edge),'picker-settings');
 await page.touchscreen.tap(edge[0],edge[1]);await phase('settings');await tapSettingsControl(page,'settings-close');await phase('songs');
 await page.waitForFunction(()=>window.editAngle===0);
 const edit=btn('EDIT'),box=await edit.boundingBox();
 assert.ok(box);
 await page.mouse.move(box.x+box.width*.38,box.y+box.height*.67);
 await page.waitForFunction(()=>window.editAngle>.16&&window.editAngle<.19);
 await page.mouse.click(box.x+box.width*.38,box.y+box.height*.67);
 assert.equal(await edit.getAttribute('aria-pressed'),'true');
 // Wait two frames so a stale angle from before the click cannot make this pass.
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
 assert.ok(await edit.evaluate(el=>el.matches(':hover')));
 assert.ok(await page.evaluate(()=>window.editAngle>.16&&window.editAngle<.19),'mode toggle cannot discard stationary mouse hover');
 await page.mouse.move(230,115);
 await page.waitForFunction(()=>window.editAngle===0);
 await edit.tap();
 assert.equal(await edit.getAttribute('aria-pressed'),'false');
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
 assert.equal(await page.evaluate(()=>window.editAngle),0,'touch activation is not a mouse rollover');
 await page.mouse.move(230,115);
 await shot('picker-full-portrait');
 await page.locator('#picker-sort-type').tap();
 assert.equal(await page.locator('#picker-sort-type').textContent(),'ID');
 await page.locator('#picker-sort-order').tap();
 assert.match(await page.locator('#picker-sort-order').textContent(),/↓/);

 await page.setViewportSize({width:1280,height:720});
 await page.locator('#picker-settings').tap();await phase('settings');
 async function measure(width,height,scratch=false){
  await page.setViewportSize({width,height});
  return page.evaluate(async({width,height,scratch})=>{
   const scale=Math.min(width/480,height/360),wantW=scratch?480*scale:width;
   const canvas=document.getElementById('settings-canvas'),box=canvas.getBoundingClientRect();
   const end=()=>{const c=canvas.__neSettings?.controls['settings-resources'];return c?box.x+c.x+c.width:0;};
   for(let i=0;i<25&&Math.abs(end()-(width+wantW)/2+11*scale)>.4;i++)
    await new Promise(requestAnimationFrame);
   const x=scratch?(width-wantW)/2:0;
   const rect=c=>[(box.x+c.x-x)/scale,c.width/scale,c.height/scale];
   const state=canvas.__neSettings;
   const tabIds=['settings-screen','settings-touch','settings-display','settings-system','settings-files','settings-ui-style','settings-account','settings-resources'];
   return {right:(end()-x)/scale,modeRight:rect(state.controls['option-mode-native'])[0]+rect(state.controls['option-mode-native'])[1],
    tabs:tabIds.map(id=>rect(state.controls[id])),
    key:rect(state.controls['rebind-1']),width:box.width};
  },{width,height,scratch});
 }
 const wide=await measure(1280,720),half=await measure(640,360);
 assert.ok(Math.abs(wide.right-629)<.2&&Math.abs(wide.modeRight-629)<.2,'tabs and display mode row reach the right content margin');
 assert.deepEqual(wide.key,[120,40,66]);
 assert.deepEqual(wide.key,half.key);
 assert.ok(wide.tabs.length>1&&wide.tabs.every((r,i)=>r.every((v,j)=>Math.abs(v-half.tabs[i][j])<.1)));
 await measure(1280,720);await shot('settings-full-wide');
 await tapSettingsControl(page,'settings-touch');assert.equal(await neSettings(page).then(s=>s.tab),'settings-touch');
 await tapSettingsControl(page,'settings-screen');await tapSettingsControl(page,'option-mode-scratch');
 await page.waitForFunction(()=>document.body.dataset.screenMode==='scratch');
 const fixed=await measure(1280,720,true);
 assert.ok(Math.abs(fixed.right-469)<.2&&Math.abs(fixed.modeRight-469)<.2);
 await shot('settings-4x3-wide');
 await tapSettingsControl(page,'settings-account');
 assert.equal((await neSettings(page)).tab,'settings-account');
 assert.ok(await settingsRow(page,'account-status'),'account tab shows its status row');
 await tapSettingsControl(page,'settings-resources');
 assert.equal((await neSettings(page)).tab,'settings-resources');
 assert.ok(await settingsRow(page,'cache-description'),'resources tab shows its cache row');
 assert.deepEqual(errors,[]);
});
