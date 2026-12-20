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

for(const engine of ['Chromium','WPE WebKit'])test(engine+' pauses, resumes with a short re-entry, retries and exits without polluting records',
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
  const records=()=>page.evaluate(()=>{
    const out={};
    for(let i=0;i<localStorage.length;i++){
      const k=localStorage.key(i);
      if(k.startsWith('rustlaser-play-record-v1:'))out[k]=JSON.parse(localStorage.getItem(k));
    }
    return out;
  });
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
  // Four-beat lead-in: 120 BPM -> 2 s, recording scheduled from its own start.
  let music=await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,duration:s.buffer.duration,stopped:!!s.stopped})));
  assert.deepEqual(music,[{when:2,offset:0,duration:30,stopped:false}]);
  assert.equal(await page.locator('#play-timing-error').textContent(),'');
  await page.keyboard.down('d');await step(2.5);await page.keyboard.up('d');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms');
  // Pause with Escape (PC) at chart time 500 ms.
  await page.keyboard.press('Escape');await phase('paused');
  assert.equal(await page.locator('#pause-menu').isVisible(),true);
  assert.equal(await page.locator('#pause-resume').evaluate(e=>e===document.activeElement),true);
  assert.deepEqual(await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped}))),
    [{when:2,offset:0,stopped:true}]);
  assert.ok(await page.evaluate(()=>window.hitCues().length===3&&window.hitCues().every(s=>s.stopped)),'scheduled hit SFX cues stop with the pause');
  // No time, judgement, input or audio may advance while paused.
  const pausedState=await page.evaluate(()=>({sources:window.__sources.length,stopped:window.__sources.every(s=>s.stopped)}));
  await page.keyboard.down('f');await step(3.0);await page.keyboard.up('f');
  assert.equal(await page.locator('body').getAttribute('data-phase'),'paused');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  assert.equal(await page.evaluate(()=>window.__sources.length),pausedState.sources);
  // Resume: 750 ms silent re-entry, then continuation from the same audio offset.
  await page.locator('#pause-resume').click();
  await page.evaluate(()=>document.getElementById('pause-resume').click()); // ignored double activation
  await step(3.0); // still inside the re-entry window
  assert.equal(await page.locator('body').getAttribute('data-phase'),'paused');
  music=await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  assert.equal(music.length,2,'only one resumed source is created');
  assert.equal(music[1].when,3.75);
  assert.ok(Math.abs(music[1].offset-.5)<1e-9);
  assert.equal(await page.locator('#pause-menu').isVisible(),false);
  await step(3.5); // still inside the re-entry window
  assert.equal(await page.locator('body').getAttribute('data-phase'),'paused');
  await step(3.75); // re-entry ends; chart clock is still at 500 ms
  assert.equal(await page.locator('body').getAttribute('data-phase'),'playing');
  await step(4.0);
  assert.equal(await page.locator('body').getAttribute('data-phase'),'playing');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  // Future cues are rescheduled from the new origin; the past cue is not replayed.
  const cues=await page.evaluate(()=>window.hitCues().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  assert.deepEqual(cues.filter(s=>!s.stopped).map(s=>s.when).sort((a,b)=>a-b),[4.66,5.66]);
  assert.equal(cues.some(s=>Math.abs(s.when-3.66)<1e-9),false);
  // Continue judging on the same timeline: beat 3 at 1500 ms -> ctx 4.75.
  await page.keyboard.down('f');await step(4.75);await page.keyboard.up('f');
  assert.equal(await page.locator('#combo').textContent(),'2 COMBO');
  await page.keyboard.down('j');await step(5.75);await page.keyboard.up('j');
  assert.equal(await page.locator('#combo').textContent(),'3 COMBO');
  await step(6.4);await phase('ended');
  let saved=Object.values(await records());
  assert.deepEqual(saved,[[1000000,'AJ',1,100]]);

  // Retry after Pause button (touch): restarts the same chart and drops the abandoned play.
  await page.locator('#result-back').click();await phase('difficulty');
  await pickNormal();await phase('playing');
  music=await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  assert.equal(music.at(-1).when,8.4);
  await step(8.9);
  await page.locator('#pause').click();await phase('paused');
  await page.locator('#pause-retry').click();await phase('playing');
  assert.equal(await page.locator('#combo').textContent(),'');
  assert.equal(await page.locator('#play-score').textContent(),'スコア 000000');
  assert.deepEqual(Object.values(await records()),[[1000000,'AJ',1,100]],'retry does not add a play count or replace the record');
  music=await page.evaluate(()=>window.musicSources().map(s=>({when:s.when,offset:s.offset,stopped:!!s.stopped})));
  assert.equal(music.at(-1).offset,0);
  // Exit from pause is also not a completed play.
  await page.keyboard.press('Escape');await phase('paused');
  await page.locator('#pause-exit').click();await phase('difficulty');
  assert.equal(await page.locator('#pause-menu').isVisible(),false);
  assert.deepEqual(Object.values(await records()),[[1000000,'AJ',1,100]]);

  // Losing focus or going to the background pauses; hiding during re-entry cancels it.
  await pickNormal();await phase('playing');
  await step(11.4); // chart time 500 ms for epoch 8.9 + 2 s lead-in
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await phase('paused');
  assert.equal(await page.locator('#pause-menu').isVisible(),true);
  await page.locator('#pause-resume').click();
  await step(11.5);
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await page.locator('body').getAttribute('data-phase'),'paused');
  assert.equal(await page.locator('#pause-menu').isVisible(),true,'background during re-entry returns to the pause menu');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});});
  await page.locator('#pause-resume').click();
  await step(12.3);await phase('playing');
  await page.keyboard.press('Escape');await phase('paused');
  await page.locator('#pause-exit').click();await phase('difficulty');
  assert.deepEqual(Object.values(await records()),[[1000000,'AJ',1,100]]);
  assert.deepEqual(errors,[]);
});
