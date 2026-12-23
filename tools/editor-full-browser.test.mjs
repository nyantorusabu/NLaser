import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {wav} from './scratch-audio-fixture.mjs';
import {readRustLaserMap} from '../web/charts.mjs';
import {editorViewport} from '../web/editor-stage.mjs';
import {noteLayoutHash} from '../web/play-records.mjs';
import {tapEditorTool,setEditStyle,editorCanvas,editorSliderValue,setEditorSlider,editorMode,editorHitState,waitEditorSaveIdle} from './editor-test-route.mjs';
import {tapPickerInfoAction} from './canvas-button-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' uses every editor feature on a phone: picker metadata, canvas panels, typed events, note inspect/links, preview, save copy, add level/song and export',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:300000},async t=>{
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
  const context=await browser.newContext({viewport:{width:412,height:915},hasTouch:true,reducedMotion:'reduce',acceptDownloads:true});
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
  await page.addInitScript(()=>{if(!localStorage.getItem('rustlaser-screen-mode'))localStorage.setItem('rustlaser-screen-mode','native');});
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:60,timeout:22000});
  const button=name=>page.getByRole('button',{name,exact:true});
  const tap=name=>button(name).tap({timeout:20000});
  // Editor tools are Canvas-drawn on the one hit layer; drive them by dock rect.
  const etap=id=>tapEditorTool(page,id);
  const statusText=()=>page.locator('#chart-editor > [role=status]').textContent();
  const panel=page.locator('[data-editor-panels]');
  const panelClose=async()=>{
   await page.locator('[data-editor-panels] .editor-panel-fixed button[aria-label="閉じる"]').click();
   await panel.waitFor({state:'hidden'});
  };
  const textbox=name=>page.getByRole('textbox',{name,exact:true});
  const packs=()=>page.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('rustlaser-packs');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
   });
   try{return await new Promise((resolve,reject)=>{
    const r=db.transaction('packs').objectStore('packs').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
   });}finally{db.close();}
  });
  const rootBox=()=>page.locator('#chart-editor').boundingBox();
  const point=async(lane,beat,style='ne013')=>{
   const layout=editorViewport(412,915,'native',style),box=await rootBox();
   const base=Number(await editorCanvas(page).getAttribute('data-scroll-beat')??0);
   return [box.x+layout.px+(layout.grid.x+(lane-.5)*layout.grid.pitch)*layout.sx,
    box.y+layout.py+(layout.grid.y-(beat-base)*layout.grid.distance)*layout.sy];
  };
  const tapCell=async(lane,beat,style='ne013')=>{const [x,y]=await point(lane,beat,style);await page.touchscreen.tap(x,y);};
  await page.goto(address);
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await phase('packs');
  await tap('Manage Package');await phase('nyaddon');
  await page.locator('#project').setInputFiles({name:'offset-grid.rlmap',mimeType:'application/json',
   buffer:await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url))});
  await phase('songs');

  // 1. Map info lives in the picker EDIT mode: song (title/BPM/offset) and difficulty (difficulty/level) panel.
  // The panel is Canvas-drawn (2026-12-23 voice item 6): its title lives
  // on the Canvas, the layer holds only the transparent inputs, and save
  // is a Canvas hit region reached through data-action-save.
  await tap('EDIT');
  await page.locator('#pick-list button[aria-label*="Offset Grid"] .pick-info').click();
  const infoLayer=page.locator('#picker-info-layer');
  await infoLayer.waitFor({state:'visible'});
  assert.equal(await page.locator('#picker-info-title-input').inputValue(),'Offset Grid');
  await page.locator('#picker-info-title-input').fill('Mobile Song');
  await page.locator('#picker-info-bpm-input').fill('140');
  await page.locator('#picker-info-offset-input').fill('-20');
  await page.locator('#picker-info-difficulty-input').fill('HARD EX');
  await page.locator('#picker-info-level-input').fill('9');
  await tapPickerInfoAction(page,'save');
  await infoLayer.waitFor({state:'hidden'});
  // Launch the editor from the edited row: the Map row opens its
  // difficulty screen, and in EDIT mode the difficulty row opens the
  // editor for that chart.
  await page.getByRole('button',{name:/Mobile Song HARD EX 9/}).first().tap();await phase('difficulty');
  await page.locator('#pick-list').evaluate(list=>list.firstElementChild.click());await phase('editor');
  assert.match(await page.locator('#chart-editor-title').textContent(),/Mobile Song \/ HARD EX/);

  // Map info is edited inside the editor: title/BPM/offset/difficulty/level, with undo.
  await etap('meta');
  await panel.waitFor({state:'visible'});
  assert.equal(await textbox('曲名').inputValue(),'Mobile Song');
  assert.equal(await textbox('BPM').inputValue(),'140');
  assert.equal(await textbox('初期 offset').inputValue(),'-20');
  await textbox('レベル').fill('10');
  await tap('適用');
  assert.equal(await textbox('レベル').inputValue(),'10');
  await panelClose();

  // Re:013 is an on-chart tool, not the Ne:013 bulk event sheet.
  await setEditStyle(page,'re013');
  const targetAt=async(type,beat)=>{
   // Event tracks are Canvas-drawn hit targets; take the track's x from
   // the hit layer and the beat's y from the grid geometry.
   const point=await page.evaluate(async({type})=>{
    const {editorViewport,editorHitTargets}=await import('./editor-stage.mjs');
    const root=document.querySelector('#chart-editor');
    const rect=root.getBoundingClientRect();
    const mode=document.querySelector('#chart-editor > canvas').dataset.editorMode||'addevent';
    const layout=editorViewport(rect.width,rect.height,document.body.dataset.screenMode||'scratch','re013');
    const target=editorHitTargets(layout,{style:'re013',mode,guideActive:false,previewing:false,
     confirming:false,saving:false,modVisible:false,exportOpen:false,recordingBusy:false,
     canUndo:true,canRedo:true,selectedCount:99,recordingAvailable:true,
     eventCounts:{tempo:1,speed:1,camera:1,colors:1}}).find(t=>t.id===type);
    if(!target)throw new Error('no event track '+type+' in mode '+mode);
    const [x,,w]=target.rect,{px,py,sx,sy}=layout;
    return {x:rect.left+px+(x+w/2)*sx};
   },{type});
   const root=await rootBox();
   const l=editorViewport(412,915,'native','re013');
   await page.touchscreen.tap(point.x,root.y+l.py+(l.grid.y-beat*l.grid.distance)*l.sy);
  };
  await etap('events');
  assert.equal(await panel.isVisible(),false);
  await targetAt('tempo',2);
  await targetAt('speed',2);
  await targetAt('camera',2);
  await targetAt('colors',2);
  await etap('inspect');
  await targetAt('tempo',2);
  await panel.waitFor({state:'visible'});
  // Re:LASER style 360x270 inspector window title and typed BPM editor
  assert.equal(await textbox('拍').inputValue(),'2');
  assert.equal(await textbox('BPM').inputValue(),'140');
  await textbox('BPM').fill('190');
  await tap('適用');
  await panel.waitFor({state:'hidden'});
  await targetAt('tempo',2);
  await panel.waitFor({state:'visible'});
  assert.equal(await textbox('BPM').inputValue(),'190');
  await panelClose();
  await targetAt('camera',2);
  await panel.waitFor({state:'visible'});
  assert.equal(await panel.getByRole('button',{name:'うごく',exact:true}).getAttribute('aria-pressed'),'true');
  assert.equal(await panel.getByRole('textbox').count(),8);
  await panel.getByRole('button',{name:'そこにいく',exact:true}).tap();
  assert.equal(await panel.getByRole('button',{name:'そこにいく',exact:true}).getAttribute('aria-pressed'),'true');
  await panelClose();
  await targetAt('colors',2);
  await panel.waitFor({state:'visible'});
  assert.equal(await panel.getByRole('textbox').count(),5);
  await panelClose();
  await etap('events');
  for(const type of ['tempo','speed','camera','colors'])await targetAt(type,2);
  await etap('inspect');
  await targetAt('tempo',2);
  assert.equal(await panel.isVisible(),false,'tapping the occupied grid cell again deleted only that event');
  await etap('guide');
  assert.equal(await editorMode(page),'guide');
  assert.equal(await panel.isVisible(),false);
  const [guideX,guideY]=await point(2.125,1.5,'re013');
  const canvasPixel=(px,py)=>page.locator('#chart-editor > canvas').evaluate((canvas,{x,y})=>{
   const rect=canvas.getBoundingClientRect(),ctx=canvas.getContext('2d');
   return [...ctx.getImageData(Math.round((x-rect.left)*canvas.width/rect.width),
    Math.round((y-rect.top)*canvas.height/rect.height),1,1).data];
  },{x:px,y:py});
  const guidePixel=()=>canvasPixel(guideX,guideY);
  await page.touchscreen.tap(guideX,guideY);
  assert.deepEqual(await guidePixel(),[238,170,0,255],'fractional guide is painted at its input position');
  await etap('undo');
  assert.notDeepEqual(await guidePixel(),[238,170,0,255]);
  await etap('redo');
  assert.deepEqual(await guidePixel(),[238,170,0,255]);
  const [endX,endY]=await point(3.5,2.5,'re013');
  await page.touchscreen.tap(endX,endY);
  await etap('link');
  await page.touchscreen.tap(endX,endY);
  assert.deepEqual(await canvasPixel(endX,endY),[255,0,0,255]);
  // A different object type is not a valid target.
  await tapCell(1,1,'re013');
  assert.deepEqual(await canvasPixel(endX,endY),[238,170,0,255]);
  const middle=()=>canvasPixel((guideX+endX)/2,(guideY+endY)/2);
  await page.touchscreen.tap(endX,endY);
  await page.touchscreen.tap(guideX,guideY);
  assert.deepEqual(await middle(),[238,170,0,255],'reverse taps create the earlier-to-later link');
  await page.touchscreen.tap(guideX,guideY);
  await page.touchscreen.tap(endX,endY);
  assert.notDeepEqual(await middle(),[238,170,0,255],'selecting the same pair removes the link');
  await etap('undo');
  assert.deepEqual(await middle(),[238,170,0,255]);
  await page.touchscreen.tap(guideX,guideY);
  await page.touchscreen.tap(guideX,guideY);
  assert.notDeepEqual(await middle(),[238,170,0,255],'selecting the head twice clears its outgoing links');
  // The same tool links note silhouettes, not just their centers.
  const [noteX,noteY]=await point(1,1,'re013'), [tailX,tailY]=await point(2,2,'re013');
  await page.touchscreen.tap(noteX,noteY);
  assert.deepEqual(await canvasPixel(noteX,noteY),[255,0,0,255]);
  const classicLayout=editorViewport(412,915,'native','re013');
  const lanePitch=classicLayout.grid.pitch*classicLayout.sx;
  await page.touchscreen.tap(tailX+lanePitch*.42,tailY);
  const noteLinkPixel=()=>canvasPixel((noteX+tailX)/2,(noteY+tailY)/2);
  const [red,,blue]=await noteLinkPixel();
  assert.ok(blue>red+40,'the note plate edge is a valid link target');
  await page.touchscreen.tap(tailX,tailY);
  await page.touchscreen.tap(noteX,noteY);
  const [resetRed,,resetBlue]=await noteLinkPixel();
  assert.equal(resetRed,resetBlue,'the same note pair toggles its line off');
  await page.touchscreen.tap(noteX,noteY);
  await page.touchscreen.tap(noteX,noteY);
  const [clearRed,,clearBlue]=await noteLinkPixel();
  assert.equal(clearRed,clearBlue);
  await etap('guide');
  await page.touchscreen.tap(endX,endY);
  await page.touchscreen.tap(guideX,guideY);
  await etap('note');
  assert.notDeepEqual(await guidePixel(),[238,170,0,255]);

  await etap('guide');
  // The guide height slider is Canvas-drawn; its value is observable on
  // the canvas and set by tapping the drawn track.
  await setEditorSlider(page,'guideHeight',50,editorHitState({style:'re013',guideActive:true}));
  assert.equal(await editorSliderValue(page,'guideHeight'),50,'touch can select placement height');
  const stageScale=editorViewport(412,915,'native','re013').sy;
  const raisedGuide=()=>canvasPixel(guideX,guideY-37.5*stageScale);
  await page.touchscreen.tap(guideX,guideY);
  assert.deepEqual(await raisedGuide(),[238,170,0,255],'painted marker is raised from its snapped beat');
  // Home on the focused slider resets it, as a native range input would.
  await editorCanvas(page).focus();
  for(let i=0;i<30;i++){
   if((await editorCanvas(page).getAttribute('aria-label'))?.includes('ガイドの高さ'))break;
   await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Home');
  assert.equal(await editorSliderValue(page,'guideHeight'),0);
  await page.touchscreen.tap(guideX,guideY);
  assert.deepEqual(await guidePixel(),[238,170,0,255]);
  assert.deepEqual(await raisedGuide(),[238,170,0,255],'same beat/lane can hold independent guide heights');
  await page.touchscreen.tap(guideX,guideY);
  await page.mouse.move(guideX,guideY);
  await editorCanvas(page).focus();
  await page.keyboard.down('z');
  await page.mouse.move(guideX,guideY-25*stageScale);
  await page.keyboard.up('z');
  assert.equal(await editorSliderValue(page,'guideHeight'),50,'Z and relative upward mouse travel adjust height');
  await page.touchscreen.tap(guideX,guideY);
  await etap('note');
  assert.notDeepEqual(await raisedGuide(),[238,170,0,255],'tapping at the chosen height removes only that guide');
  await setEditStyle(page,'ne013');
  // The guide tool and its height slider are visible in Ne:013 too, not hidden by default.
  await etap('guide');
  assert.equal(await editorMode(page),'guide');
  await setEditorSlider(page,'guideHeight',50,editorHitState({guideActive:true}));
  assert.equal(await editorSliderValue(page,'guideHeight'),50,'guide height is settable in Ne:013 too');
  await etap('guide');
  assert.equal(await editorMode(page),'note');

  // 2. Event editing: typed GUI cards. Every value is entered through a real control.
  await etap('events');
  await panel.waitFor({state:'visible'});
  const tab=name=>panel.getByRole('button',{name:new RegExp('^'+name+' \\d+件$')});
  const addEvent=async(name,fill)=>{
   await tab(name).click();
   await panel.getByRole('button',{name:new RegExp('^＋ '+name+' を追加$')}).click();
   await fill();
   await tap('適用');
  };
  await addEvent('BPM',async()=>{await textbox('拍').fill('4');await textbox('BPM').fill('180');});
  await addEvent('Speed',async()=>{await textbox('拍').fill('2');await textbox('速度').fill('0');});
  await addEvent('Speed',async()=>{await textbox('拍').fill('3');await textbox('速度').fill('-1');});
  await addEvent('Speed',async()=>{await textbox('拍').fill('5');await textbox('速度').fill('99999');});
  await tab('Camera').click();
  await panel.getByRole('button',{name:/^＋ Camera を追加$/}).click();
  await panel.getByRole('button',{name:'そこにいく',exact:true}).tap();
  await textbox('拍').fill('5');await textbox('長さ').fill('1');
  await tap('適用');
  await tab('Color').click();
  await panel.getByRole('button',{name:/^＋ Color を追加$/}).click();
  await textbox('拍').fill('6');await textbox('長さ').fill('2');
  await textbox('レーンの色コード').fill('255');await page.keyboard.press('Enter');
  await textbox('ノーツの色コード').fill('0');await page.keyboard.press('Enter');
  // palette / HSV controls exist in the Color GUI
  assert.ok(await panel.getByRole('button',{name:'パレット色 1',exact:true}).count()===1);
  assert.ok(await panel.getByRole('slider',{name:'色相 H',exact:true}).count()===1);
  assert.ok(await panel.getByRole('slider',{name:'彩度 S',exact:true}).count()===1);
  assert.ok(await panel.getByRole('slider',{name:'明度 V',exact:true}).count()===1);
  await tap('適用');
  // Guides through the same GUI
  await addEvent('Guide',async()=>{await textbox('拍').fill('9');await textbox('レーン').fill('4');await textbox('高さ').fill('80');});
  await addEvent('Guide',async()=>{await textbox('拍').fill('7');await textbox('レーン').fill('2');await textbox('高さ').fill('10');});
  await addEvent('Guide',async()=>{await textbox('拍').fill('8');await textbox('レーン').fill('3');await textbox('高さ').fill('40');});
  // The list is sorted by beat: edit the 3rd card (9/4/80 -> 6/4/80), then delete the last (8/3/40).
  await tab('Guide').click();
  await panel.getByRole('button',{name:'Guide 3 を編集',exact:true}).click();
  await textbox('拍').fill('6');
  await tap('適用');
  await panel.getByRole('button',{name:'Guide 3 を削除',exact:true}).tap();
  const expectedGuides=[['6','4','80','null'],['7','2','10','null']];
  await tab('BPM').click();
  assert.match(await tab('BPM').getAttribute('aria-label'),/BPM 1件/);
  await panel.getByRole('button',{name:'BPM 1 を編集',exact:true}).click();
  await textbox('BPM').fill('190');
  await tap('適用');
  await panelClose();

  // 3. Note inspect: typed width/height; NODENOTE width snap; link via the one-button link tool.
  await etap('selectNotes');
  const [n1x,n1y]=await point(1,1);
  await page.touchscreen.tap(n1x,n1y);
  await etap('inspect');
  await panel.waitFor({state:'visible'});
  assert.equal(await textbox('幅').inputValue(),'1');
  await textbox('幅').fill('1.5');
  await textbox('高さ').fill('10');
  await tap('適用');
  await panelClose();
  // One-button link tool: first tap sets the origin, second tap toggles the pair.
  await etap('link');
  const [n2x,n2y]=await point(2,2);
  await page.touchscreen.tap(n1x,n1y);
  await page.touchscreen.tap(n2x,n2y);
  await etap('note');
  await setEditStyle(page,'nodenote');
  await etap('selectNotes');
  {const [ndx,ndy]=await point(1,1,'nodenote');await page.touchscreen.tap(ndx,ndy);}
  await etap('inspect');
  await panel.waitFor({state:'visible'});
  await panel.getByRole('button',{name:'幅 2',exact:true}).tap();
  assert.equal(await panel.getByRole('textbox',{name:'幅',exact:true}).inputValue(),'2');
  await panelClose();
  await setEditStyle(page,'ne013');

  // 4. Preview from the edit position and from the start, then return to editing.
  await page.locator('#chart-editor-recording-file').setInputFiles({name:'tone.wav',mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(()=>document.querySelector('#chart-editor-recording-name')?.textContent==='tone.wav');
  // Preview status may be short (the fixture is 1 second); wait on the observable status change.
  await etap('playHere');
  await page.waitForFunction(()=>/試聴中|試聴を準備中/.test(document.querySelector('#chart-editor > [role=status]').textContent),undefined,{timeout:8000});
  await etap('playHere');
  await page.waitForFunction(()=>!document.querySelector('#chart-editor > [role=status]').textContent.includes('試聴中'));
  await etap('playStart');
  await page.waitForFunction(()=>/試聴中|試聴を準備中/.test(document.querySelector('#chart-editor > [role=status]').textContent),undefined,{timeout:8000});
  await etap('playStart');
  await page.waitForFunction(()=>!document.querySelector('#chart-editor > [role=status]').textContent.includes('試聴中'));
  assert.ok(!(await statusText()).includes('試聴中'));

  // 5. Save copy naming and collision avoidance; overwrite keeps the same pack.
  await etap('save');await panel.waitFor({state:'visible'});
  await tap('コピーを保存');
  await panel.waitFor({state:'hidden'});
  await waitEditorSaveIdle(page);
  let stored=await packs();
  const copy1=stored.find(p=>p.title==='Mobile Song - cpy');
  assert.ok(copy1&&copy1.edited);
  assert.equal(copy1.songs[0].charts[0].notes.length,4);
  assert.equal(copy1.songs[0].charts[0].edges.length,1);
  assert.equal(copy1.songs[0].charts[0].notes[0].width,2);
  assert.equal(copy1.songs[0].charts[0].notes[0].height,10);
  const sourcePack=stored.find(p=>!p.edited&&p.songs?.[0]?.title==='Mobile Song');
  assert.equal(sourcePack.songs[0].charts[0].notes.length,4);
  assert.equal(sourcePack.songs[0].charts[0].edges.length,0);
  // Add a note and save another copy: the name gets a collision suffix.
  await etap('note');
  await etap('later');
  await etap('later');
  await tapCell(1,5);
  await etap('save');await panel.waitFor({state:'visible'});await tap('コピーを保存');
  await panel.waitFor({state:'hidden'});
  await waitEditorSaveIdle(page);
  stored=await packs();
  const copy2=stored.find(p=>p.title==='Mobile Song - cpy 2');
  assert.ok(copy2&&copy2.edited);
  assert.equal(copy2.songs[0].charts[0].notes.length,5);
  assert.equal((await packs()).find(p=>p.title==='Mobile Song - cpy').songs[0].charts[0].notes.length,4);
  // Overwrite: same pack id/count, notes updated.
  await tapCell(2,5);
  await etap('save');await panel.waitFor({state:'visible'});await tap('上書き保存');
  await panel.waitFor({state:'hidden'});
  await waitEditorSaveIdle(page);
  stored=await packs();
  assert.equal(stored.filter(p=>p.edited&&p.title?.startsWith('Mobile Song - cpy')).length,2);
  assert.equal(stored.find(p=>p.title==='Mobile Song - cpy 2').songs[0].charts[0].notes.length,6);
  const editedChart=stored.find(p=>p.title==='Mobile Song - cpy 2').songs[0].charts[0];
  assert.deepEqual(editedChart.guides,expectedGuides);

  // 6. Export .rlmap on a phone: every edited field, event and link survives.
  await etap('export');
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:60000}),tap('Ne:Laser (.rlmap)')]);
  const exportedFile=new File([await readFile(await download.path())],download.suggestedFilename());
  const exported=(await readRustLaserMap(exportedFile)).charts[0];
  assert.equal(exported.title,'Mobile Song');assert.equal(exported.difficulty,'HARD EX');assert.equal(exported.level,'10');
  assert.equal(exported.bpm,140);assert.equal(exported.offset,-20);
  assert.deepEqual(exported.tempo,[[4,190]]);
  assert.deepEqual(exported.speed,[[2,0],[3,-1],[5,99999]]);
  assert.equal(exported.camera.length,1);assert.equal(exported.colors.length,1);assert.deepEqual(exported.guides,expectedGuides);
  assert.equal(exported.notes.length,6);assert.equal(exported.edges.length,1);
  assert.equal(exported.notes[0].width,2);assert.equal(exported.notes[0].height,10);assert.equal(exported.notes[0].links.length,1);
  // A short phone screen still reaches the export controls.
  await page.setViewportSize({width:412,height:560});
  await etap('export');
  const nativeExport=await button('Ne:Laser (.rlmap)').boundingBox();
  assert.ok(nativeExport&&nativeExport.y>=0&&nativeExport.y+nativeExport.height<=560+1,JSON.stringify(nativeExport));
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:412,height:915});

  // 7. Edited-chart records use the note layout hash and stay separate from the source key.
  const keys=await page.evaluate(async chart=>{
   const m=await import('./play-records.mjs');
   const song={title:chart.title,charts:[chart]};
   const edited=m.playRecordKey('local:edit:test',song,chart,null,{edited:true});
   const legacy=m.playRecordKey('local:edit:test',song,chart);
   return {edited,legacy,hash:m.noteLayoutHash(chart)};
  },editedChart);
  assert.ok(keys.edited.includes(keys.hash)&&keys.edited.includes('edited'));
  assert.notEqual(keys.edited,keys.legacy);
  assert.equal(keys.hash,noteLayoutHash(editedChart));

  // 8. Back to the picker, then add a level and a song from blank drafts.
  await etap('back');
  if(await button('保存せずに戻る').isVisible().catch(()=>false))await tap('保存せずに戻る');
  await phase('songs');
  // Add Level is opened from a package's song list (built-in Re:LASER package).
  {
   const packsBtn=page.getByRole('button',{name:'Pack一覧を開く',exact:true});
   if(await packsBtn.isVisible().catch(()=>false))await packsBtn.click();
   else await page.keyboard.press('Escape');
  }
  await phase('packs');
  await tap('Re:LASER');await phase('songs');
  await tap('EDIT');await page.getByRole('button',{name:/^ライアーダンサー/}).first().tap();await phase('difficulty');
  await tap('+ 難易度を追加');await phase('editor');
  assert.match(await page.locator('#chart-editor-title').textContent(),/ライアーダンサー \/ NEW LEVEL/);
  await tapCell(3,2);
  await etap('save');await panel.waitFor({state:'visible'});await tap('上書き保存');
  await panel.waitFor({state:'hidden'});
  await waitEditorSaveIdle(page);
  stored=await packs();
  const addedLevel=stored.find(p=>p.title==='ライアーダンサー（編集コピー）');
  assert.ok(addedLevel);
  assert.equal(addedLevel.songs[0].charts[0].difficulty,'NEW LEVEL');
  assert.equal(addedLevel.songs[0].charts[0].notes.length,1);
  await etap('back');await phase('difficulty');
  await page.keyboard.press('Escape');await phase('songs');
  await tap('EDIT');await tap('+ 新しい曲');await phase('editor');
  assert.match(await page.locator('#chart-editor-title').textContent(),/新しい曲 \/ NORMAL/);
  await tapCell(2,1);
  await etap('save');await panel.waitFor({state:'visible'});await tap('上書き保存');
  await panel.waitFor({state:'hidden'});
  await waitEditorSaveIdle(page);
  stored=await packs();
  assert.ok(stored.find(p=>p.title==='新しい曲'));
  assert.equal(stored.find(p=>p.title==='新しい曲').songs[0].charts[0].notes.length,1);
  // Everything stays after a reload.
  await page.reload();
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  stored=await packs();
  for(const title of ['Mobile Song - cpy','Mobile Song - cpy 2','ライアーダンサー（編集コピー）','新しい曲'])
   assert.ok(stored.find(p=>p.title===title),title);
  assert.equal(stored.find(p=>p.title==='Mobile Song - cpy').songs[0].charts[0].notes.length,4);
  assert.deepEqual(problems,[]);
});
