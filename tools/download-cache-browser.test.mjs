import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal,indexModule} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';

const asset='c299e29ce831c8417aa4256b1be64657.wav';
const chart=end=>parseProject({targets:[{isStage:true},{name:'main',
 lists:{chart:['songsdata',['#Cached song/120/140','*EASY/3','1/1/0/1/null',end+'/4/0/1/null',
 '*NORMAL/5','2/1/0/1/null','35/4/0/1/null']]},sounds:[{name:'Cached song',md5ext:asset}]}]});
const first=chart(24),changed=chart(40);
const revision=score=>/export const revision="([a-f0-9]{64})"/.exec(indexModule(score.charts,score.embeddedAudio))[1];
const catalogue=[revision(first),revision(changed)];
assert.notEqual(...catalogue);
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;

for(const [engine,isWebKit] of [['Chromium',false],['WPE WebKit',true]])test(engine+' reuses only verified built-in downloads in IndexedDB and checks catalogue revision at startup',
 {skip:!deps||isWebKit&&!webkitPath,timeout:240000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 let original=first;
 const served={index:[],charts:[]};
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/original-index.mjs')served.index.push(revision(original));
  if(url.pathname.startsWith('/api/original-chart/'))served.charts.push(url.pathname);
  const tested=fixtureOriginal(original,url);
  if(tested){res.setHeader('content-type',tested[1]);res.end(tested[0]);return;}
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=isWebKit?await webkit.launch({executablePath:webkitPath}):await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:780},reducedMotion:'reduce',hasTouch:true});
 const errors=[];let audio=0;
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://**',route=>route.abort());
 await page.route('https://assets.scratch.mit.edu/**',route=>{
  if(!route.request().url().endsWith('/'+asset+'/get'))return route.abort();
  ++audio;return route.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
 });
 await page.addInitScript(()=>{
  window.cacheTrace={opens:0,decodes:0,starts:0};
  const open=IDBFactory.prototype.open,decoder=AudioContext.prototype.decodeAudioData,start=AudioBufferSourceNode.prototype.start;
  IDBFactory.prototype.open=function(name,...args){
   if(name==='rustlaser-downloads')cacheTrace.opens++;
   return open.call(this,name,...args);
  };
  AudioContext.prototype.decodeAudioData=function(...args){
   return decoder.apply(this,args).then(b=>{if(Math.abs(b.duration-1)<.02)cacheTrace.decodes++;return b;});
  };
  AudioBufferSourceNode.prototype.start=function(...args){
   if(args.length&&Math.abs((this.buffer?.duration??0)-1)<.02)cacheTrace.starts++;
   return start.apply(this,args);
  };
 });
 const until=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:26000,polling:40});
 const phase=value=>until(p=>document.body.dataset.phase===p,value);
 const tap=name=>page.getByRole('button',{name,exact:true}).tap({timeout:18000});
 const boot=async()=>{
  await until(()=>!document.querySelector('#start').disabled&&!document.querySelector('.entry').classList.contains('title-intro'));
  assert.equal(await page.evaluate(()=>cacheTrace.opens),0);
  await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await tap('Re:LASER');await phase('songs');
  assert.equal(await page.evaluate(()=>cacheTrace.opens),0);
 };
 const remain=()=>({audio,charts:served.charts.length});
 const launch=async()=>{
  await tap('Cached song');await phase('difficulty');await tap('EASY 3');await phase('playing');
  assert.deepEqual(await page.evaluate(()=>[cacheTrace.decodes,cacheTrace.starts]),[1,1]);
 };
 const observeStored=async rev=>{
  await until(async ([asset,rev])=>{
   const cd=await import('/download-cache.mjs');
   const a=await cd.readDownloaded(cd.audioDownloadKey(asset));
   const c=await cd.readDownloaded(cd.chartDownloadKey(rev,0));
   return Boolean(a&&c&&JSON.parse(new TextDecoder().decode(c)).catalogueRevision===rev);
  },[asset,rev]);
 };
 const corrupt=async keys=>{
  await page.evaluate(keys=>new Promise((resolve,reject)=>{
   const request=indexedDB.open('rustlaser-downloads',1);
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{
    const db=request.result,tx=db.transaction('payloads','readwrite'),table=tx.objectStore('payloads');
    tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
    for(const key of keys){
     const read=table.get(key);
     read.onsuccess=()=>{
      const data=read.result;new Uint8Array(data.bytes)[7]^=16;table.put(data);
     };
    }
   };
  }),keys);
 };
 const cold={audio:0,charts:0};
 const counts=[cold];
 await page.goto('http://127.0.0.1:'+server.address().port);
 await boot();assert.deepEqual(remain(),cold);
 await launch();await observeStored(catalogue[0]);counts.push(remain());
 await page.reload();await boot();assert.deepEqual(remain(),{audio:1,charts:1});
 await launch();counts.push(remain());

 original=changed;
 await page.reload();await boot();assert.deepEqual(remain(),{audio:1,charts:1});
 await launch();await observeStored(catalogue[1]);counts.push(remain());
 await corrupt(['audio:'+asset,'chart:'+catalogue[1]+':0']);
 await page.reload();await boot();assert.deepEqual(remain(),{audio:1,charts:2});
 await launch();counts.push(remain());await observeStored(catalogue[1]);
 assert.deepEqual(counts,[{audio:0,charts:0},{audio:1,charts:1},{audio:1,charts:1},{audio:1,charts:2},{audio:2,charts:3}]);
 assert.deepEqual(served.index,[catalogue[0],catalogue[0],catalogue[1],catalogue[1]]);
 assert.deepEqual(served.charts,Array(3).fill('/api/original-chart/0'));
 assert.deepEqual(errors,[]);
});
