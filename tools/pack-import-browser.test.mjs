import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {scratchZip} from './sb3-audio-fixture.mjs';
import {wav} from './scratch-audio-fixture.mjs';
import {clickNya,nyaRect,waitNya,nyaCount,waitTitleReady,clickTitleStart} from './canvas-title-fixture.mjs';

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
  async function capture(name){
   if(process.env.RELASER_SCREENSHOTS)await page.screenshot({
    path:join(process.env.RELASER_SCREENSHOTS,engine.replaceAll(' ','-')+'-'+name+'.png'),
   });
  }
  const open=async()=>{await btn('Manage Package').click();await wait('nyaddon');await waitNya(page,'file')};
  const back=async()=>{await btn('Package一覧に戻る').click();await wait('packs');};
  async function geometry(width,height,mode='native'){
   await page.setViewportSize({width,height});
   return page.evaluate(async({width,height,mode})=>{
    const root=document.querySelector('#nyaddon'),unit=Math.min(width/480,height/360);
    const expectedW=mode==='native'?width:480*unit,expectedH=mode==='native'?height:360*unit;
    const scene=()=>JSON.parse(root.querySelector('canvas').dataset.nyaScene||'{}');
    for(let frame=0;frame<30;frame++){
     const box=root.getBoundingClientRect(),sc=scene(),back=sc.items?.find(i=>i.id==='back');
     if(Math.abs(box.width-expectedW)<1&&Math.abs(box.height-expectedH)<1&&back&&Math.abs(back.w*sc.scale-expectedW)<1)break;
     await new Promise(requestAnimationFrame);
    }
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const box=root.getBoundingClientRect(),canvas=root.querySelector('canvas');
    const transform=canvas.getContext('2d').getTransform();
    const rect=(selector)=>{
     const el=root.querySelector(selector);if(!el||el.hidden)return null;
     const r=el.getBoundingClientRect();
     return [(r.x-box.x)/unit,(r.y-box.y)/unit,r.width/unit,r.height/unit];
    };
    // Canvas scene items, in the same root-relative, unit-normalised form
    // the DOM rects used to have (the paint offsets are canvas-relative).
    const itemRect=id=>{
     const sc=scene(),item=sc.items?.find(i=>i.id===id);
     if(!item)return null;
     const cr=canvas.getBoundingClientRect();
     return [((cr.left-box.left)+sc.px+item.x*sc.scale)/unit,((cr.top-box.top)+sc.py+item.y*sc.scale)/unit,
      item.w*sc.scale/unit,item.h*sc.scale/unit];
    };
    const input=root.querySelector('.nya-id');
    return {outer:[box.width,box.height],header:itemRect('back'),scroll:rect('.nya-scroll'),
     file:itemRect('file'),search:rect('.nya-id'),card:itemRect('project-48000'),
     font:input.hidden?null:parseFloat(getComputedStyle(input).fontSize)/unit,
     canvas:[transform.a/canvas.width*box.width/unit,transform.d/canvas.height*box.height/unit]};
   },{width,height,mode});
  }
  function compareGeometry(a,b){
   assert.ok([a,b].every(z=>z.canvas.every(v=>Math.abs(v-1)<.002)),'Canvas scales equally on x and y');
   for(const key of ['header','scroll','file','search','card','font']){
    const left=[a[key]].flat(),right=[b[key]].flat();
    assert.equal(left.length,right.length,key);
    assert.ok(left.every((v,i)=>v===null?right[i]===null:Math.abs(v-right[i])<.25),
     key+': '+JSON.stringify({left,right}));
   }
  }

  const songBack=async()=>{await btn('Package一覧に戻る').click();await wait('packs');};
  await page.goto(address);
  await waitTitleReady(page);
  await clickTitleStart(page);await wait('songs');await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await wait('packs');
  assert.equal(await pick.locator('button').first().getAttribute('aria-label'),'ALL');
  assert.equal(await page.locator('#pick-back').isVisible(),false,'pack catalogue stays headerless');
  await btn('Re:LASER').click();await wait('songs');await songBack();
  await open();
  const portrait=await geometry(390,780);
  assert.deepEqual(portrait.outer,[390,780],'Full Manage Package actually fills portrait');
  await capture('manage-full-portrait');
  compareGeometry(portrait,await geometry(780,1560));
  const wide=await geometry(1280,720);
  assert.deepEqual(wide.outer,[1280,720],'Full Manage Package actually fills desktop');
  compareGeometry(wide,await geometry(640,360));
  assert.ok(Math.abs(portrait.file[3]-wide.file[3])<.25,'row height stays authored across aspects');
  assert.match(await page.locator('.nya-lane').evaluate(e=>getComputedStyle(e).translate),/^0px(?: 0px){0,2}$/,'Manage Package is static');
  await geometry(390,780);
  assert.equal(await page.locator('#project').getAttribute('accept'),'.rlmap,.rmpack,.zip,.sb3');
  await page.locator('#project').setInputFiles({name:'unsupported.txt',mimeType:'text/plain',buffer:Buffer.from('unsupported')});
  assert.match(await status().textContent(),/\.rlmap、\.rmpack、\.zip、\.sb3/);
  const map=await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url));
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),clickNya(page,'file')]);
  await chooser.setFiles({name:'fixture.rlmap',mimeType:'application/json',buffer:map});
  const standalone=page.getByRole('button',{name:/^Offset Grid /});
  await wait('songs');await standalone.waitFor();
  await songBack();assert.equal(await btn('Offset Grid').count(),0);
  assert.deepEqual(calls,[]);

  await open();
  const bytes=scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify(chart('SB3 chart')))}]);
  await page.locator('#project').setInputFiles({name:'fixture.sb3',mimeType:'application/zip',buffer:bytes});
  await wait('songs');await btn('SB3 chart').waitFor();
  await songBack();await btn('fixture.sb3').waitFor();

  await open();await clickNya(page,'store');
  const search=root.getByPlaceholder('Search…');
  await search.waitFor();
  await page.waitForFunction(()=>document.querySelector('#nyaddon-title')?.textContent==='譜面を探す');
  await waitNya(page,'project-48000');
  const studio=await geometry(390,780);
  assert.ok(studio.search&&studio.card);
  await root.locator('.nya-scroll').evaluate(element=>{element.scrollTop=160;});
  const scrollPosition=()=>root.locator('.nya-scroll').evaluate(element=>element.scrollTop);
  assert.equal(await scrollPosition(),160);
  await geometry(780,1560);
  assert.ok(Math.abs(await scrollPosition()-320)<2,'same aspect keeps the logical scroll offset');
  await root.locator('.nya-scroll').evaluate(element=>{element.scrollTop=0;});
  compareGeometry(studio,await geometry(780,1560));
  const desktopStudio=await geometry(1280,720);
  await capture('studio-full-desktop');
  compareGeometry(desktopStudio,await geometry(640,360));
  await geometry(390,780);
  const shortHeight=(await nyaRect(page,'project-48000')).h;
  assert.deepEqual(calls,['list:0']);
  await page.waitForFunction(()=>window.cardArtRendered,null,{polling:25});
  assert.equal(await root.locator('canvas').evaluate(canvas=>{
   const context=canvas.getContext('2d');return context.getImageData(0,0,1,1).data[3]===255;
  }),true,'CORS-safe actual artwork renders without tainting Canvas');
  await search.fill('Entry 1');
  await waitNya(page,'project-48000');
  await search.fill('');
  await root.locator('.nya-scroll').evaluate(e=>{e.scrollTop=e.scrollHeight;});
  await waitNya(page,'project-48050');
  assert.deepEqual(calls,['list:0','list:24']);
  assert.equal(await status().textContent(),'すべてのPackageを読み込みました');
  await search.fill('not a chart');
  assert.equal(await nyaCount(page,'project-48050'),0);
  await search.fill('UniqueEnd');
  await waitNya(page,'project-48050');
  assert.ok((await nyaRect(page,'project-48050')).h>shortHeight+12,'long title has room to wrap');
  assert.deepEqual(calls,['list:0','list:24'],'search uses the already indexed title and author');
  await clickNya(page,'project-48050');
  await wait('songs');await btn('Studio chart').waitFor();
  assert.deepEqual(calls,['list:0','list:24','id:48050','project:48050']);
  await songBack();await waitNya(page,'project-48050');

  await open();await clickNya(page,'id');
  const url=root.getByRole('textbox',{name:'ScratchプロジェクトURL',exact:true});
  await url.fill('https://scratch.mit.edu.not-example.invalid/projects/48051/');
  await clickNya(page,'import-id');
  assert.match(await status().textContent(),/ScratchプロジェクトのURL/);
  assert.deepEqual(calls,['list:0','list:24','id:48050','project:48050']);
  await url.fill('https://scratch.mit.edu/projects/48051/');
  await clickNya(page,'import-id');
  await wait('songs');await btn('URL chart').waitFor();
  assert.deepEqual(calls,['list:0','list:24','id:48050','project:48050','id:48051','project:48051']);
  await songBack();
  await open();await clickNya(page,'id');
  await page.keyboard.press('Escape');await waitNya(page,'file');
  const beforeSearch=calls.length;
  await clickNya(page,'store');await waitNya(page,'project-48000');
  await search.fill('Final author');
  await waitNya(page,'project-48050');
  assert.deepEqual(calls.slice(beforeSearch),['list:0','list:24'],'a sparse active search indexes the next page once');
  await page.keyboard.press('Escape');await waitNya(page,'file');
  // Escape returns the virtual focus to the store row (DOM focus sits on
  // the section heading, as it does for every nyaddon page change).
  assert.equal(await page.evaluate(()=>{
   const scene=JSON.parse(document.querySelector('#nyaddon canvas').dataset.nyaScene||'{}');
   return document.activeElement===document.querySelector('#nyaddon-title')&&scene.focus==='store';
  }),true);
  await back();
  assert.equal(await btn('Manage Package').evaluate(button=>document.activeElement===button),true);
  await page.locator('#picker-settings').click();await wait('settings');
  assert.equal(await page.locator('#settings #project, #settings #studio, #settings-packs').count(),0);
  await btn('画面').click();
  await page.locator('#option-mode-scratch').click();
  assert.equal(await page.locator('body').getAttribute('data-screen-mode'),'scratch');
  await page.keyboard.press('Escape');await wait('packs');await open();
  const fixed=await geometry(390,780,'scratch');
  assert.deepEqual(fixed.outer,[390,292.5]);
  compareGeometry(fixed,await geometry(1280,720,'scratch'));
  await clickNya(page,'store');await waitNya(page,'project-48000');
  const fixedStudio=await geometry(1280,720,'scratch');
  await capture('studio-4x3-desktop');
  compareGeometry(fixedStudio,await geometry(390,780,'scratch'));
  await page.keyboard.press('Escape');await waitNya(page,'file');await back();
  assert.deepEqual(failures,[]);
 });
