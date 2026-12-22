import {routeScratchFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createSfxBus,createNoteCues,unpackSfx} from '../web/sfx.mjs';
import {createAudioPreferences} from '../web/audio-preferences.mjs';

const address='https://rustlaser.invalid';
test('pack includes only the exact three effects, with credits and no individual downloads',async()=>{
 const {default:packed}=await import('../dist/server/index.js');
 const fetch=path=>packed.fetch(new Request(address+path));
 const response=await fetch('/game-sfx/bank.rsf');
 const bytes=await response.arrayBuffer();
 assert.equal(response.headers.get('content-type'),'application/octet-stream');
 assert.deepEqual([...unpackSfx(bytes)].map(([name,b])=>[name,createHash('md5').update(new Uint8Array(b)).digest('hex')]),[
  ['hitnotes','72fb62c0fcbeef346412e506238c2a42'],
  ['button_over','f2c295e1d62ca8d6afbf006a5602f02a'],
  ['button_push','c6ccf794ecc8744372c32f404d75cb80'],
 ]);
 assert.equal((await fetch('/game-sfx/hitnotes.wav')).status,404);
 const notice=await (await fetch('/game-sfx/NOTICE.txt')).text();
 assert.match(notice,/魔王魂/);assert.match(notice,/効果音ラボ/);assert.match(notice,/カーソル移動8/);
 assert.throws(()=>unpackSfx(bytes.slice(0,-1)),/invalid effect/i);
});

test('mixer loads once, uses live SFX gain, rejects unapproved names, and disconnects',async()=>{
 const {default:packed}=await import('../dist/server/index.js');
 const preferences=createAudioPreferences();
 let reads=0,append=0,sampleCount=0,disconnected=false;
 const gain={gain:{value:-1,setValueAtTime(v){this.value=v;}},connect(){},disconnect(){disconnected=true;}};
 const context={
  state:'running',currentTime:1,destination:{},createGain:()=>gain,
  decodeAudioData:async bytes=>{sampleCount++;return bytes.byteLength;},
  createBufferSource:()=>({connect(node){assert.equal(node,gain);},start(){append++;}}),
 };
 const sfx=createSfxBus(context,{preferences,fetcher(url){
  reads++;assert.ok(url.pathname.endsWith('/game-sfx/bank.rsf'));return packed.fetch(new Request(address+'/game-sfx/bank.rsf'));
 }});
 assert.equal(sfx.play('hitnotes'),false);
 assert.deepEqual(await Promise.all([sfx.preload(),sfx.preload()]),[true,true]);
 assert.equal(reads,1);assert.equal(sampleCount,3);assert.equal(gain.gain.value,.2);
 assert.equal(sfx.play('button_over'),true);assert.equal(append,1);
 assert.equal(sfx.play('title_music'),false);
 preferences.set('music',0);assert.equal(gain.gain.value,.2);
 preferences.set('sfx',0);assert.equal(gain.gain.value,0);
 assert.equal(sfx.play('button_push'),false);assert.equal(append,1);
 preferences.set('sfx',48);assert.equal(gain.gain.value,.48);
 assert.equal(sfx.play('hitnotes'),true);assert.equal(append,2);
 sfx.disconnect();assert.equal(disconnected,true);assert.equal(sfx.play('hitnotes'),false);
 assert.equal(await sfx.preload(),false);
});

test('chart cues use the music epoch without frame timing; dedupe, skip late cues and cancel on Back',t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const unusuallyLarge=Array.from({length:2049},(_,i)=>({time:50000+i*500}));
 const cues=createNoteCues([{time:100},{time:0},{time:100},{time:190},{time:500},{time:700},{time:NaN},...unusuallyLarge]);
 const played=[],context={state:'running',currentTime:7.8};
 const schedule=(name,when)=>{
  const source=new EventTarget();
  source.stop=()=>{source.stopped=true;};
  played.push({name,when,source});
  return source;
 };
 // User SFX OFFSET +20ms, separate from judgment: cue time is chart time -70ms.
 cues.start(context,8,schedule,20);
 assert.deepEqual(played.map(({name,when})=>[name,when]),[['hitnotes',7.93],['hitnotes',8.03]]);
 context.currentTime=8;
 t.mock.timers.tick(30);
 assert.deepEqual(played.map(x=>x.when),[7.93,8.03,8.12]);
 // An audio cue reserved before the stall remains exact. A cue that falls
 // entirely outside the lookahead is skipped, never re-emitted late.
 played[0].source.dispatchEvent(new Event('ended'));
 context.state='suspended';
 context.currentTime=8.5;
 t.mock.timers.tick(30);
 assert.equal(played.length,3);
 context.state='running';
 t.mock.timers.tick(30);
 assert.deepEqual(played.map(x=>x.when),[7.93,8.03,8.12,8.63]);
 cues.stop();
 assert.equal(played[0].source.stopped,undefined);
 assert.ok(played.slice(1).every(x=>x.source.stopped));
 t.mock.timers.tick(1000);
 assert.equal(played.length,4);
 context.currentTime=19.8;
 cues.start(context,20,schedule);
 assert.deepEqual(played.slice(4).map(x=>x.when),[19.91,20.01]);
 cues.stop();
});

test('ordinary charts reserve the entire cue sequence before drawing can stall',()=>{
 const hits=Array.from({length:1279},(_,i)=>({time:i*100}));
 const cues=createNoteCues(hits);
 const times=[],context={state:'running',currentTime:3.86};
 cues.start(context,7.72,(_name,when)=>{
  times.push(when);
  return null;
 });
 assert.equal(times.length,hits.length);
 assert.ok(Math.abs(times[0]-7.63)<.000001);
 assert.ok(Math.abs(times.at(-1)-135.43)<.000001);
 cues.stop();
});

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' decodes and starts the bank, respecting the SFX mute',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:200_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const requests=[];
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');requests.push(url.pathname);
   if(url.pathname==='/test'){
    res.writeHead(200,{'content-type':'text/html'});
    res.end('<button id="enable">Enable audio</button>');
    return;
   }
   const response=await packed.fetch(new Request(url));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
   ?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
   :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await routeScratchFixtureAudio(page);
  await page.goto('http://127.0.0.1:'+server.address().port+'/test');
  await page.evaluate(async()=>{
   const {createSfxBus,sfxNames}=await import('/sfx.mjs');
   const {createAudioPreferences}=await import('/audio-preferences.mjs');
   document.querySelector('#enable').addEventListener('click',async()=>{
    try{
     const ctx=new (window.AudioContext||window.webkitAudioContext)();
     const starts=[],decode=ctx.decodeAudioData.bind(ctx),createSource=ctx.createBufferSource.bind(ctx);
     const decoded=[];
     ctx.decodeAudioData=async bytes=>{const buffer=await decode(bytes);decoded.push(buffer.duration);return buffer;};
     ctx.createBufferSource=()=>{
      const source=createSource(),start=source.start.bind(source);
      source.start=()=>{starts.push(source.buffer.duration);start();};
      return source;
     };
     const prefs=createAudioPreferences(),mixer=createSfxBus(ctx,{preferences:prefs});
     await ctx.resume();
     const result=await mixer.preload();
     const played=sfxNames.map(name=>mixer.play(name));
     prefs.set('sfx',0);
     const muted=sfxNames.map(name=>mixer.play(name));
     window.testResult={result,played,muted,starts,decoded,state:ctx.state};
     await ctx.close();mixer.disconnect();
    }catch(error){window.testResult={error:String(error)};}
   },{once:true});
  });
  await page.getByRole('button',{name:'Enable audio'}).click();
  await page.waitForFunction(()=>window.testResult);
  const result=await page.evaluate(()=>window.testResult);
  assert.equal(result.error,undefined);
  assert.equal(result.state,'running');assert.equal(result.result,true);
  assert.deepEqual(result.played,[true,true,true]);assert.deepEqual(result.muted,[false,false,false]);
  assert.equal(result.decoded.length,3);assert.equal(result.starts.length,3);
  for(const [actual,target] of result.starts.map((v,i)=>[v,[.166,.219,.211][i]]))assert.ok(Math.abs(actual-target)<.002,[actual,target]);
  assert.deepEqual(requests.filter(path=>path.startsWith('/game-sfx/')),['/game-sfx/bank.rsf']);
  await page.addInitScript(()=>{
   window.gameSfxStarts=[];
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){
    // Chart hit cues use an explicit Web Audio time; menu effects do not.
    if(this.buffer)window.gameSfxStarts.push(this.buffer.duration);
    return start.apply(this,args);
   };
  });
  await page.setViewportSize({width:850,height:540});
  await page.emulateMedia({reducedMotion:'reduce'});
  const countBefore=requests.filter(path=>path.endsWith('bank.rsf')).length;
  await page.goto('http://127.0.0.1:'+server.address().port);
  await phaseWaiter(page)('title',85_000);
  await page.getByRole('button',{name:'PRESS START'}).click();
  await page.waitForFunction(()=>document.body.dataset.phase==='songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();
  await page.waitForFunction(()=>document.body.dataset.phase==='packs');
  const original=page.getByRole('button',{name:'Re:LASER',exact:true});
  await original.hover();
  const at=(min,max)=>page.waitForFunction(([min,max])=>window.gameSfxStarts.some(s=>s>min&&s<max),[min,max],{timeout:8000});
  // Hover can first occur before the effect bank has finished, so re-enter once.
  await page.waitForResponse(r=>r.url().endsWith('bank.rsf'),{timeout:2000}).catch(()=>{});
  await page.mouse.move(4,4);await original.hover();
  await at(.218,.22);
  await original.click();await at(.210,.212);
  await page.getByRole('button',{name:/^kill the night$/i}).click();
  await page.getByRole('button',{name:/^hard\b/i}).click();
  await page.waitForFunction(()=>document.body.dataset.phase==='playing');
  // Never press D/F/J/K: original note cues are chart-timed, not HIT results.
  await at(.165,.168);
  assert.equal(requests.filter(path=>path.endsWith('bank.rsf')).length,countBefore+1);
 });
