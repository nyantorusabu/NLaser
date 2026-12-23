import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {normalizeTouchLayout,sampleTouchRearm,touchContactMask,touchLane,touchLayoutBoundaries} from '../web/playfield.mjs';

test('the fixed screen-wide touch zones include the stage outer margins',()=>{
 const span=touchLayoutBoundaries('fixed',390,360);
 assert.deepEqual(span,[151.84212/480,.5,328.15788/480]);
 assert.deepEqual([0,136,210,389].map(x=>touchLane(x,0,390,span)),[0,1,2,3]);
 assert.deepEqual([-1,391].map(x=>touchLane(x,0,390,span)),[null,null]);

});

test('NYADDON lane rearm samples a one-step release on a touch-count increase',()=>{
 let prior=[0,0,0,0], interrupted=0;
 const step=fingers=>{
  const {counts,release,repress}=sampleTouchRearm(fingers,prior,interrupted);
  prior=counts;interrupted=release;
  return [release,repress];
 };
 assert.deepEqual(step([1,2]),[0,0],'new lanes need no rearm');
 assert.deepEqual(step([1,2,1]),[1,0]);
 assert.deepEqual(step([1,2,1]),[0,1]);
 assert.deepEqual(step([1,2]),[0,0],'removing a second finger keeps hold');
 assert.deepEqual(step([2]),[0,0]);
 assert.deepEqual(step([2,6]),[2,0],'a boundary contact also adds a finger to the already-held lane');
 assert.deepEqual(step([]),[0,0],'no stale press after a cancel');
});

test('default tap zones stay on the original Type 1 lines even when the camera moves off stage',()=>{
 const moved={point:([x])=>[310+x,0]},offStage={point:()=>null};
 const base=[151.84212/480,.5,328.15788/480];
 const same=(actual,expected)=>actual.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-12));
 assert.equal(normalizeTouchLayout(null),'fixed');
 assert.equal(normalizeTouchLayout('unknown'),'fixed');
 assert.equal(normalizeTouchLayout('equal'),'equal');
 assert.equal(normalizeTouchLayout('dynamic'),'note');
 same(touchLayoutBoundaries('fixed',480,360,'scratch',moved),base);
 same(touchLayoutBoundaries('fixed',480,360,'scratch',offStage),base);
 same(touchLayoutBoundaries('fixed',960,360,'native',moved),[391.84212/960,.5,568.15788/960]);
 same(touchLayoutBoundaries('fixed',960,360,'native',offStage),[391.84212/960,.5,568.15788/960]);
 assert.deepEqual(touchLayoutBoundaries('equal',480,360,'scratch',moved),[.25,.5,.75]);
 assert.deepEqual(touchLayoutBoundaries('note',480,360,'scratch',moved),[]);
 const fixed=x=>touchContactMask(x,{left:0,width:480,height:360},base,'fixed','scratch');
 assert.deepEqual([149,151,152.5,153,154,238,239,240,242,243,327,328,330,331].map(fixed),
  [1,3,3,3,2,2,6,6,6,4,4,12,12,8]);
 const full=touchLayoutBoundaries('fixed',960,360,'native',offStage);
 assert.equal(touchContactMask(392,{left:0,width:960,height:360},full,'fixed','native'),3);
 const equal=x=>touchContactMask(x,{left:0,width:480,height:360},[.25,.5,.75],'equal','native');
 assert.deepEqual([118,119,122,123,238,239,242,243,358,359,362,363].map(equal),[1,3,3,2,2,6,6,4,4,12,12,8]);
 assert.equal(touchContactMask(-1,{left:0,width:480,height:360},base,'fixed','scratch'),0);
});

test('mobile opens on the title, enters the original catalogue and plays four lanes across the screen',
 {skip:!process.env.RELASER_BROWSER_DEPS,timeout:85_000},async t=>{
  const baseline=process.env.RELASER_MOBILE_TEST_BUNDLE;
  const {default:packed}=await import(baseline?pathToFileURL(baseline):'../dist/server/index.js');
  const chart=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
   '#KILL THE NIGHT/120/0','*Hard/15','1/1/0/1/5','1/2/0/1/null','1/3/0/1/null','1/4/0/1/null',
   '2/1/0/1/null','3/1/0/1/null','8/4/0/1/null',
  ]]}}]}));
  let downloads=0;
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1');
   const original=fixtureOriginal(chart,url);
    if(original){ if(url.pathname.startsWith('/api/original-chart/'))downloads++; res.setHeader('content-type',original[1]);res.end(original[0]);return; }
   const response=await packed.fetch(new Request(url));
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const deps=process.env.RELASER_BROWSER_DEPS;
  const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  t.after(()=>browser.close());
  const page=await browser.newPage({reducedMotion:"reduce",viewport:{width:390,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.route('https://assets.scratch.mit.edu/**',route=>route.fulfill({
    headers:{'access-control-allow-origin':'*'},contentType:'audio/wav',body:wav,
  }).catch(()=>{}));
  await page.addInitScript(()=>{
    let time=0,n=0;
    const frames=new Map();
    Object.defineProperty(window,'AudioContext',{value:class{
      get currentTime(){return time}
      async resume(){}
      async decodeAudioData(){return {duration:20};}
      createGain(){return {gain:{value:1,connect(){},disconnect(){}},connect(){},disconnect(){}};}
      createBufferSource(){return {connect(){},disconnect(){},addEventListener(){},removeEventListener(){},start(){},stop(){}};}
    }});
    window.requestAnimationFrame=callback=>{frames.set(++n,callback);return n;};
    window.cancelAnimationFrame=id=>frames.delete(id);
    const instantiate=WebAssembly.instantiate;
    window.touchFrames=[];
    WebAssembly.instantiate=async(...args)=>{
      const {instance,module}=await instantiate(...args), source=instance.exports;
      return {instance:{exports:{...source,judge_frame(ms,held,pressed){
        window.touchFrames.push([ms,held,pressed]);
        return source.judge_frame(ms,held,pressed);
      }}},module};
    };
    window.advance=seconds=>{
      time=seconds;const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn(seconds*1000));
    };
  });
  const wait=phase=>page.waitForFunction(phase=>document.body.dataset.phase===phase,phase,{timeout:5000,polling:25});
  const ready=()=>page.waitForFunction(()=>document.querySelector('#boot-loader')?.hidden
    &&document.body.dataset.titleReady==='true',null,{timeout:15000,polling:25});
  await page.goto('http://127.0.0.1:'+server.address().port);
  await ready();await wait('title');
  assert.equal(await page.locator('#settings').isVisible(),false);
  assert.equal(await page.locator('#canvas').isVisible(),false);
  assert.equal(await page.locator('body').innerText().then(x=>x.includes('Prism Circuit')),false);
  assert.equal(await page.locator('#title-settings').count(),0);
  await page.touchscreen.tap(45,100);
  await wait('songs');
  await page.getByRole('button',{name:'設定',exact:true}).tap();
  await wait('settings');
  assert.equal(await page.getByRole('region',{name:'設定',exact:true}).isVisible(),true);
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.locator('#settings-title').evaluate(el=>el===document.activeElement),true);
  await page.getByRole('button',{name:'表示',exact:true}).tap();
  assert.equal(await page.getByRole('button',{name:/Just% 表示/}).isVisible(),true);
  await page.getByRole('button',{name:'音源',exact:true}).tap();
  assert.equal(await page.locator('label[for="music"]').isVisible(),false);
  assert.match(await page.locator('#music-context').innerText(),/曲を選んでから/);
  await page.keyboard.press('Escape');
  await wait('songs');
  assert.equal(await page.locator('#picker-settings').evaluate(el=>el===document.activeElement),true);
  assert.equal(downloads,0);
  const local={targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
    '#Local song/120/0','*Normal/4','1/1/0/1/null',
  ]]}}]};
  await page.locator('#project').setInputFiles(beatmapFixture('Local fixture.sb3',local));
  await page.getByRole('button',{name:/^Local song Normal 4 Local fixture\.sb3$/}).waitFor();
  assert.equal(await page.getByRole('button',{name:/^kill the night$/i}).count(),1,'the ALL list keeps the original catalogue beside the import');
  // Narrowing to the original Pack by filter hides the import again.
  await page.locator('#picker-filter').tap();
  const dialog=page.getByRole('dialog',{name:'Pack別に絞り込む'});
  await dialog.getByRole('checkbox',{name:'Re:LASER',exact:true}).check();
  await dialog.getByRole('button',{name:'適用',exact:true}).tap();
  await page.waitForFunction(()=>!document.querySelector('#picker-filter-dialog').open);
  assert.equal(await page.getByRole('button',{name:/^Local song /}).count(),0);
  await page.getByRole('button',{name:/^kill the night$/i}).tap();
  await wait('difficulty');
  assert.equal(downloads,0,'selecting a song must not load its score');
  const mode=async value=>{
    await page.getByRole('button',{name:'設定',exact:true}).tap();
    await page.locator('label').filter({has:page.locator(`input[name="screen-mode"][value="${value}"]`)}).tap();
    assert.equal(await page.locator('body').getAttribute('data-screen-mode'),value);
    await page.getByRole('button',{name:'閉じる',exact:true}).tap();
  };
  await page.getByRole('button',{name:'設定',exact:true}).tap();
  await wait('settings');
  assert.equal(await page.getByRole('button',{name:/^hard/i}).isVisible(),false);
  await page.locator('#option-offset').fill('25');
  assert.equal(await page.locator('#option-offset-readout').innerText(),'+25 ms');
  await page.locator('#option-offset').fill('0');
  await page.locator('#option-speed').fill('5.5');
  assert.equal(await page.locator('#option-speed-readout').innerText(),'×5.5');
  await page.getByRole('button',{name:'閉じる',exact:true}).tap();
  await wait('difficulty');
  assert.equal(await page.locator('#picker-settings').evaluate(el=>el===document.activeElement),true);
  assert.equal(await page.locator('#offset-readout').innerText(),'0');
  await page.getByRole('button',{name:/10ミリ秒上げる/}).tap();
  assert.equal(await page.locator('#offset-readout').innerText(),'+10');
  await page.getByRole('button',{name:/10ミリ秒下げる/}).tap();
  await page.getByRole('button',{name:/^hard/i}).tap();
  await wait('playing');
  const canvas=page.locator('#canvas');
  const box=await canvas.boundingBox();
  assert.ok(box.height>box.width,'this viewport must not be letterboxed to 4:3');
  assert.equal(await page.locator('.keys').count(),0,'the dead touch-key buttons are gone; lanes are Canvas hit areas');
  // Initial play waits four seconds; the test fixture starts its clock at
  // zero and uses chart-relative times below. Four beats apply to Resume only.
  const stepSong=ms=>page.evaluate(ms=>advance(4+ms/1000),ms);
  await page.evaluate(()=>advance(3.99));
  assert.equal(await page.evaluate(()=>touchFrames.some(([ms])=>ms>=0)),false);
  await stepSong(400);
  const cdp=await page.context().newCDPSession(page);
  const touchPoints=[.07,.40,.60,.94].map((x,id)=>({id,x:box.x+x*box.width,y:box.y+(id%2?.83:.29)*box.height}));
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints});
  await stepSong(500);
  assert.equal(await page.locator('#combo').textContent(),'4 COMBO');
  await stepSong(1000);
  assert.equal(await page.locator('#combo').textContent(),'5 COMBO');
  const extra={...touchPoints[0],x:touchPoints[0].x+3,id:7};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[...touchPoints,extra]});
  await stepSong(1467);
  assert.deepEqual((await page.evaluate(()=>touchFrames.at(-1))).slice(1),[14,0]);
  await stepSong(1500);
  assert.deepEqual((await page.evaluate(()=>touchFrames.at(-1))).slice(1),[15,1]);
  assert.equal(await page.locator('#combo').textContent(),'6 COMBO');
  // Give the isolated live canvas an in-viewport letterbox. CDP can cancel a
  // contact outside the browser itself rather than dispatch a captured move.
  await canvas.evaluate(el=>{el.style.height='calc(100dvh - 60px)';el.style.marginTop='30px';});
  const inset=await canvas.boundingBox();
  assert.ok(inset.y>10);
  const outside=[{...touchPoints[0],y:inset.y-10},...touchPoints.slice(1),{...extra,y:inset.y-12}];
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:outside});
  await page.waitForTimeout(80);
  await stepSong(1533);
  assert.deepEqual((await page.evaluate(()=>touchFrames.at(-1))).slice(1),[14,0]);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[...touchPoints,extra]});
  await page.waitForTimeout(80);
  await stepSong(1566);
  assert.deepEqual((await page.evaluate(()=>touchFrames.at(-1))).slice(1),[15,1]);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await stepSong(1600);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
   {...touchPoints[0],id:9,x:box.x+box.width/2},
  ]});
  await stepSong(1633);
  assert.deepEqual((await page.evaluate(()=>touchFrames.at(-1))).slice(1),[6,6]);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await canvas.evaluate(el=>{el.style.height='';el.style.marginTop='';});
  await clickCanvasBack(page);
  await wait('difficulty');
  assert.equal(downloads,0,'the prepared catalogue is reused; no per-chart endpoint is needed for play');
  const measure=()=>canvas.evaluate(el=>({css:el.clientWidth/el.clientHeight,internal:el.width/el.height,width:el.width,height:el.height}));
  await mode('scratch');
  await page.getByRole('button',{name:/^hard/i}).tap();
  await wait('playing');
  await page.waitForFunction(()=>Math.abs(document.querySelector('#canvas').width/document.querySelector('#canvas').height-4/3)<.01,{},{timeout:3000,polling:20});
  const scratch=await measure();
  assert.ok(Math.abs(scratch.css-4/3)<.01);
  await clickCanvasBack(page);
  await wait('difficulty');
  await mode('native');
  await page.getByRole('button',{name:/^hard/i}).tap();
  await wait('playing');
  const full=await measure();
  assert.ok(full.css<1&&Math.abs(full.css-full.internal)<.01);
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-screen-mode')),'native');
  await page.reload();
  await ready();await wait('title');
  assert.equal(await page.locator('body').getAttribute('data-screen-mode'),'native');
  assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-scroll-speed')),'5.5');
  await page.getByRole('button',{name:'PRESS START'}).tap();
  await wait('songs');
  await page.getByRole('button',{name:/^Local song Normal 4 Local fixture\.sb3$/}).waitFor();
});
