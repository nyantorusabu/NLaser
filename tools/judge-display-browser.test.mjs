// Judgement display modes (Just / E/LJust / Ms / Per) and colouring:
// settings -> 表示, localStorage persistence, in-play popup labels/colours,
// and the E/LJust result screen JUST/NJUST split.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {clickCanvasResultBack, clickCanvasBack} from './canvas-button-fixture.mjs';
import {routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter,wav} from './scratch-audio-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';
import {JUDGE_COLORS} from '../web/judge-display.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
// 120 BPM: beats 1..4 = 500, 1000, 1500, 2000 ms on lanes 1..4 (keys d f j k).
const asset='d299e29ce831c8417aa4256b1be64657.wav';
const chart={targets:[
 {isStage:true,lists:{chart:['譜面データ/charts',[
  '#Judge Display/120/0','*NORMAL/3',
  '1/1/0/1/null','2/2/0/1/null','3/3/0/1/null','4/4/0/1/null',
 ]]}},
 {name:'main',sounds:[{name:'Judge Display',md5ext:asset}]},
]};
// Embed a >50 KB WAV so the fixture AudioContext decodes a 30 s gameplay track
// (the fake play clock derives its chart origin from that scheduled source).
const project=scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify(chart))},{name:asset,bytes:wav}]);
const colors={purple:JUDGE_COLORS.njust,green:JUDGE_COLORS.just,yellow:JUDGE_COLORS.far,red:JUDGE_COLORS.miss};
test('Chromium judgement display modes: Just / E-LJust + colour, Ms, Per, NJust result and persistence',{
 skip:!deps,timeout:180000,
},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
 const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:1});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await routeScratchFixtureAudio(page);
 await initWithFixtureAudio(page,()=>{
  localStorage.setItem('rustlaser-screen-mode','scratch');
  window.__glyphs=[];
  const proto=CanvasRenderingContext2D.prototype,nativeImage=proto.drawImage;
  proto.drawImage=function(image,...r){
   const phase=document.body?.dataset.phase;
   if(this.canvas?.id==='canvas'&&(phase==='playing'||phase==='ended')&&r.length===8&&window.__glyphMap){
    const [sx,sy,sw,sh,dx,dy,dw,dh]=r;
    const char=window.__glyphMap.get([sx,sy,sw,sh].join(','));
    if(char){
     const m=this.getTransform();
     window.__glyphs.push({char,phase,fill:this.fillStyle,alpha:this.globalAlpha,
      x:m.a*(dx+dw/2)+m.c*(dy+dh/2)+m.e,y:m.b*(dx+dw/2)+m.d*(dy+dh/2)+m.f});
    }
   }
   return nativeImage.call(this,image,...r);
  };
  window.step=chartMs=>{
   window.__glyphs=[];
   fixturePlayClock.setAt(chartMs);
   fixturePlayClock.paint();
   return window.__glyphs.slice();
  };
 },null,{playClock:true});
 const phase=phaseWaiter(page);
 const shot=p=>p; // readability
 const textFor=(glyphs,{fill,phase:wantPhase})=>{
  const list=(glyphs??[]).filter(g=>g.fill===fill&&(!wantPhase||g.phase===wantPhase));
  // Group glyphs on one baseline (feedback popups share a row, result rows are separate).
  if(!list.length)return '';
  const rows=[];
  for(const g of list){const row=rows.find(r=>Math.abs(r.y-g.y)<=4);if(row)row.items.push(g);else rows.push({y:g.y,items:[g]});}
  return rows.map(row=>row.items.sort((a,b)=>a.x-b.x).map(g=>g.char).join('')).join('|');
 };
 const settingsDisplay=async()=>{
  await page.locator('#picker-settings').click();await phase('settings');
  await page.getByRole('button',{name:'表示',exact:true}).click();
 };
 const leaveSettings=async()=>{await page.locator('#settings-close').click();await phase('difficulty');};
 const enterNormal=async()=>{
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25});
  await page.getByRole('button',{name:/^normal\b/i}).click();await phase('playing');
  await page.evaluate(async()=>{
   if(!window.__glyphMap){
    const m=await import('/original-glyphs.mjs');
    window.__glyphMap=new Map(Object.entries(m.default).map(([char,rect])=>[rect.slice(0,4).join(','),char]));
   }
  });
 };
 const pressAt=async(key,ms)=>{
  await page.keyboard.down(key);
  const glyphs=await page.evaluate(ms=>window.step(ms),ms);
  await page.keyboard.up(key);
  return glyphs;
 };
 await page.goto('http://127.0.0.1:'+server.address().port);
 await phase('title',85_000);
 await page.locator('#project').setInputFiles({name:'judge-display.sb3',mimeType:'application/zip',buffer:project});await phase('songs');
 await page.getByRole('button',{name:'Judge Display',exact:true}).click();await phase('difficulty');

 // Default settings: Just / colour off, no local keys written yet.
 await settingsDisplay();
 const modeButton=page.locator('#option-judge-display'),colorButton=page.locator('#option-judge-color');
 assert.equal(await modeButton.textContent(),'判定表示：Just');
 assert.equal(await colorButton.textContent(),'判定カラー：オフ');
 assert.equal(await colorButton.getAttribute('aria-pressed'),'false');
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-judge-display-mode-v1')),null);
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-judge-display-color-v1')),null);
 // Cycle to E/LJust and enable colour.
 await modeButton.click();
 assert.equal(await modeButton.textContent(),'判定表示：E/LJust');
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-judge-display-mode-v1')),'eljust');
 await colorButton.click();
 assert.equal(await colorButton.textContent(),'判定カラー：オン');
 assert.equal(await colorButton.getAttribute('aria-pressed'),'true');
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-judge-display-color-v1')),'1');
 await leaveSettings();

 // E/LJust + colour ON: 0 ms & +8 ms are pure Just (green), +45 ms is LJust
 // (purple), -62 ms is EJust (purple); result splits JUST 2 / NJUST 2, all coloured.
 await page.evaluate(()=>fixturePlayClock.rebase());
 await enterNormal();
 let glyphs=await pressAt('d',500); // 0 ms
 assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms');
 assert.ok(textFor(glyphs,{fill:colors.green,phase:'playing'}).includes('Just'),'pure Just popup is green');
 glyphs=await pressAt('f',1008); // +8 ms
 assert.equal(await page.locator('#play-timing-error').textContent(),'JUST +8ms');
 assert.ok(textFor(glyphs,{fill:colors.green,phase:'playing'}).includes('Just'));
 glyphs=await pressAt('j',1545); // +45 ms -> LJust
 assert.equal(await page.locator('#play-timing-error').textContent(),'LJUST +45ms');
 assert.ok(textFor(glyphs,{fill:colors.purple,phase:'playing'}).includes('LJust'),'LJust popup is purple');
 glyphs=await pressAt('k',1938); // -62 ms -> EJust
 assert.equal(await page.locator('#play-timing-error').textContent(),'EJUST -62ms');
 assert.ok(textFor(glyphs,{fill:colors.purple,phase:'playing'}).includes('EJust'),'EJust popup is purple');
 glyphs=await page.evaluate(()=>window.step(2800));
 await phase('ended');
 assert.equal(await page.locator('#result-just').textContent(),'2');
 assert.equal(await page.locator('#result-njust').textContent(),'2');
 assert.equal(await page.locator('#result-njust-row').isVisible(),true);
 assert.equal(await page.locator('#result-far').textContent(),'0');
 assert.equal(await page.locator('#result-miss').textContent(),'0');
 assert.ok(textFor(glyphs,{fill:colors.green,phase:'ended'}).includes('JUST'),'JUST label/value is green on result');
 assert.ok(textFor(glyphs,{fill:colors.purple,phase:'ended'}).includes('NJUST'),'NJUST row is purple on result');
 assert.ok(textFor(glyphs,{fill:colors.yellow,phase:'ended'}).includes('FAR'),'FAR is yellow on result');
 assert.ok(textFor(glyphs,{fill:colors.red,phase:'ended'}).includes('MISS'),'MISS is red on result');
 await clickCanvasResultBack(page);await phase('difficulty');

 // Ms + colour OFF: signed millisecond popups and timing readout.
 await settingsDisplay();
 await modeButton.click();
 assert.equal(await modeButton.textContent(),'判定表示：Ms');
 await colorButton.click();
 assert.equal(await colorButton.textContent(),'判定カラー：オフ');
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-judge-display-mode-v1')),'ms');
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-judge-display-color-v1')),'0');
 await leaveSettings();
 await page.evaluate(()=>fixturePlayClock.rebase());
 await enterNormal();
 glyphs=await pressAt('d',488); // -12 ms
 assert.equal(await page.locator('#play-timing-error').textContent(),'-12ms');
 assert.ok(textFor(glyphs,{fill:'#000000',phase:'playing'}).includes('-12ms'),'Ms popup shows -12ms in the normal ink colour');
 glyphs=await pressAt('f',1008); // +8 ms
 assert.equal(await page.locator('#play-timing-error').textContent(),'+8ms');
 assert.ok(textFor(glyphs,{fill:'#000000',phase:'playing'}).includes('+8ms'),'Ms popup shows +8ms');
 glyphs=await pressAt('j',1440); // -60 ms (NJust range, still Just window)
 assert.equal(await page.locator('#play-timing-error').textContent(),'-60ms');
 assert.ok(textFor(glyphs,{fill:'#000000',phase:'playing'}).includes('-60ms'));
 await clickCanvasBack(page);await phase('difficulty');

 // Per: running Just% popup and HUD row (visible even with the old toggle off).
 await settingsDisplay();
 await modeButton.click();
 assert.equal(await modeButton.textContent(),'判定表示：Per');
 await leaveSettings();
 await page.evaluate(()=>fixturePlayClock.rebase());
 await enterNormal();
 assert.equal(await page.locator('#play-just-percent').textContent(),'Just% --');
 glyphs=await pressAt('d',500); // 0 ms -> 100%
 assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 100.00%');
 assert.equal(await page.locator('#play-timing-error').textContent(),'Just% 100.00%');
 assert.ok(textFor(glyphs,{fill:'#000000',phase:'playing'}).includes('Just%100.00%'),'Per popup shows the running Just%');
 await clickCanvasBack(page);await phase('difficulty');

 // Persist E/LJust + colour ON across reload from Settings -> 表示.
 await settingsDisplay();
 await modeButton.click(); // per -> just
 await modeButton.click(); // just -> eljust
 await colorButton.click(); // off -> on
 assert.equal(await modeButton.textContent(),'判定表示：E/LJust');
 assert.equal(await colorButton.textContent(),'判定カラー：オン');
 await page.reload();await phase('title',85_000);
 await page.getByRole('button',{name:'PRESS START',exact:true}).click();await phase('songs');
 await page.locator('#picker-settings').click();await phase('settings');
 await page.getByRole('button',{name:'表示',exact:true}).click();
 assert.equal(await page.locator('#option-judge-display').textContent(),'判定表示：E/LJust');
 assert.equal(await page.locator('#option-judge-color').textContent(),'判定カラー：オン');
 assert.equal(await page.locator('#option-judge-color').getAttribute('aria-pressed'),'true');
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-judge-display-mode-v1')),'eljust');
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-judge-display-color-v1')),'1');
 assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({colors,errors}));
});
