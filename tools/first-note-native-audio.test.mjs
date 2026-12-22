import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav,routeScratchFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';
const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const bytes=Buffer.alloc(44+16000*2*9);wav.copy(bytes,0,0,44);
bytes.writeUInt32LE(bytes.length-8,4);bytes.writeUInt32LE(16000,24);bytes.writeUInt32LE(32000,28);bytes.writeUInt32LE(bytes.length-44,40);
// Nine seconds of silence: actual energy on the cue tap is the original bank sample, not the music.
const name='Native count energy',asset='ff00ff00ff00ff00ff00ff00ff00ff00.wav';
const project={targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#'+name+'/120/125','*NORMAL/3','5/1/0/1/null','12/3/0/1/null','bpm/2/240','bpm/4/120'
 ]]}},{name:'MUSIC',sounds:[{name,md5ext:asset}]}]};
const pack={name:'count.sb3',mimeType:'application/zip',buffer:scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify(project))},{name:asset,bytes}])};
for(const engine of ['Chromium','WPE'])test(engine+' native source, four distinct audible sample bursts against a silent recording and a tempo change',
{skip:!deps||engine==='WPE'&&!wpe,timeout:80000},async t=>{
 const {createNe013Handler}=await import('../dist/server/index.js'),packed=createNe013Handler({mountPath:'/play/013/'});
 const srv=createServer(async(req,res)=>{const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}).listen(0,'127.0.0.1');
 await once(srv,'listening');t.after(()=>{srv.closeAllConnections();srv.close()});
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH,args:['--disable-quic']}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());const page=await browser.newPage({viewport:{width:720,height:480},hasTouch:true,reducedMotion:'reduce'});
 await routeScratchFixtureAudio(page);
 await page.addInitScript(()=>{
  const trace=window.countAudit={hits:[],samples:[],music:null},start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(when,offset){
   if(document.body?.dataset.phase==='starting'&&Number.isFinite(when)){
    const ctx=this.context,b=this.buffer;
    if(Math.abs(b.duration-9)<.001){trace.music={when,offset:offset??0};}
    else if(Math.abs(b.duration-3658/22050)<.001&&!trace.music){
     if(!trace.meter){
      trace.meter=ctx.createAnalyser();trace.meter.fftSize=1024;
      const silence=ctx.createGain();silence.gain.value=0;trace.meter.connect(silence);silence.connect(ctx.destination);
      setInterval(()=>{const a=new Uint8Array(1024);trace.meter.getByteTimeDomainData(a);
       trace.samples.push([ctx.currentTime,a.reduce((peak,x)=>Math.max(peak,Math.abs(x-128)/128),0),document.querySelector('#play-start-count').textContent]);},8);
     }
     this.connect(trace.meter);trace.hits.push({when,duration:b.duration});
    }
   }
   return Reflect.apply(start,this,arguments);
  };
 });
 const phase=phaseWaiter(page);await page.goto('http://127.0.0.1:'+srv.address().port+'/play/013/');await phase('title',50000);
 await page.locator('#project').setInputFiles(pack);await phase('songs');await page.locator('#picker-settings').tap();await phase('settings');
 await page.locator('#settings-display').tap();await page.locator('#option-initial-count').tap();await page.locator('#settings-close').tap();
 await phase('songs');await page.getByRole('button',{name,exact:true}).tap();await phase('difficulty');await page.getByRole('button',{name:/^NORMAL\b/i}).tap();await phase('playing');
 const u=await page.waitForFunction(()=>{const t=countAudit;return t.samples.at(-1)?.[0]>t.music?.when+2.3;},null,{timeout:14000,polling:50});await u.dispose();
 const {hits,samples,music}=await page.evaluate(()=>{const {hits,samples,music}=countAudit;return {hits,samples,music}});
 const times=hits.map(x=>x.when-music.when);assert.equal(hits.length,4);assert.equal(music.offset,0);
 // Count cues follow the note hit-sound lead (-90 ms default): beat times
 // 625/1125/1375/1625 ms become 535/1035/1285/1535 ms after music start.
 const expected=[.535,1.035,1.285,1.535],end=2.125;
 for(let i=0;i<4;i++)assert.ok(Math.abs(times[i]-expected[i])<.00002);
 const proof=expected.map((s,i)=>{
  const inWin=samples.filter(([at])=>at>=music.when+s-.02&&at<music.when+s+.2);
  const peak=Math.max(0,...inWin.map(x=>x[1]));
  assert.ok(peak>.025,'missing audible burst at relative '+s+'; peak='+peak);
  assert.ok(inWin.some(x=>x[2]===String(4-i)),'no matching visible digit '+(4-i));
  return {seconds:s,peak};
 });
 assert.ok(samples.filter(([at])=>at>music.when+end+.06).every(([,v,digit])=>v<.01&&!digit),'no fifth burst or digit at first note on the count-only observer');
 t.diagnostic(JSON.stringify({engine,duration:hits[0].duration,bursts:proof,firstNote:end,firstMusicOffset:music.offset}));
});
