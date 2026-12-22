import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' starts the packaged Original catalogue offline from Scratch and loads only the chosen score and audio',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:170_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const scoreRequests=[];
  let simulateFailure=true;
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.pathname.startsWith('/api/original-chart/')){
    scoreRequests.push(url.pathname);
    if(simulateFailure){simulateFailure=false;res.statusCode=503;res.end();return;}
   }
   const response=await packed.fetch(new Request(url));res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ? await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    : await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:780},hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'});
  page.setDefaultTimeout(22000);
  const external=[];
  const recording='https://assets.scratch.mit.edu/internalapi/asset/8e8a3f716ea3233b73a5dfd3b1e5f8a8.wav/get';
  await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='127.0.0.1')return route.continue();
    if(u.hostname==='assets.scratch.mit.edu'&&u.pathname.endsWith('/55f806f84774057868313f0b7f7ee00f.mp3/get'))return route.abort();
    external.push(u.href);
    if(u.hostname==='assets.scratch.mit.edu'&&u.pathname.endsWith('/8e8a3f716ea3233b73a5dfd3b1e5f8a8.wav/get'))
     return route.fulfill({contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'},body:wav});
    return route.abort();
  });
  await page.addInitScript(()=>localStorage.setItem('rustlaser-screen-mode','full'));
  await page.goto('http://127.0.0.1:'+server.address().port);
  const wait=phase=>page.waitForFunction(phase=>document.body.dataset.phase===phase,phase,{polling:25,timeout:15000});
  assert.deepEqual(scoreRequests,[]);
  assert.equal(await page.locator('.entry-content').evaluate(el=>getComputedStyle(el,'::before').content),'none');
  await page.waitForFunction(()=>!document.querySelector('#start').disabled&&!document.querySelector('.entry').classList.contains('title-intro'),null,{polling:30,timeout:20000});
  await page.getByRole('button',{name:'PRESS START'}).tap();
  await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');
  assert.equal(await page.locator('body').getAttribute('data-screen-mode'),'native');
  const back=page.locator('#pick-back');
  const checkPacksBack=async()=>{
   assert.equal(await back.isVisible(),false);
   assert.equal(await page.locator('#picker-packs').count(),0);
   assert.equal(await page.locator('#song-picker header').count(),0);
   assert.equal(await page.getByRole('button',{name:'戻る',exact:true}).count(),0);
   await back.evaluate(element=>{element.focus();element.click();});
   assert.notEqual(await page.evaluate(()=>document.activeElement.id),'pick-back');
   for(let i=0;i<5;i++){
    await page.keyboard.press('Tab');
    assert.notEqual(await page.evaluate(()=>document.activeElement.id),'pick-back');
   }
   await page.keyboard.press('Escape');await page.keyboard.press('Backspace');
   const blank=await page.locator('#picker-canvas').evaluate(canvas=>{
    const s=Math.min(canvas.width/480,canvas.height/360),c=canvas.getContext('2d');
    const pixels=c.getImageData(Math.ceil(65*s),Math.ceil(9*s),Math.floor(30*s),Math.floor(37*s)).data;
    for(let i=0;i<pixels.length;i+=4){
     if(pixels[i]!==255||pixels[i+1]!==255||pixels[i+2]!==255||pixels[i+3]!==255)return false;
    }
    return pixels.length>0;
   });
   assert.equal(blank,true,'the former top-bar region is completely blank');
   assert.equal(await page.locator('body').getAttribute('data-phase'),'packs');
  };
  await checkPacksBack();
  assert.equal(await page.getByRole('button',{name:/^kill the night$/i}).count(),0);
  assert.deepEqual(scoreRequests,[]);
  await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();
  await wait('songs');
  const songBack=page.getByRole('button',{name:'Package一覧に戻る',exact:true});
  assert.equal(await songBack.isVisible(),true);
  await songBack.tap();await wait('packs');
  assert.equal(await page.getByRole('button',{name:'Re:LASER',exact:true}).evaluate(el=>el===document.activeElement),true);
  await checkPacksBack();
  // Reopen the catalogue in a wide fullscreen layout using the keyboard.
  await page.setViewportSize({width:844,height:390});
  await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();await wait('songs');
  await page.keyboard.press('Escape');await wait('packs');
  await checkPacksBack();
  await page.locator('#picker-settings').tap();await wait('settings');
  await page.locator('#settings-close').tap();await wait('packs');
  await checkPacksBack();
  await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();
  await wait('songs');
  assert.deepEqual(scoreRequests,[]);
  const originalSong=page.getByRole('button',{name:/^kill the night$/i});
  await originalSong.tap();await wait('difficulty');
  assert.equal(await back.isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'PACK',exact:true}).count(),0);
  await back.tap();await wait('songs');
  assert.equal(await originalSong.evaluate(element=>document.activeElement===element),true);
  await originalSong.tap();await wait('difficulty');
  await page.keyboard.press('Escape');await wait('songs');
  await originalSong.tap();await wait('difficulty');
  assert.deepEqual(scoreRequests,[]);
  assert.ok(external.length<=1&&external.every(url=>url===recording));
  const hard=page.getByRole('button',{name:/^hard\b/i});
  await hard.tap();
  await page.locator('#status').getByText('譜面を読み込めませんでした。もう一度選んでください。').waitFor();
  assert.equal(await page.locator('body').getAttribute('data-phase'),'difficulty');
  assert.equal(scoreRequests.length,1);assert.ok(external.length<=1&&external.every(url=>url===recording));
  await hard.tap();await wait('playing');
  assert.equal(scoreRequests.length,2);assert.equal(scoreRequests[0],scoreRequests[1]);
  await page.getByRole('button',{name:'プレイを終了して戻る'}).tap();await wait('difficulty');
  await hard.tap();await wait('playing');
  assert.equal(scoreRequests.length,2);assert.deepEqual(external,[recording]);
  assert.equal(await page.locator('#play-title').textContent(),'kill the night / hard');
  await page.getByRole('button',{name:'プレイを終了して戻る'}).tap();await wait('difficulty');
  await back.tap();await wait('songs');
  await songBack.tap();await wait('packs');

  // Import a distinguishable second pack and exercise Back in both other modes.
  await page.getByRole('button',{name:'Manage Package',exact:true}).tap();await wait('nyaddon');
  const project=JSON.stringify({targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
   '#Foreign scope/120/0','*EASY/01','1/1/0/1/null',
  ]]}}]});
  await page.locator('#project').setInputFiles(beatmapFixture('Second pack.sb3',project));
  await wait('songs');
  const imported=page.getByRole('button',{name:'Foreign scope',exact:true});
  await imported.tap();await wait('difficulty');
  await back.tap();await wait('songs');
  assert.equal(await imported.evaluate(el=>el===document.activeElement),true);
  assert.equal(await originalSong.count(),0);
  await songBack.tap();await wait('packs');
  const importedPack=page.getByRole('button',{name:'Second pack.sb3',exact:true});
  assert.equal(await importedPack.evaluate(el=>el===document.activeElement),true);

  for(const [mode,w,h] of [['scratch',390,780],['native',844,390]]){
   await page.setViewportSize({width:w,height:h});
   await page.locator('#picker-settings').tap();await wait('settings');
   await page.locator('#option-mode-'+mode).tap();
   await page.locator('#settings-close').tap();await wait('packs');
   assert.equal(await page.locator('body').getAttribute('data-screen-mode'),mode);
   await checkPacksBack();
   await importedPack.tap();await wait('songs');
   assert.equal(await imported.isVisible(),true);
   const {x,y,width,height}=await songBack.boundingBox();
   await page.touchscreen.tap(x+width/2,y+height/2);await wait('packs');
   await page.touchscreen.tap(x+width/2,y+height/2);
   await checkPacksBack();
  }
});
