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
  await page.waitForFunction(()=>document.body.dataset.titleReady==='true'&&!document.querySelector('.entry').classList.contains('title-intro'),null,{polling:30,timeout:20000});
  await page.getByRole('button',{name:'PRESS START'}).tap();
  await wait('songs');
  assert.equal(await page.locator('body').getAttribute('data-screen-mode'),'native');
  const checkPacksBack=async()=>{
   // WS1/B1: the back plate is gone entirely, so there is nothing to focus
   // or click; Escape/Backspace on the Map list stay put. The Pack chip
   // stays: it is the manager entry, not a back plate.
   assert.equal(await page.locator('#pick-back').isHidden(),true,'no back plate (B1)');
   assert.equal(await page.locator('#picker-packs').count(),1);
   assert.equal(await page.locator('#song-picker header').count(),0);
   assert.equal(await page.getByRole('button',{name:'戻る',exact:true}).count(),0);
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
   assert.equal(await page.locator('body').getAttribute('data-phase'),'songs');
  };
  await checkPacksBack();
  await page.getByRole('button',{name:/^kill the night$/i}).first().waitFor({timeout:30000});
  assert.equal(await page.getByRole('button',{name:/^kill the night$/i}).count(),1,'the Map list shows the catalogue songs');
  assert.deepEqual(scoreRequests,[]);
  // There is no back-to-packs button any more: the Map list is the list.
  assert.equal(await page.getByRole('button',{name:'Package一覧に戻る',exact:true}).count(),0);
  await checkPacksBack();
  // Reopen the catalogue in a wide fullscreen layout using the keyboard.
  await page.setViewportSize({width:844,height:390});
  await page.keyboard.press('Escape');await wait('songs');
  await checkPacksBack();
  await page.locator('#picker-settings').tap();await wait('settings');
  await page.locator('#settings-close').tap();await wait('songs');
  await checkPacksBack();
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

  // Import a distinguishable second pack and exercise Back in both other modes.
  await page.locator('#picker-packs').tap();await wait('nyaddon');
  const project=JSON.stringify({targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
   '#Foreign scope/120/0','*EASY/01','1/1/0/1/null',
  ]]}}]});
  await page.locator('#project').setInputFiles(beatmapFixture('Second pack.sb3',project));
  await wait('songs');
  const imported=page.getByRole('button',{name:'Foreign scope',exact:true});
  await imported.tap();await wait('difficulty');
  await back.tap();await wait('songs');
  assert.equal(await imported.evaluate(el=>el===document.activeElement),true);
  assert.equal(await originalSong.count(),1,'the ALL list keeps the original catalogue beside the import');

  for(const [mode,w,h] of [['scratch',390,780],['native',844,390]]){
   await page.setViewportSize({width:w,height:h});
   await page.locator('#picker-settings').tap();await wait('settings');
   await page.locator('#option-mode-'+mode).tap();
   await page.locator('#settings-close').tap();await wait('songs');
   assert.equal(await page.locator('body').getAttribute('data-screen-mode'),mode);
   await checkPacksBack();
   assert.equal(await imported.isVisible(),true,'the imported song survives the mode switch');
  }
});
