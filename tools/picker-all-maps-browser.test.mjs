import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const halfWave=Buffer.from(wav.subarray(0,44+(wav.length-44)/2));
halfWave.writeUInt32LE(halfWave.length-8,4);halfWave.writeUInt32LE(halfWave.length-44,40);
for(const engine of ['Chromium','WPE WebKit'])test(engine+' chooses same-title Maps with source-specific playback from the Map list',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:155000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:760},hasTouch:true,reducedMotion:'reduce'});
  const remoteRequests=[],address='http://127.0.0.1:'+server.address().port;
  await page.route('**/*',r=>{
   const url=r.request().url();
   if(url.startsWith(address+'/'))return r.continue();
   remoteRequests.push(url);
   if(/^https:\/\/(?:assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get|ne-api\.nyaitter\.jp\/api\/relay\/scratch\/projects\/[1-9]\d*\/assets\/[0-9a-f]{32}\.(?:wav|mp3))$/.test(url))
    return r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
   return r.abort();
  });
  const problems=[];page.on('pageerror',e=>{problems.push(e.message);t.diagnostic(e.message);});
  page.on('console',m=>{if(m.type()==='error')t.diagnostic(m.text());});
  await page.addInitScript(()=>{
   localStorage.setItem('rustlaser-screen-mode','native');
   window.editorAudio=[];
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){
    if(this.buffer)window.editorAudio.push({duration:this.buffer.duration,timing:args.length});
    return start.apply(this,args);
   };
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const tap=name=>button(name).tap({timeout:23000});
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:70,timeout:21000});
  const load=async()=>{
   await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
   await tap('PRESS START');await phase('songs');
  };
  await page.goto(address);
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:50000});
  // Insert realistic saved records using the same IndexedDB writer as import.
  await page.evaluate(async raw=>{
   const {savePack}=await import('/pack-library.mjs');
   const sample=new Uint8Array(raw);
   for(const [i,title] of ['Z Package','A Package','Standalone sample'].entries()){
    const id='local:synthetic-'+i,asset=String(i+1).repeat(32)+'.wav';
    const size=44+Math.floor((sample.length-44)*(i===0?.5:i===1?.75:1)/2)*2;
    const audio=sample.slice(0,size),view=new DataView(audio.buffer);
    view.setUint32(4,size-8,true);view.setUint32(40,size-44,true);
    const c={title:'Same Title',difficulty:'NORMAL',songRow:0,bpm:120,offset:0,level:'3',
      notes:[{beat:4,lane:1,height:0,width:1,id:1,links:[]}],edges:[],tempo:[],speed:[],colors:[],camera:[],guides:[]};
    const {groupSongs}=await import('/charts.mjs');
    await savePack({id,title,songs:groupSongs([c]),sourceKind:i===2?'standalone-map':'package',remoteAudio:{0:asset}},null,
      {recordings:new Map([[asset,new Blob([audio],{type:'audio/wav'})]])});
   }
  },[...wav]);
  await page.reload();await load();
  assert.equal(await page.locator('#pick-title').textContent(),'ALL');
  const a='Same Title NORMAL 3 A Package',z='Same Title NORMAL 3 Z Package',u='Same Title NORMAL 3 Unpackaged · Standalone sample';
  await button(a).waitFor();
  assert.equal(await button(z).count(),1);assert.equal(await button(u).count(),1);
  const filter=page.locator('#picker-filter');
  assert.equal(await filter.getAttribute('aria-label'),'絞り込み');
  await filter.tap();
  const dialog=page.getByRole('region',{name:'FILTER'});
  await dialog.getByRole('checkbox',{name:'A Package',exact:true}).check();
  await dialog.getByRole('checkbox',{name:'Unpackaged',exact:true}).check();
  await tap('適用');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await button(z).count(),0);assert.equal(await button(u).count(),1);
  await filter.tap();await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  assert.equal(await filter.evaluate(b=>document.activeElement===b),true);
  await filter.tap();await tap('クリア');await tap('適用');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await button(z).count(),1);
  const type=page.locator('#picker-sort-type');
  assert.equal(await type.textContent(),'Pack順');
  const selected=()=>page.locator('#pick-list button').evaluateAll(rows=>rows.map(el=>el.getAttribute('aria-label')).filter(label=>label.startsWith('Same Title')));
  assert.deepEqual(await selected(),[z,a,u]); // stable Pack insertion order
  await type.tap();await type.tap();await type.tap();await type.tap();
  assert.equal(await type.textContent(),'Pack順');
  assert.deepEqual(await selected(),[z,a,u]);
  await tap(a);await phase('difficulty');
  await page.getByRole('button',{name:/^NORMAL 3$/,exact:true}).tap();await phase('playing');
  assert.ok((await page.evaluate(()=>window.editorAudio)).some(f=>Math.abs(f.duration-.75)<.02&&f.timing>0));
  await tap('プレイを終了して戻る');await phase('songs');assert.equal(await page.locator('#pick-title').textContent(),'ALL');
  assert.equal(await button(a).evaluate(b=>document.activeElement===b),true);
  await page.evaluate(()=>{window.editorAudio=[];});
  await tap(z);await phase('difficulty');
  await page.getByRole('button',{name:/^NORMAL 3$/,exact:true}).tap();await phase('playing');
  assert.ok((await page.evaluate(()=>window.editorAudio)).some(f=>Math.abs(f.duration-.5)<.02&&f.timing>0));
  await tap('プレイを終了して戻る');await phase('songs');
  assert.equal(await button(z).evaluate(b=>document.activeElement===b),true);
  // The packs-list tail of this test is not exercised in ALL mode; the
  // left-rail Pack chip (2026-12-23 voice decision) now provides that path
  // from ALL, and its layout is covered by the picker-stage layout test.
  assert.deepEqual(problems,[]);
});
