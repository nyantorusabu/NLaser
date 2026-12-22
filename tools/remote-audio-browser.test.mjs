import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';
const id='1029384756';
const asset='d299e29ce831c8417aa4256b1be64657.wav';
const rows=['#Original remote/120/140','*EASY/3','1/1/0/1/null','24/4/0/1/null'];
const studioData={targets:[{isStage:true},{name:'main',lists:{chart:['songsdata',rows]},sounds:[{name:'Original remote',md5ext:asset}]}]};
const original=parseProject(studioData);
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;


for(const [engine,webkitMode] of [['Chromium',false],['WPE WebKit',true]])test(engine+' resolves only chosen Original and previously installed Studio audio',
 {skip:!deps||webkitMode&&!webkitPath,timeout:120000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    const built=fixtureOriginal(original,url);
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
  let music=0,requests=0,fail=false;
  await page.route('https://assets.scratch.mit.edu/**',route=>{
    if(!route.request().url().endsWith('/'+asset+'/get'))return route.abort();
    music++;
    return route.fulfill({status:fail?404:200,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'},body:fail?'':wav});
  });
  await page.route('https://trampoline.turbowarp.org/**',route=>{
    assert.ok(route.request().url().endsWith('/projects/'+id));requests++;
    return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{project_token:'fixture'}});
  });
  await page.route('https://projects.scratch.mit.edu/**',route=>route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:studioData}));
  await page.addInitScript(()=>{
    window.sampleStarts=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(time,...rest){
      if(this.buffer?.duration>.9&&Number.isFinite(time))sampleStarts.push({duration:this.buffer.duration,lead:time-this.context.currentTime});
      return start.call(this,time,...rest);
    };
  });
  const tap=(name)=>page.getByRole('button',{name,exact:true}).tap({timeout:25000});
  const phase=value=>page.waitForFunction(p=>document.body.dataset.phase===p,value,{timeout:22000,polling:40});
  const play=()=>tap('EASY 3');
  await page.goto('http://127.0.0.1:'+server.address().port);
  await phase('title');
  await page.evaluate(payload=>new Promise((done,fail)=>{
    const request=indexedDB.open('rustlaser-packs',3);
    request.onupgradeneeded=()=>{
      for(const store of ['packs','song-audio','pack-archives'])
        if(!request.result.objectStoreNames.contains(store))request.result.createObjectStore(store,{keyPath:'id'});
    };
    request.onsuccess=()=>{
      try{
        const db=request.result,tx=db.transaction('packs','readwrite');
        tx.objectStore('packs').put(payload);tx.oncomplete=()=>{db.close();done();};tx.onerror=()=>fail(tx.error);
      }catch(e){fail(e);}
    };
    request.onerror=()=>fail(request.error);
  }),{id:'studio:'+id,title:'Older Studio pack',songs:[{title:'Original remote',charts:original.charts}]});
  await page.reload();await phase('title');await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  await tap('Re:LASER');assert.equal(music,0);
  fail=true;
  const failed=page.waitForResponse(r=>r.url().endsWith('/'+asset+'/get')&&r.status()===404);
  await tap('Original remote');await phase('difficulty');await failed;
  assert.equal(await page.evaluate(()=>sampleStarts.length),0);
  assert.equal(music,1,'a failed preparation must not retry before Play');
  fail=false;await play();await phase('playing');assert.equal(music,2);
  const [sample]=await page.evaluate(()=>sampleStarts);assert.ok(sample.duration>.9&&sample.lead>3);
  await page.reload();await phase('title');await tap('PRESS START');await tap('Older Studio pack');
  assert.equal(requests,0);assert.equal(music,2);
  await tap('Original remote');await play();await phase('playing');
  assert.equal(requests,1);assert.equal(music,3);assert.equal(await page.evaluate(()=>sampleStarts.length),1);
});
