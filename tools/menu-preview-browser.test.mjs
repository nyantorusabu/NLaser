import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';

const samples=[11,12].map(seconds=>{
 const bytes=Buffer.alloc(44+96000*seconds);
 wav.copy(bytes,0,0,44);
 for(let i=44;i<bytes.length;i+=wav.length-44)wav.copy(bytes,i,44);
 bytes.writeUInt32LE(bytes.length-8,4);bytes.writeUInt32LE(bytes.length-44,40);
 return bytes;
});
const asset=['c299e29ce831c8417aa4256b1be64657.wav','d299e29ce831c8417aa4256b1be64657.wav'];
const makeRows=(title,level)=>['#'+title+'/120/140','*EASY/'+level,'1/1/0/1/null','48/4/0/1/null'];
const original=parseProject({targets:[{isStage:true},{name:'main',
 lists:{chart:['songsdata',[...makeRows('First',3),...makeRows('Second',4)]]},
 sounds:asset.map((md5ext,i)=>({name:i?'Second':'First',md5ext})),
}]});
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const [engine,webkitMode] of [['Chromium',false],['WPE WebKit',true]])test(engine+' plays original menu music through the shared selected-track decoder',
 {skip:!deps||webkitMode&&!webkitPath,timeout:160000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),built=fixtureOriginal(original,url);
  if(built){res.setHeader('content-type',built[1]);res.end(built[0]);return;}
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=webkitMode?await webkit.launch({executablePath:webkitPath}):await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:390,height:780},reducedMotion:'reduce',hasTouch:true});
 const pageErrors=[];
 page.on('pageerror',error=>pageErrors.push(error.message));
 const requests=[0,0];
 let resolveFirst,waitFirst=new Promise(resolve=>{resolveFirst=resolve;});
 await page.route('https://**',route=>route.abort());
 await page.route('https://assets.scratch.mit.edu/**',async route=>{
  const i=asset.findIndex(a=>route.request().url().endsWith('/'+a+'/get'));
  if(i<0)return route.abort();
  requests[i]++;
  if(i===0&&requests[i]===1)await waitFirst;
  try{await route.fulfill({contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'},body:samples[i]});}catch{}
 });
 t.after(resolveFirst);
 await page.addInitScript(asset=>{
  window.trace={requests:[],starts:[],decodes:[],aborts:[],active:null};
  const orig=window.fetch;
  window.fetch=function(url,options){
   const i=asset.findIndex(a=>String(url).endsWith('/'+a+'/get'));
   if(i>=0){
    trace.requests.push([i,performance.now()]);
    options?.signal?.addEventListener('abort',()=>trace.aborts.push(i),{once:true});
   }
   return orig.call(window,url,options);
  };
  trace.motion=[];
  const instantiate=WebAssembly.instantiate;
  WebAssembly.instantiate=async(...args)=>{
   const real=await instantiate(...args);
   const exports=real.instance?.exports;
   if(!exports?.menu_music_request)return real;
   return {...real,instance:{exports:{...exports,
    menu_music_request(track){
     trace.motion.push(['request',track,performance.now()]);
     return exports.menu_music_request(track);
    },
    menu_music_step(dt,...rest){
     const cue=exports.menu_music_step(dt,...rest);
     trace.motion.push(['frame',cue,dt,performance.now()]);
     return cue;
    },
   }}};
  };
  const timing=AudioBufferSourceNode.prototype.start,link=AudioBufferSourceNode.prototype.connect,stop=AudioBufferSourceNode.prototype.stop;
  const decode=AudioContext.prototype.decodeAudioData,ids=new WeakMap(),outputs=new WeakMap();
  AudioContext.prototype.decodeAudioData=function(...args){
   return decode.apply(this,args).then(buffer=>{
    if(buffer.duration>=11){ids.set(buffer,trace.decodes.length);trace.decodes.push(buffer.duration);}
    return buffer;
   });
  };
  AudioBufferSourceNode.prototype.connect=function(node,...rest){
   outputs.set(this,node);return link.call(this,node,...rest);
  };
  AudioBufferSourceNode.prototype.start=function(...args){
   if(ids.has(this.buffer)){
    trace.starts.push({when:performance.now(),game:args.length>0,id:ids.get(this.buffer),duration:this.buffer.duration});
    if(!args.length)trace.active={source:this,gain:outputs.get(this).gain};
   }
   return timing.apply(this,args);
  };
  AudioBufferSourceNode.prototype.stop=function(...args){
   if(trace.active?.source===this)trace.active=null;
   return stop.apply(this,args);
  };
 },asset);
 const tap=name=>page.getByRole('button',{name,exact:true}).tap({timeout:22000});
 const until=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:12000,polling:35});
 const phase=value=>until(p=>document.body.dataset.phase===p,value);
 await page.goto('http://127.0.0.1:'+server.address().port);await phase('title');
 await until(()=>!document.querySelector('#start').disabled&&!document.querySelector('.entry').classList.contains('title-intro'));
 await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await tap('Re:LASER');
 assert.deepEqual(requests,[0,0]);await tap('First');await phase('difficulty');
 await until(()=>trace.requests.some(([i])=>i===0));
 await until(()=>trace.motion.some(([type,handle])=>type==="frame"&&handle>0));
 const motion=await page.evaluate(()=>trace.motion);
 const start=motion.findIndex(([type])=>type==='request');
 const cue=motion.findIndex(([type,handle],i)=>i>start&&type==='frame'&&handle>0);
 assert.ok(start>=0&&cue>start);
 const ramp=motion.slice(start+1,cue+1).filter(([type])=>type==='frame').reduce((n,frame)=>n+frame[2],0);
 assert.ok(ramp>=666&&ramp-motion[cue][2]<667,'preview cue follows the original fade rate');
 await tap('戻る');await phase('songs');
 await tap('Second');await phase('difficulty');await until(()=>trace.starts.length===1);
 assert.deepEqual(await page.evaluate(()=>trace.aborts),[0]);
 resolveFirst();
 await until(()=>trace.active?.gain.value>=.099);
 assert.equal(await page.evaluate(()=>trace.starts[0].duration),12);
 await tap('設定');await phase('settings');
 await until(()=>trace.active?.gain.value>=.19);
 assert.equal(await page.evaluate(()=>trace.starts.length),1,'settings only adjust gain');
 await page.keyboard.press('Escape');await phase('difficulty');
 await until(()=>trace.active?.gain.value<=.102);
 await tap('EASY 4');await phase('playing');
 assert.deepEqual(requests,[1,1]);
 assert.deepEqual(await page.evaluate(()=>trace.decodes),[12]);
 const result=await page.evaluate(()=>({starts:trace.starts.map(({game,id})=>({game,id})),preview:!!trace.active}));
 assert.deepEqual(result,{starts:[{game:false,id:0},{game:true,id:0}],preview:false});
 assert.deepEqual(pageErrors,[]);
});
