import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav,routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';
import {tapCanvasBack,clickCanvasResultBack,tapPickerInfoAction} from './canvas-button-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const asset='1234567890abcdef1234567890abcdef.wav';
const longTitle='ロングタイトルテスト'.repeat(6);
// 24 songs so the ALL list scrolls in both viewports; only ライアーダンサー
// carries audio — it is the only song played.
const extra=['ウルトラトレーラー','イレギュラーマン','オーバーライド','Reference','Archive',
 ...Array.from({length:18},(_,i)=>'Song '+String(i+1).padStart(2,'0'))];
const project={targets:[
 {isStage:true,lists:{a:['譜面データ/charts',[
  '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
  '*HARD/11','1/3/0/1/null','8/2/0/1/null',
  ...extra.flatMap(name=>['#'+name+'/120/0','*HARD/5','1/1/0/1/null','4/4/0/1/null']),
 ]]}},
 {name:'MUSIC',sounds:[{name:'ライアーダンサー',md5ext:asset}]},
]};
const setup={name:'picker-pass-2.sb3',mimeType:'application/zip',buffer:scratchZip([
 {name:'project.json',bytes:Buffer.from(JSON.stringify(project))},
 {name:asset,bytes:wav},
])};
const viewports=[
 {name:'portrait 540x1170',width:540,height:1170,rowY:64},
 {name:'landscape 1920x959',width:1920,height:959,rowY:67},
];

for(const vp of viewports)test('Chromium picker pass 2 ('+vp.name+'): difficulty header, i-mark + Canvas info panel, return path + scroll',
 {skip:!deps,timeout:180_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:vp.width,height:vp.height},hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await routeScratchFixtureAudio(page);
  await initWithFixtureAudio(page,()=>{
   localStorage.setItem('rustlaser-screen-mode','native');
   const audio=window.fixtureAudio;
   const nativeFrame=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
   window.__pending=new Map();window.__nextId=0;
   window.requestAnimationFrame=fn=>{
    if(['playing','paused','ended'].includes(document.body?.dataset.phase)){
     const id=++window.__nextId;window.__pending.set(id,fn);return id;
    }
    return nativeFrame(fn);
   };
   window.cancelAnimationFrame=id=>{if(window.__pending.delete(id))return;nativeCancel(id);};
   window.step=seconds=>{
    audio.time=seconds;
    const queue=[...window.__pending.values()];window.__pending.clear();
    queue.forEach(fn=>fn(seconds*1000));
   };
  });
  const phase=phaseWaiter(page);
  const step=seconds=>page.evaluate(s=>window.step(s),seconds);
  const picker=page.locator('#song-picker');
  const list=page.locator('#pick-list');
  const scrollTop=()=>list.evaluate(el=>el.scrollTop);
  const btn=name=>page.getByRole('button',{name,exact:true});
  // Stage units -> page CSS pixels, and stage-point colour samples, via
  // the same viewport function the app draws with.
  const stageGeom=()=>page.evaluate(async()=>{
   const c=document.querySelector('#picker-canvas'),r=c.getBoundingClientRect();
   const {uiStageViewport}=await import('/picker-stage.mjs');
   const st=uiStageViewport(r.width,r.height,document.body.dataset.screenMode||'native');
   return {left:r.left,top:r.top,width:st.width,height:st.height,sx:st.sx,sy:st.sy,px:st.px,py:st.py,ratio:c.width/r.width};
  });
  const stagePoint=async(x,y)=>{const g=await stageGeom();return {x:g.left+g.px+x*g.sx,y:g.top+g.py+y*g.sy};};
  const stageRgb=points=>page.evaluate(async points=>{
   const c=document.querySelector('#picker-canvas'),r=c.getBoundingClientRect();
   const {uiStageViewport}=await import('/picker-stage.mjs');
   const st=uiStageViewport(r.width,r.height,document.body.dataset.screenMode||'native');
   const ratio=c.width/r.width,ctx=c.getContext('2d');
   return points.map(([x,y])=>[...ctx.getImageData(Math.round((st.px+x*st.sx)*ratio),Math.round((st.py+y*st.sy)*ratio),1,1).data].slice(0,3));
  },points);
  const blue=[170,204,255];
  // The i-mark chip is a white rounded rect on the blue capsule: count
  // white pixels in its stage rect. A mark painted over by the capsule
  // (or by the name text running under it) leaves almost none.
  const markWhite=async rowY=>page.evaluate(async rowY=>{
   const c=document.querySelector('#picker-canvas'),r=c.getBoundingClientRect();
   const {uiStageViewport}=await import('/picker-stage.mjs');
   const st=uiStageViewport(r.width,r.height,document.body.dataset.screenMode||'native');
   const ratio=c.width/r.width,ctx=c.getContext('2d');
   const x0=Math.round((st.px+(st.width-64)*st.sx)*ratio),y0=Math.round((st.py+(rowY-15)*st.sy)*ratio);
   const w=Math.round(24*st.sx*ratio),h=Math.round(30*st.sy*ratio);
   const data=ctx.getImageData(x0,y0,w,h).data;
   let white=0;for(let i=0;i<data.length;i+=4)if(data[i]>240&&data[i+1]>240&&data[i+2]>240)white++;
   return white;
  },rowY);
  // The i-mark's DOM hit box is centred on the drawn chip; find it by the
  // row (multi-chart songs carry no mark in the ALL list — only their
  // difficulty rows do — so the first mark is the second row here).
  const firstMark=async title=>page.evaluate(async title=>{
   const c=document.querySelector('#picker-canvas'),r=c.getBoundingClientRect();
   const {uiStageViewport}=await import('/picker-stage.mjs');
   const st=uiStageViewport(r.width,r.height,document.body.dataset.screenMode||'native');
   const marks=[...document.querySelectorAll('#pick-list .pick-info')];
   const mark=title?marks.find(m=>m.closest('button')?.textContent.includes(title)):marks[0];
   if(!mark)return null;
   const b=mark.getBoundingClientRect();
   return {cssX:b.x+b.width/2,cssY:b.y+b.height/2,stageY:(b.y+b.height/2-r.top-st.py)/st.sy,
    songTitle:mark.closest('button')?.querySelector('.pick-name')?.textContent};
  },title??null);
  const difficultyRows=()=>list.evaluate(el=>[...el.children].map(row=>row.textContent));
  const openDifficulty=async()=>{
   await list.evaluate(el=>{[...el.children].find(b=>b.textContent.includes('ライアーダンサー')||b.textContent.includes(longTitle)).click();});
   await phase('difficulty');
  };
  const playEasy=async()=>{
   await list.evaluate(el=>el.firstElementChild.click());
   await phase('playing');
  };

  await page.goto('http://127.0.0.1:'+server.address().port);
  await phase('title',85_000);
  await page.locator('#project').setInputFiles(setup);
  await phase('songs');
  await btn('ライアーダンサー EASY 3 HARD 11 picker-pass-2.sb3').waitFor();

  // 1. Difficulty header: full-width bar, BACK icon + title, whole bar back.
  await btn('ライアーダンサー EASY 3 HARD 11 picker-pass-2.sb3').tap();
  await phase('difficulty');
  // Reduced motion skips the entrance (picker-stage.mjs:1021), so the bar
  // is settled as soon as the phase flips; the slide itself is covered
  // by the node test, which drives drawPicker with explicit motion values.
  await page.waitForTimeout(700);
  const backBox=await page.locator('#picker-back').boundingBox(),canvasBox=await page.locator('#picker-canvas').boundingBox();
  const g=await stageGeom();
  assert.ok(backBox&&canvasBox);
  assert.ok(Math.abs(backBox.x-(canvasBox.x+g.px))<2,'back button starts at the stage left edge');
  assert.ok(Math.abs(backBox.y-(canvasBox.y+g.py+45*g.sy))<2,'back button starts at stage y 45');
  assert.ok(Math.abs(backBox.width-g.width*g.sx)<2,'back button spans the stage width');
  assert.ok(Math.abs(backBox.height-100*g.sy)<2,'back button is 100 stage units tall');
  assert.deepEqual((await stageRgb([[450,95]]))[0],blue,'header bar is blue once settled');
  const headerTap=await stagePoint(450,95);
  await page.touchscreen.tap(headerTap.x,headerTap.y);
  await phase('songs');

  // 2. i-mark overlay + Canvas info panel, on the first marked row and
  // then on a synthetic extra-long title.
  await btn('EDIT').tap();
  await page.locator('#pick-list .pick-info').first().waitFor();
  let m=await firstMark();
  assert.ok(m,'a row carries an i-mark');
  assert.equal(await page.evaluate(([[x,y],title])=>document.elementFromPoint(x,y)?.closest('.pick-info')?.closest('button')?.textContent.includes(title),[[m.cssX,m.cssY],m.songTitle]),true,'first row i-mark is on top and reachable');
  assert.ok(await markWhite(m.stageY)>100,'first row i-mark chip is white, not painted over');
  await page.mouse.click(m.cssX,m.cssY);
  const infoLayer=page.locator('#picker-info-layer');
  await infoLayer.waitFor({state:'visible'});
  assert.equal(await page.locator('#picker-info-title-input').inputValue(),m.songTitle);
  // Rename to a 60-character title: the name must truncate beneath the
  // mark, and the mark must stay reachable.
  await page.locator('#picker-info-title-input').fill(longTitle);
  await tapPickerInfoAction(page,'save');
  await infoLayer.waitFor({state:'hidden'});
  await page.getByRole('button',{name:new RegExp(longTitle)}).waitFor();
  m=await firstMark(longTitle);
  assert.ok(m,'renamed long-title row keeps its i-mark');
  assert.equal(await page.evaluate(([[x,y],title])=>document.elementFromPoint(x,y)?.closest('.pick-info')?.closest('button')?.textContent.includes(title),[[m.cssX,m.cssY],longTitle]),true,'renamed long-title row i-mark stays reachable');
  assert.ok(await markWhite(m.stageY)>100,'renamed long-title row i-mark chip stays white');
  // Escape closes the panel from a focused field.
  await page.mouse.click(m.cssX,m.cssY);
  await infoLayer.waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  await infoLayer.waitFor({state:'hidden'});
  await btn('EDIT').tap();

  // 3. Return path + scroll preservation.
  await list.evaluate(el=>{el.scrollTop=240;});
  assert.equal(await scrollTop(),240);
  await openDifficulty();
  await page.waitForTimeout(700);
  await playEasy();
  await step(4.5);
  await tapCanvasBack(page);await phase('difficulty');
  let rows=await difficultyRows();
  assert.equal(rows.length,2);
  assert.match(rows[0],/EASY/);assert.match(rows[1],/HARD/);
  await page.locator('#picker-back').tap();await phase('songs');
  assert.equal(await scrollTop(),240,'scroll survives the mid-song exit immediately');
  await page.waitForTimeout(700);
  assert.equal(await scrollTop(),240,'scroll survives the return entrance');
  assert.deepEqual((await stageRgb([[142,vp.rowY]]))[0],blue,'rows paint at the preserved offset after the entrance');
  // Pause -> EXIT returns to the difficulty screen too.
  await openDifficulty();
  await page.waitForTimeout(700);
  await playEasy();
  await step(4.5);
  await page.keyboard.press('Escape');await phase('paused');
  const exitPoint=await page.evaluate(async()=>{
   const m=await import('/pause-stage.mjs');
   const c=document.querySelector('#canvas'),r=c.getBoundingClientRect();
   const L=m.pauseStageLayout(c.width,c.height,document.body.dataset.screenMode);
   const row=L.rows.find(entry=>entry.id==='exit');
   const px=((row.centerX-row.radius+row.right)/2+L.offsetX)*L.sx;
   const py=(row.y+L.offsetY)*L.sy;
   return {x:r.left+px*r.width/c.width,y:r.top+py*r.height/c.height};
  });
  await page.mouse.click(exitPoint.x,exitPoint.y);await phase('difficulty');
  rows=await difficultyRows();
  assert.equal(rows.length,2);assert.match(rows[0],/EASY/);
  await page.locator('#picker-back').tap();await phase('songs');
  assert.equal(await scrollTop(),240,'scroll survives the pause-exit round trip');
  // Song end -> result -> exit returns to the difficulty screen.
  await openDifficulty();
  await page.waitForTimeout(700);
  // The fixture audio clock persists across plays; a fresh play starts
  // it from zero, so reset it or the note times drift and the chart
  // never ends.
  await page.evaluate(()=>{window.fixtureAudio.time=0;});
  await playEasy();
  // Advance in half-second steps from the first note (wall 4.5s): a jump
  // past a note leaves it unjudged and the result never triggers.
  for(let s=4.5;s<=12;s+=0.5)await step(Math.round(s*10)/10);
  await phase('ended',30_000);
  await clickCanvasResultBack(page);await phase('difficulty');
  rows=await difficultyRows();
  assert.equal(rows.length,2);assert.match(rows[0],/EASY/);assert.match(rows[1],/HARD/);
  await page.locator('#picker-back').tap();await phase('songs');
  assert.equal(await scrollTop(),240,'scroll survives the result-exit round trip');
  assert.deepEqual(errors,[],'no page errors');
 });
