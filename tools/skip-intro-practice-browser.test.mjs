import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav} from './scratch-audio-fixture.mjs';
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
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(seed=>{
    localStorage.setItem('rustlaser-screen-mode','scratch');
    if(seed)for(const [key,value] of Object.entries(seed))localStorage.setItem(key,value);
    window.__t=0;
    window.__sources=[];window.__pending=new Map();window.__nextId=0;
    const nativeFrame=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
    class FakeAudio{
      constructor(){this.state='running';this.destination={};window.__audio=this;}
      get currentTime(){return window.__t;}
      async resume(){this.state='running';}
      addEventListener(){}
      async decodeAudioData(bytes){
        return {duration:bytes.byteLength>50000?30:0.17};
      }
      createGain(){return {gain:{value:1,setTargetAtTime(){},setValueAtTime(){}},connect(){},disconnect(){}};}
      createBufferSource(){
        const source={context:this,buffer:null,connect(){},disconnect(){},addEventListener(){},removeEventListener(){},
          start(when=0,offset=0){this.when=when;this.offset=offset;this.started=true;window.__sources.push(this);},
          stop(){this.stopped=true;this.stopCount=(this.stopCount??0)+1;},
        };
        return source;
      }
    }
    Object.defineProperty(window,'AudioContext',{value:FakeAudio});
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
      window.__t=seconds;
      const queue=[...window.__pending.values()];window.__pending.clear();
      queue.forEach(fn=>fn(seconds*1000));
    };
    // Menu preview sources call start() with when=0; game music is always scheduled ahead (>0).
    window.musicSources=()=>window.__sources.filter(s=>s.buffer?.duration>1&&s.when>0);
    window.cueSources=()=>window.__sources.filter(s=>s.buffer?.duration<1);
    window.hitCues=()=>window.cueSources().filter(s=>s.when>0);
  },seed??null);
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:20000});
  return {page,errors};
}

for(const engine of ['Chromium','WPE WebKit']){
 test(engine+' SKIP INTRO starts directly at the skipped point with the four-second preroll and skips cues/notes',{skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:120_000},async t=>{
  const {page,errors}=await launchPage(t,'skip',{engine});
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:25,timeout:12000});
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
  assert.deepEqual(await pixel(80,226),[255,255,255,255],'off field is drawn white on the picker Canvas');
  assert.deepEqual(await pixel(80,262),[255,255,255,255],'PRACTICE off box is white on the Canvas');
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
    const expected=mode==='off'?[255,255,255,255]:[102,102,255,255];
    assert.deepEqual(await pixel(80,262),expected,`PRACTICE ${label} is drawn on the Canvas`);
  }
  // Enter difficulty and start: offset 140, skip 5000 -> audio starts at launch+0.2
  // from 1340 ms (target audio 5140 ms = 3000+4000-3800... wait: 140+5000-3800=1340).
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
  // First frame at chart rel 1000 (skipMs-4000): no MISS from the skipped notes.
  await step(0.5);
  assert.equal(await page.locator('#combo').textContent(),'');
  await step(3.9); // chart rel 4900, still before the target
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

 test(engine+' PRACTICE FC/AJ fades and restarts 1500 ms before the failing note, skips notes and never records partial runs',{skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:120_000},async t=>{
  const {page,errors}=await launchPage(t,'practice',{engine});
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:25,timeout:12000});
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
  // Offset 3000: normal start schedules audio at launch+1.0 s so beat 0 is at launch+4 s.
  // Note contexts (rel ms after beat 0): 500→+4.5, 1000→+5.0, 1500→+5.5, 2000→+6.0, 2500→+6.5, 3000→+7.0.
  let sources=await music();
  assert.equal(sources[0].when,1);assert.equal(sources[0].offset,0);
  // Flow A (FC): rel 500 JUST, rel 1000 EARLY -80 ms (FC does NOT fail), rel 1500 MISS -> fade.
  await hit('k',4.5);
  await hit('d',4.92);
  assert.equal(await page.locator('#play-timing-error').textContent(),'EARLY -80ms');
  assert.equal(await page.locator('#combo').textContent(),'2 COMBO','FC continues after EARLY');
  await step(5.7);
  // The MISS at rel 1500 starts the 500 ms fade: audio and cues stop, judged position 1500 -> target 0.
  sources=await music();
  assert.equal(sources.length,1);
  assert.equal(sources[0].stopped,true,'audio stops when PRACTICE failure fade begins');
  assert.equal(await page.evaluate(()=>window.hitCues().every(s=>s.stopped)),true,'hit cues stop with the fade');
  assert.equal(await page.locator('body').getAttribute('data-phase'),'playing');
  await step(5.95); // +250 ms: fade 0.5, veil alpha ~0.667 -> not white yet
  assert.equal((await music()).length,1);
  const mid=await canvasPixel(240,180);
  assert.ok(mid[0]>100&&mid[0]<255,'mid fade is a white veil, not the full frame');
  await step(6.2); // +250 ms: fade 1.0 (not > 1) -> still fading, fully white veil
  assert.equal((await music()).length,1,'restart waits until fade exceeds 1');
  assert.deepEqual(await canvasPixel(240,180),[255,255,255,255],'settled fade veil is white');
  await step(6.25); // +50 ms: fade 1.1 -> restart at audio time 6.25 from target 0
  sources=await music();
  assert.equal(sources.length,2);
  assert.equal(sources[1].when,7.25,'target 0 restarts with the normal 4-second preroll clock');
  assert.equal(sources[1].offset,0);
  assert.equal(sources[0].stopped,true);
  assert.equal(await page.locator('#combo').textContent(),'', 'combo resets on the practice restart');
  assert.equal(await page.locator('#play-score').textContent(),'スコア 000000');
  assert.deepEqual(await records(),{});

  // Flow B (AJ): switch to AJ, press EARLY -> immediate failure and restart.
  await page.keyboard.press('Escape');await phase('paused');
  await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  await phase('difficulty');
  await page.waitForFunction(()=>document.querySelector('#picker-practice').getBoundingClientRect().width>0,null,{polling:25,timeout:8000});
  await page.locator('#picker-practice').click();
  assert.equal(await page.locator('#picker-practice').getAttribute('data-mode'),'aj');
  await page.getByRole('button',{name:/^normal\b/i}).click();
  await phase('playing');
  await page.waitForFunction(()=>window.musicSources().length===3,null,{polling:25,timeout:8000});
  sources=await music();
  assert.equal(sources[2].when,7.25); // epoch 6.25 + 1.0
  await step(10.5);
  // rel 500 at 10.75 (6.25+4.5) JUST; rel 1000 at 11.25: press 80 ms early -> EARLY -> AJ fails.
  await hit('k',10.75);
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  await hit('d',11.17);
  sources=await music();
  assert.equal(sources[2].stopped,true,'AJ fails on EARLY');
  await step(11.42);await step(11.67);
  assert.equal((await music()).length,3,'fade 1.0 is not yet a restart');
  await step(11.7); // fade 1.06 -> restart at epoch 11.70, target 0 -> when 12.70
  sources=await music();
  assert.equal(sources.length,4);
  assert.equal(sources[3].when,12.7);
  assert.equal(sources[3].offset,0);
  assert.equal(await page.locator('#combo').textContent(),'');

  // Flow C (AJ): hit rel 500/1000/1500/2000 as JUST, miss rel 2500 -> target 1000 ms.
  // offset 3000 + 1000 = 4000 ms target audio -> direct seek to 200 ms, launch+0.2, 4 s preroll.
  await hit('k',16.2); // rel 500 (epoch 11.7 + 4.5)
  await hit('d',16.7);
  await hit('f',17.2);
  await hit('j',17.7);
  assert.equal(await page.locator('#combo').textContent(),'4 COMBO');
  await step(18.4); // miss of rel 2500 (note time 5500 judged at t 5700)
  assert.equal((await music())[3].stopped,true,'AJ fails on MISS');
  await step(18.65);await step(18.9);
  assert.equal((await music()).length,4);
  await step(18.95); // fade 1.1 -> restart with target 1000 ms
  sources=await music();
  assert.equal(sources.length,5);
  assert.equal(sources[4].when,19.15,'skip restart schedules at epoch + 0.2 s');
  assert.ok(Math.abs(sources[4].offset-0.2)<1e-9,'restart directly seeks to target audio 4000 ms - 3800 ms = 200 ms');
  assert.equal(sources[4].stopped,false);
  assert.equal(await page.locator('#combo').textContent(),'');
  // Skipped note rel 500 (note time 3500) would miss at t=3633 -> ctx 22.58 during preroll.
  // It must produce no MISS and no hit cue at that time; playable notes start at rel 1000 (ctx 22.95).
  const cueList=await page.evaluate(()=>window.hitCues().map(s=>({when:s.when,stopped:!!s.stopped,offset:s.offset})));
  const liveCues=cueList.filter(c=>!c.stopped).map(c=>Math.round(c.when*1000)/1000);
  // audioOrigin = 19.15 - 0.2 = 18.95; cues from note times >= 4000: 4000,4500,5000,5500,6000 -> when = 18.95+(t-90)/1000.
  const expectedLive=[4000,4500,5000,5500,6000].map(t=>Math.round((18.95+(t-90)/1000)*1000)/1000);
  assert.deepEqual([...new Set(liveCues)].sort((a,b)=>a-b),expectedLive,'cues only for notes at/after the rewind target');
  await step(22.6); // past the skipped note rel 500
  assert.equal(await page.locator('#combo').textContent(),'');
  await hit('d',22.95); // rel 1000 = target
  await hit('f',23.45);
  await hit('j',23.95);
  await hit('d',24.45);
  await hit('f',24.95);
  assert.equal(await page.locator('#combo').textContent(),'5 COMBO');
  await step(25.55);await phase('ended');
  assert.equal(await page.locator('#result-just').textContent(),'5');
  assert.equal(await page.locator('#result-far').textContent(),'0');
  assert.equal(await page.locator('#result-miss').textContent(),'0');
  // 5 of the 6 chart notes (the skipped note stays in the denominator).
  assert.equal(await page.locator('#result-score').textContent(),'833333');
  assert.deepEqual(await records(),{},'a practice run that restarted is never written to local records');
  assert.deepEqual(errors,[]);
 });
}
