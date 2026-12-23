import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const original='55f806f84774057868313f0b7f7ee00f.mp3',external='1234567890abcdef1234567890abcdef.wav';
const cors={'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'};
for(const [engine,executablePath] of [['Chromium',process.env.RELASER_CHROMIUM_PATH],['WPE WebKit',process.env.RELASER_WEBKIT_PATH]])
 test(engine+' prepares every built-in asset before play and commits external packs only after audio is ready',
 {skip:!deps||!executablePath,timeout:240_000},async t=>{
 const {default:app}=await import('../dist/server/index.js');
 const catalog=(await import('../web-dist/original-index.mjs')).default;
 const charts=[],assets=[],remoteCalls=[],logs=[];
 const server=createServer(async(req,res)=>{
  if(req.url==='/api/original-catalogue'||req.url.startsWith('/api/original-chart/'))charts.push(req.url);
  const response=await app.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=await (engine==='Chromium'?chromium:webkit).launch({executablePath,
  ...(engine==='Chromium'?{args:['--no-sandbox','--no-zygote','--disable-dev-shm-usage']}:{}),
 });
 let resume;
 t.after(()=>{resume?.();return browser.close();});
 const address='http://127.0.0.1:'+server.address().port,page=await browser.newPage({
  viewport:{width:390,height:780},reducedMotion:'reduce',
 });
 page.setDefaultTimeout(30000);
 page.on('pageerror',e=>logs.push(e.message));
 page.on('console',m=>{if(m.type()==='error') logs.push(m.text());});
 let blocked=original,failed=false;
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin===address)return route.continue();
  if(url.hostname==='assets.scratch.mit.edu'){
   const id=url.pathname.split('/').at(-2);assets.push(id);
   if(id===blocked)await new Promise(resolve=>{
    const timer=setTimeout(resolve,15_000);
    resume=()=>{clearTimeout(timer);resolve();};
   });
   if(id===external&&failed)return route.fulfill({status:503,headers:cors});
   return route.fulfill({body:wav,contentType:'audio/wav',headers:cors});
  }
  if(url.hostname==='trampoline.turbowarp.org'&&url.pathname==='/api/projects/333'){
   remoteCalls.push('metadata');return route.fulfill({json:{project_token:'fixture'},headers:cors});
  }
  if(url.hostname==='projects.scratch.mit.edu'&&url.pathname==='/333'){
   remoteCalls.push('project');return route.fulfill({json:{targets:[
    {isStage:true,lists:{charts:['譜面データ/charts',['#External chart/120/0','*EASY/03','2/1/0/1/null','9/2/0/1/null']]}},
    {name:'MUSIC',sounds:[{name:'External chart',md5ext:external}]},
   ]},headers:cors});
  }
  return route.abort();
 });
 const phase=async name=>{
  try{await page.waitForFunction(p=>document.body.dataset.phase===p,name,{polling:30});}
  catch(error){throw Error(JSON.stringify({want:name,remoteCalls,assets,logs,screen:await page.evaluate(()=>({phase:document.body.dataset.phase,status:document.querySelector('#nyaddon [role=status]').textContent,input:document.querySelector('.nya-id').value,button:JSON.parse(document.querySelector('#nyaddon canvas')?.dataset.nyaScene||'{}').items?.find(i=>i.id==='import-id')?.disabled,progress:document.querySelector('#beatmap-import-progress').value}))}),{cause:error});}
 };
 const btn=name=>page.getByRole('button',{name,exact:true});
 const ready=()=>page.waitForFunction(()=>document.getElementById('boot-loader').hidden&&document.body.dataset.titleReady==='true',null,{polling:30});
 const boot=page.getByRole('progressbar',{name:'読み込みの進捗'}),assetWait=async(len)=>{
  for(let i=0;i<500&&assets.length<len;i++)await new Promise(r=>setTimeout(r,25));
  assert.ok(assets.length>=len,JSON.stringify({want:len,assets,charts,logs,boot:await page.locator('#boot-message').textContent()}));
 };
 const findPack=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('rustlaser-packs');open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const db=open.result;
   if(!db.objectStoreNames.contains('packs')){db.close();resolve(false);return;}
   const tx=db.transaction('packs','readonly'),entry=tx.objectStore('packs').get('studio:333');
   tx.oncomplete=()=>{db.close();resolve(Boolean(entry.result));};tx.onerror=()=>reject(tx.error);
  };
 }));
 // Open the existing storage through a no-media file transaction before checking failures;
 // the normal application has already initialized the database by opening the pack list.
 await page.goto(address,{waitUntil:'commit'});
 await assetWait(1);
 for(let i=0;i<1600&&!resume;i++)await new Promise(r=>setTimeout(r,25));
 assert.equal(typeof resume,'function');
 const required=new Set(catalog.map(row=>row.audioAsset));
 assert.equal(await boot.evaluate(e=>e.max),5+catalog.length+required.size);
 assert.equal(await page.evaluate(()=>document.body.dataset.titleReady==='true'),false);
 assert.equal(await boot.isVisible(),true);
 blocked=null;resume();await ready();
 assert.deepEqual(charts,['/api/original-catalogue']);
 assert.deepEqual(new Set(assets),required);assert.equal(assets.length,required.size);
 await btn('PRESS START').click();await phase('songs');await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await phase('packs');
 await btn('Re:LASER').click();await phase('songs');
 await page.getByRole('button',{name:/^kill the night$/i}).click();await phase('difficulty');
 await page.getByRole('button',{name:/^hard\b/i}).click();await phase('playing');
 assert.deepEqual(charts,['/api/original-catalogue']);assert.equal(assets.length,required.size);
 await btn('プレイを終了して戻る').click();await phase('difficulty');
 await page.keyboard.press('Escape');await phase('songs');
 await btn('Package一覧に戻る').click();await phase('packs');

 await btn('Manage Package').click();await btn('ScratchプロジェクトURL').click();
 await page.getByRole('textbox',{name:'ScratchプロジェクトURL',exact:true}).fill('https://scratch.mit.edu/projects/333/');
 const progress=page.getByRole('progressbar',{name:'Package取り込みの進捗'});
 blocked=external;resume=null;failed=true;
 await btn('インポート').click();
 await page.waitForFunction(()=>{const p=document.getElementById('beatmap-import-progress');return !p.hidden&&p.value===1&&p.max===3;},null,{polling:30});
 assert.equal(await progress.getAttribute('max'),'3');
 await assetWait(required.size+1);
 assert.equal(await findPack(),false);
 blocked=null;resume();
 await page.waitForFunction(()=>document.querySelector('#nyaddon [role=status]').textContent.includes('取り込めません'),null,{polling:30});
 assert.equal(await findPack(),false);
 failed=false;await btn('インポート').click();
 await phase('songs');
 assert.equal(await findPack(),true);
 await btn('External chart').click();await phase('difficulty');
 await page.getByRole('button',{name:/^easy\b/i}).click();await phase('playing');
 assert.equal(assets.filter(id=>id===external).length,2,'one failed import, one successful import, and no menu/play fetch');
 assert.deepEqual(remoteCalls,['metadata','project','metadata','project']);

 await page.evaluate(id=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('rustlaser-downloads',1);request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const db=request.result,tx=db.transaction('payloads','readwrite'),store=tx.objectStore('payloads'),entry=store.get('audio:'+id);
   entry.onsuccess=()=>{if(!entry.result){tx.abort();return;}store.put({...entry.result,bytes:new Uint8Array([9,9]).buffer});};
   tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(Error('could not corrupt test cache'));
  };
 }),original);
 const before=assets.length;
 await page.reload({waitUntil:'commit'});await ready();
 assert.deepEqual(assets.slice(before),[original],'only visibly damaged audio is fetched again');
 assert.deepEqual(charts,['/api/original-catalogue'],'all boot charts were persisted too');
 });
