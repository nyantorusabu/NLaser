import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {releaseSource} from './original-pack.mjs';
import {phaseWaiter,routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {tapEditorTool,setEditStyle,editorCanvas} from './editor-test-route.mjs';
import {tapPickerInfoAction} from './canvas-button-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH,ref=process.env.RELASER_REFERENCE;
const packedPath=process.env.RELASER_EDITOR_AUDITION_PACKED;
const base=process.env.RELASER_EDITOR_AUDITION_BASE;
const mode=process.env.RELASER_EDITOR_AUDITION_BASELINE==='1'?'base':'candidate';
const seconds=13,rate=16000,n=rate*seconds;
const fixture=Buffer.alloc(44+2*n);
fixture.write('RIFF',0);fixture.writeUInt32LE(fixture.length-8,4);
fixture.write('WAVEfmt ',8);fixture.writeUInt32LE(16,16);
fixture.writeUInt16LE(1,20);fixture.writeUInt16LE(1,22);
fixture.writeUInt32LE(rate,24);fixture.writeUInt32LE(rate*2,28);
fixture.writeUInt16LE(2,32);fixture.writeUInt16LE(16,34);
fixture.write('data',36);fixture.writeUInt32LE(2*n,40);
for(let i=0;i<n;i++)fixture.writeInt16LE(Math.round(Math.sin(i*.23)*7000),44+i*2);

function sourceCase(){
 const bytes=readFileSync(ref);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),releaseSource);
 const project=JSON.parse(bytes),main=project.targets.find(t=>t.name==='main').blocks;
 // Both PLAY controls feed setupPlayer. The zero branch resets the
 // cursor's time accumulator but hands a bare sound name to MUSIC.play.
 assert.equal(main.btU.mutation.proccode,'EDITOR.setupPlayer( %s )');
 assert.equal(+main.btU.inputs.bp[1][1],0);
 assert.equal(main.aqH.mutation.proccode,'@EDITOR.Y2HAKU( %s )');
 assert.equal(main.aqH.next,'btS');
 assert.equal(main.btS.inputs.bp[1][1],'@EDITOR.Y2HAKU');
 assert.deepEqual(main.nz.inputs.SUBSTACK,[2,'ax+']);
 assert.equal(main['ax*'].opcode,'operator_equals');
 assert.equal(+main['ax*'].inputs.OPERAND2[1][1],0);
 assert.equal(main['#a'].next,'ax-');
 assert.deepEqual(Object.values(main['ax-'].inputs).map(v=>v[1][1]),['CHART.data.musicName']);
 assert.equal(main['ax-'].mutation.proccode,'MUSIC.play( %s )');
 assert.equal(project.targets.find(t=>t.name==='MUSIC').blocks.qQ.opcode,'sound_play');
 const {charts,embeddedAudio}=parseProject(project);
 const chart=charts.find(c=>c.title==='孤独≒エゴイズム'&&c.difficulty==='easy');
 assert.equal(chart.offset,190);assert.equal(chart.bpm,185);
 assert.deepEqual(chart.tempo.slice(0,3),[[28,170],[28.666,173.333],[29.333,176.666]]);
 return {title:chart.title,asset:embeddedAudio[chart.songRow],postTempoOffset:(190+28*60000/185+.666*60000/170+.334*60000/173.333)/1000};
}

for(const engine of ['Chromium','WPE WebKit'])test(engine+' starts the editor recording at audio zero independently of the chart clock',{
 skip:!deps||!ref||engine==='WPE WebKit'&&!wpe,timeout:120000,
},async t=>{
 const {title,asset,postTempoOffset}=sourceCase();
 const {default:packed}=await import(packedPath?pathToFileURL(packedPath):'../dist/server/index.js');
 const overrides=new Map();
 if(packedPath)for(const name of ['app.mjs','editor-stage.mjs']){
  const path=mode==='base'?join(base,name):new URL('../web/'+name,import.meta.url);
  overrides.set('/'+name,readFileSync(path));
 }
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const js=overrides.get(url.pathname);
  if(js){res.setHeader('content-type','text/javascript');res.end(js);return;}
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
  :await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await routeScratchFixtureAudio(page,new Map([[asset,fixture]]));
 await page.addInitScript(duration=>{
  localStorage.setItem('rustlaser-screen-mode','scratch');
  const out=window.editorAudio=[];
  const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop;
  const handles=new WeakMap();
  // Native WebAudio still decodes and plays the deterministic substitute.
  // Only record the editor's unlooped source, not title or picker previews.
  AudioBufferSourceNode.prototype.start=function(when,offset,...tail){
   const result=start.apply(this,arguments);
   if(document.body?.dataset.phase==='editor'&&!this.loop&&Math.abs(this.buffer?.duration-duration)<.005){
    const row={offset:offset??0,leadMs:(when-this.context.currentTime)*1000,stopped:0,state:this.context.state};handles.set(this,row);out.push(row);
   }
   return result;
  };
  AudioBufferSourceNode.prototype.stop=function(...args){
   const result=stop.apply(this,args),row=handles.get(this);
   if(row)row.stopped++;
   return result;
  };
 },seconds);
 await page.goto('http://127.0.0.1:'+server.address().port);
 const phase=phaseWaiter(page);
 const btn=name=>page.getByRole('button',{name,exact:typeof name==='string'});
 const tap=name=>btn(name).tap();
 // Editor tools are Canvas-drawn on the one hit layer; drive them by dock rect.
 const etap=id=>tapEditorTool(page,id);
 await phase('title',50000);
 await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await tap('Re:LASER');await phase('songs');await tap(title);await phase('difficulty');
 await tap('EDIT');await tap(/^EASY\b/i);await phase('editor');
 const field=editorCanvas(page);
 const status=page.locator('#chart-editor > [role=status]');
 const here='この位置から試聴',start='先頭から試聴';
 const observations={};
 async function play(label,button){
  const cursor=await field.getAttribute('data-scroll-beat');
  const index=await page.evaluate(()=>window.editorAudio.length);
  await etap(button==='この位置から試聴'?'playHere':'playStart');
  await page.waitForFunction(i=>window.editorAudio.length===i+1,index,{polling:25,timeout:7000});
  await page.waitForFunction(()=>document.querySelector('#chart-editor > [role=status]').textContent.includes('試聴中'));
  await etap(button==='この位置から試聴'?'playHere':'playStart');
  await page.waitForFunction(i=>window.editorAudio[i].stopped>0,index,{polling:25,timeout:5000});
  assert.equal(await field.getAttribute('data-scroll-beat'),cursor);
  assert.ok(!(await status.textContent()).includes('試聴中'));
  observations[label]={...await page.evaluate(i=>window.editorAudio[i],index),cursor:+cursor};
 }
 await setEditStyle(page,'re013');await play('classicHere0',here);
 for(const value of ['ne013','nodenote']){
  await setEditStyle(page,value);
  await play(value+'Here0',here);await play(value+'Start',start);
 }
 await setEditStyle(page,'re013');
 await field.focus();
 for(let i=0;i<29;i++) await page.keyboard.press('w');
 assert.equal(await field.getAttribute('data-scroll-beat'),'29');
 await play('classicTempoHere',here);
 await play('classicTempoStart',start);
 // Map offset is edited in the picker footprint (EDIT > song info), then the editor re-opens on the editable copy.
 await tap('エディターから戻る');await phase('difficulty');
 if(await page.getByRole('button',{name:'保存せずに戻る',exact:true}).isVisible().catch(()=>false))await tap('保存せずに戻る');
 const editToggle=btn('EDIT');
 if(await editToggle.getAttribute('aria-pressed')!=='true')await editToggle.tap();
 // The 曲情報 button is gone (2026-12-23 voice decision): the offset edit
 // now goes through the song row's i-mark, reached by going back to the
 // list with Escape (the difficulty header back lands on the same view).
 await page.keyboard.press('Escape');await phase('songs');
 await page.locator('#pick-list>button',{hasText:title}).locator('.pick-info').tap();
 // The info panel is Canvas-drawn (2026-12-23 voice item 6): save is a
 // Canvas hit region reached through data-action-save.
 const infoLayer=page.locator('#picker-info-layer');await infoLayer.waitFor({state:'visible'});
 await page.locator('#picker-info-offset-input').fill('-260');
 await tapPickerInfoAction(page,'save');
 await infoLayer.waitFor({state:'hidden'});
 await tap(title);await phase('difficulty');
 await page.getByRole('button',{name:/^EASY\b/i}).first().tap();await phase('editor');
 await setEditStyle(page,'re013');
 await field.focus();
 for(let i=0;i<29;i++) await page.keyboard.press('w');
 assert.equal(await field.getAttribute('data-scroll-beat'),'29');
 await play('classicNegativeStart',start);

 t.diagnostic(JSON.stringify({engine,mode,chart:title,postTempoOffset,observations}));
 for(const row of Object.values(observations)){assert.equal(row.state,'running');assert.equal(row.stopped,1);}
 for(const name of ['classicHere0','classicTempoStart','ne013Start','nodenoteStart','classicNegativeStart']){
  assert.equal(observations[name].offset,0,name+' must start at audio zero, not the Map offset');
  assert.ok(observations[name].leadMs>=0&&observations[name].leadMs<=80,name+' must not insert silence for a negative Map offset');
 }
 for(const value of ['ne013','nodenote'])assert.ok(Math.abs(observations[value+'Here0'].offset-.190)<1e-6);
 assert.ok(Math.abs(observations.classicTempoHere.offset-postTempoOffset)<1e-6);
 assert.equal(observations.classicTempoHere.cursor,29);
 assert.equal(observations.classicTempoStart.cursor,29);
 assert.equal(observations.classicNegativeStart.cursor,29);
 assert.deepEqual(errors,[]);
});
