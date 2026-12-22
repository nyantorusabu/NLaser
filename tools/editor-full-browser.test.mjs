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

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' uses every editor feature on a phone: metadata, events, note inspect/links, preview, save copy, add level/song and export',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:240000},async t=>{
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
   if(/^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$/.test(url))
    return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
   return r.abort();
  });
  await page.addInitScript(()=>{if(!localStorage.getItem('rustlaser-screen-mode'))localStorage.setItem('rustlaser-screen-mode','native');});
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:60,timeout:22000});
  const button=name=>page.getByRole('button',{name,exact:true});
  const tap=name=>button(name).tap({timeout:20000});
  const statusText=()=>page.locator('#chart-editor > [role=status]').textContent();
  const sheet=page.locator('[data-editor-sheet]');
  const sheetClose=()=>page.locator('[data-editor-sheet] [data-sheet-close]').click();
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
   const base=Number(await page.locator('[data-tool=grid]').getAttribute('data-scroll-beat')??0);
   return [box.x+layout.px+(layout.grid.x+(lane-.5)*layout.grid.pitch)*layout.sx,
    box.y+layout.py+(layout.grid.y-(beat-base)*layout.grid.distance)*layout.sy];
  };
  const tapCell=async(lane,beat,style='ne013')=>{const [x,y]=await point(lane,beat,style);await page.touchscreen.tap(x,y);};
  await page.goto(address);
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await tap('Manage Package');await phase('nyaddon');
  await page.locator('#project').setInputFiles({name:'offset-grid.rlmap',mimeType:'application/json',
   buffer:await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url))});
  await phase('songs');
  await tap('EDIT');await tap('Offset Grid EASY 1 Unpackaged');await phase('editor');

  // 1. Metadata: Map name, difficulty name, level, BPM and initial offset.
  await tap('Map情報');
  await sheet.waitFor({state:'visible'});
  await page.locator('#editor-sheet-title').waitFor();
  assert.equal(await page.locator('#editor-sheet-title').textContent(),'Map情報');
  await page.locator('#sheet-title-input').fill('Mobile Song');
  await page.locator('#sheet-difficulty-input').fill('HARD EX');
  await page.locator('#sheet-level-input').fill('9');
  await page.locator('#sheet-bpm-input').fill('140');
  await page.locator('#sheet-offset-input').fill('-20');
  await tap('適用');
  assert.match(await page.locator('.editor-sheet-status').textContent(),/更新/);
  await sheetClose();

  // Re:013 is an on-chart tool, not the Ne:013 bulk event sheet.
  const style=page.getByRole('combobox',{name:'Edit Style'});
  await style.selectOption('re013');
  const classicTrack=name=>page.locator('[data-event-track="'+name+'"]');
  const targetAt=async(type,beat)=>{
   const b=await classicTrack(type).boundingBox(),root=await rootBox();
   const l=editorViewport(412,915,'native','re013');
   await page.touchscreen.tap(b.x+b.width/2,root.y+l.py+(l.grid.y-beat*l.grid.distance)*l.sy);
  };
  await tap('イベントを置く');
  assert.equal(await sheet.isVisible(),false);
  await targetAt('tempo',2);
  await targetAt('speed',2);
  await targetAt('camera',2);
  await targetAt('colors',2);
  await tap('ノーツ・イベントを選んで編集');
  await targetAt('tempo',2);
  assert.match(await page.locator('#editor-sheet-title').textContent(),/BPM.*2拍/);
  assert.equal(await sheet.locator('input').nth(1).inputValue(),'140');
  await sheet.locator('input').nth(1).fill('190');
  await tap('適用');
  await targetAt('tempo',2);
  assert.equal(await sheet.locator('input').nth(1).inputValue(),'190');
  await sheetClose();
  await targetAt('camera',2);
  assert.equal(await sheet.getByRole('combobox').inputValue(),'move');
  assert.equal(await sheet.locator('input').count(),8);
  await sheetClose();
  await targetAt('colors',2);
  assert.equal(await sheet.locator('input').count(),5);
  await sheetClose();
  await tap('イベントを置く');
  for(const type of ['tempo','speed','camera','colors'])await targetAt(type,2);
  await tap('ノーツ・イベントを選んで編集');
  await targetAt('tempo',2);
  assert.equal(await sheet.isVisible(),false,'tapping the occupied grid cell again deleted only that event');
  await tap('ガイドを置く・消す');
  assert.equal(await button('ガイドを置く・消す').getAttribute('aria-pressed'),'true');
  assert.equal(await sheet.isVisible(),false);
  const [guideX,guideY]=await point(2.125,1.5,'re013');
  const canvasPixel=(px,py)=>page.locator('#chart-editor > canvas').evaluate((canvas,{x,y})=>{
   const rect=canvas.getBoundingClientRect(),ctx=canvas.getContext('2d');
   return [...ctx.getImageData(Math.round((x-rect.left)*canvas.width/rect.width),
    Math.round((y-rect.top)*canvas.height/rect.height),1,1).data];
  },{x:px,y:py});
  const guidePixel=()=>canvasPixel(guideX,guideY);
  await page.touchscreen.tap(guideX,guideY);
  assert.deepEqual(await guidePixel(),[238,170,0,255],'fractional guide is painted at its input position');
  await tap('元に戻す');
  assert.notDeepEqual(await guidePixel(),[238,170,0,255]);
  await tap('やり直す');
  assert.deepEqual(await guidePixel(),[238,170,0,255]);
  const [endX,endY]=await point(3.5,2.5,'re013');
  await page.touchscreen.tap(endX,endY);
  await tap('ノーツ・ガイドをつなぐ');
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
  await tap('元に戻す');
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
  await tap('ガイドを置く・消す');
  await page.touchscreen.tap(endX,endY);
  await page.touchscreen.tap(guideX,guideY);
  // Switching back to note mode hides the guide cursor preview.
  await tap('ノーツを置く・消す');
  assert.notDeepEqual(await guidePixel(),[238,170,0,255]);

  await tap('ガイドを置く・消す');
  const heightSlider=page.getByRole('slider',{name:'ガイドの高さ',exact:true});
  const heightBox=await heightSlider.boundingBox();
  await page.touchscreen.tap(heightBox.x+heightBox.width/2,heightBox.y+heightBox.height/2);
  assert.equal(await heightSlider.inputValue(),'50','touch can select placement height');
  const stageScale=editorViewport(412,915,'native','re013').sy;
  const raisedGuide=()=>canvasPixel(guideX,guideY-37.5*stageScale);
  await page.touchscreen.tap(guideX,guideY);
  assert.deepEqual(await raisedGuide(),[238,170,0,255],'painted marker is raised from its snapped beat');
  await heightSlider.press('Home');
  assert.equal(await heightSlider.inputValue(),'0');
  await page.touchscreen.tap(guideX,guideY);
  assert.deepEqual(await guidePixel(),[238,170,0,255]);
  assert.deepEqual(await raisedGuide(),[238,170,0,255],'same beat/lane can hold independent guide heights');
  await page.touchscreen.tap(guideX,guideY);
  await page.mouse.move(guideX,guideY);
  await page.locator('[data-tool=grid]').focus();
  await page.keyboard.down('z');
  await page.mouse.move(guideX,guideY-25*stageScale);
  await page.keyboard.up('z');
  assert.equal(await heightSlider.inputValue(),'50','Z and relative upward mouse travel adjust height');
  await page.touchscreen.tap(guideX,guideY);
  await tap('ノーツを置く・消す');
  assert.notDeepEqual(await raisedGuide(),[238,170,0,255],'tapping at the chosen height removes only that guide');
  await style.selectOption('ne013');
  assert.equal(await heightSlider.count(),0);
  assert.equal(await button('ガイドを置く・消す').count(),0);

  // 2. Event editing: BPM, speed (stop/reverse/jump), camera, colour and guide rows.
  await tap('イベント編集');await sheet.waitFor({state:'visible'});
  const addNumber=async(beat,value)=>{
   await page.locator('input[aria-label="追加する拍"]').fill(String(beat));
   await page.locator('input[aria-label="追加する値"]').fill(String(value));
   await tap('追加');
  };
  const addRaw=async(raw)=>{
   await page.locator('input[aria-label="追加するイベント行"]').fill(raw);
   await tap('追加');
  };
  await addNumber(4,180);
  await page.locator('.sheet-tabs button',{hasText:'Speed'}).click();
  await addNumber(2,0);await addNumber(3,-1);await addNumber(5,99999);
  await page.locator('.sheet-tabs button',{hasText:'Camera'}).click();await addRaw('5/1/abs');
  await page.locator('.sheet-tabs button',{hasText:'Color'}).click();await addRaw('6/2/null/255/0');
  await page.locator('.sheet-tabs button',{hasText:'Guide'}).click();
  await addRaw('9/4/80/null');await addRaw('7/2/10/1');await addRaw('8/3/40/null');
  const guideRows=sheet.locator('.editor-sheet-list .editor-sheet-item');
  const guideValues=()=>guideRows.locator('input').evaluateAll(fields=>fields.map(field=>field.value));
  assert.deepEqual(await guideValues(),['7/2/10/3','8/3/40/null','9/4/80/null']);
  await guideRows.nth(2).locator('input').fill('6/4/80/null');
  await guideRows.nth(2).getByRole('button',{name:'更新',exact:true}).click();
  assert.deepEqual(await guideValues(),['6/4/80/null','7/2/10/1','8/3/40/null']);
  await guideRows.nth(2).getByRole('button',{name:'削除',exact:true}).click();
  const expectedGuides=[['6','4','80','null'],['7','2','10','1']];
  assert.deepEqual(await guideValues(),expectedGuides.map(row=>row.join('/')));
  await page.locator('.sheet-tabs button',{hasText:'BPM'}).click();
  assert.match(await page.locator('.sheet-tabs button',{hasText:'BPM'}).textContent(),/BPM \(1\)/);
  const bpmRow=page.locator('.editor-sheet-item').first();
  await bpmRow.locator('input[aria-label="BPM"]').fill('190');
  await bpmRow.getByRole('button',{name:'更新',exact:true}).click();
  await sheetClose();

  // 3. Note inspect: width/height edit, link creation, NODENOTE width snap.
  await tap('選択');
  const [n1x,n1y]=await point(1,1);
  await page.touchscreen.tap(n1x,n1y);
  await tap('ノーツ属性・リンク');await sheet.waitFor({state:'visible'});
  assert.equal(await page.locator('#sheet-note-width').inputValue(),'1');
  await page.locator('#sheet-note-width').fill('1.5');
  await page.locator('#sheet-note-height').fill('10');
  await tap('適用');
  assert.match(await page.locator('.editor-sheet-status').textContent(),/更新/);
  await page.locator('select[aria-label="リンク先のノーツ"]').selectOption('2');
  await tap('リンクを追加');
  assert.match(await page.locator('.editor-sheet-body').textContent(),/リンク元 →/);
  await sheetClose();
  await page.locator('select[data-tool=editStyle]').selectOption('nodenote');
  await tap('ノーツ属性・リンク');await sheet.waitFor({state:'visible'});
  await tap('幅 2');
  assert.match(await page.locator('.editor-sheet-status').textContent(),/更新/);
  await sheetClose();
  await page.locator('select[data-tool=editStyle]').selectOption('ne013');

  // 4. Preview from the edit position and from the start, then return to editing.
  await page.locator('#chart-editor-recording-file').setInputFiles({name:'tone.wav',mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(()=>document.querySelector('#chart-editor-recording-name')?.textContent==='tone.wav');
  await tap('この位置から試聴');
  await page.waitForFunction(()=>document.querySelector('#chart-editor > [role=status]').textContent.includes('試聴中'),{timeout:8000});
  await tap('この位置から試聴');
  await page.waitForFunction(()=>!document.querySelector('#chart-editor > [role=status]').textContent.includes('試聴中'));
  await tap('先頭から試聴');
  await page.waitForFunction(()=>document.querySelector('#chart-editor > [role=status]').textContent.includes('先頭 から試聴中'),{timeout:8000});
  await tap('先頭から試聴');
  await page.waitForFunction(()=>!document.querySelector('#chart-editor > [role=status]').textContent.includes('試聴中'));
  assert.ok(!(await statusText()).includes('試聴中'));

  // 5. Save copy naming and collision avoidance; overwrite keeps the same pack.
  await tap('Mapを保存');await sheet.waitFor({state:'visible'});
  await tap('コピーを保存');
  await sheet.waitFor({state:'hidden'});
  await page.waitForFunction(()=>!document.querySelector('[data-tool=save]').disabled);
  let stored=await packs();
  const copy1=stored.find(p=>p.title==='Mobile Song - cpy');
  assert.ok(copy1&&copy1.edited);
  assert.equal(copy1.songs[0].charts[0].notes.length,4);
  assert.equal(copy1.songs[0].charts[0].edges.length,1);
  assert.equal(copy1.songs[0].charts[0].notes[0].width,2);
  assert.equal(copy1.songs[0].charts[0].notes[0].height,10);
  const sourcePack=stored.find(p=>!p.edited);
  assert.equal(sourcePack.songs[0].charts[0].notes.length,4);
  assert.equal(sourcePack.songs[0].charts[0].edges.length,0);
  // Add a note and save another copy: the name gets a collision suffix.
  await tap('ノーツを置く・消す');
  await page.locator('[data-tool=later]').tap();
  await page.locator('[data-tool=later]').tap();
  await tapCell(1,5);
  await tap('Mapを保存');await sheet.waitFor({state:'visible'});await tap('コピーを保存');
  await sheet.waitFor({state:'hidden'});
  await page.waitForFunction(()=>!document.querySelector('[data-tool=save]').disabled);
  stored=await packs();
  const copy2=stored.find(p=>p.title==='Mobile Song - cpy 2');
  assert.ok(copy2&&copy2.edited);
  assert.equal(copy2.songs[0].charts[0].notes.length,5);
  assert.equal((await packs()).find(p=>p.title==='Mobile Song - cpy').songs[0].charts[0].notes.length,4);
  // Overwrite: same pack id/count, notes updated.
  await tapCell(2,5);
  await tap('Mapを保存');await sheet.waitFor({state:'visible'});await tap('上書き保存');
  await sheet.waitFor({state:'hidden'});
  await page.waitForFunction(()=>!document.querySelector('[data-tool=save]').disabled);
  stored=await packs();
  assert.equal(stored.filter(p=>p.edited).length,2);
  assert.equal(stored.find(p=>p.title==='Mobile Song - cpy 2').songs[0].charts[0].notes.length,6);
  const editedChart=stored.find(p=>p.title==='Mobile Song - cpy 2').songs[0].charts[0];
  assert.deepEqual(editedChart.guides,expectedGuides);

  // 6. Export .rlmap on a phone: every edited field, event and link survives.
  await page.locator('[data-editor-export] summary').tap();
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:60000}),tap('Ne:Laser (.rlmap)')]);
  const exportedFile=new File([await readFile(await download.path())],download.suggestedFilename());
  const exported=(await readRustLaserMap(exportedFile)).charts[0];
  assert.equal(exported.title,'Mobile Song');assert.equal(exported.difficulty,'HARD EX');assert.equal(exported.level,'9');
  assert.equal(exported.bpm,140);assert.equal(exported.offset,-20);
  assert.deepEqual(exported.tempo,[[4,190]]);
  assert.deepEqual(exported.speed,[[2,0],[3,-1],[5,99999]]);
  assert.equal(exported.camera.length,1);assert.equal(exported.colors.length,1);assert.deepEqual(exported.guides,expectedGuides);
  assert.equal(exported.notes.length,6);assert.equal(exported.edges.length,1);
  assert.equal(exported.notes[0].width,2);assert.equal(exported.notes[0].height,10);assert.equal(exported.notes[0].links.length,1);
  // A short phone screen still reaches the export controls.
  await page.setViewportSize({width:412,height:560});
  await page.locator('[data-editor-export] summary').tap();
  const nativeExport=await button('Ne:Laser (.rlmap)').boundingBox();
  assert.ok(nativeExport&&nativeExport.y>=0&&nativeExport.y+nativeExport.height<=560+1,JSON.stringify(nativeExport));
  await page.locator('[data-editor-export] summary').tap();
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
  await tap('エディターから戻る');await phase('songs');
  // Add Level is opened from a package's song list (built-in Re:LASER package).
  await page.locator('#pick-back').tap();await phase('packs');
  await tap('Re:LASER');await phase('songs');
  await tap('EDIT');await tap('ライアーダンサー');await phase('difficulty');
  await tap('+ 難易度を追加');await phase('editor');
  assert.match(await page.locator('#chart-editor-title').textContent(),/ライアーダンサー \/ NEW LEVEL/);
  await tapCell(3,2);
  await tap('Mapを保存');await sheet.waitFor({state:'visible'});await tap('上書き保存');
  await sheet.waitFor({state:'hidden'});
  await page.waitForFunction(()=>!document.querySelector('[data-tool=save]').disabled);
  stored=await packs();
  const addedLevel=stored.find(p=>p.title==='ライアーダンサー（編集コピー）');
  assert.ok(addedLevel);
  assert.equal(addedLevel.songs[0].charts[0].difficulty,'NEW LEVEL');
  assert.equal(addedLevel.songs[0].charts[0].notes.length,1);
  await tap('エディターから戻る');await phase('difficulty');
  await page.locator('#pick-back').tap();await phase('songs');
  await tap('EDIT');await tap('+ 新しい曲');await phase('editor');
  assert.match(await page.locator('#chart-editor-title').textContent(),/新しい曲 \/ NORMAL/);
  await tapCell(2,1);
  await tap('Mapを保存');await sheet.waitFor({state:'visible'});await tap('上書き保存');
  await sheet.waitFor({state:'hidden'});
  await page.waitForFunction(()=>!document.querySelector('[data-tool=save]').disabled);
  stored=await packs();
  assert.ok(stored.find(p=>p.title==='新しい曲'));
  assert.equal(stored.find(p=>p.title==='新しい曲').songs[0].charts[0].notes.length,1);
  // Everything stays after a reload.
  await page.reload();
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  stored=await packs();
  for(const title of ['Mobile Song - cpy','Mobile Song - cpy 2','ライアーダンサー（編集コピー）','新しい曲'])
   assert.ok(stored.find(p=>p.title===title),title);
  assert.equal(stored.find(p=>!p.edited).songs[0].charts[0].notes.length,4);
  assert.deepEqual(problems,[]);
});
