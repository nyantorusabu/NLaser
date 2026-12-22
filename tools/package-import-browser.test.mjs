import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {packageZipFixture} from './package-format-fixture.mjs';
import {parseRows} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {wav} from './scratch-audio-fixture.mjs';
const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const asset='1'.repeat(32)+'.wav';
const chart=(title,level)=>['#'+title+'/120/0','*EASY/'+level,'8/1/3/1/null','9/2/0/1/null'];
const wave=samples=>{
 const bytes=Buffer.alloc(44+samples*2);wav.copy(bytes,0,0,44);
 bytes.writeUInt32LE(bytes.length-8,4);bytes.writeUInt32LE(samples*2,40);
 for(let i=44;i<bytes.length;i+=wav.length-44)wav.copy(bytes,i,44,Math.min(wav.length,44+bytes.length-i));
 return bytes;
};
const oneMap=async (title,level,length)=>Buffer.from(await (await writeNativeMap({title,
 charts:parseRows(chart(title,level)),embeddedAudio:{0:asset},files:new Map([[asset,wave(length)]])})).arrayBuffer());
for(const engine of ['Chromium','WPE WebKit'])test(engine+' imports standalone and independent packaged Maps, safely rejects a legacy codec failure, and plays local recordings',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:180000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const b=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>b.close());
 const page=await b.newPage({viewport:{width:390,height:780},reducedMotion:'reduce',hasTouch:true});
 const url='http://127.0.0.1:'+server.address().port,requests=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  window.playbackProbe=[];
  const start=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(...args){
   if(this.buffer)window.playbackProbe.push({duration:this.buffer.duration,signal:Math.abs(this.buffer.getChannelData(0)[0])});
   return start.apply(this,args);
  };
 });
 await page.route('**/*',async r=>{
  const address=r.request().url();
  if(address.startsWith(url+'/'))return r.continue();
  requests.push(address);
  if(/^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$/.test(address))
   return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
  return r.abort();
 });
 const btn=name=>page.getByRole('button',{name,exact:true}),tap=name=>btn(name).tap();
 const phase=value=>page.waitForFunction(p=>document.body.dataset.phase===p,value,{polling:40});
 const open=async()=>{await tap('Manage Package');await phase('nyaddon');};
 const leave=async()=>{await tap('Package一覧に戻る');await phase('packs');};
 const load=(name,buffer)=>page.locator('#project').setInputFiles({name,mimeType:'application/zip',buffer});
 const inventory=()=>page.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{
   const q=indexedDB.open('rustlaser-packs');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
  });
  try{return await new Promise((resolve,reject)=>{
   const q=db.transaction('packs').objectStore('packs').getAll();q.onsuccess=()=>resolve(q.result.map(p=>({
    title:p.title,kind:p.sourceKind,format:p.sourceFormat,rows:p.songs?.length,
   })));q.onerror=()=>reject(q.error);
  });}finally{db.close();}
 });
 await page.goto(url);await page.locator('#boot-loader').waitFor({state:'hidden'});
 await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 const count=requests.length;
 await open();await load('Single.rlmap',await oneMap('Single',1,48000));await phase('songs');
 await btn('Single EASY 1 Unpackaged').waitFor();await leave();
 assert.equal(await page.locator('#pick-list button').first().textContent(),'ALL');
 assert.equal(await btn('Single').count(),0);
 assert.deepEqual((await inventory()).find(p=>p.title==='Single'),{title:'Single',kind:'standalone-map',format:'rlmap-v2',rows:1});

 await open();
 const pack=packageZipFixture([
  {name:'package.json',body:Buffer.from(JSON.stringify({kind:'rustlaser-package',version:1,title:'Two independent Maps',maps:['A.rlmap','B.rlmap']}))},
  {name:'A.rlmap',body:await oneMap('Left Map',2,72000)},
  {name:'B.rlmap',body:await oneMap('Right Map',3,96000)},
 ]);
 await load('Deux.rmpack',pack);await phase('songs');
 assert.deepEqual((await inventory()).find(p=>p.title==='Two independent Maps'),
  {title:'Two independent Maps',kind:'package',format:'rmpack-v1',rows:2});
 await tap('Right Map');await phase('difficulty');await tap('EASY 3');await phase('playing');
 await page.waitForFunction(()=>playbackProbe.some(({duration,signal})=>Math.abs(duration-2)<.025&&signal>0));
 await tap('プレイを終了して戻る');await phase('difficulty');await page.keyboard.press('Escape');await phase('songs');await leave();

 await open();
 const legacy=(audio)=>packageZipFixture([{name:'chart.txt',body:Buffer.from(chart('旧譜面',6).join('\r\n')),compress:true},
  {name:'旧譜面.wav',body:audio}]);
 await load('Broken.zip',legacy(Buffer.from([4,6,8,10,12])));
 await page.getByText('旧譜面 の音源を取り込めません。').waitFor();
 assert.equal((await inventory()).some(p=>p.title==='Broken'),false);
 await load('Valid.zip',legacy(wave(84000)));await phase('songs');
 await tap('旧譜面');await phase('difficulty');await tap('EASY 6');await phase('playing');
 await page.waitForFunction(()=>playbackProbe.some(({duration,signal})=>Math.abs(duration-1.75)<.025&&signal>0));
 assert.deepEqual((await inventory()).find(p=>p.title==='Valid'),{title:'Valid',kind:'package',format:'legacy-zip',rows:1});
 await page.reload();await page.locator('#boot-loader').waitFor({state:'hidden'});
 await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await tap('ALL');await phase('songs');
 await tap('Left Map EASY 2 Two independent Maps');await phase('playing');
 await page.waitForFunction(()=>playbackProbe.some(({duration,signal})=>Math.abs(duration-1.5)<.025&&signal>0));
 assert.equal(requests.length,count);
 assert.deepEqual(errors,[]);
});
