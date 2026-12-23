import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav,routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const asset='1234567890abcdef1234567890abcdef.wav';
const project={targets:[
 {isStage:true,lists:{a:['譜面データ/charts',[
  '#Pause output gate/120/0','*NORMAL/3',
  '1/1/0/1/3','1.2/2/0/1/null','2/1/0/1/null','4/4/0/1/null',
 ]]}},
 {name:'MUSIC',sounds:[{name:'Pause output gate',md5ext:asset}]},
]};
const setup={name:'pause-output.sb3',mimeType:'application/zip',buffer:scratchZip([
 {name:'project.json',bytes:Buffer.from(JSON.stringify(project))},{name:asset,bytes:wav},
])};
const close=(actual,expected,tolerance=.002)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+' != '+expected);
for(const engine of ['Chromium','WPE WebKit'])test(engine+' resumes on the snapshot clock, never drops the boundary cue and resets held input',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:145000},async t=>{
 const bundle=process.env.RELASER_PAUSE_BUNDLE;
 const built=await import(bundle?pathToFileURL(bundle):'../dist/server/index.js');
 const packed=built.createNe013Handler?.({mountPath:'/'})??built.default;
 const srv=createServer(async(req,res)=>{
  const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>srv.closeAllConnections());t.after(()=>srv.close());await once(srv,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const chromiumPath=process.env.RELASER_CHROMIUM_PATH;
 const chrome=engine==='Chromium'&&!chromiumPath?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
 const browser=engine==='Chromium'?await chromium.launch(chromiumPath?{executablePath:chromiumPath,args:['--disable-quic']}:
   {executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 for(const clock of ['valid','invalid','absent']){
  const page=await browser.newPage({viewport:{width:640,height:480},hasTouch:true,reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await routeScratchFixtureAudio(page);
  await initWithFixtureAudio(page,clock=>{
   const a=window.fixtureAudio,wall=performance.now.bind(performance);
   // When the fixture clock is armed, its reported output timestamp and
   // extrapolation must share the exact same virtual instant.
   Object.defineProperty(performance,'now',{value:()=>a.time>0?a.time*1000:wall()});
   if(clock!=='absent')AudioContext.prototype.getOutputTimestamp=function(){
    return clock==='valid'?{contextTime:a.time-.05,performanceTime:performance.now()}:{contextTime:0,performanceTime:0};
   };
   const pending=new Map(),r=window.requestAnimationFrame.bind(window),c=window.cancelAnimationFrame.bind(window);
   let seq=0;
   window.requestAnimationFrame=fn=>{
    if(['playing','paused','ended'].includes(document.body?.dataset.phase)){const id=--seq;pending.set(id,fn);return id;}
    return r(fn);
   };
   window.cancelAnimationFrame=id=>id<0?pending.delete(id):c(id);
   window.stepGate=seconds=>{
    a.time=seconds;
    const items=[...pending.values()];pending.clear();for(const fn of items)fn(seconds*1000);
   };
   window.gate={pose:[],judge:[],beforeTouch:0,afterTouch:null};
   const original=WebAssembly.instantiate;
   WebAssembly.instantiate=async (...args)=>{
    const r=await original(...args),w=r.instance?.exports;
    if(!w?.judge_frame)return r;
    return {...r,instance:{exports:{...w,position(time,...parts){
     if(document.body.dataset.phase==='paused')gate.pose.push(time);
     return w.position(time,...parts);
    },judge_frame(time,...inputs){
     gate.judge.push({time,inputs});return w.judge_frame(time,...inputs);
    }}}};
   };
   // The dead .keys buttons are gone, so held lanes are read from the judge
   // gate instead: run one gate frame while the trusted touch is down and
   // record the held mask the judge saw (bit 0 = 'd' key, bit 3 = touch).
   document.addEventListener('pointerdown',event=>{
    if(event.isTrusted&&event.pointerType==='touch'&&document.body.dataset.phase==='playing'&&event.target.closest('#game-field')){
     window.stepGate(window.fixtureAudio.time);
     gate.beforeTouch=gate.judge.at(-1).inputs[0];
     // Use a trusted browser touch; dispatch the Pause key while that contact
     // is still down. Touch-up arrives only after the input reset.
     document.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape',bubbles:true,cancelable:true}));
     // No synchronous read of the cleared inputs exists any more: the
     // post-resume assertion below (judged[0].inputs [0,0]) proves Pause
     // cleared both the held key and the touch.
     gate.afterTouch=null;
    }
   });
  },clock);
  const phase=phaseWaiter(page),step=time=>page.evaluate(time=>stepGate(time),time);
  const stats=()=>page.evaluate(()=>({
   ...gate,phase:document.body.dataset.phase,status:document.querySelector('#pause-status').textContent,
   music:fixtureAudio.music().map(({when,offset,stopped})=>({when,offset,stopped:!!stopped})),
   cues:fixtureAudio.cues().map(({when,stopped})=>({when,stopped:!!stopped})),
  }));
  try{
   await page.goto('http://127.0.0.1:'+srv.address().port);
   await phase('title',45000);
   await page.locator('#project').setInputFiles(setup);await phase('songs');
   await page.getByRole('button',{name:'Pause output gate',exact:true}).tap();await phase('difficulty');
   await page.getByRole('button',{name:/^NORMAL\b/i}).tap();await phase('playing');
   await page.waitForFunction(()=>fixtureAudio.cues().length===4);
   const lag=clock==='valid'?.05:0;
   await page.keyboard.down('d');await step((await stats()).music[0].when+.5+lag);
   const played=await stats();
   assert.equal(played.judge.at(-1).inputs[0]&1,1,'held key reaches the long note start');
   assert.equal(await page.locator('#combo').textContent(),'2 COMBO','long-note start and link start are both counted');
   let rect=await page.locator('#canvas').boundingBox();
   await page.touchscreen.tap(rect.x+rect.width*.96,rect.y+rect.height*.85);
   await phase('paused');
   let f=await stats();
   assert.equal(f.beforeTouch,9,'physical contact and keyboard hold are both active before Pause');
   // Pause clearing both inputs is proven after the resume below:
   // judged[0].inputs is [0,0].
   const frozen=f.pose[0];
   close(frozen,500,.25);
   assert.equal(f.music[0].stopped,true);
   assert.ok(f.cues.every(c=>c.stopped),'past live cue sources are cancelled');
   await step(5.5);
   await page.keyboard.press('Enter');
   await page.waitForFunction(()=>fixtureAudio.music().length===2);
   f=await stats();
   assert.match(f.status,/残り4拍/);
   const first=f.music[1];
   close(first.offset,frozen/1000);
   close(first.when,7.5);
   const originalJudgements=f.judge.length;
   const boundary=first.when+(510-frozen)/1000;
   await step(first.when);
   await page.waitForFunction(when=>fixtureAudio.cues().some(c=>Math.abs(c.when-when)<.001&&!c.stopped),boundary);
   f=await stats();
   assert.equal(f.cues.filter(c=>Math.abs(c.when-boundary)<.001&&!c.stopped).length,1);
   assert.equal(f.music.length,2);
   if(lag){
    assert.equal(f.phase,'paused','render epoch reached, but the audio has not reached the output yet');
    assert.match(f.status,/残り1拍/);assert.equal(f.judge.length,originalJudgements);
    assert.ok(f.pose.every(t=>t===frozen));
    await step(first.when+.025);f=await stats();
    assert.equal(f.phase,'paused');assert.match(f.status,/残り1拍/);
    assert.equal(f.cues.filter(c=>Math.abs(c.when-boundary)<.001&&!c.stopped).length,1);
    await page.keyboard.press('Escape'); // cancellation even after the render clock reached start
    f=await stats();
    assert.equal(f.phase,'paused');assert.match(f.status,/一時停止中/);
    assert.ok(f.cues.filter(c=>Math.abs(c.when-boundary)<.001).every(c=>c.stopped));
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>fixtureAudio.music().length===3);
    const again=(await stats()).music.at(-1);
    close(again.offset,first.offset);
    const nextBoundary=again.when+(510-frozen)/1000;
    await step(again.when);
    await page.waitForFunction(when=>fixtureAudio.cues().some(c=>Math.abs(c.when-when)<.001&&!c.stopped),nextBoundary);
    f=await stats();
    assert.equal(f.phase,'paused');assert.equal(f.judge.length,originalJudgements);
    await step(again.when+lag+.002);
    f=await stats();
    assert.equal(f.cues.filter(c=>Math.abs(c.when-nextBoundary)<.001&&!c.stopped).length,1);
   }
   assert.equal(f.phase,'playing','valid output reached its deadline, absent/invalid uses currentTime for both operations');
   const judged=f.judge.slice(originalJudgements);
   assert.ok(judged.length>=1&&judged[0].time>=frozen,JSON.stringify({frozen,judged,clock}));
   assert.deepEqual(judged[0].inputs,[0,0],'held key and touch are not carried across Pause');
   await page.keyboard.up('d');await page.keyboard.down('d');
   await step(f.music.at(-1).when+lag+.040);
   assert.deepEqual((await stats()).judge.at(-1).inputs,[1,1],'fresh input reaches the hold lane after the shared deadline');
   await page.keyboard.up('d');
   assert.deepEqual(errors,[]);
   t.diagnostic(JSON.stringify({clock,frozen,firstJudge:judged[0],finalStatus:f.status,music:f.music,cues:f.cues}));
  }finally{await page.close();}
 }
});
