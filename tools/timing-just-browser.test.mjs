import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {beatmapFixture} from './sb3-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const chart={targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
 '#Timing Test/120/0','*NORMAL/3',
 '1/1/0/1/null','2/2/0/1/null','3/3/0/1/null','4/4/0/1/null','5/1/0/1/null',
]]}}]};
const close=(actual,expected,label)=>assert.ok(Math.abs(actual-expected)<1e-6,`${label}: ${actual} != ${expected}`);

for(const engine of ['Chromium','WPE WebKit'])test(engine+' draws the timing error bar from real errors and shows/records Just% from its setting',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:90_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
    const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
    res.writeHead(r.status,Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:480,height:360},hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:1});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(()=>{
    localStorage.setItem('rustlaser-screen-mode','scratch');
    let time=0,origin=0,id=0;
    const pending=new Map(),nativeFrame=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
    Object.defineProperty(window,'AudioContext',{value:class{get currentTime(){return time;}async resume(){}}});
    window.requestAnimationFrame=fn=>{
      if(['playing','ended'].includes(document.body?.dataset.phase)){const n=--id;pending.set(n,fn);return n;}
      return nativeFrame(fn);
    };
    window.cancelAnimationFrame=n=>n<0?pending.delete(n):nativeCancel(n);
    window.rebase=()=>{origin=time;};
    window.__arcs=[];window.__texts=[];
    const proto=CanvasRenderingContext2D.prototype,nativeArc=proto.arc,nativeText=proto.fillText;
    proto.arc=function(x,y,r,...rest){
      if(this.canvas?.id==='canvas'&&document.body?.dataset.phase==='playing')
        window.__arcs.push({x,y,r,fill:this.fillStyle,alpha:this.globalAlpha});
      return nativeArc.call(this,x,y,r,...rest);
    };
    proto.fillText=function(text,x,y,...rest){
      if(this.canvas?.id==='canvas'&&document.body?.dataset.phase==='playing')
        window.__texts.push({text:String(text),x,y,fill:this.fillStyle,align:this.textAlign});
      return nativeText.call(this,text,x,y,...rest);
    };
    window.step=chartMs=>{
      window.__arcs=[];window.__texts=[];
      time=origin+(2000+chartMs)/1000;
      const queue=[...pending.values()];pending.clear();queue.forEach(fn=>fn(time*1000));
      return {arcs:window.__arcs,texts:window.__texts};
    };
    window.records=()=>{
      const out=[];
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i);
        if(k.startsWith('rustlaser-play-record-v1:'))out.push(JSON.parse(localStorage.getItem(k)));
      }
      return out;
    };
  });
  const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{polling:25,timeout:12000});
  const settings=async()=>{
    await page.locator('#picker-settings').click();await phase('settings');
    await page.getByRole('button',{name:'表示',exact:true}).click();
  };
  const leaveSettings=async()=>{await page.locator('#settings-close').click();await phase('difficulty');};
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:20000});
  await page.locator('#project').setInputFiles(beatmapFixture('timing.sb3',chart));
  await phase('songs');
  await page.getByRole('button',{name:'Timing Test',exact:true}).click();await phase('difficulty');
  // Just% display is off by default and can be enabled from the 表示 tab.
  await settings();
  const toggle=page.locator('#option-just-percent');
  assert.equal(await toggle.textContent(),'Just% 表示：オフ');
  assert.equal(await toggle.getAttribute('aria-pressed'),'false');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-just-percent-display')),null);
  await toggle.click();
  assert.equal(await toggle.textContent(),'Just% 表示：オン');
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-just-percent-display')),'1');
  await leaveSettings();

  await page.evaluate(()=>window.rebase());
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25});
  await page.getByRole('button',{name:/^normal\b/i}).click();await phase('playing');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% --');
  assert.equal(await page.locator('#play-timing-error').textContent(),'');

  // Beat 1 (500 ms): JUST 0 ms -> centre marker and 100%.
  await page.keyboard.down('d');
  let shot=await page.evaluate(()=>window.step(500));
  await page.keyboard.up('d');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 100.00%');
  const bar={left:130,width:220,cx:240,y:336};
  let marker=shot.arcs.filter(a=>Math.abs(a.y-bar.y)<1e-6&&Math.abs(a.r-4.5)<1e-6);
  assert.equal(marker.length,1,JSON.stringify(shot.arcs));
  close(marker[0].x,bar.cx,'JUST centre');
  assert.ok(shot.texts.some(t=>t.text==='0ms'));
  assert.ok(shot.texts.some(t=>t.text==='EARLY'&&t.align==='left'&&Math.abs(t.x-bar.left)<1e-6));
  assert.ok(shot.texts.some(t=>t.text==='LATE'&&t.align==='right'&&Math.abs(t.x-(bar.left+bar.width))<1e-6));

  // Beat 2 (1000 ms) pressed at 920 ms: EARLY -80 ms -> left of centre.
  await page.keyboard.down('f');
  shot=await page.evaluate(()=>window.step(920));
  await page.keyboard.up('f');
  assert.equal(await page.locator('#play-timing-error').textContent(),'EARLY -80ms');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 69.92%');
  marker=shot.arcs.filter(a=>Math.abs(a.y-bar.y)<1e-6&&Math.abs(a.r-4.5)<1e-6);
  assert.equal(marker.length,1);
  close(marker[0].x,bar.left+bar.width*(0.5-80/(2*133)),'EARLY position');
  assert.ok(marker[0].x<bar.cx);
  assert.equal(marker[0].fill,'#55ccff');
  assert.ok(shot.texts.some(t=>t.text==='-80ms'));

  // Beat 3 (1500 ms) pressed at 1580 ms: LATE +80 ms -> right of centre.
  await page.keyboard.down('j');
  shot=await page.evaluate(()=>window.step(1580));
  await page.keyboard.up('j');
  assert.equal(await page.locator('#play-timing-error').textContent(),'LATE +80ms');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 59.90%');
  marker=shot.arcs.filter(a=>Math.abs(a.y-bar.y)<1e-6&&Math.abs(a.r-4.5)<1e-6);
  assert.equal(marker.length,1);
  close(marker[0].x,bar.left+bar.width*(0.5+80/(2*133)),'LATE position');
  assert.ok(marker[0].x>bar.cx);
  assert.equal(marker[0].fill,'#ffcc55');
  assert.ok(shot.texts.some(t=>t.text==='+80ms'));

  // Beat 4 (2000 ms): JUST; beat 5 (2500 ms) is not pressed and becomes MISS (0%).
  await page.keyboard.down('k');
  shot=await page.evaluate(()=>window.step(2000));
  await page.keyboard.up('k');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 69.92%');
  await page.evaluate(()=>window.step(2700));
  assert.equal(await page.locator('#combo').textContent(),'');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms','a miss is not a timing sample');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 55.94%');
  await page.evaluate(()=>window.step(3200));
  await phase('ended');
  assert.equal(await page.locator('#result-just-row').isVisible(),true);
  assert.equal(await page.locator('#result-just-percent').textContent(),'55.94%');
  const record=(await page.evaluate(()=>window.records()))[0];
  assert.equal(record[0],600000);
  assert.equal(record[1],'F');
  assert.equal(record[2],1);
  assert.equal(record[3],55.94);

  await page.locator('#result-back').click();await phase('difficulty');
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25});
  const row=page.getByRole('button',{name:/^normal\b/i});
  assert.equal(await row.getAttribute('data-record'),'600000 F · 1回 · Just 55.94%');
  // Turning the setting off hides Just% in records and result without erasing it.
  await settings();
  await toggle.click();
  assert.equal(await toggle.textContent(),'Just% 表示：オフ');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-just-percent-display')),'0');
  await leaveSettings();
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25});
  assert.equal(await row.getAttribute('data-record'),'600000 F · 1回');
  assert.deepEqual((await page.evaluate(()=>window.records()))[0],[600000,'F',1,55.94]);
  // Turning it on persists across reload.
  await settings();await toggle.click();await leaveSettings();
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-just-percent-display')),'1');
  await page.reload();
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:20000});
  await page.getByRole('button',{name:'PRESS START'}).click();await phase('packs');
  await page.getByRole('button',{name:'timing.sb3',exact:true}).click();await phase('songs');
  await page.getByRole('button',{name:'Timing Test',exact:true}).click();await phase('difficulty');
  await settings();
  assert.equal(await toggle.textContent(),'Just% 表示：オン');
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);
});
