import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {wav} from './scratch-audio-fixture.mjs';
import {parseProject,parseRows,projectText,readRustLaserMap,readScratchAudio} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {tapEditorTool,setEditStyle,editorCanvas,editorSliderValue,setEditorSlider,editorToolDisabled,editorToolVisible,editorTargetPoint,editorHitState,waitEditorSaveIdle} from './editor-test-route.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH,template=process.env.RELASER_SCRATCH_TEMPLATE;
const asset='1'.repeat(32)+'.wav';
const charts=parseRows(['#Guide QA/120/0','*EASY/2','1/1/0/1/2','4/3/0/1/null',
 'line/0.5/1/0/2,3','line/1.5/2.125/50/3','line/2.5/3.5/0/null']);
const expected=[['0.5','1','0','2,3'],['2.5','3.5','0','3'],['3','3.375','50','null']];
const evidence=process.env.RELASER_GUIDE_EVIDENCE;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' moves a linked, raised Re:013 Guide on the grid and exports the saved chart',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:220000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const b=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>b.close());
 const page=await b.newPage({viewport:{width:480,height:360},reducedMotion:'reduce',hasTouch:true,acceptDownloads:true});
 const address='http://127.0.0.1:'+server.address().port,remote=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',e=>{if(e.type()==='error')t.diagnostic(e.text());});
 await page.route('**/*',r=>{
  const url=r.request().url();if(url.startsWith(address+'/'))return r.continue();
  remote.push(url);
  if(/(?:^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$|^https:\/\/ne-api\.nyaitter\.jp\/api\/relay\/scratch\/projects\/\d+\/assets\/[a-z0-9]{32}\.(?:wav|mp3)$)/.test(url))
   return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
  return r.abort();
 });
 const btn=name=>page.getByRole('button',{name,exact:true});
 const phase=p=>page.waitForFunction(n=>document.body.dataset.phase===n,p,{polling:40});
 const open=async(title,blob)=>{
  await page.goto(address);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:45000});
  await btn('PRESS START').tap();await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await btn('Manage Package').tap();await phase('nyaddon');
  await page.locator('#project').setInputFiles({name:'portable.rlmap',mimeType:'application/octet-stream',buffer:Buffer.from(await blob.arrayBuffer())});
  await phase('songs');
  await btn('EDIT').tap();await btn(title+' EASY 2 Unpackaged').tap();await phase('editor');
 };
 const exportMenu=()=>page.locator('[data-editor-export] summary').tap();
 const getDownload=async name=>{
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:60000}),btn(name).tap()]).catch(async e=>{
   t.diagnostic(await page.locator('#chart-editor > [role=status]').textContent());throw e;
  });
  return new File([await readFile(await download.path())],download.suggestedFilename());
 };
 const scratchSetup=async()=>{
  await exportMenu();await btn('Scratch (.sb3)').tap();
  if(template){
   await page.locator('[data-export-template] input[type=file]').setInputFiles(template);
   await page.locator('[data-template-rights]').check();
  }
 };
 const mode=process.env.RELASER_SCREEN_MODE??'native';
 await page.addInitScript(mode=>localStorage.setItem('rustlaser-screen-mode',mode),mode);
 await open('Guide QA',await writeNativeMap({title:'Guide QA',charts,embeddedAudio:{0:asset},files:new Map([[asset,wav]])}));
 assert.equal(await page.locator('body').getAttribute('data-screen-mode'),mode);
 const initialRequests=remote.length;
 // Editor tools are Canvas-drawn on the one hit layer; drive them by dock rect.
 const etap=id=>tapEditorTool(page,id);
 const heightValue=()=>editorSliderValue(page,'guideHeight');
 const heightHidden=()=>editorToolVisible(page,'guideHeight').then(v=>!v);
 const shot=async label=>{
  if(!evidence)return;
  await page.screenshot({caret:'initial',path:join(evidence,engine.split(' ')[0]+'-'+label+'.png')});
  t.diagnostic(label+' '+await page.evaluate(()=>Math.round(performance.now()))+' ms');
 };
 // Coordinates read independently from the original 480 × 360 stage.
 const point=async(x,y)=>{
  const r=await page.locator('#chart-editor').boundingBox(),s=Math.min(r.width/480,r.height/360);
  // Classic's grid is anchored to the bottom/right in Full; 4:3 remains centred.
  // Expected origin, scale, hit and colour are independent of the DOM controls.
  if(mode==='native'){
   // Authored 240+53 gutter, 72 right rail at all compared wide sizes.
   // Full spreads lane coordinates, not the beat axis or guide elevation.
   const wide=r.width/s-480>=85;
   const left=wide?293*s:r.width-240*s,right=wide?r.width-72*s:r.width-40*s;
   return [r.x+left+(right-left)*(x-240)/200,r.y+r.height-(360-y)*s];
  }
  return [r.x+r.width/2+(x-240)*s,r.y+r.height/2+(y-180)*s];
 };
 const tapAt=async(x,y)=>page.touchscreen.tap(...await point(x,y));
 const pixel=async(x,y)=>page.locator('#chart-editor > canvas').evaluate((canvas,[x,y])=>{
  const r=canvas.getBoundingClientRect();
  return [...canvas.getContext('2d').getImageData(Math.round((x-r.left)*canvas.width/r.width),
   Math.round((y-r.top)*canvas.height/r.height),1,1).data];
 },await point(x,y));
 const gold=[238,170,0,255],red=[255,0,0,255];
 const assertTargets=async()=>{
  // Every drawn target is hit on the one canvas: the element at each
  // target centre must be the editor canvas itself, never another element.
  for(const name of ['move','guideHeight','grid','undo','save']){
   const point=await editorTargetPoint(page,name,name==='guideHeight'?editorHitState({style:'re013',guideActive:true}):editorHitState({style:'re013'}));
   const hit=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)===document.querySelector('#chart-editor > canvas'),point);
   assert.ok(hit,name+' target obstructed');
  }
 };
 await setEditStyle(page,'re013');
 await etap('move');
 await page.mouse.move(321,158);await shot('move-tool');
 assert.deepEqual(await pixel(321,158),gold);
 await page.mouse.click(321,158);await shot('picked');
 assert.equal(await heightValue(),'50');
 assert.equal(await editorToolDisabled(page,'undo'),true);
 await page.mouse.move(384,60);await shot('moving');
 assert.deepEqual(await pixel(384,22),red);
 assert.deepEqual(await pixel(324,154),red,'incoming segment');
 assert.deepEqual(await pixel(386,64),red,'outgoing segment');
 assert.deepEqual(await pixel(390,103),red,'active line reaches the other marker');
 assert.deepEqual(await pixel(327,195),gold,'bypass segment');
 await page.mouse.click(384,60);await shot('committed');
 assert.deepEqual(await pixel(384,22),gold);
 assert.equal(await heightHidden(),true);
 await page.keyboard.press('Control+z');assert.deepEqual(await pixel(321,158),gold);
 await page.keyboard.press('Control+y');assert.deepEqual(await pixel(384,22),gold);
 await etap('undo');
 // A drag is a single history step. Escape, switching Style, and leaving
 // the grid with the pointer down must never create another entry.
 await page.mouse.move(321,158);await page.mouse.down();await page.mouse.move(384,60);await page.mouse.up();
 assert.deepEqual(await pixel(384,22),gold);
 await etap('undo');
 await page.mouse.move(321,158);await page.mouse.down();await page.mouse.move(100,60);await page.mouse.up();
 assert.equal(await heightHidden(),true);
 await page.mouse.click(321,158);await page.keyboard.down('z');await page.mouse.move(321,148);
 assert.equal(await heightValue(),'70');await page.keyboard.up('z');
 await page.keyboard.press('Escape');await phase('editor');assert.deepEqual(await pixel(321,158),gold);
 // The 2.17 hit radius is 20 stage units from the lifted point.
 await tapAt(342,158);assert.equal(await heightHidden(),true);
 await tapAt(340,158);assert.equal(await heightValue(),'50');
 await setEditorSlider(page,'guideHeight',100,editorHitState({style:'re013',guideActive:true}));
 assert.equal(await heightValue(),'100');
 await tapAt(396,195);assert.deepEqual(await pixel(396,120),gold);
 await etap('undo');assert.deepEqual(await pixel(321,158),gold);
 // A Guide over a note wins an equal-distance hit. Undo must preserve the note.
 await etap('guide');await tapAt(265,240);
 await etap('move');await tapAt(265,240);assert.equal(await editorToolVisible(page,'guideHeight'),true);
 await page.keyboard.press('Escape');await etap('undo');
 for(const other of ['ne013','nodenote']){
  await tapAt(321,158);await setEditStyle(page,other);assert.equal(await heightHidden(),true);
  await setEditStyle(page,'re013');assert.equal(await editorToolDisabled(page,'undo'),true);
 }
 // Keyboard picking starts at lane 1. Move one eighth lane and one division.
 await editorCanvas(page).focus();
 for(const key of ['ArrowUp','ArrowUp','Enter','ArrowRight','ArrowUp','Enter'])await page.keyboard.press(key);
 assert.deepEqual(await pixel(271,262),gold);
 await etap('undo');assert.equal(await editorToolDisabled(page,'undo'),true);
 for(const [width,h] of [[844,390],[412,915]]){
  await page.setViewportSize({width,height:h});
  await page.waitForFunction(w=>window.innerWidth===w&&document.querySelector('#chart-editor > canvas').width===document.querySelector('#chart-editor').clientWidth,width);
  await tapAt(321,158);await shot(width+'-picked');
  assert.equal(await heightValue(),'50');await assertTargets();
  await tapAt(384,60);await shot(width+'-committed');
  assert.deepEqual(await pixel(384,22),gold);
  if(width===844)await etap('undo');
 }
 // Keep a picked Guide across an orientation change. The drop uses
 // the new viewport, without scrolling the chart or moving a note.
 await etap('undo');await tapAt(321,158);
 await page.setViewportSize({width:844,height:390});
 await page.waitForFunction(()=>document.querySelector('#chart-editor > canvas').getBoundingClientRect().width>200);
 await tapAt(384,60);
 assert.deepEqual(await pixel(384,22),gold);
 assert.equal(await editorCanvas(page).getAttribute('data-scroll-beat'),'0');
 await page.setViewportSize({width:412,height:915});
 await page.waitForFunction(()=>document.querySelector('#chart-editor > canvas').getBoundingClientRect().width<180);
 await etap('save');await shot('save');await btn('コピーを保存').tap();
 await page.locator('[data-editor-panels]').waitFor({state:'hidden'});
 await waitEditorSaveIdle(page);
 const stored=await page.evaluate(async()=>{
  const read=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  const db=await read(indexedDB.open('rustlaser-packs'));
  try{return (await read(db.transaction('packs').objectStore('packs').getAll()))
   .map(p=>({edited:!!p.edited,guides:p.songs[0].charts[0].guides}));}finally{db.close();}
 });
 assert.deepEqual(stored.find(p=>p.edited).guides,expected);
 assert.deepEqual(stored.find(p=>!p.edited).guides,charts[0].guides);
 const verify=async(file,packet)=>{
  assert.deepEqual(packet.charts[0].guides,expected);
  assert.deepEqual(packet.charts[0].edges,[[0,1]]);
  const audio=await readScratchAudio(file,Object.values(packet.embeddedAudio)[0]);
  assert.deepEqual(Buffer.from(await audio.arrayBuffer()),wav);
 };
 await exportMenu();await shot('export');
 const native=await getDownload('Ne:Laser (.rlmap)');
 await verify(native,await readRustLaserMap(native));
 await shot('native-exported');
 if(template){
  await scratchSetup();await shot('scratch');
  assert.ok(await page.locator('.editor-export-menu').evaluate(el=>el.scrollWidth<=el.clientWidth+1),
   'Scratch template and export actions must fit without horizontal scrolling');
  const sb3=await getDownload('Scratch用に書き出す');
  await verify(sb3,parseProject(JSON.parse(await projectText(sb3))));
  t.diagnostic('saved .rlmap and .sb3 reopened with original note link and local WAV bytes');
 }
 assert.equal(remote.length,initialRequests);assert.deepEqual(errors,[]);
});
