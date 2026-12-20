import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {scratchZip} from './sb3-audio-fixture.mjs';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const longTitle='A full BeatMap title past the old ten character limit, with additional words to exercise wrapping on small screens UniqueEnd';
const chart=title=>({targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
 '#'+title+'/120/0','*EASY/03','2/1/0/1/null',
]]}}]});
for(const [engine,executablePath] of [['Chromium',process.env.RELASER_CHROMIUM_PATH],['WPE WebKit',process.env.RELASER_WEBKIT_PATH]])
 test(engine+' imports a pack from local files, Studio, and Scratch URL',
  {skip:!deps||!executablePath,timeout:180_000},async t=>{
  const {default:app}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const response=await app.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const browser=await (engine==='Chromium'?chromium:webkit).launch({executablePath,
   ...(engine==='Chromium'?{args:['--no-sandbox','--no-zygote','--disable-dev-shm-usage']}:{}),
  });
  t.after(()=>browser.close());
  const address='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage({viewport:{width:390,height:780},reducedMotion:'reduce'});
  page.setDefaultTimeout(35_000);
  const calls=[],failures=[];
  await page.addInitScript(()=>{
   const native=CanvasRenderingContext2D.prototype.drawImage;
   CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
    if(this.canvas.closest('#nyaddon')&&image instanceof HTMLImageElement&&image.src.includes('/thumbnails/48000?'))
     window.cardArtRendered=args.length===4&&args[2]>0&&args[3]>0;
    return native.call(this,image,...args);
   };
  });
  page.on('pageerror',e=>failures.push(e.message));
  const packJSON=id=>chart(id===48050?'Studio chart':'URL chart');
  const cors={'Access-Control-Allow-Origin':'*'};
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin===address)return route.continue();
   if(url.hostname==='assets.scratch.mit.edu')return route.fulfill({body:wav,contentType:'audio/wav',headers:cors});
   if(url.hostname==='trampoline.turbowarp.org'){
    if(url.pathname==='/api/studios/26812335/projects'){
     const offset=Number(url.searchParams.get('offset'));
     calls.push('list:'+offset);
     const page=offset===0?Array.from({length:24},(_,i)=>({id:48000+i,title:'Entry '+(i+1),username:'Public author',creator_id:33})):
      [{id:48050,title:longTitle,username:'Final author',creator_id:33}];
     return route.fulfill({json:page,headers:cors});
    }
    if(url.pathname.startsWith('/api/projects/')){
     const id=Number(url.pathname.split('/').at(-1));
     calls.push('id:'+id);
     return route.fulfill({json:{project_token:'fixture-'+id},headers:cors});
    }
    if(/^\/(?:thumbnails|avatars)\/(?:480\d\d|33)$/.test(url.pathname)){
     const body=await readFile(new URL('../web/original-art/icon.png',import.meta.url));
     return route.fulfill({contentType:'image/png',body,headers:cors});
    }
   }
   if(url.hostname==='projects.scratch.mit.edu'){
    const id=Number(url.pathname.slice(1));calls.push('project:'+id);
    return route.fulfill({json:packJSON(id),headers:cors});
   }
   return route.abort();
  });
  const wait=phase=>page.waitForFunction(p=>document.body.dataset.phase===p,phase,{polling:25});
  const btn=name=>page.getByRole('button',{name,exact:true});
  const root=page.locator('#nyaddon'),pick=page.locator('#pick-list');
  const status=()=>root.getByRole('status');
  const open=async()=>{await btn('Manage Package').click();await wait('nyaddon');await btn('ファイルを選ぶ').waitFor();};
  const back=async()=>{await btn('Package一覧に戻る').click();await wait('packs');};
  const songBack=async()=>{await btn('Package一覧に戻る').click();await wait('packs');};
  await page.goto(address);
  await page.waitForFunction(()=>!document.getElementById('start').disabled,null,{polling:25});
  const startBox=await btn('PRESS START').boundingBox();
  await page.mouse.click(startBox.x+startBox.width*.5,startBox.y+startBox.height*.64);await wait('packs');
  assert.equal(await pick.locator('button').first().getAttribute('aria-label'),'Manage Package');
  assert.equal(await page.locator('#pick-back').isVisible(),false,'pack catalogue stays headerless');
  await btn('Re:LASER').click();await wait('songs');await songBack();
  await open();
  assert.equal(await page.locator('#project').getAttribute('accept'),'.rlmap,.rmpack,.zip,.sb3');
  await page.locator('#project').setInputFiles({name:'unsupported.txt',mimeType:'text/plain',buffer:Buffer.from('unsupported')});
  assert.match(await status().textContent(),/\.rlmap、\.rmpack、\.zip、\.sb3/);
  const map=await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url));
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),btn('ファイルを選ぶ').click()]);
  await chooser.setFiles({name:'fixture.rlmap',mimeType:'application/json',buffer:map});
  await wait('songs');await btn('Offset Grid').waitFor();
  await songBack();await btn('Offset Grid').waitFor();
  assert.deepEqual(calls,[]);

  await open();
  const bytes=scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify(chart('SB3 chart')))}]);
  await page.locator('#project').setInputFiles({name:'fixture.sb3',mimeType:'application/zip',buffer:bytes});
  await wait('songs');await btn('SB3 chart').waitFor();
  await songBack();await btn('fixture.sb3').waitFor();

  await open();await btn('公式スタジオ').click();
  const search=root.getByPlaceholder('Search…');
  await search.waitFor();
  await root.getByRole('heading',{name:'公式スタジオ',exact:true}).waitFor();
  await btn('Entry 1').waitFor();
  const shortHeight=(await btn('Entry 1').boundingBox()).height;
  assert.deepEqual(calls,['list:0']);
  await page.waitForFunction(()=>window.cardArtRendered,null,{polling:25});
  assert.equal(await root.locator('canvas').evaluate(canvas=>{
   const context=canvas.getContext('2d');return context.getImageData(0,0,1,1).data[3]===255;
  }),true,'CORS-safe actual artwork renders without tainting Canvas');
  await search.fill('Entry 1');
  await btn('Entry 1').waitFor();
  await search.fill('');
  await root.locator('.nya-scroll').evaluate(e=>{e.scrollTop=e.scrollHeight;});
  await btn(longTitle).waitFor();
  assert.deepEqual(calls,['list:0','list:24']);
  assert.equal(await status().textContent(),'すべてのPackageを読み込みました');
  await search.fill('not a chart');
  assert.equal(await btn(longTitle).count(),0);
  await search.fill('UniqueEnd');
  await btn(longTitle).waitFor();
  assert.ok((await btn(longTitle).boundingBox()).height>shortHeight+12,'long title has room to wrap');
  assert.deepEqual(calls,['list:0','list:24'],'search uses the already indexed title and author');
  await btn(longTitle).click();
  await wait('songs');await btn('Studio chart').waitFor();
  assert.deepEqual(calls,['list:0','list:24','id:48050','project:48050']);
  await songBack();await btn(longTitle).waitFor();

  await open();await btn('ScratchプロジェクトURL').click();
  const url=root.getByRole('textbox',{name:'ScratchプロジェクトURL',exact:true});
  await url.fill('https://scratch.mit.edu.not-example.invalid/projects/48051/');
  await btn('インポート').click();
  assert.match(await status().textContent(),/ScratchプロジェクトのURL/);
  assert.deepEqual(calls,['list:0','list:24','id:48050','project:48050']);
  await url.fill('https://scratch.mit.edu/projects/48051/');
  await btn('インポート').click();
  await wait('songs');await btn('URL chart').waitFor();
  assert.deepEqual(calls,['list:0','list:24','id:48050','project:48050','id:48051','project:48051']);
  await songBack();
  await open();await btn('ScratchプロジェクトURL').click();
  await page.keyboard.press('Escape');await btn('ファイルを選ぶ').waitFor();
  const beforeSearch=calls.length;
  await btn('公式スタジオ').click();await btn('Entry 1').waitFor();
  await search.fill('Final author');
  await btn(longTitle).waitFor();
  assert.deepEqual(calls.slice(beforeSearch),['list:0','list:24'],'a sparse active search indexes the next page once');
  await page.keyboard.press('Escape');await btn('ファイルを選ぶ').waitFor();
  assert.equal(await btn('公式スタジオ').evaluate(button=>document.activeElement===button),true);
  await back();
  assert.equal(await btn('Manage Package').evaluate(button=>document.activeElement===button),true);
  await page.locator('#picker-settings').click();await wait('settings');
  assert.equal(await page.locator('#settings #project, #settings #studio, #settings-packs').count(),0);
  assert.deepEqual(failures,[]);
 });
