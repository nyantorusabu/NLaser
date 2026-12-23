import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {cataloguePlan} from '../web/prepared-assets.mjs';
import {approvedAudio} from '../web/original-audio.mjs';
import {importedGlyphsFrom} from '../web/glyph-stage.mjs';
import {clickNya} from './canvas-title-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';
import {phaseWaiter} from './scratch-audio-fixture.mjs';
import {clickCanvasBack} from './canvas-button-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS, ref=process.env.RELASER_REFERENCE, older=process.env.RELASER_OLD_REFERENCE;
const assetDir=process.env.RELASER_OLD_GLYPH_DIR;
const originalId=388537072, oldId=1101359652, mockId='23f5a429d7d1427a8b9e83e21c2d3f45.wav';
const sha=b=>createHash('sha256').update(b).digest('hex');
const sourceExpected='7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68';
const tone=(seconds=9)=>{
 const rate=16000,b=Buffer.alloc(44+rate*seconds*2);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);
 b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
 for(let i=0;i<rate*seconds;i++)b.writeInt16LE(Math.sin(i*Math.PI*440/rate)*1600|0,44+i*2);
 return b;
};
const wav=tone(),cors={'access-control-allow-origin':'*'};
const near=(a,b,t=2e-4)=>assert.ok(Math.abs(a-b)<=t,JSON.stringify({actual:a,expected:b,tolerance:t}));
for(const engine of ['chromium','webkit'])test(engine+' real AudioContext clocks, cold/warm built-ins, and old public font fallback',
 {skip:!deps||!ref||!older||!assetDir||!(engine==='chromium'?process.env.RELASER_CHROMIUM_PATH:process.env.RELASER_WEBKIT_PATH),timeout:180000},async t=>{
 const mainBytes=await readFile(ref);assert.equal(sha(mainBytes),sourceExpected);
 const main=parseProject(JSON.parse(mainBytes));assert.equal(main.charts.length,29);
 const p=cataloguePlan(main.charts.map(c=>({...c,audioAsset:main.embeddedAudio[c.songRow]})),approvedAudio);
 const old=await readFile(older),oldProject=JSON.parse(old),oldChart=parseProject(oldProject);
 assert.equal(oldChart.charts.length,1);
 const oldGlyphs=new Set(importedGlyphsFrom(oldProject).map(([,key])=>key));assert.equal(oldGlyphs.size,20);
 const oldAudio=new Set(Object.values(oldChart.embeddedAudio));
 const approved=process.env.RELASER_APPROVED_RECORDING?await readFile(process.env.RELASER_APPROVED_RECORDING):null;
 const approvedAsset=approvedAudio('original','シャイニングスター').asset;
 if(approved)assert.equal(createHash('md5').update(approved).digest('hex'),approvedAsset.slice(0,32));
 const good=new Map();
 for(const id of await readdir(assetDir)){
  if(!oldGlyphs.has(id))continue;
  const raw=await readFile(join(assetDir,id));
  if(createHash('md5').update(raw).digest('hex')===id.slice(0,32))good.set(id,raw);
 }
 assert.ok(good.size>=1);
 // Independently simulate one transient response and one permanently missing glyph.
 const trial=[...good.keys()][0],omitted=[...good.keys()].at(-1);assert.notEqual(trial,omitted);
 const {default:app}=await import('../dist/server/index.js');
 const local=[],server=createServer(async(req,res)=>{
  local.push(req.url);
  const r=await app.fetch(new Request('http://127.0.0.1'+req.url));res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=await(engine==='chromium'?chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH,args:['--no-sandbox']}):
  webkit.launch({executablePath:process.env.RELASER_WEBKIT_PATH}));t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:640},reducedMotion:'reduce'});
 const address='http://127.0.0.1:'+server.address().port,network=[],attempts=new Map(),errors=[];
 let cold=true,activeFonts=true;
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin===address||u.href.startsWith('blob:'+address+'/'))return route.continue();
  if(u.origin!=='https://ne-api.nyaitter.jp')return route.abort();
  const m=/^\/api\/relay\/scratch\/projects\/(\d+)(?:\/assets\/([a-f0-9]{32}\.(?:png|mp3|wav)))?$/.exec(u.pathname);
  if(!m)return route.abort();
  const id=Number(m[1]),key=m[2];network.push([id,key??'metadata']);
  if(id===originalId&&p.recordings.has(key)&&cold)return route.fulfill(approved&&key===approvedAsset?
   {body:approved,contentType:'audio/mpeg',headers:cors}:{body:wav,contentType:'audio/wav',headers:cors});
  if(id===oldId&&activeFonts){
   if(!key)return route.fulfill({body:old,contentType:'application/json',headers:cors});
   if(oldAudio.has(key))return route.fulfill({body:wav,contentType:'audio/wav',headers:cors});
   if(oldGlyphs.has(key)){
    const n=(attempts.get(key)??0)+1;attempts.set(key,n);
    if(key===trial&&n===1)return route.fulfill({status:503,headers:cors});
    if(key!==omitted&&good.has(key))return route.fulfill({body:good.get(key),contentType:'image/png',headers:cors});
    return route.fulfill({status:404,headers:cors});
   }
  }
  return route.fulfill({status:503,headers:cors});
 });
 await page.addInitScript(()=>{
  // This calls and observes real WebAudio. No replacement AudioContext, timers or audio samples.
  const start=AudioBufferSourceNode.prototype.start,stop=AudioBufferSourceNode.prototype.stop;
  const trace=window.audioProof={events:[],stops:[]};
  AudioBufferSourceNode.prototype.start=function(when,offset){
   const d=this.buffer?.duration??0, phase=document.body?.dataset.phase,ctx=this.context;
   if(phase==='starting'&&d>20){
    // A silent analyser tap on the real source measures samples that actually
    // render on the clock; it does not alter the player's audio output.
    const tap=ctx.createAnalyser(),sink=ctx.createGain();tap.fftSize=1024;sink.gain.value=0;
    this.connect(tap);tap.connect(sink);sink.connect(ctx.destination);
    trace.meter=tap;
   }
   if((phase==='starting'||phase==='paused'||phase==='playing')&&(d>8||Math.abs(d-3658/22050)<.001)){
    trace.clock=ctx;trace.events.push({phase,d,when:when??null,offset:offset??0,now:ctx.currentTime});
   }
   return Reflect.apply(start,this,arguments);
  };
  AudioBufferSourceNode.prototype.stop=function(){
   if(this.buffer?.duration>8)trace.stops.push(this.context.currentTime);
   return Reflect.apply(stop,this,arguments);
  };
 });
 const wait=phaseWaiter(page),btn=(n)=>page.getByRole('button',{name:n,exact:typeof n==='string'});
 const boot=async()=>{await page.goto(address,{waitUntil:'commit'});await wait('title',65000);};
 const title=()=>btn('PRESS START').click();
 const trace=()=>page.evaluate(()=>audioProof.events);
 const now=()=>page.evaluate(()=>audioProof.clock?.currentTime);
 const finish=async()=>{await clickCanvasBack(page);await wait('difficulty');};
 await boot();
 assert.equal(network.filter(([id])=>id===originalId).length,p.recordings.size);
 assert.ok(local.includes('/game-sfx/bank.rsf'));assert.ok(local.includes('/original-art/result-character.png'));
 const noMoreNative=network.length,noMoreBank=local.filter(x=>x==='/game-sfx/bank.rsf').length;
 await title();await wait('songs');await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await wait('packs');await btn('Re:LASER').click();await wait('songs');
 const selected=approved?'シャイニングスター':'ライアーダンサー';
 const base=main.charts.find(c=>c.title===selected&&c.difficulty.toLowerCase()==='easy');assert.ok(base);
 await btn(selected).click();await wait('difficulty');
 for(const [judgment,sfx] of [[-350,-50],[350,50]]){
  await setSettingsSlider(page,'option-offset',judgment,-500,500);
  await page.evaluate(async ([judge,sfx])=>{
   (await import('./audio-preferences.mjs')).sfxTiming.set(sfx);audioProof.events.length=0;
  },[judgment,sfx]);
  await btn(/^easy\b/i).click();await wait('playing');
  const e=await trace(),music=e.find(x=>x.phase==='starting'&&x.d>8),hits=e.filter(x=>x.d<.2&&x.when!==null);
  assert.ok(music&&hits.length>20,JSON.stringify({music,hits:hits.length}));
  if(approved){
   assert.ok(music.d>20&&music.d!==9);
   const meter=await page.waitForFunction(start=>{
    const {clock,meter}=audioProof;
    if(!meter||clock.currentTime<start+.08)return false;
    let squares=0;
    if(typeof meter.getFloatTimeDomainData==='function'){
     const samples=new Float32Array(meter.fftSize);meter.getFloatTimeDomainData(samples);
     for(const x of samples)squares+=x*x;
    }else{
     const samples=new Uint8Array(meter.fftSize);meter.getByteTimeDomainData(samples);
     for(const x of samples)squares+=((x-128)/128)**2;
    }
    const rms=Math.sqrt(squares/meter.fftSize);
    return rms>.005?{rms,relativeSeconds:clock.currentTime-start}:false;
   },music.when,{timeout:9000,polling:25});
   if(judgment>0)t.diagnostic(JSON.stringify({engine,licensedPrivateRecording:true,decoderSeconds:music.d,renderedAudio:await meter.jsonValue(),recordingNotExported:true}));
   await meter.dispose();
  }
  const {instance:{exports:w}}=await WebAssembly.instantiate(await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url)));
  w.configure(base.bpm,base.offset);for(const row of base.tempo)w.tempo(...row);
  for(const n of base.notes)w.note(n.beat,n.lane,n.width);
  w.compile();
  const keys=[...new Set(base.notes.map((_,i)=>w.note_time(i)))].sort((a,b)=>a-b);
  for(let i=0;i<15;i++)near((hits[i].when-music.when)*1000,keys[i]-90+sfx);
  await finish();
 }
 assert.equal(network.length,noMoreNative);assert.equal(local.filter(x=>x==='/game-sfx/bank.rsf').length,noMoreBank);
 // Full document restart without letting the app hit the source service.
 cold=false;
 const before=network.length,catalogueFetches=local.filter(x=>x==='/api/original-catalogue').length;
 await boot();assert.equal(network.length,before);
 assert.equal(local.filter(x=>x==='/api/original-catalogue').length,catalogueFetches);
 await page.evaluate(()=>localStorage.removeItem('rustlaser-offset'));
 await title();await wait('songs');await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await wait('packs');
 for(const bpm of [90,180]){
  const name='Timing QA '+bpm;
  const project={targets:[{isStage:true,lists:{a:['譜面データ/charts',['#'+name+'/'+bpm+'/0','*NORMAL/3','16/1/0/1/null','32/2/0/1/null']]}},
   {name:'MUSIC',sounds:[{name,md5ext:mockId}]}]};
  const sb3=scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify(project))},{name:mockId,bytes:wav}]);
  await page.locator('#project').setInputFiles({name:name+'.sb3',mimeType:'application/zip',buffer:sb3});
  await wait('songs');await btn(name).click();await wait('difficulty');
  await page.evaluate(()=>audioProof.events.length=0);
  await btn(/^NORMAL/i).click();await wait('playing');
  const start=(await trace()).find(x=>x.phase==='starting'&&x.d>8);assert.ok(start);
  near(start.when-start.now,240/bpm,.04);
  await page.waitForFunction(at=>audioProof.clock.currentTime>=at,start.when+.35,{timeout:9000,polling:20});
  await page.keyboard.press('Escape');await wait('paused');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>audioProof.events.some(x=>x.phase==='paused'&&x.d>8));
  const cut=(await trace()).find(x=>x.phase==='paused'&&x.d>8);
  const cue=(await trace()).filter(x=>x.phase==='paused'&&x.d<.2&&x.when>=cut.when-240/bpm-1e-5&&x.when<cut.when);
  assert.equal(cue.length,4,JSON.stringify(cue));
  for(let k=0;k<4;k++)near(cue[k].when-(cut.when-240/bpm),60*k/bpm);
  assert.ok(cut.offset>=.24&&cut.offset<=.75,JSON.stringify({cut,contextTime:await now()}));
  await wait('playing',10000);
  assert.ok(await now()>=cut.when);await finish();
  t.diagnostic(JSON.stringify({engine,bpm,realContext: true,initialSeconds:start.when-start.now,resumeSeconds:cut.when-cue[0].when,offset:cut.offset,countHits:cue.length}));
 }
 assert.equal(network.length,before);
 // Open the production-shaped source import via the real game screen.
 await page.reload({waitUntil:'commit'});await wait('title',65000);
 await title();await wait('songs');await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await wait('packs');await btn('Manage Package').click();await wait('nyaddon');
 await clickNya(page,'id');await page.locator('.nya-id').fill('https://scratch.mit.edu/projects/'+oldId);
 await clickNya(page,'import-id');await wait('songs',35000);
 assert.equal(attempts.get(trial),2);assert.equal(attempts.get(omitted),1);
 const fallback=await page.locator('#status').textContent();
 assert.match(fallback,/代替フォント/);
 const available=good.size-1;
 assert.match(fallback,new RegExp(' '+(oldGlyphs.size-available)+' 件'));
 const oldRequests=network.length;
 activeFonts=false;
 await btn(oldChart.charts[0].title).click();await wait('difficulty');
 await btn(new RegExp('^'+oldChart.charts[0].difficulty,'i')).click();await wait('playing');
 assert.equal(network.length,oldRequests);
 assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({engine,builtIn:p.recordings.size,cacheRestartAssets:0,licensedPrivateRecording:Boolean(approved),publicOldValidatedGlyphs:available,oldMissingFallback:oldGlyphs.size-available,duringPlayRequests:0}));
});
