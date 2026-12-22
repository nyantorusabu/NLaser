import {packageZipFixture} from './package-format-fixture.mjs';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {parseProject,projectText,readRustLaserMap,readScratchAudio} from '../web/charts.mjs';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {wav} from './scratch-audio-fixture.mjs';
import {tapEditorTool,editorMode,waitEditorSaveIdle} from './editor-test-route.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const halfWave=Buffer.from(wav.subarray(0,44+(wav.length-44)/2));
halfWave.writeUInt32LE(halfWave.length-8,4);halfWave.writeUInt32LE(halfWave.length-44,40);
for(const engine of ['Chromium','WPE WebKit'])test(engine+' edits a real local chart, saves a separate copy and plays it after reload',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:160000},async t=>{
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
  const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,reducedMotion:'reduce'});
  const remoteRequests=[],address='http://127.0.0.1:'+server.address().port;
  await page.route('**/*',r=>{
   const url=r.request().url();
   if(url.startsWith(address+'/'))return r.continue();
   remoteRequests.push(url);
   if(/(?:^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$|^https:\/\/ne-api\.nyaitter\.jp\/api\/relay\/scratch\/projects\/\d+\/assets\/[a-z0-9]{32}\.(?:wav|mp3)$)/.test(url))
    return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
   return r.abort();
  });
  const problems=[];page.on('pageerror',e=>{problems.push(e.message);t.diagnostic(e.message);});
  page.on('console',m=>{if(m.type()==='error')t.diagnostic(m.text());});
  await page.addInitScript(()=>{
   localStorage.setItem('rustlaser-screen-mode','scratch');
   window.editorAudio=[];
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){
    if(this.buffer)window.editorAudio.push({duration:this.buffer.duration,timing:args.length});
    return start.apply(this,args);
   };
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const tap=name=>button(name).tap({timeout:23000});
  // Editor tools are Canvas-drawn on the one hit layer; drive them by dock rect.
  const etap=id=>tapEditorTool(page,id);
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:70,timeout:21000});
  const inspect=store=>page.evaluate(async store=>{
   const db=await new Promise((resolve,reject)=>{
    const r=indexedDB.open('rustlaser-packs');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
   });
   try{return await new Promise((resolve,reject)=>{
    const r=db.transaction(store).objectStore(store).getAll();r.onsuccess=()=>resolve(store==='song-audio'?r.result.map(({id,name,bytes})=>({id,name,size:bytes?.byteLength})):r.result);r.onerror=()=>reject(r.error);
   });}finally{db.close();}
  },store);
  const records=()=>inspect('packs');
  await page.goto(address);
  try{await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});}
  catch(error){t.diagnostic('Boot reached '+await page.locator('#boot-progress').evaluate(p=>p.value+'/'+p.max)+' with '+remoteRequests.length+' mocked requests');throw error;}
  await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await tap('Manage Package');await phase('nyaddon');
  const initialMap=await readFile(fileURLToPath(new URL('fixtures/rustlaser-example.rlmap',import.meta.url)));
  const pkg=packageZipFixture([
   {name:'package.json',body:Buffer.from(JSON.stringify({kind:'rustlaser-package',version:1,title:'Editor fixture',maps:['track.rlmap']}))},
   {name:'track.rlmap',body:initialMap},
  ]);
  await page.locator('#project').setInputFiles({name:'editor.rmpack',mimeType:'application/zip',buffer:pkg});
  await phase('songs');await tap('Offset Grid');await phase('difficulty');
  await page.locator('#picker-settings').tap();await phase('settings');
  await page.locator('#settings-files').tap();
  await page.locator('#music').setInputFiles({name:'local-editor-fixture.wav',mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(()=>document.querySelector('#music-name')?.textContent==='local-editor-fixture.wav');
  for(let retry=0;retry<30&&!(await inspect('song-audio')).length;retry++)await new Promise(resolve=>setTimeout(resolve,100));
  assert.equal((await inspect('song-audio'))[0]?.name,'local-editor-fixture.wav');
  await page.locator('#settings-close').tap();await phase('difficulty');
  const edit=button('EDIT');
  assert.equal(await edit.getAttribute('aria-pressed'),'false');
  await tap('EDIT');assert.equal(await edit.getAttribute('aria-pressed'),'true');
  await tap('EASY 1');await phase('editor');
  const title=page.getByRole('heading',{name:'Offset Grid / EASY',exact:true});
  await title.waitFor();
  const [chooser]=await Promise.all([page.waitForEvent('filechooser',{timeout:8000}),etap('recording')]);
  await chooser.setFiles({name:'invalid-recording.wav',mimeType:'audio/wav',buffer:Buffer.from('invalid')});
  await page.waitForFunction(()=>document.querySelector('#chart-editor > [role=status]')?.textContent==='この音源を読み込めませんでした。');
  assert.equal((await inspect('song-audio')).length,1);
  await page.locator('#chart-editor-recording-file').setInputFiles({name:'edited-recording.wav',mimeType:'audio/wav',buffer:halfWave});
  await page.waitForFunction(()=>document.querySelector('#chart-editor-recording-name')?.textContent==='edited-recording.wav');
  assert.equal((await inspect('song-audio')).length,1);
  const box=await page.locator('#chart-editor').boundingBox();
  const cell=(x,y)=>({x:box.x+x/480*box.width,y:box.y+y/360*box.height});
  await page.touchscreen.tap(...Object.values(cell(315,215))); // quarter grid: lane 2, beat 1.25
  await etap('back');
  await page.getByRole('dialog',{name:'未保存の変更'}).waitFor();
  await tap('変更を保存して編集を続ける');
  await page.getByRole('dialog',{name:'未保存の変更'}).waitFor({state:'hidden'});
  let saved=await records();
  assert.equal(saved.length,2);
  assert.equal(saved.find(p=>!p.edited).songs[0].charts[0].notes.length,4);
  let copy=saved.find(p=>p.edited);
  assert.equal(copy.songs[0].charts[0].notes.length,5);
  const copiedAudio=(await inspect('song-audio')).find(r=>JSON.parse(r.id)[0]===copy.id);
  assert.equal(copiedAudio?.name,'edited-recording.wav');
  assert.equal(copiedAudio.size,halfWave.length);
  assert.equal((await inspect('song-audio')).find(r=>JSON.parse(r.id)[0]!==copy.id).name,'local-editor-fixture.wav');
  assert.ok(copy.songs[0].charts[0].notes.some(n=>n.beat===1.25&&n.lane===2));
  await page.locator('#chart-editor summary').tap();
  const portableDownload=page.waitForEvent('download');
  await tap('Ne:Laser (.rlmap)');
  const portableResult=await portableDownload;
  assert.match(portableResult.suggestedFilename(),/\.rlmap$/);
  const portableBytes=await readFile(await portableResult.path());
  const portableFile=new File([portableBytes],portableResult.suggestedFilename());
  const portable=await readRustLaserMap(portableFile);
  assert.deepEqual(portable.charts[0],copy.songs[0].charts[0]);
  const songId=Object.values(portable.embeddedAudio)[0];
  assert.deepEqual(Buffer.from(await (await readScratchAudio(portableFile,songId)).arrayBuffer()),halfWave);
  const decoded=await page.evaluate(async bytes=>{
   const context=new OfflineAudioContext(1,1,48000);
   const song=await context.decodeAudioData(new Uint8Array(bytes).buffer);
   return {rate:song.sampleRate,samples:song.length,duration:song.duration};
  },Array.from(halfWave));
  assert.deepEqual(decoded,{rate:48000,samples:24000,duration:.5});
  if(process.env.RELASER_SCRATCH_TEMPLATE){
   await page.locator('#chart-editor summary').tap();await tap('Scratch (.sb3)');
   await page.locator('[data-export-template] input[type=file]').setInputFiles(process.env.RELASER_SCRATCH_TEMPLATE);
   await page.locator('[data-template-rights]').check();
   const [downloaded]=await Promise.all([page.waitForEvent('download',{timeout:60000}),tap('Scratch用に書き出す')]).catch(async e=>{
    t.diagnostic(await page.locator('#chart-editor > [role=status]').textContent());throw e;
   });
   const scratch=new File([await readFile(await downloaded.path())],downloaded.suggestedFilename());
   const project=JSON.parse(await projectText(scratch)),roundTrip=parseProject(project);
   assert.equal(roundTrip.charts[0].notes.length,copy.songs[0].charts[0].notes.length);
   assert.deepEqual(roundTrip.charts[0].edges,copy.songs[0].charts[0].edges);
   const sound=project.targets.find(t=>t.name==='MUSIC').sounds[0];
   assert.equal(sound.rate,48000);assert.equal(sound.sampleCount,24000);
   assert.deepEqual(Buffer.from(await (await readScratchAudio(scratch,sound.md5ext)).arrayBuffer()),halfWave);
   assert.equal(project.targets.some(t=>/^MOD-/i.test(t.name)),false);
   assert.equal(project.monitors?.some(m=>/^MOD-/i.test(m.spriteName??'')),false);
  }

  await etap('back');await phase('difficulty');
  assert.equal(await edit.getAttribute('aria-pressed'),'false');
  await tap('EDIT');await tap('EASY 1');await phase('editor');
  await etap('move');assert.equal(await editorMode(page),'move');
  const p=cell(315,215),q=cell(365,172);
  await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(q.x,q.y,{steps:3});await page.mouse.up();
  await etap('save');await tap('上書き保存');
  await waitEditorSaveIdle(page);
  saved=await records();assert.equal(saved.length,2);
  copy=saved.find(p=>p.edited);
  assert.ok(copy.songs[0].charts[0].notes.some(n=>n.beat===1.75&&n.lane===3));
  assert.ok(!copy.songs[0].charts[0].notes.some(n=>n.beat===1.25&&n.lane===2));
  // Cancelling an audio-only edit likewise leaves chart and audio storage untouched.
  await page.locator('#chart-editor-recording-file').setInputFiles({name:'discarded-recording.wav',mimeType:'audio/wav',buffer:wav});
  await page.waitForFunction(()=>document.querySelector('#chart-editor-recording-name')?.textContent==='discarded-recording.wav');
  await etap('back');await page.getByRole('dialog',{name:'未保存の変更'}).waitFor();
  await tap('保存せずに戻る');await phase('difficulty');
  assert.equal(await edit.getAttribute('aria-pressed'),'false');
  assert.equal((await records()).find(p=>p.edited).songs[0].charts[0].notes.length,5);
  assert.equal((await inspect('song-audio')).find(r=>JSON.parse(r.id)[0]===copy.id).name,'edited-recording.wav');
  await page.reload();await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await tap('ALL');await phase('songs');
  assert.equal(await edit.getAttribute('aria-pressed'),'false');
  await tap('Offset Grid EASY 1 Unpackaged · Offset Grid（編集コピー）');await phase('playing');
  assert.match(await page.locator('#meta').textContent(),/5 ノーツ/);
  const played=await page.evaluate(()=>window.editorAudio);
  assert.ok(played.some(f=>Math.abs(f.duration-.5)<.02&&f.timing>0),JSON.stringify(played));
  assert.deepEqual(problems,[]);
  if(engine==='Chromium'){
   // Built-in source uses preparedCatalogue rather than reading a recording on
   // editor entry or replay. Save its exact prepared Blob to the fork sidecar.
   await page.reload();await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
   const afterBoot=remoteRequests.length;
   await tap('Re:LASER');await phase('songs');
   await tap('ライアーダンサー');await phase('difficulty');
   await tap('EDIT');await tap('easy 3');await phase('editor');
   await page.touchscreen.tap(...Object.values(cell(315,215)));
   await etap('save');await tap('上書き保存');
   await waitEditorSaveIdle(page);
   let builtinCopy=(await records()).find(r=>r.edited&&r.title==='ライアーダンサー（編集コピー）');
   assert.ok(builtinCopy);
   const sidecar=await page.evaluate(async id=>{
    const db=await new Promise((resolve,reject)=>{
     const r=indexedDB.open('rustlaser-packs');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);
    });
    try{
     const row=await new Promise((resolve,reject)=>{
      const r=db.transaction('pack-recordings').objectStore('pack-recordings').get(id);
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
     });
     return {count:row.recordings.length,bytes:[...new Uint8Array(row.recordings[0][1])]};
    }finally{db.close();}
   },builtinCopy.id);
   assert.equal(sidecar.count,1);assert.deepEqual(Buffer.from(sidecar.bytes),wav);
   assert.equal(remoteRequests.length,afterBoot);
   await etap('back');await phase('difficulty');
   assert.equal(await edit.getAttribute('aria-pressed'),'false');
   await tap('easy 3');await phase('playing');
   assert.equal(remoteRequests.length,afterBoot);
  }
 });
