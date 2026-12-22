import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav,routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const asset='1234567890abcdef1234567890abcdef.wav';
const project={targets:[
 {isStage:true,lists:{a:['譜面データ/charts',[
  '#Skip Test/120/140','*NORMAL/3','1/1/0/1/null','2/2/0/1/null','10/3/0/1/null','11/4/0/1/null','12/1/0/1/null','13/2/0/1/null',
 ]]}},
 {name:'MUSIC',sounds:[{name:'Skip Test',md5ext:asset}]},
]};
const practiceProject={targets:[
 {isStage:true,lists:{a:['譜面データ/charts',[
  '#Practice Test/120/3000','*NORMAL/3','1/4/0/1/null','2/1/0/1/null','3/2/0/1/null','4/3/0/1/null','5/1/0/1/null','6/2/0/1/null',
 ]]}},
 {name:'MUSIC',sounds:[{name:'Practice Test',md5ext:asset}]},
]};
const setup={name:'skip.sb3',mimeType:'application/zip',buffer:scratchZip([
 {name:'project.json',bytes:Buffer.from(JSON.stringify(project))},{name:asset,bytes:wav},
])};
const practiceSetup={name:'practice.sb3',mimeType:'application/zip',buffer:scratchZip([
 {name:'project.json',bytes:Buffer.from(JSON.stringify(practiceProject))},{name:asset,bytes:wav},
])};

async function launchPage(t,name,{seed,engine='Chromium'}={}){
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
    const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
    res.writeHead(r.status,Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const chromiumPath=process.env.RELASER_CHROMIUM_PATH;
  const chrome=engine==='Chromium'&&!chromiumPath?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
  const browser=engine==='Chromium'
    ?await chromium.launch(chromiumPath?{executablePath:chromiumPath,args:['--no-sandbox']}:{executablePath:await chrome.executablePath(),args:chrome.args})
    :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await routeScratchFixtureAudio(page);
  await initWithFixtureAudio(page,seed=>{
    localStorage.setItem('rustlaser-screen-mode','scratch');
    localStorage.setItem('rustlaser-ui-style','nodenote');
    if(seed)for(const [key,value] of Object.entries(seed))localStorage.setItem(key,value);
    const audio=window.fixtureAudio;
    window.__sources=audio.sources;window.__pending=new Map();window.__nextId=0;
    const nativeFrame=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>{
      if(['playing','paused','ended'].includes(document.body?.dataset.phase)){
        const id=++window.__nextId;window.__pending.set(id,fn);return id;
      }
      return nativeFrame(fn);
    };
    window.cancelAnimationFrame=id=>{
      if(window.__pending.delete(id))return;
      nativeCancel(id);
    };
    window.step=seconds=>{
      audio.time=seconds;
      const queue=[...window.__pending.values()];window.__pending.clear();
      queue.forEach(fn=>fn(seconds*1000));
    };
    // Menu preview sources call start() with when=0; game music is always scheduled ahead (>0).
    window.musicSources=()=>audio.music();
    window.hitCues=()=>audio.cues();
  },seed??null);
  await page.goto('http://127.0.0.1:'+server.address().port);
  await phaseWaiter(page)('title',85_000);
  return {page,errors};
}

for(const engine of ['Chromium','WPE WebKit']){
 test(engine+' SKIP INTRO starts directly at the skipped point with the fixed four-second preroll and skips cues/notes',{skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:220_000},async t=>{
  const {page,errors}=await launchPage(t,'skip',{engine});
  const phase=phaseWaiter(page);
  const step=seconds=>page.evaluate(s=>window.step(s),seconds);
  const pixel=(x,y)=>page.evaluate(([x,y])=>{
    const c=document.querySelector('#picker-canvas');
    return [...c.getContext('2d').getImageData(x,y,1,1).data];
  },[x,y]);
  const records=()=>page.evaluate(()=>{
    const out={};(function scan(){for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(k.startsWith('rustlaser-play-record-v1:'))out[k]=JSON.parse(localStorage.getItem(k));
    }})();return out;
  });
  await page.locator('#project').setInputFiles(setup);
  await phase('songs');
  // Picker shows SKIP INTRO field and PRACTICE (-) in the left rail.
  await page.waitForFunction(()=>{
    const r=document.querySelector('#picker-practice').getBoundingClientRect();
    return r.width>0&&r.height>0;
  },null,{polling:25,timeout:8000});
  assert.equal(await page.locator('#picker-skip-intro').inputValue(),'0');
  assert.equal(await page.locator('#picker-practice').getAttribute('data-mode'),'off');
  assert.equal(await page.locator('#picker-practice').getAttribute('aria-pressed'),'false');
  assert.deepEqual(await pixel(20,226),[247,249,250,255],'off field is drawn white on the picker Canvas');
  assert.deepEqual(await pixel(8,237),[247,249,250,255],'PRACTICE off box is white on the Canvas');
  // Type 5 seconds: stored as 5000 ms; Canvas shows the typed value.
  await page.locator('#picker-skip-intro').fill('5');
  await page.locator('#picker-skip-intro').evaluate(el=>el.blur());
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-skip-intro-ms')),'5000');
  assert.equal(await page.locator('#picker-skip-intro').inputValue(),'5');
  // Clamp/round: 99999 s clamps to 9999 s; 2.6 rounds to 3 s.
  await page.locator('#picker-skip-intro').fill('99999');
  await page.locator('#picker-skip-intro').evaluate(el=>el.blur());
  assert.equal(await page.locator('#picker-skip-intro').inputValue(),'9999');
  await page.locator('#picker-skip-intro').fill('2.6');
  await page.locator('#picker-skip-intro').evaluate(el=>el.blur());
  assert.equal(await page.locator('#picker-skip-intro').inputValue(),'3');
  await page.locator('#picker-skip-intro').fill('5');
  await page.locator('#picker-skip-intro').evaluate(el=>el.blur());
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-skip-intro-ms')),'5000');
  // PRACTICE cycles - → FC → AJ → - on the Canvas button.
  for(const [mode,label] of [['fc','FC'],['aj','AJ'],['off','-']]){
    await page.locator('#picker-practice').click();
    await page.waitForFunction(m=>document.querySelector('#picker-practice').dataset.mode===m,mode,{polling:25,timeout:4000});
    assert.equal(await page.locator('#picker-practice').getAttribute('aria-pressed'),String(mode!=='off'));
    assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-practice-mode')),mode);
    await page.waitForTimeout(60);
    const expected=mode==='off'?[247,249,250,255]:[153,217,249,255];
    assert.deepEqual(await pixel(8,237),expected,`PRACTICE ${label} is drawn on the Canvas`);
  }
  // Skip to chart 5.0s: the target arrives four seconds after launch, so the
  // recording starts directly at 1340 ms (5140 - 3800).
  await page.getByRole('button',{name:'Skip Test',exact:true}).click();
  await phase('difficulty');
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25,timeout:8000});
  await page.getByRole('button',{name:/^normal\b/i}).click();
  await phase('playing');
  await page.waitForFunction(()=>window.musicSources().length===1&&window.hitCues().length>=1,null,{polling:25,timeout:8000});
  let music=await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,duration:s.buffer.duration,stopped:!!s.stopped})));
  assert.equal(music.length,1);
  assert.equal(music[0].when,0.2,'skip start schedules at launch + 200 ms');
  assert.ok(Math.abs(music[0].offset-1.34)<1e-9,'recording starts directly at 1340 ms');
  assert.equal(music[0].stopped,false);
  // Skipped notes (rel 500 and 1000 ms; note times 640 and 1140) produce no hit cues;
  // only the four playable notes after the 5000 ms target get cues.
  const cues=await page.evaluate(()=>window.hitCues().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  assert.equal(cues.length,4,'hit cues for notes before the skip target are never scheduled');
  // audioOrigin = startAt - audioStart = 0.2 - 1.34 = -1.14; cue = origin + (note_time - 90)/1000.
  const expectedCues=[5140,5640,6140,6640].map(t=>Math.round((-1.14+(t-90)/1000)*1000)/1000);
  assert.deepEqual(cues.map(c=>Math.round(c.when*1000)/1000).sort((a,b)=>a-b),expectedCues);
  assert.equal(cues.every(c=>!c.stopped),true);
  // Early frames before the target: no MISS from the skipped notes.
  await step(0.5);
  assert.equal(await page.locator('#combo').textContent(),'');
  await step(3.5); // chart rel 4500, still before the 5000 ms target
  assert.equal(await page.locator('#combo').textContent(),'');
  // At launch+4 s the chart time is exactly 5000 ms: the note at rel 5000 (lane 3) is JUST.
  await page.keyboard.down('j');await step(4);await page.keyboard.up('j');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms');
  await page.keyboard.down('k');await step(4.5);await page.keyboard.up('k');
  await page.keyboard.down('d');await step(5);await page.keyboard.up('d');
  await page.keyboard.down('f');await step(5.5);await page.keyboard.up('f');
  assert.equal(await page.locator('#combo').textContent(),'4 COMBO');
  await step(6.1);await phase('ended');
  assert.equal(await page.locator('#result-just').textContent(),'4');
  assert.equal(await page.locator('#result-far').textContent(),'0');
  assert.equal(await page.locator('#result-miss').textContent(),'0');
  // 4 JUST of 6 chart notes (skipped notes stay in the denominator, so skipping cannot inflate score).
  assert.equal(await page.locator('#result-score').textContent(),'666667');
  assert.equal(Object.values(await records()).length,1);
  assert.deepEqual(Object.values(await records())[0].slice(0,3),[666667,'F',1]);
  assert.deepEqual(errors,[]);

  // A fresh page pre-seeded with stored options shows the persisted values on boot.
  const second=await launchPage(t,'seed',{engine,seed:{
    'rustlaser-skip-intro-ms':'5000','rustlaser-practice-mode':'fc',
  }});
  assert.equal(await second.page.locator('#picker-skip-intro').inputValue(),'5');
  assert.equal(await second.page.locator('#picker-practice').getAttribute('data-mode'),'fc');
  assert.equal(await second.page.locator('#picker-practice').getAttribute('aria-pressed'),'true');
  assert.deepEqual(second.errors,[]);
 });

 test(engine+' PRACTICE FC/AJ fades and restarts 1500 ms before the failing note, skips notes and never records partial runs',{skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:220_000},async t=>{
  const {page,errors}=await launchPage(t,'practice',{engine});
  const phase=phaseWaiter(page);
  const step=seconds=>page.evaluate(s=>window.step(s),seconds);
  const music=()=>page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  const cues=()=>page.evaluate(()=>window.hitCues().map(s=>({when:s.when,stopped:!!s.stopped})));
  const records=()=>page.evaluate(()=>{
    const out={};for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(k.startsWith('rustlaser-play-record-v1:'))out[k]=JSON.parse(localStorage.getItem(k));
    }
    return out;
  });
  const hit=async(key,at)=>{await page.keyboard.down(key);await step(at);await page.keyboard.up(key);};
  const canvasPixel=(x,y)=>page.evaluate(([x,y])=>[...document.querySelector('#canvas').getContext('2d').getImageData(x,y,1,1).data],[x,y]);
  await page.locator('#project').setInputFiles(practiceSetup);
  await phase('songs');
  await page.waitForFunction(()=>document.querySelector('#picker-practice').getBoundingClientRect().width>0,null,{polling:25,timeout:8000});
  // Set FC (off → fc).
  await page.locator('#picker-practice').click();
  assert.equal(await page.locator('#picker-practice').getAttribute('data-mode'),'fc');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-practice-mode')),'fc');
  await page.getByRole('button',{name:'Practice Test',exact:true}).click();
  await phase('difficulty');
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25,timeout:8000});
  await page.getByRole('button',{name:/^normal\b/i}).click();
  await phase('playing');
  await page.waitForFunction(()=>window.musicSources().length===1&&window.hitCues().length>=6,null,{polling:25,timeout:8000});
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
  const at=(s,ms)=>s.when-s.offset+3+ms/1000;
  let sources=await music();
  const initial=sources[0];near(initial.when,1);near(initial.offset,0); // fixed 4 s preroll: 4 - 3 s authored offset
  await hit('k',at(initial,500));
  await hit('d',at(initial,1000)-.08);
  assert.equal(await page.locator('#play-timing-error').textContent(),'EARLY -80ms');
  assert.equal(await page.locator('#combo').textContent(),'2 COMBO','FC continues after EARLY');
  const firstMiss=at(initial,1500)+.2;
  await step(firstMiss);sources=await music();assert.equal(sources.length,1);assert.equal(sources[0].stopped,true);
  assert.equal(await page.evaluate(()=>window.hitCues().every(s=>s.stopped)),true,'hit cues stop with the fade');
  await step(firstMiss+.25);assert.equal((await music()).length,1);
  const mid=await canvasPixel(240,180);
  assert.ok(mid[0]>100&&mid[0]<255,'mid fade is a white veil, not the full frame');
  await step(firstMiss+.499);assert.equal((await music()).length,1);
  assert.deepEqual(await canvasPixel(240,180),[255,255,255,255]);
  const restart=firstMiss+.55;await step(restart);
  sources=await music();assert.equal(sources.length,2);
  near(sources[1].when,restart+1);near(sources[1].offset,0);
  assert.equal(await page.locator('#combo').textContent(),'');
  assert.deepEqual(await records(),{});
  await page.keyboard.press('Escape');await phase('paused');
  await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  await phase('difficulty');
  await page.waitForFunction(()=>document.querySelector('#picker-practice').getBoundingClientRect().width>0,null,{polling:25,timeout:8000});
  await page.locator('#picker-practice').click();
  assert.equal(await page.locator('#picker-practice').getAttribute('data-mode'),'aj');
  await page.getByRole('button',{name:/^normal\b/i}).click();await phase('playing');
  await page.waitForFunction(()=>window.musicSources().length===3,null,{polling:25,timeout:8000});
  const aj=(await music())[2];near(aj.when,restart+1);
  await hit('k',at(aj,500));assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  const early=at(aj,1000)-.08;await hit('d',early);
  assert.equal((await music())[2].stopped,true,'AJ fails on EARLY');
  await step(early+.25);await step(early+.499);assert.equal((await music()).length,3);
  const ajAgain=early+.53;await step(ajAgain);
  sources=await music();assert.equal(sources.length,4);near(sources[3].when,ajAgain+1);near(sources[3].offset,0);
  const live=sources[3];
  for(const [key,ms] of [['k',500],['d',1000],['f',1500],['j',2000]])await hit(key,at(live,ms));
  assert.equal(await page.locator('#combo').textContent(),'4 COMBO');
  const miss=at(live,2500)+.2;
  await step(miss);assert.equal((await music())[3].stopped,true);
  await step(miss+.25);await step(miss+.499);assert.equal((await music()).length,4);
  const rewind=miss+.55;
  await step(rewind);sources=await music();assert.equal(sources.length,5);
  const resumed=sources[4];near(resumed.when,rewind+.2);near(resumed.offset,.2);
  near(at(resumed,1000),rewind+4);
  const cueList=await cues();
  const liveCues=cueList.filter(c=>!c.stopped).map(c=>Math.round(c.when*1000)/1000);
  const expectedLive=[1000,1500,2000,2500,3000].map(t=>Math.round((at(resumed,t)-.09)*1000)/1000);
  assert.deepEqual([...new Set(liveCues)].sort((a,b)=>a-b),expectedLive);
  await step(at(resumed,500)+.2);
  assert.equal(await page.locator('#combo').textContent(),'');
  for(const [key,ms] of [['d',1000],['f',1500],['j',2000],['d',2500],['f',3000]])await hit(key,at(resumed,ms));
  assert.equal(await page.locator('#combo').textContent(),'5 COMBO');
  await step(at(resumed,3000)+.6);await phase('ended');
  assert.equal(await page.locator('#result-just').textContent(),'5');
  assert.equal(await page.locator('#result-far').textContent(),'0');
  assert.equal(await page.locator('#result-miss').textContent(),'0');
  // 5 of the 6 chart notes (the skipped note stays in the denominator).
  assert.equal(await page.locator('#result-score').textContent(),'833333');
  assert.deepEqual(await records(),{},'a practice run that restarted is never written to local records');
  assert.deepEqual(errors,[]);
 });
}
