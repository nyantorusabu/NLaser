import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const reference=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
]]}}]}));

for(const engine of ['Chromium','WPE WebKit'])test(engine+' keeps the settings quality fixes visible',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:150_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const blocked=[],releaseStudio=()=>{for(const release of blocked.splice(0))release();};
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   const original=fixtureOriginal(reference,url);
    if(original){ res.setHeader('content-type',original[1]);res.end(original[0]);return; }
   const response=await packed.fetch(new Request(url));
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>{releaseStudio();server.close();});
  await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ? await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    : await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const openSettings=async(mode,viewport)=>{
   const page=await browser.newPage({reducedMotion:"reduce",viewport,isMobile:true,hasTouch:true,deviceScaleFactor:1});
   // Route every external request through the fixture: without it an
   // external fetch hangs on the egress proxy and the boot loader never hides.
   await routeScratchFixtureAudio(page);
   await page.route('https://trampoline.turbowarp.org/api/studios/**', async route=>{
     await new Promise(resolve=>blocked.push(resolve));
     await route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:[{id:54,title:'Studio fixture'}]}).catch(()=>{});
   });
   await page.addInitScript(mode=>{
    if(!sessionStorage.getItem('mode-fixture')){
     localStorage.setItem('rustlaser-screen-mode',mode);
     sessionStorage.setItem('mode-fixture','1');
    }
    let time=0,n=0;
    const frames=new Map();
    Object.defineProperty(window,'AudioContext',{value:class{
     get currentTime(){return time}
     async resume(){}
     async decodeAudioData(){return {duration:20};}
     createGain(){return {gain:{value:1},connect(){}};}
     createBufferSource(){return {connect(){},start(){},stop(){}};}
    }});
    window.requestAnimationFrame=fn=>{frames.set(++n,fn);return n;};
    window.cancelAnimationFrame=id=>frames.delete(id);
    window.advanceTo=seconds=>{
     time=seconds;const callbacks=[...frames.values()];frames.clear();
     callbacks.forEach(fn=>fn(seconds*1000));
    };
   },mode);
   const wait=async phase=>{
    for(let i=0;i<40;i++){
     await page.evaluate(()=>{window.advanceTo((window.__pumpT=(window.__pumpT||0)+0.25));});
     if(await page.evaluate(p=>document.body.dataset.phase===p,phase))return;
    }
    throw new Error('phase never reached '+phase);
   };
   await page.goto('http://127.0.0.1:'+server.address().port);
   // The app's loop runs on stubbed rAF: pump frames until the boot
   // loader hides, instead of waiting on real time that never advances it.
   for(let i=0;i<40;i++){
    await page.evaluate(()=>{window.advanceTo((window.__pumpT=(window.__pumpT||0)+0.25));});
    if(await page.locator("#boot-loader").isHidden())break;
   }
   await page.locator("#boot-loader").waitFor({state:"hidden"});
   // The title intro gate only clears on pumped frames; wait for it
   // before PRESS START, the way the screenshot driver does.
   for(let i=0;i<40;i++){
    await page.evaluate(()=>{window.advanceTo((window.__pumpT=(window.__pumpT||0)+0.25));});
    if(await page.evaluate(()=>document.body.dataset.titleReady==='true'))break;
   }
   // The title exit occasionally misses the first click on a small
   // viewport; retry it until the phase actually moves.
   for(let attempt=0;attempt<3;attempt++){
    await page.getByRole('button',{name:'PRESS START'}).click();
    try{await wait('songs');break;}
    catch{if(attempt===2)throw new Error('phase never reached songs');}
   }
   await wait('songs');
   await page.evaluate(()=>{window.advanceTo((window.__pumpT=(window.__pumpT||0)+0.25));});
   await page.locator('#picker-settings').click();
   await wait('settings');
   return {page,wait};
  };
  const canvasPixels=async(page,points)=>{
   return page.locator('#settings-canvas').evaluate((c,points)=>{
    const ctx=c.getContext('2d'),s=Math.min(c.width/480,c.height/360);
    const rgb=(x,y)=>[...ctx.getImageData(Math.round(x*s),Math.round(y*s),1,1).data];
    return points.map(([x,y])=>rgb(x,y));
   },points);
  };
  const tab=async(page,name)=>{await page.getByRole('button',{name,exact:true}).tap();
   await page.evaluate(()=>{window.advanceTo((window.__pumpT=(window.__pumpT||0)+0.25));});
   await page.waitForTimeout(120);};

  // 4:3 leg: labels, spur confinement, heading inset, System scrollbar.
  {
   const {page}=await openSettings('scratch',{width:480,height:360});
   t.after(()=>page.close());
   const labels=await page.locator('.settings-nav button').allTextContents();
   assert.deepEqual(labels,['画面','タッチ','表示','システム','音源','スタイル','アカウント','リソース']);
   // No track is selected on the song list, so the Audio tab must point
   // at the song select instead of stopping at "pick a song".
   await tab(page,'音源');
   assert.ok(await page.locator('#settings-files-panel').innerText()
    .then(text=>text.includes('設定を閉じて選曲画面で曲を選び、音源を指定します')));
   await tab(page,'画面');
   const [spurBlue,spurWhite]=await canvasPixels(page,[[455,257],[470,257]]);
   assert.deepEqual(spurBlue,[170,204,255,255],'the SFX OFFSET pill stays inside the frame');
   assert.deepEqual(spurWhite,[255,255,255,255],'nothing of the spur runs past the shared right edge');
   const [modeX]=await page.locator('#option-mode-scratch').evaluate(e=>[e.getBoundingClientRect().x]);
   assert.equal(modeX,150,'the mode buttons start past the 画面モード heading');
   await tab(page,'システム');
   const headingBand=await page.locator('#settings-canvas').evaluate(c=>{
    const ctx=c.getContext('2d'),s=Math.min(c.width/480,c.height/360);
    const data=ctx.getImageData(Math.round(56*s),Math.round(5*s),Math.round(22*s),Math.round(16*s)).data;
    for(let i=0;i<data.length;i+=4)if(data[i]!==255||data[i+1]!==255||data[i+2]!==255)return false;
    return true;
   });
   assert.ok(headingBand,'the System heading clears the left return band');
   const scroll=await page.evaluate(()=>{
    const panel=document.querySelector('#settings-system-panel');
    return {scrollable:panel.scrollHeight>panel.clientHeight+1,top:panel.scrollTop,height:panel.scrollHeight,client:panel.clientHeight};
   });
   assert.ok(scroll.scrollable,'the System panel overflows in 4:3');
   const [thumbTop]=await canvasPixels(page,[[464,60]]);
   assert.deepEqual(thumbTop,[102,102,255,255],'the scrollbar thumb is drawn at the content right edge');
   await page.evaluate(()=>{
    const panel=document.querySelector('#settings-system-panel');
    panel.scrollTop=panel.scrollHeight;
    panel.dispatchEvent(new Event('scroll',{bubbles:true}));
   });
   await page.evaluate(()=>window.advanceTo(1));
   await page.waitForTimeout(120);
   const [thumbBottom]=await canvasPixels(page,[[464,200]]);
   assert.deepEqual(thumbBottom,[102,102,255,255],'the thumb moves down as the panel scrolls');
   const replay=await page.locator('#option-replay-video').evaluate(e=>{
    const panel=document.querySelector('#settings-system-panel').getBoundingClientRect();
    const r=e.getBoundingClientRect();
    return {visible:r.bottom<=panel.bottom+1&&r.top>=panel.top-1};
   });
   assert.ok(replay.visible,'the replay-video row is reachable by scrolling');
   await tab(page,'アカウント');
   assert.ok(await page.locator('#settings-account-panel').innerText()
    .then(text=>text.includes('アカウント連携は未構成です')),'the Account tab shows a real state');
  }

  // Portrait leg: readouts carry units, explanations are visible.
  {
   const {page}=await openSettings('full',{width:540,height:1170});
   t.after(()=>page.close());
   await tab(page,'画面');
   assert.equal(await page.locator('#option-offset-readout').innerText(),'0 ms');
   assert.equal(await page.locator('#option-sfx-offset-readout').innerText(),'0 ms');
   await tab(page,'タッチ');
   assert.ok(await page.locator('#settings-touch-panel').innerText()
    .then(text=>text.includes('4レーンを画面幅で均等に分けます')));
   await tab(page,'表示');
   assert.ok(await page.locator('#settings-display-panel').innerText()
    .then(text=>text.includes('Just＝標準、E/LJust＝外側表示、Ms＝誤差ms、Per＝Just%')));
   await tab(page,'スタイル');
   assert.ok(await page.locator('#settings-ui-style-panel').innerText()
    .then(text=>text.includes('画面の見た目をNe:LaserとNODENOTEで切り替えます')));
  }
 });
