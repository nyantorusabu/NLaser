import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';

const asset='b299e29ce831c8417aa4256b1be64657.wav',other='a299e29ce831c8417aa4256b1be64657.wav';
const samples=Buffer.alloc(44+96000*8);
wav.copy(samples,0,0,44);
for(let at=44;at<samples.length;at+=wav.length-44)wav.copy(samples,at,44);
samples.writeUInt32LE(samples.length-8,4);
samples.writeUInt32LE(samples.length-44,40);
const rows=['#First/120/140','*EASY/3','1/1/0/1/null','48/4/0/1/null',
 '*NORMAL/6','2/1/0/1/null','48/4/0/1/null','#Other/120/140','*EASY/4','1/1/0/1/null','48/4/0/1/null'];
const original=parseProject({targets:[{isStage:true},{name:'main',
 lists:{chart:['songsdata',rows]},sounds:[{name:'First',md5ext:asset},{name:'Other',md5ext:other}]}]});
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const [engine,isWebKit] of [['Chromium',false],['WPE WebKit',true]])test(engine+' silently prepares only the committed difficulty song and result art',
 {skip:!deps||isWebKit&&!webkitPath,timeout:120000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const selectedCharts=[];
 let art=0;
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname.endsWith('/result-character.png'))art++;
  if(url.pathname.startsWith('/api/original-chart/'))selectedCharts.push(url.pathname);
  const built=fixtureOriginal(original,url);
  if(built){res.setHeader('content-type',built[1]);res.end(built[0]);return;}
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=isWebKit?await webkit.launch({executablePath:webkitPath}):await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:780},reducedMotion:'reduce',hasTouch:true});
 const errors=[],network=[];
 page.on('pageerror',err=>errors.push(err.message));
 let release;const waiting=new Promise(resolve=>{release=resolve;});t.after(release);
 await page.route('https://**',route=>route.abort());
 await page.route('https://assets.scratch.mit.edu/**',async route=>{
  const key=new URL(route.request().url()).pathname.split('/').at(-2);
  if(key!==asset&&key!==other)return route.abort();
  network.push(key);
  await waiting;
  return route.fulfill({body:samples,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}}).catch(()=>{});
 });
 await page.addInitScript(asset=>{
  window.prefetchTrace={fetched:[],decodes:0,starts:[]};
  const fetcher=window.fetch,decode=AudioContext.prototype.decodeAudioData,start=AudioBufferSourceNode.prototype.start;
  window.fetch=function(url,options){
   if(String(url).endsWith('/'+asset+'/get'))prefetchTrace.fetched.push(document.body.dataset.phase);
   return fetcher.call(window,url,options);
  };
  AudioContext.prototype.decodeAudioData=function(...args){
   return decode.apply(this,args).then(buffer=>{if(Math.abs(buffer.duration-8)<.05)prefetchTrace.decodes++;return buffer;});
  };
  AudioBufferSourceNode.prototype.start=function(...args){
   if(Math.abs((this.buffer?.duration??0)-8)<.05)prefetchTrace.starts.push({game:args.length>0,phase:document.body.dataset.phase});
   return start.apply(this,args);
  };
 },asset);
 const until=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:25000,polling:35});
 const phase=value=>until(p=>document.body.dataset.phase===p,value);
 const tap=name=>page.getByRole('button',{name,exact:true}).tap({timeout:15000});
 await page.goto('http://127.0.0.1:'+server.address().port);
 await until(()=>!document.querySelector('#start').disabled&&!document.querySelector('.entry').classList.contains('title-intro'));
 assert.deepEqual({network,art,selectedCharts},{network:[],art:0,selectedCharts:[]});
 await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await tap('Re:LASER');await phase('songs');
 assert.deepEqual({network,art,selectedCharts},{network:[],art:0,selectedCharts:[]});
 await tap('First');await phase('difficulty');await until(()=>prefetchTrace.fetched.length===1);
 await page.waitForRequest(url=>url.url().endsWith('/result-character.png'),{timeout:500}).catch(()=>{});
 assert.equal(art,1);
 assert.deepEqual(await page.evaluate(()=>prefetchTrace),{fetched:['difficulty'],decodes:0,starts:[]});
 assert.deepEqual(network,[asset]);assert.deepEqual(selectedCharts,[]);
 release();
 await until(()=>prefetchTrace.starts.length===1).catch(async error=>{error.message+=": "+JSON.stringify(await page.evaluate(()=>prefetchTrace));throw error;});
 assert.deepEqual(await page.evaluate(()=>prefetchTrace),{fetched:['difficulty'],decodes:1,starts:[{game:false,phase:'difficulty'}]});
 await tap('EASY 3');await phase('playing');
 assert.equal(await page.evaluate(()=>prefetchTrace.decodes),1);
 assert.deepEqual(await page.evaluate(()=>prefetchTrace.starts.map(x=>x.game)),[false,true]);
 assert.deepEqual(network,[asset]);assert.equal(art,1);
 assert.deepEqual(selectedCharts,['/api/original-chart/0']);
 assert.deepEqual(errors,[]);
});
