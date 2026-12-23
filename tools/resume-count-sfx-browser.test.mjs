import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {unpackSfx} from '../web/sfx.mjs';
import {wav,routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const asset='1234567890abcdef1234567890abcdef.wav';
const cart={targets:[
 {isStage:true,lists:{a:['譜面データ/charts',[
  '#Resume cue probe/120/0','*NORMAL/3',
  '1/1/0/1/null','1.2/2/0/1/null','4/3/0/1/null','7.5/4/0/1/null',
  'bpm/8/60','8.5/2/0/1/null','20/3/0/1/null',
 ]]}},
 {name:'MUSIC',sounds:[{name:'Resume cue probe',md5ext:asset}]},
]};
const upload={name:'resume-cues.sb3',mimeType:'application/zip',buffer:scratchZip([
 {name:'project.json',bytes:Buffer.from(JSON.stringify(cart))},{name:asset,bytes:wav},
])};
function close(a,b,eps=.003){assert.ok(Math.abs(a-b)<eps,JSON.stringify({a,b}));}
function four(hits,start,stop){
 assert.equal(hits.length,4,'resume countdown must schedule exactly 4 hits');
 for(let i=0;i<4;i++){
  close(hits[i].when,start+(stop-start)*i/4);
  close(hits[i].volume,.37);
  assert.ok(hits[i].when<stop&&!hits[i].stopped,'each hit is after count start and before music');
 }
}
for(const engine of ['Chromium','WPE WebKit'])test(engine+' uses four existing hit sounds on each uncancelled resume at the display cut points',
 {skip:!deps||(engine==='WPE WebKit'&&!wpe),timeout:145000},async t=>{
 const bundle=process.env.RELASER_PAUSE_BUNDLE;
 const {default:packed}=await import(bundle?pathToFileURL(bundle):'../dist/server/index.js');
 const bank=await packed.fetch(new Request('http://127.0.0.1/game-sfx/bank.rsf'));
 const names=Object.fromEntries(Array.from(unpackSfx(await bank.arrayBuffer()),([name,bytes])=>[bytes.byteLength,name]));
 assert.equal(Object.keys(names).length,3,'the exact bank effects can be distinguished');
 const server=createServer(async(req,res)=>{
  const reply=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const chromiumPath=process.env.RELASER_CHROMIUM_PATH;
 const chrome=engine==='Chromium'&&!chromiumPath?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
 const browser=engine==='Chromium'?await chromium.launch(chromiumPath?{executablePath:chromiumPath,args:['--no-sandbox']}:{executablePath:await chrome.executablePath(),args:chrome.args}):
  await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:640,height:480},hasTouch:true,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await routeScratchFixtureAudio(page);
 await initWithFixtureAudio(page,bankNames=>{
  localStorage.setItem('rustlaser-audio-volume',JSON.stringify({music:72,sfx:37}));
  localStorage.setItem('rustlaser-sfx-offset','100');
  localStorage.setItem('rustlaser-screen-mode','scratch');
  const a=fixtureAudio,wall=performance.now.bind(performance);
  Object.defineProperty(performance,'now',{value:()=>a.time>0?a.time*1000:wall()});
  const proto=AudioContext.prototype,decode=proto.decodeAudioData,bufferSource=proto.createBufferSource,resume=proto.resume;
  a.bankReady=false;
  proto.decodeAudioData=async function(bytes){
   const result=await decode.call(this,bytes);
   result.effect=bankNames[bytes.byteLength];
   if(result.effect==='hitnotes')a.bankReady=true;
   return result;
  };
  proto.createBufferSource=function(){
   const node=bufferSource.call(this);
   node.connect=target=>{node.volume=target.gain?.value;};
   return node;
  };
  proto.resume=function(){
   if(!a.defer)return resume.call(this);
   return new Promise(resolve=>{a.resolve=()=>{this.state='running';a.defer=false;resolve();};});
  };
  proto.getOutputTimestamp=function(){
   return a.time>.05?{contextTime:a.time-.05,performanceTime:performance.now()}:{contextTime:0,performanceTime:0};
  };
  const pending=new Map(),r=window.requestAnimationFrame.bind(window),c=window.cancelAnimationFrame.bind(window);
  let seq=0;
  window.requestAnimationFrame=fn=>{
   if(['playing','paused','ended'].includes(document.body?.dataset.phase)){const id=--seq;pending.set(id,fn);return id;}
   return r(fn);
  };
  window.cancelAnimationFrame=id=>id<0?pending.delete(id):c(id);
  window.stepCountdown=seconds=>{
   a.time=seconds;
   const items=[...pending.values()];pending.clear();for(const fn of items)fn(seconds*1000);
  };
 },names);

 const phase=phaseWaiter(page);
 const step=time=>page.evaluate(time=>stepCountdown(time),time);
 const snapshot=()=>page.evaluate(()=>{
  const data=s=>({when:s.when,offset:s.offset,volume:s.volume,stopped:!!s.stopped,count:s.stopCount??0});
  return {phase:document.body.dataset.phase,status:document.querySelector('#pause-status').textContent,
   hits:fixtureAudio.sources.filter(s=>s.buffer?.effect==='hitnotes').map(data),
   music:fixtureAudio.music().map(data)};
 });
 const press=key=>page.keyboard.press(key);
 try{
  await page.goto('http://127.0.0.1:'+server.address().port);
  await phase('title',45000);
  await page.locator('#project').setInputFiles(upload);await phase('songs');
  await page.getByRole('button',{name:'Resume cue probe',exact:true}).tap();await phase('difficulty');
  await page.getByRole('button',{name:/^NORMAL\b/i}).tap();await phase('playing');
  await page.waitForFunction(()=>fixtureAudio.bankReady&&fixtureAudio.sources.some(s=>s.buffer?.effect==='hitnotes'));
  let state=await snapshot();
  close(state.music[0].when,2);close(state.music[0].volume,.72);
  assert.ok(state.hits.every(s=>s.when>=2),'no countdown hits added to the first four-beat preroll');
  await step(state.music[0].when+.55);await press('Escape');await phase('paused'); // chart time 500 ms
  const firstBase=await snapshot();
  assert.ok(firstBase.hits.every(s=>s.stopped));
  await step(6);
  // AudioContext resume may be asynchronous. Cancelling while awaiting it
  // cannot arm a stale music source or any of its count ticks.
  await page.evaluate(()=>{const a=fixtureAudio;a.defer=true;a.music().at(-1).context.state='suspended';});
  await press('Enter');
  await page.waitForFunction(()=>typeof fixtureAudio.resolve==='function');
  await press('Escape');
  await page.evaluate(()=>fixtureAudio.resolve());
  state=await snapshot();
  assert.equal(state.hits.length,firstBase.hits.length);assert.equal(state.music.length,firstBase.music.length);
  assert.match(state.status,/一時停止中/);

  await press('Enter');
  state=await snapshot();
  const first=state.music.at(-1);
  close(first.when,8);close(first.offset,.5);
  four(state.hits.slice(firstBase.hits.length).filter(s=>s.when<first.when),6,first.when);
  await press('Enter');await press('Enter'); // repeat activation must not rearm or start music
  let replay=await snapshot();
  assert.deepEqual(replay,state);
  await step(6.56);
  assert.match((await snapshot()).status,/残り3拍/);
  await press('Escape'); // count cancellation stops the previous sources once, including the playing hit
  state=await snapshot();
  assert.match(state.status,/一時停止中/);
  assert.ok(state.hits.slice(firstBase.hits.length).every(s=>s.stopped&&s.count===1));
  assert.equal(state.music.at(-1).stopped,true);

  await step(7.0);
  const later=state.hits.length;
  await press('Enter');
  state=await snapshot();
  const second=state.music.at(-1);
  close(second.when,9);close(second.offset,.5);
  four(state.hits.slice(later).filter(s=>s.when<second.when),7,second.when);
  await step(second.when); // render clock arms the normal note cue, output gate is still closed
  await page.waitForFunction(at=>fixtureAudio.sources.some(s=>s.buffer?.effect==='hitnotes'&&Math.abs(s.when-at)<.001),second.when+.01);
  state=await snapshot();
  assert.equal(state.phase,'paused');
  assert.match(state.status,/残り1拍/);
  assert.equal(state.hits.slice(later).filter(s=>s.when<second.when).length,4);
  assert.equal(state.hits.slice(later).filter(s=>Math.abs(s.when-second.when)<.001).length,0);
  assert.equal(state.hits.filter(s=>Math.abs(s.when-(second.when+.01))<.001&&!s.stopped).length,1,
    'authored hit still gets its own custom SFX OFFSET');
  await step(second.when+.051);await phase('playing');

  // Same chart, pause at beat 7: the authored 120→60 change gives
  // one .5-second beat plus three 1-second beats, over 4 displayed intervals.
  await step(second.when+3+.05);
  await press('Escape');await phase('paused');
  state=await snapshot();
  assert.ok(state.hits.slice(later,later+4).every(s=>s.stopped&&s.count===1));
  const mixedStart=second.when+3+.05, mixedIndex=state.hits.length;
  await press('Enter');
  state=await snapshot();
  const mixed=state.music.at(-1);
  close(mixed.when-mixedStart,3.5);
  close(mixed.offset,3.5);
  const mixedHits=state.hits.slice(mixedIndex).filter(s=>s.when<mixed.when).map(s=>s.when-mixedStart);
  assert.equal(mixedHits.length,4);
  mixedHits.forEach((at,i)=>close(at,[0,.5,1.5,2.5][i]));
  await step(mixedStart+.4);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});
   document.dispatchEvent(new Event('visibilitychange'));});
  state=await snapshot();
  assert.match(state.status,/一時停止中/);
  assert.ok(state.hits.slice(mixedIndex).every(s=>s.stopped&&s.count===1));
  await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,get:()=>false}));

  // Exercise the exit during a fresh count. The Back button is not drawn
  // while the count runs (phase stays paused, resuming), so the exit goes
  // through the pause menu: Escape cancels the count, then EXIT.
  const exitStart=mixedStart+.4, exitIndex=state.hits.length;
  await press('Enter');
  state=await snapshot();
  const exitHits=state.hits.slice(exitIndex).filter(s=>s.when<state.music.at(-1).when).map(s=>s.when-exitStart);
  assert.equal(exitHits.length,4);
  exitHits.forEach((at,i)=>close(at,[0,.5,1.5,2.5][i]));
  await press('Escape');
  await press('ArrowDown');await press('ArrowDown');await press('Enter');
  await phase('difficulty');
  state=await snapshot();
  assert.ok(state.hits.slice(exitIndex).every(s=>s.stopped&&s.count===1));
  assert.equal(state.music.at(-1).stopped,true);

  // Relaunch under SFX mute. Music and output boundary remain unchanged.
  await page.evaluate(async()=>{(await import('/audio-preferences.mjs')).audioPreferences.set('sfx',0);});
  await page.getByRole('button',{name:/^NORMAL\b/i}).tap();await phase('playing');
  const initialMuted=await snapshot();
  await step(initialMuted.music.at(-1).when+.55);
  await press('Escape');await phase('paused');
  const muteBase=await snapshot();
  const muteStart=initialMuted.music.at(-1).when+.55;
  await press('Enter');
  const muted=await snapshot();
  close(muted.music.at(-1).when,muteStart+2);
  close(muted.music.at(-1).offset,.5);
  close(muted.music.at(-1).volume,.72);
  assert.equal(muted.hits.length,muteBase.hits.length,'no hit nodes under SFX mute');
  await step(muted.music.at(-1).when+.051);await phase('playing');
  assert.equal((await snapshot()).hits.length,muteBase.hits.length,'no muted hit or stale count at resume');
  assert.deepEqual(errors,[]);
  t.diagnostic(JSON.stringify({fixed120Seconds:first.when-6,mixedSeconds:mixed.when-mixedStart,
   cancelledStarts:[6,mixedStart,exitStart],unmutedVolume:.37,mutedNewHits:0,chartSfxOffsetMs:100}));
 }finally{await page.close();}
});
