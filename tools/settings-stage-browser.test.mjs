import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';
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

for(const engine of ['Chromium','WPE WebKit'])test(engine+' keeps settings and the original stages usable on a landscape phone',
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
  const page=await browser.newPage({reducedMotion:"reduce",viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.route('https://assets.scratch.mit.edu/**',route=>route.fulfill({
   headers:{'access-control-allow-origin':'*'},contentType:'audio/wav',body:wav,
  }).catch(()=>{}));
  await page.route('https://trampoline.turbowarp.org/api/studios/**', async route=>{
    await new Promise(resolve=>blocked.push(resolve));
    await route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:[{id:54,title:'Studio fixture'}]}).catch(()=>{});
  });
  await page.addInitScript(()=>{
   if(!sessionStorage.getItem('mode-fixture')){
    localStorage.setItem('rustlaser-screen-mode','full');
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
  });
  const wait=phase=>page.waitForFunction(phase=>document.body.dataset.phase===phase,phase,{timeout:6000,polling:20});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator("#boot-loader").waitFor({state:"hidden"});
  assert.equal(await page.locator('body').getAttribute('data-screen-mode'),'native');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-screen-mode')),'native');
  await page.getByRole('button',{name:'PRESS START'}).tap();
  await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');
  await page.getByRole('button',{name:'Re:LASER',exact:true}).tap();
  await wait('songs');
  await page.getByRole('button',{name:'ライアーダンサー',exact:true}).tap();
  await wait('difficulty');
  const picker=page.locator('#picker-canvas');
  assert.ok(await picker.isVisible());
  assert.equal(await page.getByRole('button',{name:/^easy/i}).evaluate(e=>getComputedStyle(e).opacity),'0');
  const font=await page.evaluate(async()=>{
    const fonts=await document.fonts.load('16px MenuJapanese','ライアーダンサー');
    return fonts.map(f=>f.status);
  });
  assert.deepEqual(font,['loaded']);
  const pixels=await picker.evaluate(c=>{
    const ctx=c.getContext('2d');
    const scale=Math.min(c.width/480,c.height/360);
    const rgb=(x,y)=>[...ctx.getImageData(Math.round(x*scale),Math.round(y*scale),1,1).data];
    return [rgb(210,131),rgb(213,99)];
  });
  assert.deepEqual(pixels,[[170,204,255,255],[255,255,255,255]]);
  const gear=page.locator('#picker-settings');
  await gear.tap();
  await wait('settings');
  const settingsStage=page.locator('#settings-canvas');
  assert.ok(await settingsStage.isVisible());
  const canvasColor=await settingsStage.evaluate(c=>{
    const ctx=c.getContext('2d'),s=Math.min(c.width/480,c.height/360);
    return [[25,100],[200,20],[300,42]].map(([x,y])=>[...ctx.getImageData(Math.round(x*s),Math.round(y*s),1,1).data]);
  });
  assert.deepEqual(canvasColor,[[170,170,170,255],[170,170,170,255],[170,204,255,255]]);
  assert.equal(await page.locator('#option-offset').evaluate(e=>getComputedStyle(e).opacity),'0');
  const music=page.getByRole('slider',{name:'MUSIC',exact:true}),fx=page.getByRole('slider',{name:'SFX',exact:true});
  assert.equal(await music.inputValue(),'20');
  assert.equal(await fx.inputValue(),'20');
  assert.deepEqual(await page.locator('.screen-modes label span').allTextContents(),['4:3','フル']);
  assert.equal(await page.locator('input[name=screen-mode]').count(),2);
  const canonicalKeys=[[120,140,40],[170,140,40],[220,140,40],[270,140,40]];
  const checkLaneBoxes=async()=>page.waitForFunction(keys=>{
   const zone=document.querySelector('.settings-stage').getBoundingClientRect();
   const s=Math.min(zone.width/480,zone.height/360);
   const fixed=document.body.dataset.screenMode==='scratch';
   const x0=zone.x+(fixed?(zone.width-480*s)/2:0),y0=zone.y+(fixed?(zone.height-360*s)/2:0);
   const actual=[1,2,3,4].map(i=>{
    const r=document.getElementById('rebind-'+i).getBoundingClientRect();
    return [Math.round((r.x-x0)/s),Math.round((r.y+r.height/2-y0)/s),Math.round(r.width/s)];
   });
   return JSON.stringify(actual)===JSON.stringify(keys);
  },canonicalKeys,{polling:40,timeout:8000});
  await checkLaneBoxes();
  await music.fill('71');
  await fx.fill('12');
  assert.equal(await page.locator('#option-music-readout').textContent(),'71');
  assert.equal(await page.locator('#option-sfx-readout').textContent(),'12');
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('rustlaser-audio-volume'))),{music:71,sfx:12});
  // Display tab: timing bar is OFF by default and can be enabled (persisted).
  await page.getByRole('button',{name:'表示',exact:true}).tap();
  const timingBarToggle=page.locator('#option-timing-bar');
  assert.equal(await timingBarToggle.textContent(),'タイミングバー：オフ');
  assert.equal(await timingBarToggle.getAttribute('aria-pressed'),'false');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-timing-bar-display')),null);
  assert.equal(await page.locator('#option-just-percent').textContent(),'Just% 表示：オフ');
  await timingBarToggle.tap();
  assert.equal(await timingBarToggle.textContent(),'タイミングバー：オン');
  assert.equal(await timingBarToggle.getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-timing-bar-display')),'1');
  await page.getByRole('button',{name:'音源',exact:true}).tap();
  assert.equal(await page.locator('#music-context').textContent(),'ライアーダンサー');
  await page.getByRole('button',{name:'閉じる',exact:true}).tap();
  await wait('difficulty');
  assert.equal(await page.locator('#pick-title').textContent(),'ライアーダンサー');
  await gear.tap();
  await page.getByRole('button',{name:'画面',exact:true}).tap();
  await page.locator('#option-offset').fill('40');
  await page.locator('#option-speed').fill('6');
  const bind=page.getByRole('button',{name:/レーン1のキー/});
  await bind.tap();
  await page.keyboard.press('f');
  assert.match(await page.locator('#settings-status').textContent(),/別のレーン/);
  await page.keyboard.press('a');
  assert.match(await bind.getAttribute('aria-label'),/: A$/);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('rustlaser-lane-keys'))[0]),'KeyA');
  const mode=async name=>{
   await page.locator('label').filter({has:page.locator(`input[name="screen-mode"][value="${name}"]`)}).tap();
   assert.equal(await page.locator('body').getAttribute('data-screen-mode'),name);
  };
  await mode('scratch');
  await checkLaneBoxes();
  await mode('native');
  await checkLaneBoxes();
  if(process.env.RELASER_SCREENSHOTS)await page.screenshot({path:join(process.env.RELASER_SCREENSHOTS,`${engine.replaceAll(' ','-')}-settings-844x390.png`)});
  const box=await fx.boundingBox();
  assert.ok(box.width>150&&box.y+box.height<390);
  await music.focus();await page.keyboard.press('ArrowLeft');
  assert.equal(await music.inputValue(),'70');
  await page.getByRole('button',{name:'閉じる',exact:true}).tap();
  await wait('difficulty');
  assert.equal(await page.locator('#offset-readout').innerText(),'+40');
  await page.getByRole('button',{name:/^easy/i}).tap();
  await wait('playing');
  const dimensions=()=>page.locator('#canvas').evaluate(c=>({
   css:c.clientWidth/c.clientHeight,logical:c.width/c.height,
  }));
  await page.waitForFunction(()=>{
   const c=document.querySelector('#canvas');
   return c.clientWidth/c.clientHeight>2&&Math.abs(c.width/c.height-c.clientWidth/c.clientHeight)<.02;
  },{}, {polling:20,timeout:4000});
  assert.ok((await dimensions()).logical>2);
  // The original bind does nothing. Offset and visual scroll speed leave
  // the replacement bind on the correct judgment frame.
  await page.keyboard.down('d');
  await page.evaluate(()=>advanceTo(4.54));
  assert.equal(await page.locator('#combo').textContent(),'');
  await page.keyboard.up('d');
  await page.keyboard.down('a');
  await page.evaluate(()=>advanceTo(4.54));
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  await page.keyboard.up('a');
  await page.getByRole('button',{name:'プレイを終了して戻る'}).tap();
  await wait('difficulty');
  await gear.tap();
  await wait('settings');
  assert.equal(await music.inputValue(),'70');
  assert.equal(await fx.inputValue(),'12');
  // Portrait/full spreads the screen rows down the content area instead of
  // leaving a blank gulf below the modes row; the mode row sits at the
  // spread position of the authored y=271.
  await page.setViewportSize({width:390,height:780});
  await page.waitForFunction(()=>{const r=document.querySelector('#option-sfx').getBoundingClientRect();return r.left>=0&&r.right<=390;},{},{polling:20,timeout:3000});
  await checkLaneBoxes();
  const portrait=await fx.boundingBox(), modeBox=await page.locator('#option-mode-native').boundingBox();
  const portraitBack=await page.locator('#settings-close').boundingBox();
  assert.equal(portraitBack.y,0);assert.equal(portraitBack.height,780);
  assert.ok(Math.abs(modeBox.y-(20+(271-20)*865/265)*390/480)<1);
  if(process.env.RELASER_SCREENSHOTS)await page.screenshot({path:join(process.env.RELASER_SCREENSHOTS,`${engine.replaceAll(' ','-')}-settings-390x780.png`)});
  assert.ok(portrait.x>=0&&portrait.x+portrait.width<=390&&portrait.y+portrait.height<modeBox.y);
  await page.setViewportSize({width:844,height:390});
  await mode('native');
  await page.getByRole('button',{name:'閉じる',exact:true}).tap();
  await page.getByRole('button',{name:/^easy/i}).tap();
  await wait('playing');
  await page.waitForFunction(()=>document.querySelector('#canvas').width/document.querySelector('#canvas').height>2,{},{polling:20,timeout:4000});
  assert.equal(await page.getByRole('region',{name:'設定',exact:true}).isVisible(),false);
});
