import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {manifest,scratchZip,wavA,wavB} from './sb3-audio-fixture.mjs';

const project=title=>({targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
  '#'+title+'/120/140','*EASY/3','1/1/0/1/null','24/4/0/1/null',
]]}}]});
function audioSample(amplitude){
  const samples=4800, bytes=Buffer.alloc(44+samples*2);
  bytes.write('RIFF',0);bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(48000,24);bytes.writeUInt32LE(96000,28);
  bytes.writeUInt16LE(2,32);bytes.writeUInt16LE(16,34);bytes.write('data',36);
  bytes.writeUInt32LE(samples*2,40);
  for(let n=0;n<samples;n++)bytes.writeInt16LE(Math.round(amplitude*Math.sin(n*Math.PI/30)),44+n*2);
  return bytes;
}
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' saves each song audio on-device without crossing packs or losing playback after reload',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:150_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const observed=[];
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');observed.push([req.method,url.pathname]);
    const original=fixtureOriginal(parseProject(project('Original song')),url);
    if(original){ res.setHeader('content-type',original[1]);res.end(original[0]);return; }
    const response=await packed.fetch(new Request(url));
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ? await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    : await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:780},hasTouch:true,isMobile:true});
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(()=>{
    const original=AudioBufferSourceNode.prototype.start;
    const decode=AudioContext.prototype.decodeAudioData;
    const samples=[],decoded=new WeakMap(),volumes=new WeakMap();
    const connect=AudioBufferSourceNode.prototype.connect;
    AudioBufferSourceNode.prototype.connect=function(target,...args){
      if(this.buffer)volumes.set(this,target?.gain?.value);
      return connect.call(this,target,...args);
    };
    AudioContext.prototype.decodeAudioData=function(...args){
      return decode.apply(this,args).then(buffer=>{
        decoded.set(buffer,{frames:buffer.length,peak:Math.max(...buffer.getChannelData(0).slice(0,1000))});
        return buffer;
      });
    };
    AudioBufferSourceNode.prototype.start=function(time,...args){
      const sample=decoded.get(this.buffer);
      if(sample&&Math.abs(this.buffer.duration-3658/22050)>.001&&Number.isFinite(time))samples.push({...sample,volume:volumes.get(this),scheduledAt:time});
      return original.call(this,time,...args);
    };
    window.audioSamples=samples;
    window.archiveReads=0;
    const get=IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get=function(...args){
      if(this.name==='pack-archives')window.archiveReads++;
      return get.apply(this,args);
    };
  });
  const tap=(name,kind='button')=>page.getByRole(kind,{name,exact:true}).tap({timeout:7500});
  const wait=phase=>page.waitForFunction(value=>document.body.dataset.phase===value,phase,{timeout:6500,polling:25});
  const loadPack=name=>page.locator('#project').setInputFiles(beatmapFixture(name,project('Same title')));
  const loadSound=(name,amplitude)=>page.locator('#music').setInputFiles({name,mimeType:'audio/wav',buffer:audioSample(amplitude)});
  const soundText=()=>page.locator('#music-name').innerText();
  const play=async()=>{await page.getByRole('button',{name:/^easy/i}).tap();await wait('playing');};
  const stop=async()=>{await tap('プレイを終了して戻る');await wait('difficulty');};
  const selectPack=async name=>{
    await tap('戻る');await wait('songs');await tap('Package一覧に戻る');await wait('packs');
    await tap(name);await tap('Same title');await wait('difficulty');
  };
  const openSongAudio=async()=>{
    assert.equal(await page.locator('#picker-audio').count(),0);
    await page.locator('#picker-settings').tap();await wait('settings');
    await page.locator('#settings-files').tap();
  };
  const nameVisible=async name=>{await page.getByText(name,{exact:true}).waitFor({timeout:5000});assert.equal(await soundText(),name);};
  const savedName=async name=>page.waitForFunction(name=>new Promise(resolve=>{
    const request=indexedDB.open('rustlaser-packs');
    request.onerror=()=>resolve(false);
    request.onsuccess=()=>{
      const db=request.result,tx=db.transaction('song-audio');
      const rows=tx.objectStore('song-audio').getAll();
      tx.oncomplete=()=>{db.close();resolve(rows.result.some(x=>x.name===name));};
      tx.onerror=()=>{db.close();resolve(false);};
    };
  }),name,{timeout:5000,polling:30});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await tap('PRESS START');await wait('songs');await tap('Pack一覧');await wait('packs');
  await tap('Re:LASER');await wait('songs');
  await loadPack('Alpha.sb3');await tap('Same title');await wait('difficulty');
  await openSongAudio();await wait('settings');
  await nameVisible('音源なし');
  await loadSound('alpha.wav',10000);await nameVisible('alpha.wav');await savedName('alpha.wav');
  await tap('閉じる');await play();
  let samples=await page.evaluate(()=>audioSamples);
  assert.equal(samples.length,1);
  assert.ok(Math.abs(samples[0].volume-.2)<.0001);
  t.diagnostic(JSON.stringify(samples));
  assert.ok(samples[0].peak>.25&&samples[0].peak<.35&&samples[0].scheduledAt>3.5);
  await stop();
  await loadPack('Beta.sb3');await tap('Same title');await wait('difficulty');
  await openSongAudio();await nameVisible('音源なし');
  await tap('閉じる');await play();assert.equal((await page.evaluate(()=>audioSamples)).length,1);
  await stop();
  await openSongAudio();await loadSound('beta.wav',21000);await nameVisible('beta.wav');await savedName('beta.wav');
  await tap('閉じる');await play();
  samples=await page.evaluate(()=>audioSamples);
  assert.equal(samples.length,2);
  assert.ok(samples[1].peak>.55&&samples[1].peak<.72&&samples[1].scheduledAt>3.5);
  await page.reload({waitUntil:'domcontentloaded'});await wait('title');
  await tap('PRESS START');await wait('songs');await tap('Pack一覧');await wait('packs');
  await tap('Alpha.sb3');await tap('Same title');await wait('difficulty');
  await openSongAudio();await nameVisible('alpha.wav');
  await tap('閉じる');await play();
  assert.ok((await page.evaluate(()=>audioSamples[0].peak))<.35);
  await stop();await openSongAudio();
  await tap('この曲の音源を外す');await nameVisible('音源なし');
  await tap('閉じる');await selectPack('Beta.sb3');
  await openSongAudio();await nameVisible('beta.wav');
  assert.equal(await page.evaluate(()=>archiveReads),0);
  await tap('閉じる');
  const loadSB3=(name,legacy)=>page.locator('#project').setInputFiles({
    name,mimeType:'application/zip',buffer:scratchZip([
      manifest(legacy),{name:wavA,bytes:audioSample(8500)},{name:wavB,bytes:audioSample(16500),method:8},
    ]),
  });
  const selectSame=async index=>{
    await page.getByRole('button',{name:'Same title',exact:true}).nth(index).tap();
    await wait('difficulty');
  };
  for(const [name,legacy,index,peak] of [['Modern.sb3',false,0,.259],['Old.sb3',true,1,.503]]){
    const before=await page.evaluate(()=>archiveReads);
    await loadSB3(name,legacy);await wait('songs');
    assert.equal(await page.evaluate(()=>archiveReads),before);
    await selectSame(index);
    await openSongAudio();await nameVisible('SB3収録音源');
    await tap('閉じる');await play();
    assert.ok(await page.evaluate(()=>archiveReads)<=before+1,'preview and play share the selected archive');
    const sample=await page.evaluate(()=>audioSamples.at(-1));
    assert.ok(Math.abs(sample.peak-peak)<.025&&sample.scheduledAt>3.5);
    await stop();
  }
  await openSongAudio();await wait('settings');await nameVisible('SB3収録音源');
  await loadSound('override.wav',25000);await nameVisible('override.wav');await savedName('override.wav');
  await tap('閉じる');await play();
  assert.ok((await page.evaluate(()=>audioSamples.at(-1).peak))>.70);
  await page.reload({waitUntil:'domcontentloaded'});await wait('title');
  assert.equal(await page.evaluate(()=>archiveReads),0);
  await tap('PRESS START');await wait('songs');await tap('Pack一覧');await wait('packs');
  await tap('Old.sb3');await selectSame(1);
  const before=await page.evaluate(()=>archiveReads);
  await play();assert.ok((await page.evaluate(()=>audioSamples.at(-1).peak))>.70);
  assert.equal(await page.evaluate(()=>archiveReads),before);
  await stop();await openSongAudio();await tap('この曲の音源を外す');
  await nameVisible('SB3収録音源');await tap('閉じる');await play();
  assert.ok(Math.abs((await page.evaluate(()=>audioSamples.at(-1).peak))-.503)<.025);
  assert.equal(await page.evaluate(()=>archiveReads),before+1);
  assert.ok(observed.every(([method,path])=>method==='GET'&&!/\.wav$/.test(path)));
});
