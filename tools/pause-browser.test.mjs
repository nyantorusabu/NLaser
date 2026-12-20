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
  '#Pause Test/120/0','*NORMAL/3',
  '1/1/0/1/null','3/2/0/1/null','5/3/0/1/null',
 ]]}},
 {name:'MUSIC',sounds:[{name:'Pause Test',md5ext:asset}]},
]};
const setup={name:'pause.sb3',mimeType:'application/zip',buffer:scratchZip([
 {name:'project.json',bytes:Buffer.from(JSON.stringify(project))},
 {name:asset,bytes:wav},
])};

for(const engine of ['Chromium','WPE WebKit'])test(engine+' pauses on Canvas with a four-beat count-in, retries and exits without polluting records',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:90_000},async t=>{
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
  await page.addInitScript(()=>{
    localStorage.setItem('rustlaser-screen-mode','scratch');
    window.__t=0;
    window.__sources=[];window.__pending=new Map();window.__nextId=0;
    const nativeFrame=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
    class FakeAudio{
      constructor(){this.state='running';this.destination={};window.__audio=this;}
      get currentTime(){return window.__t;}
      async resume(){this.state='running';}
      addEventListener(){}
      async decodeAudioData(bytes){
        // Music recordings are large; the packed SFX bank cues are small.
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
    window.musicSources=()=>window.__sources.filter(s=>s.buffer?.duration>1);
    window.cueSources=()=>window.__sources.filter(s=>s.buffer?.duration<1);
    window.hitCues=()=>window.cueSources().filter(s=>s.when>0);
  });
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:25,timeout:12000});
  const step=seconds=>page.evaluate(s=>window.step(s),seconds);
  const status=()=>page.locator('#pause-status').textContent();
  const records=()=>page.evaluate(()=>{
    const out={};
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(k.startsWith('rustlaser-play-record-v1:'))out[k]=JSON.parse(localStorage.getItem(k));
    }
    return out;
  });
  const optionClient=id=>page.evaluate(async id=>{
    const m=await import('/pause-stage.mjs');
    const c=document.querySelector('#canvas'),r=c.getBoundingClientRect();
    const L=m.pauseStageLayout(c.width,c.height,document.body.dataset.screenMode);
    const row=L.rows.find(entry=>entry.id===id);
    const px=((row.centerX-row.radius+row.right)/2+L.offsetX)*L.sx;
    const py=(row.y+L.offsetY)*L.sy;
    return {x:r.left+px*r.width/c.width,y:r.top+py*r.height/c.height};
  },id);
  const pauseButtonClient=()=>page.evaluate(async()=>{
    const m=await import('/pause-stage.mjs');
    const c=document.querySelector('#canvas'),r=c.getBoundingClientRect();
    const ratio=c.width/r.width;
    const L=m.pauseButtonLayout(c.width,c.height,document.body.dataset.screenMode,{pixelRatio:ratio});
    return {x:r.left+L.cx*r.width/c.width,y:r.top+L.cy*r.height/c.height};
  });
  const pixel=(x,y)=>page.evaluate(([x,y])=>{
    const c=document.querySelector('#canvas');
    return [...c.getContext('2d').getImageData(x,y,1,1).data];
  },[x,y]);
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:20000});
  await page.locator('#project').setInputFiles(setup);
  await phase('songs');
  const pickNormal=async()=>{
    await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25,timeout:8000});
    await page.getByRole('button',{name:/^normal\b/i}).click();
  };
  const enter=async()=>{
    await page.getByRole('button',{name:'Pause Test',exact:true}).click();
    await phase('difficulty');
    await pickNormal();
    await phase('playing');
  };
  await enter();
  await page.waitForFunction(()=>window.hitCues().length>=3,null,{polling:25,timeout:8000});
  // No HTML pause dialog/button exists any more: everything is on the Canvas.
  assert.equal(await page.locator('#pause-menu').count(),0);
  assert.equal(await page.locator('#pause').count(),0);
  // Re:LASER four-second preroll: recording scheduled from its own start.
  let music=await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,duration:s.buffer.duration,stopped:!!s.stopped})));
  assert.deepEqual(music,[{when:4,offset:0,duration:30,stopped:false}]);
  assert.equal(await page.locator('#play-timing-error').textContent(),'');
  await page.keyboard.down('d');await step(4.5);await page.keyboard.up('d');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms');
  // Hovering the Canvas Pause button shows the pointer cursor.
  const pausePoint=await pauseButtonClient();
  await page.mouse.move(pausePoint.x,pausePoint.y);
  assert.equal(await page.locator('#canvas').evaluate(c=>c.style.cursor),'pointer');
  // Pause with Escape (PC) at chart time 500 ms.
  await page.keyboard.press('Escape');await phase('paused');
  assert.equal(await status(),'一時停止中: 再開');
  // Canvas-drawn menu: white panel, blue PAUSED header, active blue RESUME and light blue RETRY capsule.
  assert.deepEqual(await pixel(110,83),[102,102,255,255]);
  assert.deepEqual(await pixel(115,150),[102,102,255,255]);
  assert.deepEqual(await pixel(115,198),[170,204,255,255]);
  assert.deepEqual(await pixel(95,285),[255,255,255,255]);
  assert.deepEqual(await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped}))),
    [{when:4,offset:0,stopped:true}]);
  assert.ok(await page.evaluate(()=>window.hitCues().length===3&&window.hitCues().every(s=>s.stopped)),'scheduled hit SFX cues stop with the pause');
  // No time, judgement, input or audio may advance while paused.
  const pausedState=await page.evaluate(()=>({sources:window.__sources.length,stopped:window.__sources.every(s=>s.stopped)}));
  await page.keyboard.down('f');await step(5.5);await page.keyboard.up('f');
  assert.equal(await page.locator('body').getAttribute('data-phase'),'paused');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  assert.equal(await page.evaluate(()=>window.__sources.length),pausedState.sources);
  // Keyboard focus, hover and the sr-only live status follow the same Canvas menu.
  await page.keyboard.press('ArrowDown');assert.equal(await status(),'一時停止中: リトライ');
  await page.keyboard.press('ArrowDown');assert.equal(await status(),'一時停止中: 終了');
  await page.keyboard.press('ArrowUp');assert.equal(await status(),'一時停止中: リトライ');
  await page.keyboard.press('ArrowUp');assert.equal(await status(),'一時停止中: 再開');
  const exitPoint=await optionClient('exit'),resumePoint=await optionClient('resume'),retryPoint=await optionClient('retry');
  await page.mouse.move(exitPoint.x,exitPoint.y);assert.equal(await status(),'一時停止中: 終了');
  await page.mouse.move(retryPoint.x,retryPoint.y);assert.equal(await status(),'一時停止中: リトライ');
  await page.mouse.move(resumePoint.x,resumePoint.y);assert.equal(await status(),'一時停止中: 再開');
  // Resume: four beats at the paused position's BPM = 4 * 60000/120 = 2000 ms.
  // Audio time is 5.5 s, so the resumed source is scheduled at 7.5 s.
  await page.mouse.click(resumePoint.x,resumePoint.y);
  await page.mouse.click(resumePoint.x,resumePoint.y); // ignored double activation
  assert.equal(await status(),'再開準備中 残り4拍');
  music=await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  assert.equal(music.length,2,'only one resumed source is created');
  assert.equal(music[1].when,7.5);
  assert.ok(Math.abs(music[1].offset-.5)<1e-9);
  await step(6.5); // count-in: 1000 ms left -> 2 beats
  assert.equal(await page.locator('body').getAttribute('data-phase'),'paused');
  assert.equal(await status(),'再開準備中 残り2拍');
  await step(7.0); // count-in: 500 ms left -> 1 beat
  assert.equal(await status(),'再開準備中 残り1拍');
  await step(7.5); // count-in ends; chart clock is still at 500 ms
  assert.equal(await page.locator('body').getAttribute('data-phase'),'playing');
  assert.equal(await status(),'');
  await step(7.75);
  assert.equal(await page.locator('body').getAttribute('data-phase'),'playing');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  // Future cues are rescheduled from the new origin; the past cue is not replayed.
  // musicStart = resumeAt - (500ms) = 7.0; note 3 at 1500ms -> 7.0 + 1.41 = 8.41.
  const cues=await page.evaluate(()=>window.hitCues().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  assert.deepEqual(cues.filter(s=>!s.stopped).map(s=>s.when).sort((a,b)=>a-b),[8.41,9.41]);
  assert.equal(cues.some(s=>Math.abs(s.when-7.41)<1e-9),false);
  // Continue judging on the same timeline: beat 3 at 1500 ms -> ctx 8.5.
  await page.keyboard.down('f');await step(8.5);await page.keyboard.up('f');
  assert.equal(await page.locator('#combo').textContent(),'2 COMBO');
  await page.keyboard.down('j');await step(9.5);await page.keyboard.up('j');
  assert.equal(await page.locator('#combo').textContent(),'3 COMBO');
  await step(10.2);await phase('ended');
  let saved=Object.values(await records());
  assert.deepEqual(saved,[[1000000,'AJ',1,100]]);

  // Retry after the Canvas Pause button: restarts the same chart with a new
  // four-second preroll and drops the abandoned play.
  await page.locator('#result-back').click();await phase('difficulty');
  await pickNormal();await phase('playing');
  music=await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  assert.equal(music.at(-1).when,14.2);
  await step(14.7); // chart time 500 ms
  const pausePoint2=await pauseButtonClient();
  await page.mouse.click(pausePoint2.x,pausePoint2.y);await phase('paused');
  assert.equal(await status(),'一時停止中: 再開');
  await page.mouse.click(retryPoint.x,retryPoint.y);await phase('playing');
  assert.equal(await page.locator('#combo').textContent(),'');
  assert.equal(await page.locator('#play-score').textContent(),'スコア 000000');
  assert.deepEqual(Object.values(await records()),[[1000000,'AJ',1,100]],'retry does not add a play count or replace the record');
  music=await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  assert.equal(music.at(-1).when,18.7);
  assert.equal(music.at(-1).offset,0);
  // Exit from pause (keyboard focus + Enter) is also not a completed play.
  await page.keyboard.press('Escape');await phase('paused');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  assert.equal(await status(),'一時停止中: 終了');
  await page.keyboard.press('Enter');await phase('difficulty');
  assert.equal(await status(),'');
  assert.deepEqual(Object.values(await records()),[[1000000,'AJ',1,100]]);

  // Losing focus or going to the background pauses; hiding during count-in cancels it.
  await pickNormal();await phase('playing');
  await step(19.2); // epoch 14.7 + 4 s preroll + 500 ms chart time
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await phase('paused');
  assert.equal(await status(),'一時停止中: 再開');
  const resumePoint2=await optionClient('resume');
  await page.mouse.click(resumePoint2.x,resumePoint2.y);
  assert.equal(await status(),'再開準備中 残り4拍');
  await step(19.3);
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await page.locator('body').getAttribute('data-phase'),'paused');
  assert.equal(await status(),'一時停止中: 再開','background during count-in returns to the pause menu');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});});
  await page.mouse.click(resumePoint2.x,resumePoint2.y);
  await step(21.3);await phase('playing');
  assert.equal(await status(),'');
  await page.keyboard.press('Escape');await phase('paused');
  await page.mouse.click(exitPoint.x,exitPoint.y);await phase('difficulty');
  assert.deepEqual(Object.values(await records()),[[1000000,'AJ',1,100]]);
  assert.deepEqual(errors,[]);
});
