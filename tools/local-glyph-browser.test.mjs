import {wav} from './scratch-audio-fixture.mjs';
import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {glyphA,glyphB,missing,huge,original,glyphPng,glyphProject,glyphSb3} from './local-glyph-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const clear=[0,0,0,0],red=[255,0,0,255],blue=[0,0,255,255];
for(const engine of ['Chromium','WPE WebKit'])test(engine+' renders local and Studio glyphs privately after import, preserves old packs, and removes owned Studio data',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:150_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
    const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):
    await webkit.launch({executablePath:wpe});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:780},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const publicRequests=[], errors=[], bootErrors=[], cors={'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'};
  let failGlyphs=true,heldGlyph=null,holdGlyph=false;
  page.on('pageerror',e=>errors.push(String(e)));
  page.on('console',m=>{if(m.type()==='error')bootErrors.push(m.text());});
  await page.addInitScript(()=>{
    window.archiveReads=0;
    const get=IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get=function(...args){
      if(this.name==='pack-archives')window.archiveReads++;
      return get.apply(this,args);
    };
  });
  await page.route('https://assets.scratch.mit.edu/**',async route=>{
    const id=new URL(route.request().url()).pathname.split('/').at(-2);
    if(!id?.endsWith('.png'))return route.fulfill({body:wav,contentType:'audio/wav',headers:cors});
    publicRequests.push(id);
    if(id===glyphA){
      if(holdGlyph)await new Promise(resolve=>{heldGlyph=resolve;setTimeout(resolve,7500);});
      if(failGlyphs)return route.fulfill({status:503,headers:cors});
      return route.fulfill({body:glyphPng('right'),contentType:'image/png',headers:cors});
    }
    return route.fulfill({status:404,headers:cors});
  });
  await page.route('https://trampoline.turbowarp.org/**',route=>route.fulfill({json:{project_token:'demo'},headers:cors}));
  await page.route('https://projects.scratch.mit.edu/**',route=>{
    const data=glyphProject();
    data.targets[1].costumes=data.targets[1].costumes.slice(0,3).map(c=>c.name==='雪'?{...c,md5ext:glyphA}:c);
    return route.fulfill({json:data,headers:cors});
  });
  const phase=p=>page.waitForFunction(value=>document.body.dataset.phase===value,p,{timeout:30000});
  const btn=name=>page.getByRole('button',{name,exact:true});
  const choose=async packTitle=>{
    // No Pack list any more: open the pack's song on the all-Map list;
    // its difficulty screen activates the pack and its glyphs.
    const escaped=packTitle.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    await page.getByRole('button',{name:new RegExp(' '+escaped+'$')}).click();
    await phase('difficulty');
  };
  const start=async()=>{
    await page.waitForFunction(()=>document.querySelector('#boot-loader').hidden||!document.querySelector('#boot-retry').hidden);
    assert.equal(await page.locator('#boot-loader').isHidden(),true,JSON.stringify(bootErrors));
    await btn('PRESS START').click();await phase('songs');
  };
  await page.goto('http://127.0.0.1:'+server.address().port);
  await phase('title');await start();
  // The probe uses the same module/canvas rendering as the picker, samples actual opaque pixels,
  // and can distinguish byte-for-byte hash-name collisions between imported archives.
  const setup=()=>page.evaluate(async()=>{
    const glyph=await import('/glyph-stage.mjs');
    await glyph.loadGlyphAssets();
    const c=document.createElement('canvas');c.width=c.height=64;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    window.glyphProbe=(char,color='#ff0000',fingerprint=false)=>{
      ctx.clearRect(0,0,64,64);glyph.drawStageText(ctx,char,10,38,40,40,'left',color);
      if(fingerprint)return [...ctx.getImageData(0,0,64,64).data];
      return [15,45].map(x=>[...ctx.getImageData(x,37,1,1).data]);
    };
  });
  await setup();
  const read=(char,color='#ff0000',fingerprint=false)=>page.evaluate(
    params=>glyphProbe(...params),[char,color,fingerprint]);
  const wait=(char,side,color='#ff0000')=>page.waitForFunction(
    ([ch,dir,col])=>{
      const [left,right]=glyphProbe(ch,col);const expected=col==='#0000ff'?[0,0,255,255]:[255,0,0,255];
      const [yes,no]=dir==='left'?[left,right]:[right,left];
      return yes.every((v,i)=>v===expected[i])&&no.every(x=>x===0);
    },[char,side,color],{timeout:5500}).catch(async error=>{
    t.diagnostic(JSON.stringify({char,side,pixels:await read(char,color),errors,archiveReads:await page.evaluate(()=>archiveReads),publicRequests}));
    throw error;
  });
  const baselineOriginal=await read('★','#fff',true),fallback=await read('☃','#fff',true);
  const fallbackHuge=await read('空','#fff',true),fallbackCat=await read('猫','#ff0000',true);
  const load=(name,buffer,mimeType)=>page.locator('#project').setInputFiles({name,buffer,mimeType});
  const pick=async()=>{
    // Tapping the row opens the difficulty screen, which is what activates
    // the pack and its glyphs: the all-Map list itself clears imported
    // glyphs (one list, many Packs), so probing from the list would only
    // ever see the fallback font.
    await phase('songs');
    await page.getByRole('button',{name:/^猫雪★☃空 EASY 3 A\.sb3$/}).first().tap();
    await phase('difficulty');
  };
  await load('A.sb3',glyphSb3('left'),'application/zip');await pick();
  await wait('猫','left');await wait('雪','left');
  assert.deepEqual(await read('猫'),[red,clear]);
  assert.notDeepEqual(await read('猫','#ff0000',true),fallbackCat);
  assert.deepEqual(await read('猫','#0000ff'),[blue,clear]);
  assert.deepEqual(await read('★','#fff',true),baselineOriginal);
  assert.deepEqual(await read('☃','#fff',true),fallback);
  assert.deepEqual(await read('空','#fff',true),fallbackHuge);
  assert.deepEqual(publicRequests,[]);
  await load('B.sb3',glyphSb3('right'),'application/zip');
  // As with A: the import lands on the all-Map list, which clears imported
  // glyphs, so open B's row to activate B before probing its side.
  await phase('songs');
  await page.getByRole('button',{name:/^猫雪★☃空 EASY 3 B\.sb3$/}).first().tap();
  await phase('difficulty');
  await wait('猫','right');await wait('雪','right');assert.deepEqual(await read('猫'),[clear,red]);
  await page.locator('#project').setInputFiles(beatmapFixture('C.sb3',glyphProject()));
  await page.getByText(/C\.sb3: /).waitFor();
  assert.deepEqual(await read('猫','#ff0000',true),fallbackCat);
  assert.deepEqual(publicRequests,[]);
  // Reload first: no private archive is read on title or while listing packs.
  await page.reload();await phase('title');await setup();
  await start();await page.getByRole('button',{name:/^猫雪★☃空 EASY 3 A\.sb3$/}).waitFor();
  assert.equal(await page.evaluate(()=>archiveReads),0);
  await choose('A.sb3');await wait('猫','left');await wait('雪','left');
  assert.equal(await page.evaluate(()=>archiveReads),1);
  await page.keyboard.press('Escape');await phase('songs');await choose('B.sb3');await wait('猫','right');
  assert.equal(await page.evaluate(()=>archiveReads),2);
  assert.deepEqual(publicRequests,[]);
  // A failed asset leaves neither a chart record nor its own glyph sidecar behind.
  await page.keyboard.press('Escape');await phase('songs');
  await page.locator('#picker-packs').tap();await phase('nyaddon');await btn('ScratchプロジェクトURL').click();
  const id=page.getByRole('textbox',{name:'ScratchプロジェクトURL'});
  await id.fill('https://scratch.mit.edu/projects/333/');
  holdGlyph=true;await id.press('Enter');
  await page.waitForFunction(()=>{const p=document.querySelector('#beatmap-import-progress');return !p.hidden&&p.max===3&&p.value===1;});
  assert.ok(await page.getByRole('progressbar',{name:'Package取り込みの進捗'}).getAttribute('max')==='3');
  for(let i=0;i<120&&!heldGlyph;i++)await new Promise(r=>setTimeout(r,25));
  assert.ok(heldGlyph);
  const saved=()=>page.evaluate(async()=>{
    const query=indexedDB.open('rustlaser-packs',5);
    const db=await new Promise((resolve,reject)=>{query.onsuccess=()=>resolve(query.result);query.onerror=()=>reject(query.error);});
    try{return await Promise.all(['packs','pack-glyphs'].map(name=>new Promise((resolve,reject)=>{
      const read=db.transaction(name).objectStore(name).get('studio:333');
      read.onsuccess=()=>resolve(Boolean(read.result));read.onerror=()=>reject(read.error);
    })));}finally{db.close();}
  });
  assert.deepEqual(await saved(),[false,false]);
  holdGlyph=false;heldGlyph();await page.getByText('このPackageのフォント画像を取り込めませんでした。').waitFor();
  assert.deepEqual(await saved(),[false,false]);
  failGlyphs=false;await id.press('Enter');await pick();
  assert.deepEqual(await saved(),[true,true]);
  await wait('猫','right');await wait('雪','right');
  assert.deepEqual(await read('★','#fff',true),baselineOriginal);
  assert.deepEqual(publicRequests,[glyphA,glyphA],'deduped one custom bitmap per import attempt; original skipped');

  // Verify an old Studio record still opens and falls back locally; it never heals by network.
  await page.evaluate(async asset=>{
    const lib=await import('/pack-library.mjs');
    await lib.savePack({id:'studio:444',title:'Legacy without glyph bytes',
      songs:[{title:'猫',charts:[]}],glyphs:[['猫',asset,3,3]]});
  },glyphA);
  await page.reload();await phase('title');await setup();await start();await choose('Legacy without glyph bytes');
  await page.getByText('旧形式のフォントデータはPackageを取り込み直すと使えます。').waitFor();
  assert.deepEqual(await read('猫','#ff0000',true),fallbackCat);
  assert.deepEqual(publicRequests,[glyphA,glyphA]);
  await page.keyboard.press('Escape');await phase('songs');await choose('Scratch #333');
  await wait('猫','right');await wait('雪','right');
  assert.deepEqual(publicRequests,[glyphA,glyphA]);
  const ownership=await page.evaluate(async()=>{
    const store=await import('/pack-library.mjs');
    const before=await store.readPackGlyphs('studio:333');
    if(!(before.values().next().value instanceof ArrayBuffer))return null;
    const local=(await store.readPacks()).find(p=>p.title==='A.sb3');
    await store.deleteBeatmapPacks(['studio:333']);
    return {before:before.size,removed:(await store.readPackGlyphs('studio:333')).size,local:Boolean(await store.readPackArchive(local.id))};
  });
  assert.deepEqual(ownership,{before:1,removed:0,local:true});
  assert.deepEqual(await saved(),[false,false]);
  assert.deepEqual(errors,[]);
});
