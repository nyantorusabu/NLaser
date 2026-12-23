import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';
import {tapCanvasResultBack} from './canvas-button-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const bundle=process.env.RELASER_SLIDE_BUNDLE;
const chart=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{map:['譜面データ/charts',[
 '#NyankoTouch slide test/120/0','*Normal/1',
 '1/4/0/1/null','2/3/0/1/null','3/2/0/1/null',
]]}}]}));
assert.deepEqual(chart.charts[0].edges,[],'The example uses three short notes, not link joints');

// Original NYADDON: per-lane costumes switch in eo; PR/hH/jg enqueue
// PLAYER.keys.config[p] when the finger newly contacts that lane and l; stores
// the count. A finger leaving for a different lane does not need to lift.
for(const engine of ['Chromium (trusted touch)','WPE WebKit (synthetic pointer)'])test(engine+' judges a 4 → 3 → 2 slide exactly like three taps',
 {skip:!deps||(engine.startsWith('WPE')&&!webkitPath),timeout:85_000},async t=>{
  const trusted=engine.startsWith('Chromium');
  const {default:packed}=await import(bundle?pathToFileURL(bundle):'../dist/server/index.js');
  const server=createServer(async (req,res)=>{
   try{
    const url=new URL(req.url,'http://127.0.0.1');
    const fixture=fixtureOriginal(chart,url);
    if(fixture){res.setHeader('content-type',fixture[1]);res.end(fixture[0]);return;}
    const response=await packed.fetch(new Request(url));
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
   }catch(error){res.writeHead(500);res.end(String(error));}
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=trusted?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
   :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:480,height:660},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.route('https://assets.scratch.mit.edu/**',route=>route.fulfill({
   headers:{'access-control-allow-origin':'*'},contentType:'audio/wav',body:wav,
  }).catch(()=>{}));
  await page.addInitScript(trusted=>{
   localStorage.setItem('rustlaser-screen-mode','scratch');
   let time=0,id=0;
   const frames=new Map();
   // Lock just AudioContext time and RAF. Hit results come from the packed game's
   // real JS/WASM scoring engine, and Chromium gameplay events stay trusted.
   Object.defineProperty(window,'AudioContext',{value:class{
    get currentTime(){return time}
    async resume(){}
    async decodeAudioData(){return {duration:20};}
    createGain(){return {gain:{value:1,connect(){},disconnect(){}},connect(){},disconnect(){}};}
    createBufferSource(){return {connect(){},disconnect(){},addEventListener(){},removeEventListener(){},start(){},stop(){}};}
   }});
   window.requestAnimationFrame=cb=>{frames.set(++id,cb);return id;};
   window.cancelAnimationFrame=id=>frames.delete(id);
   window.stepNotes=seconds=>{time=seconds;const pending=[...frames.values()];frames.clear();pending.forEach(cb=>cb(time*1000));};
   window.resetSlideTrace=()=>{
    time=0;window.gameJudges=[];window.slideEvents=[];
   };
   resetSlideTrace();
   const capture=Element.prototype.setPointerCapture;
   if(!trusted)Element.prototype.setPointerCapture=function(id){
    // WebKit's driver exposes native tap but not swipe. Only the synthetic QA
    // pointer bypasses the native capture API, which insists on an active OS id.
    if(id!==987)capture.call(this,id);
   };
   for(const type of ['pointerdown','pointermove','pointerup','pointercancel']){
    document.addEventListener(type,e=>{
     if(document.body?.dataset.phase==='playing')slideEvents.push({type,id:e.pointerId,kind:e.pointerType,trusted:e.isTrusted});
    },true);
   }
   const instantiate=WebAssembly.instantiate;
   WebAssembly.instantiate=async(...args)=>{
    const {instance,module}=await instantiate(...args), w=instance.exports;
    return {module,instance:{exports:{...w,judge_frame(ms,held,pressed){
     w.judge_frame(ms,held,pressed);
     gameJudges.push({ms:Math.round(ms),held,pressed,
      hits:Array.from({length:w.judgment_count()},(_,i)=>[w.judgment_note(i),w.judgment_kind(i)]),
      stats:[0,1,2,3].map(i=>w.stat(i)),score:w.score_points(0)});
    }}}};
   };
  },trusted);
  const wait=phase=>page.waitForFunction(phase=>document.body.dataset.phase===phase,phase,{timeout:15000,polling:25});
  const activate=name=>page.getByRole('button',{name,exact:typeof name==='string'}).tap();
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:20000,polling:25});
  await activate('PRESS START');await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');
  await activate('Re:LASER');await wait('songs');
  await activate('NyankoTouch slide test');await wait('difficulty');
  const cdp=trusted?await page.context().newCDPSession(page):null;
  const canvas=page.locator('#canvas');
  const advance=seconds=>page.evaluate(seconds=>stepNotes(seconds),seconds);
  async function run(kind){
   await page.evaluate(()=>resetSlideTrace());
   await activate(/^Normal\b/i);await wait('playing');
   const box=await canvas.boundingBox();
   assert.ok(Math.abs(box.width/box.height-4/3)<.01);
   const point=x=>({x:Math.round(box.x+box.width*x),y:Math.round(box.y+box.height*.58),id:0});
   async function emit(type,x){
    const before=await page.evaluate(()=>slideEvents.length);
    const {x:clientX,y:clientY}=point(x??.5);
    if(trusted){
     await cdp.send('Input.dispatchTouchEvent',{type:({pointerdown:'touchStart',pointermove:'touchMove',pointerup:'touchEnd'})[type],
      touchPoints:type==='pointerup'?[]:[point(x)]});
    }else{
     await canvas.evaluate((node,e)=>node.dispatchEvent(new PointerEvent(e.type,e.init)),{type,init:{
      clientX,clientY,button:0,buttons:type==='pointerup'?0:1,pointerId:987,pointerType:'touch',isPrimary:true,bubbles:true,cancelable:true,
     }});
    }
    // A CDP acknowledgement can precede the trusted pointer event itself.
    // Establish the document-side dispatch before stepping the frozen clock.
    await page.waitForFunction(({type,before})=>slideEvents.slice(before).some(e=>e.kind==='touch'&&e.type===type),
     {type,before},{timeout:6000,polling:10});
   }
   for(const [index,x] of [.84,.59,.41].entries()){
    const at=2.5+index*.5;
    await advance(at-.04);
    await emit(kind==='slide'&&index>0?'pointermove':'pointerdown',x);
    await advance(at);
    if(kind==='taps')await emit('pointerup',x);
    await advance(at+.10);
   }
   if(kind==='slide')await emit('pointerup',.41);
   await advance(6.1);await wait('ended');
   const trace=await page.evaluate(()=>({frames:gameJudges,events:slideEvents.filter(e=>e.kind==='touch')}));
   const actionEvents=trace.events.map(e=>e.type);
   if(kind==='slide'){
    assert.deepEqual(actionEvents,['pointerdown','pointermove','pointermove','pointerup']);
    assert.equal(new Set(trace.events.map(e=>e.id)).size,1);
   }else assert.deepEqual(actionEvents,['pointerdown','pointerup','pointerdown','pointerup','pointerdown','pointerup']);
   assert.ok(trace.events.every(e=>e.trusted===trusted));
   const hits=trace.frames.filter(r=>r.pressed);
   assert.deepEqual(hits.map(r=>[r.ms,r.held,r.pressed,r.hits,r.stats,r.score]),[
    [500,8,8,[[0,1]],[1,0,0,1],333333],
    [1000,4,4,[[1,1]],[2,0,0,2],666667],
    [1500,2,2,[[2,1]],[3,0,0,3],1000000],
   ]);
   const result=await page.locator('#results').evaluate(node=>['rank','score','just','far','miss'].map(key=>node.querySelector('#result-'+key).textContent));
   assert.deepEqual(result,['AJ','1000000','3','0','0']);
   return {hits,result};
  }
  const slide=await run('slide');
  await tapCanvasResultBack(page);await wait('difficulty');
  assert.deepEqual(await run('taps'),slide);
 });
