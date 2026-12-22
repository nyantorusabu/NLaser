import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {readFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
const deps=process.env.RELASER_BROWSER_DEPS,wp=process.env.RELASER_WEBKIT_PATH;
const fixture=`<!doctype html><button id="option">quality</button><button id="result-download">WebM</button>
<button id="cancel">Cancel</button><canvas width="480" height="360" id="play"></canvas><p id="out"></p>
<script type="module">
import {bindReplayHeight,exportReplayWebM,downloadReplayWebM,getReplayHeight} from './replay-webm.mjs';
bindReplayHeight(option);
let controller;cancel.onclick=()=>controller?.abort();
window.readQuality=getReplayHeight;
document.querySelector('#result-download').onclick=async()=>{
 const ctx=play.getContext('2d'),ac=new AudioContext();
 const music=ac.createGain(),hit=ac.createGain();music.gain.value=.3;hit.gain.value=.6;
 const diag=window.diag={added:0,removed:0,external:0};
 music.connect(ac.destination);hit.connect(ac.destination);
 let emit=null;const effectsBus={observeReplaySounds(cb){emit=cb;diag.added+=1;return ()=>{emit=null;diag.removed+=1;};}};
 const mark=(color)=>{(diag.counts??={})[color]=((diag.counts||{})[color]||0)+1;ctx.fillStyle=color;ctx.fillRect(0,0,play.width,play.height);};
 controller=new AbortController();out.textContent='working';
 try{await ac.resume();await exportReplayWebM({},{
  filename:'synthetic-'+getReplayHeight(),signal:controller.signal,
  async startReplay(record,h){
   mark('#000');
   await h.beforeStart({canvas:play,audioContext:ac,audioOutputs:[music,hit],effectsBus,hasAudio:true});
   const transport=ac.currentTime,epoch=transport+.1, stop=epoch+1.3;diag.ready=true;diag.firstRed=null;
   function tone(f,bus,at,duration){
    const buffer=ac.createBuffer(1,Math.ceil(duration*ac.sampleRate),ac.sampleRate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.sin(2*Math.PI*f*i/ac.sampleRate);
    const n=ac.createBufferSource();n.buffer=buffer;n.connect(bus);n.start(at);
    (bus===music?h.onSound:emit)({buffer,when:at,epoch:transport,offset:0,gain:bus.gain.value});
   }
   tone(220,music,epoch,1.15);tone(880,hit,epoch+.55,.25);
   // Deterministic synthetic viewer, analogous to replay's authored frame
   // timestamps: a busy test machine must not omit the stimulus itself.
   // The separate packed-game test exercises the real RAF/transport binding.
   for(let i=0;i<26;i++){
    if(controller.signal.aborted)break;
    const sample=epoch+i*.05,isRed=i>=11;if(isRed&&diag.firstRed===null)diag.firstRed=i*.05;
    mark(isRed?'#ff0000':'#000');h.onFrame(sample);
    await new Promise(r=>setTimeout(r,50));
   }
   if(controller.signal.aborted){h.onAbort();return;}
   // A real result immediately replaces gameplay. Its magenta must NOT leak
   // into the exported movie, which must end on the green last play frame.
   mark('#00ff00');h.onFrame(stop);h.onEnd();mark('#ff00ff');
  }
 });out.textContent='done';
 }catch(e){out.textContent=e.name+': '+e.message;}
 finally{await ac.close();}
};window.initialized=true;
</script>`;

function probe(file,actualRed){
 const exec=(cmd,args)=>execFileSync(cmd,args,{maxBuffer:4*1024*1024});
 const p=JSON.parse(exec('ffprobe',['-v','error','-show_streams','-show_format','-of','json',file]));
 const frames=JSON.parse(exec('ffprobe',['-v','error','-select_streams','v','-show_entries','frame=best_effort_timestamp_time','-of','json',file])).frames;
 const rgb=exec('ffmpeg',['-v','error','-threads','1','-filter_threads','1','-i',file,'-vf','scale=1:1','-fps_mode','passthrough','-f','rawvideo','-pix_fmt','rgb24','-']);
 assert.equal(rgb.length,frames.length*3);
 const red=frames.findIndex((_,i)=>rgb[3*i]>185&&rgb[3*i+1]<50&&rgb[3*i+2]<60);
 assert.ok(red>=0,'video contains pulse');assert.ok(rgb.at(-2)>175&&rgb.at(-3)<64&&rgb.at(-1)<64,'final green gameplay, not magenta result');
 const pcm=exec('ffmpeg',['-v','error','-threads','1','-filter_threads','1','-i',file,'-vn','-af','aresample=8000,asetpts=N/SR/TB','-ac','1','-ar','8000','-f','f32le','-']);
 const samples=new Float32Array(pcm.buffer,pcm.byteOffset,pcm.length/4),N=160;
 const tone=(i,f)=>{let a=0,b=0;for(let j=0;j<N;j++){const t=2*Math.PI*j*f/8000;a+=Math.cos(t)*samples[i+j];b+=Math.sin(t)*samples[i+j];}return 2*Math.hypot(a,b)/N;};
 const firstTone=f=>{for(let i=0;i+N<samples.length;i+=80)if(tone(i,f)>.07)return i/8000;return NaN;};
 const first=firstTone(220),cue=firstTone(880);
 assert.ok(first>=0&&Math.abs((cue-first)-.55)<.035,'decoded soundtrack and hit share time: '+first+','+cue);
 const flash=Number(frames[red].best_effort_timestamp_time),audio=p.streams.find(s=>s.codec_type==='audio'),video=p.streams.find(s=>s.codec_type==='video');
 // Wall-clock PTS may have gaps in headless/overloaded capture. Decode
 // amplitudes in sample space, then map the specific Opus frame to stream PTS.
 const af=JSON.parse(exec('ffprobe',['-v','error','-select_streams','a','-show_entries','frame=best_effort_timestamp_time,nb_samples','-of','json',file])).frames;
 const timeOf=seconds=>{let n=seconds*Number(audio.sample_rate);for(const f of af){
  if(n<f.nb_samples)return Number(f.best_effort_timestamp_time)+n/Number(audio.sample_rate);
  n-=f.nb_samples;}return NaN;};
 const skew=flash-timeOf(cue);
 assert.ok(Math.abs(skew-(actualRed-.55))<.075,'codec added drift: '+(skew-(actualRed-.55))+'s; total flash vs sound: '+skew+'s');assert.ok(Math.abs(Number(p.format.duration)-1.433333)<.005,'timeline duration, not wall time or startup/encoder lag');assert.equal(p.streams.length,2);assert.equal(audio.codec_name,'opus');assert.match(video.codec_name,/^vp[89]$/);
 return {w:video.width,h:video.height,video:video.codec_name,audio:audio.codec_name,frames:frames.length,musicMs:Math.round(first*1000),cueMs:Math.round(cue*1000),sourceFrameDelayMs:Math.round((actualRed-.55)*1000),avDeltaMs:Math.round(skew*1000),bytes:Number(p.format.size)};
}
for(const engine of ['chromium','webkit'])test(engine+' trusted action → WebM with local game mix or honest unsupported, then cancel',{skip:!deps||(engine==='webkit'&&!wp),timeout:150000},async t=>{
 const modules=new Map(await Promise.all(['replay-webm','replay-webcodecs','replay-webm-container','replay-audio-render'].map(async k=>['/'+k+'.mjs',await readFile(new URL('../web/'+k+'.mjs',import.meta.url))])));
 const server=createServer((req,res)=>{const js=modules.get(req.url);
  res.writeHead(200,{'content-type':js?'text/javascript':'text/html'}).end(js||fixture);}).listen(0,'127.0.0.1');
 await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();});
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:[...chrome.args,'--disable-accelerated-2d-canvas']}):await webkit.launch({executablePath:wp});
 t.after(()=>browser.close());
 const page=await browser.newPage({acceptDownloads:true});
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 const base='http://127.0.0.1:'+server.address().port;await page.goto(base);
 const dir=process.env.NELASER_SYNTHETIC_WEBM_OUTPUT||await mkdtemp(join(tmpdir(),'nelaser-webm-test-'));
 await mkdir(dir,{recursive:true});if(!process.env.NELASER_SYNTHETIC_WEBM_OUTPUT)t.after(()=>rm(dir,{recursive:true,force:true}));
 await page.waitForFunction(()=>window.initialized);
 const downloads=[];page.on('download',d=>downloads.push(d));
 const capabilities=await page.evaluate(()=>({ua:navigator.userAgent,canvas:!!HTMLCanvasElement.prototype.captureStream,vr:typeof MediaRecorder,ve:typeof VideoEncoder,ae:typeof AudioEncoder,mime:typeof MediaRecorder!=='undefined'&&MediaRecorder.isTypeSupported('video/webm')}));
 t.diagnostic(JSON.stringify(capabilities));
 for(const [i,height] of [360,720,1080].entries()){
  if(i)await page.locator('#option').click();await page.reload();await page.waitForFunction(()=>window.initialized);
  assert.equal(await page.evaluate(()=>readQuality()),height);await page.locator('#result-download').click();
  await page.waitForFunction(()=>out.textContent&&out.textContent!=='working');
  const state=await page.locator('#out').innerText();
  if(state.startsWith('NotSupportedError:')){
   assert.equal(downloads.length,0);t.diagnostic(engine+' native WebM unavailable: '+state);
   if(engine==='chromium')assert.fail(state);return;
  }
  assert.equal(state,'done');if(downloads.length<=i)await page.waitForEvent('download');
  t.diagnostic(JSON.stringify(await page.evaluate(()=>diag)));const d=downloads[i],name=engine+'-'+height+'.webm';assert.equal(d.suggestedFilename(),'synthetic-'+height+'.webm');
  const f=join(dir,name);await d.saveAs(f);const meta=probe(f,await page.evaluate(()=>diag.firstRed));t.diagnostic(JSON.stringify({engine,...meta}));assert.equal(meta.h,height);assert.equal(meta.w,height*4/3);
  assert.deepEqual(await page.evaluate(()=>[diag.added,diag.removed ]),[1,1]);
 }
 await page.locator('#result-download').click();await page.waitForFunction(()=>diag.ready);await page.locator('#cancel').click();
 await page.waitForFunction(()=>out.textContent.startsWith('AbortError'));
 assert.equal(downloads.length,3);assert.deepEqual(await page.evaluate(()=>[diag.added,diag.removed ]),[1,1]);
});
