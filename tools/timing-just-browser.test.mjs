import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {beatmapFixture} from './sb3-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
// 120 BPM: beat 1..7 = 500..3500 ms. Beats 6->7 are one Long link on lane 2.
const chart={targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
 '#Timing Test/120/0','*NORMAL/3',
 '1/1/0/1/null','2/2/0/1/null','3/3/0/1/null','4/4/0/1/null','5/1/0/1/null',
 '6/2/10/1/7','7/2/10/1/null',
]]}}]};
const close=(actual,expected,label)=>assert.ok(Math.abs(actual-expected)<1e-6,`${label}: ${actual} != ${expected}`);

for(const engine of ['Chromium','WPE WebKit'])test(engine+' colors timing-bar ticks, keeps fading echoes, excludes Long, and shows/records Just% from settings',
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
    window.__arcs=[];window.__strokes=[];window.__glyphs=[];
    const proto=CanvasRenderingContext2D.prototype,nativeArc=proto.arc,nativeStroke=proto.stroke,nativeImage=proto.drawImage;
    const nativeBegin=proto.beginPath,nativeMove=proto.moveTo,nativeLine=proto.lineTo;
    let path=[];
    proto.beginPath=function(...args){path=[];return nativeBegin.apply(this,args);};
    proto.moveTo=function(x,y){
      if(this.canvas?.id==='canvas'&&document.body?.dataset.phase==='playing')path.push(['M',x,y]);
      return nativeMove.call(this,x,y);
    };
    proto.lineTo=function(x,y){
      if(this.canvas?.id==='canvas'&&document.body?.dataset.phase==='playing')path.push(['L',x,y]);
      return nativeLine.call(this,x,y);
    };
    proto.arc=function(x,y,r,...rest){
      if(this.canvas?.id==='canvas'&&document.body?.dataset.phase==='playing')
        window.__arcs.push({x,y,r,fill:this.fillStyle,alpha:this.globalAlpha});
      return nativeArc.call(this,x,y,r,...rest);
    };
    proto.stroke=function(...args){
      if(this.canvas?.id==='canvas'&&document.body?.dataset.phase==='playing')
        window.__strokes.push({style:this.strokeStyle,alpha:this.globalAlpha,width:this.lineWidth,path:[...path]});
      return nativeStroke.apply(this,args);
    };
    proto.drawImage=function(image,...r){
      if(this.canvas?.id==='canvas'&&document.body?.dataset.phase==='playing'&&r.length===8&&window.__glyphMap){
        const [sx,sy,sw,sh,dx,dy,dw,dh]=r;
        const char=window.__glyphMap.get([sx,sy,sw,sh].join(','));
        if(char){
          const m=this.getTransform();
          window.__glyphs.push({char,x:m.a*(dx+dw/2)+m.c*(dy+dh/2)+m.e,
            y:m.b*(dx+dw/2)+m.d*(dy+dh/2)+m.f,alpha:this.globalAlpha,fill:this.fillStyle});
        }
      }
      return nativeImage.call(this,image,...r);
    };
    window.step=chartMs=>{
      window.__arcs=[];window.__strokes=[];window.__glyphs=[];
      time=origin+(4000+chartMs)/1000;
      const queue=[...pending.values()];pending.clear();queue.forEach(fn=>fn(time*1000));
      return {arcs:window.__arcs,strokes:window.__strokes,glyphs:window.__glyphs};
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
  const enterNormal=async()=>{
    await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25});
    await page.getByRole('button',{name:/^normal\b/i}).click();await phase('playing');
  };
  const tickLines=shot=>shot.strokes.filter(s=>s.path.length===2&&Math.abs(s.path[0][2]-327)<1e-6&&Math.abs(s.path[1][2]-345)<1e-6);
  const rowText=(shot,y,minX,maxX)=>shot.glyphs.filter(g=>Math.abs(g.y-y)<5&&g.x>=minX&&g.x<=maxX)
    .sort((a,b)=>a.x-b.x).map(g=>g.char).join('');
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:20000});
  await page.locator('#project').setInputFiles(beatmapFixture('timing.sb3',chart));
  await phase('songs');
  await page.getByRole('button',{name:'Timing Test',exact:true}).click();await phase('difficulty');
  // Default OFF: with neither display option enabled, a hit draws no timing
  // bar ticks/markers and no Just% HUD text.
  await page.evaluate(()=>window.rebase());
  await enterNormal();
  assert.equal(await page.locator('#play-just-percent').textContent(),'');
  await page.keyboard.down('d');
  let shot=await page.evaluate(()=>window.step(500));
  await page.keyboard.up('d');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms');
  assert.equal(tickLines(shot).length,0,'timing bar is off by default');
  assert.equal(shot.arcs.filter(a=>Math.abs(a.y-336)<1e-6).length,0);
  assert.equal(rowText(shot,326,-1000,1000),'');
  assert.equal(rowText(shot,346,-1000,1000),'');
  await page.locator('#stop').click();await phase('difficulty');

  // Enable both display options from Settings -> 表示 (persisted).
  await settings();
  const justToggle=page.locator('#option-just-percent'), barToggle=page.locator('#option-timing-bar');
  assert.equal(await justToggle.textContent(),'Just% 表示：オフ');
  assert.equal(await justToggle.getAttribute('aria-pressed'),'false');
  assert.equal(await barToggle.textContent(),'タイミングバー：オフ');
  assert.equal(await barToggle.getAttribute('aria-pressed'),'false');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-just-percent-display')),null);
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-timing-bar-display')),null);
  await justToggle.click();
  assert.equal(await justToggle.textContent(),'Just% 表示：オン');
  assert.equal(await justToggle.getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-just-percent-display')),'1');
  await barToggle.click();
  assert.equal(await barToggle.textContent(),'タイミングバー：オン');
  assert.equal(await barToggle.getAttribute('aria-pressed'),'true');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-timing-bar-display')),'1');
  await leaveSettings();

  await page.evaluate(()=>window.rebase());
  await enterNormal();
  await page.evaluate(async()=>{
    const m=await import('/original-glyphs.mjs');
    window.__glyphMap=new Map(Object.entries(m.default).map(([char,rect])=>[rect.slice(0,4).join(','),char]));
  });
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% --');
  assert.equal(await page.locator('#play-timing-error').textContent(),'');

  // Beat 1 (500 ms): JUST 0 ms -> green centre tick and 100%.
  await page.keyboard.down('d');
  shot=await page.evaluate(()=>window.step(500));
  await page.keyboard.up('d');
  assert.equal(await page.locator('#combo').textContent(),'1 COMBO');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 100.00%');
  const bar={left:130,width:220,cx:240,y:336};
  let marker=shot.arcs.filter(a=>Math.abs(a.y-bar.y)<1e-6&&Math.abs(a.r-4.5)<1e-6);
  assert.equal(marker.length,1,JSON.stringify(shot.arcs));
  close(marker[0].x,bar.cx,'JUST centre');
  assert.equal(marker[0].fill,'#4ade80','JUST marker is green');
  let ticks=tickLines(shot);
  assert.equal(ticks.length,1);
  assert.equal(ticks[0].style,'#4ade80','JUST tick is green');
  close(ticks[0].alpha,1,'newest tick is opaque');
  close(ticks[0].path[0][1],bar.cx,'JUST tick at centre');
  // Pixel-glyph timing bar labels and readout.
  assert.equal(rowText(shot,346,-1000,bar.cx),'EARLY');
  assert.equal(rowText(shot,346,bar.cx,1000),'LATE');
  assert.equal(rowText(shot,326,200,280),'0ms');

  // Beat 2 (1000 ms) pressed at 920 ms: EARLY -80 ms -> yellow tick; the old
  // green tick is still visible and has faded for 420 ms.
  await page.keyboard.down('f');
  shot=await page.evaluate(()=>window.step(920));
  await page.keyboard.up('f');
  assert.equal(await page.locator('#play-timing-error').textContent(),'EARLY -80ms');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 69.92%');
  marker=shot.arcs.filter(a=>Math.abs(a.y-bar.y)<1e-6&&Math.abs(a.r-4.5)<1e-6);
  assert.equal(marker.length,1);
  close(marker[0].x,bar.left+bar.width*(0.5-80/(2*133)),'EARLY position');
  assert.equal(marker[0].fill,'#facc15','EARLY marker is yellow');
  ticks=tickLines(shot);
  assert.equal(ticks.length,2,'previous JUST tick remains as an echo');
  const earlyTick=ticks.find(t=>t.style==='#facc15'),oldJust=ticks.find(t=>t.style==='#4ade80');
  close(earlyTick.path[0][1],bar.left+bar.width*(0.5-80/(2*133)),'EARLY tick position');
  close(earlyTick.alpha,1,'newest tick opaque');
  close(oldJust.alpha,1-420/2000,'old JUST tick fades linearly');
  assert.equal(rowText(shot,326,130,240),'-80ms');

  // Beat 3 (1500 ms) pressed at 1580 ms: LATE +80 ms -> yellow tick.
  await page.keyboard.down('j');
  shot=await page.evaluate(()=>window.step(1580));
  await page.keyboard.up('j');
  assert.equal(await page.locator('#play-timing-error').textContent(),'LATE +80ms');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 59.90%');
  marker=shot.arcs.filter(a=>Math.abs(a.y-bar.y)<1e-6&&Math.abs(a.r-4.5)<1e-6);
  assert.equal(marker.length,1);
  close(marker[0].x,bar.left+bar.width*(0.5+80/(2*133)),'LATE position');
  assert.equal(marker[0].fill,'#facc15','LATE marker is yellow');
  ticks=tickLines(shot);
  assert.equal(ticks.length,3);
  assert.equal(ticks.filter(t=>t.style==='#facc15').length,2);
  close(ticks.find(t=>t.style==='#4ade80').alpha,1-1080/2000,'first JUST echo still fading');
  assert.equal(rowText(shot,326,280,380),'+80ms');

  // Beat 4 (2000 ms): JUST; all four ticks are still within the 2 s lifetime.
  await page.keyboard.down('k');
  shot=await page.evaluate(()=>window.step(2000));
  await page.keyboard.up('k');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 69.92%');
  ticks=tickLines(shot);
  assert.equal(ticks.length,4,'all four recent inputs remain as colored lines');
  assert.equal(ticks.filter(t=>t.style==='#4ade80').length,2);
  close(ticks.filter(t=>t.style==='#4ade80').sort((a,b)=>b.alpha-a.alpha)[0].alpha,1,'newest beats4 JUST is opaque');

  // Beat 5 (2500 ms) is not pressed: timeout MISS -> red tick at the right
  // boundary, red marker and MISS label. The first JUST tick has now expired
  // (>2 s), the others remain.
  shot=await page.evaluate(()=>window.step(2700));
  assert.equal(await page.locator('#combo').textContent(),'');
  assert.equal(await page.locator('#play-timing-error').textContent(),'JUST 0ms','a miss is not a timing sample');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 55.94%');
  marker=shot.arcs.filter(a=>Math.abs(a.y-bar.y)<1e-6&&Math.abs(a.r-4.5)<1e-6);
  assert.equal(marker.length,1);
  close(marker[0].x,bar.left+bar.width,'timeout MISS sits at the right boundary');
  assert.equal(marker[0].fill,'#ff5566','MISS marker is red');
  ticks=tickLines(shot);
  assert.equal(ticks.length,4,'beat-1 tick expired; beats 2-5 remain');
  const missTick=ticks.find(t=>t.style==='#ff5566');
  close(missTick.path[0][1],bar.left+bar.width,'MISS red tick at right end');
  close(missTick.alpha,1,'newest MISS tick opaque');
  assert.equal(ticks.filter(t=>t.style==='#4ade80').length,1,'only beat-4 green tick remains');
  close(ticks.find(t=>t.style==='#4ade80').alpha,1-700/2000,'beat-4 green tick faded 700 ms');
  assert.equal(rowText(shot,326,300,380),'MISS','newest red tick is labelled MISS');

  // Beat 6 (3000 ms): Long head press counts as a manual press (green tick).
  await page.keyboard.down('f');
  shot=await page.evaluate(()=>window.step(3000));
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 63.28%');
  ticks=tickLines(shot);
  assert.equal(ticks.filter(t=>t.style==='#4ade80'&&Math.abs(t.alpha-1)<1e-9).length,1,'new link-head press adds one opaque green tick');
  // Beat 7 (3500 ms): holding through the Long target completes it (Just%
  // still counts the 100% completion) but the timing bar must NOT add a tick.
  shot=await page.evaluate(()=>window.step(3500));
  await page.keyboard.up('f');
  assert.equal(await page.locator('#play-just-percent').textContent(),'Just% 68.53%','Long completion still contributes to Just%');
  ticks=tickLines(shot);
  assert.equal(ticks.length,4,'Long completion adds no timing-bar tick');
  assert.ok(ticks.every(t=>t.alpha<.99),'no fresh opaque tick was recorded for the Long completion');
  const greenTicks=ticks.filter(t=>t.style==='#4ade80');
  assert.equal(greenTicks.length,2,'only beat-4 and the beat-6 link-head press remain');
  close(greenTicks.sort((a,b)=>b.alpha-a.alpha)[0].alpha,1-500/2000,'the beat-6 head tick simply faded 500 ms');

  await page.evaluate(()=>window.step(4100));await phase('ended');
  assert.equal(await page.locator('#result-just-row').isVisible(),true);
  assert.equal(await page.locator('#result-just-percent').textContent(),'68.53%');
  const record=(await page.evaluate(()=>window.records()))[0];
  assert.equal(record[3],68.53);
  assert.equal(record[2],1);

  await page.locator('#result-back').click();await phase('difficulty');
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25});
  const row=page.getByRole('button',{name:/^normal\b/i});
  assert.match(await row.getAttribute('data-record'),/Just 68\.53%$/);
  // Turning the options off hides them in records/result without erasing the
  // stored record; turning them back on persists across reload.
  await settings();
  assert.equal(await justToggle.textContent(),'Just% 表示：オン');
  assert.equal(await barToggle.textContent(),'タイミングバー：オン');
  await justToggle.click();
  assert.equal(await justToggle.textContent(),'Just% 表示：オフ');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-just-percent-display')),'0');
  await barToggle.click();
  assert.equal(await barToggle.textContent(),'タイミングバー：オフ');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-timing-bar-display')),'0');
  await leaveSettings();
  await page.waitForFunction(()=>!document.querySelector('#song-picker').inert,null,{polling:25});
  assert.doesNotMatch(await row.getAttribute('data-record'),/Just/);
  assert.deepEqual((await page.evaluate(()=>window.records()))[0].slice(3),[68.53]);
  await settings();await justToggle.click();await barToggle.click();await leaveSettings();
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-just-percent-display')),'1');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-timing-bar-display')),'1');
  await page.reload();
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:20000});
  await page.getByRole('button',{name:'PRESS START'}).click();await phase('packs');
  await page.getByRole('button',{name:'timing.sb3',exact:true}).click();await phase('songs');
  await page.getByRole('button',{name:'Timing Test',exact:true}).click();await phase('difficulty');
  await settings();
  assert.equal(await justToggle.textContent(),'Just% 表示：オン');
  assert.equal(await justToggle.getAttribute('aria-pressed'),'true');
  assert.equal(await barToggle.textContent(),'タイミングバー：オン');
  assert.equal(await barToggle.getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);
});
