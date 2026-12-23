import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

// WS2: the title landing (blue ring + row slide) must play on EVERY title
// entry, not just the first one per page load. The original runs
// senkyoku_init_fromtitle on each title entry; Ne:Laser's guard
// hasLandedFromTitle suppressed it after the first, and the reset hook
// resetTitleLanding was defined but never called. This test mounts the real
// picker stage with the real WASM and a recording Canvas, and drives the
// entry twice to prove the ring replays after the reset.

const wasmBytes=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
const wasm=(await WebAssembly.instantiate(wasmBytes)).instance.exports;

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const rafQueue=[];
globalThis.requestAnimationFrame=fn=>{rafQueue.push(fn);return rafQueue.length;};
globalThis.cancelAnimationFrame=()=>{};
globalThis.window={devicePixelRatio:1,matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})};
globalThis.MutationObserver=class{observe(){}disconnect(){}};
globalThis.ResizeObserver=class{observe(){}disconnect(){}};

function makeStyle(){
  const props=new Map();
  return {getPropertyValue:name=>props.get(name)??'',setProperty(name,value){props.set(name,value);}};
}
function makeElement(extra={}){
  return {style:makeStyle(),dataset:{},hidden:false,classList:{add(){},remove(){},toggle(){}},
    addEventListener(){},removeEventListener(){},...extra};
}

const body={dataset:{phase:'title',screenMode:'scratch',uiStyle:'nelaser'}};
globalThis.document={body,activeElement:null,fonts:{load:async()=>{}}};

test('title landing ring plays on the first entry, is suppressed on a repeat, and replays after resetTitleLanding',async()=>{
  const strokes=[],translates=[];
  let sets={};
  const ctx=new Proxy({},{ 
    get(target,prop){
      if(prop==='measureText')return ()=>({width:10});
      if(prop==='getTransform')return ()=>({a:1,b:0,c:0,d:1,e:0,f:0,inverse:()=>({a:1,b:0,c:0,d:1,e:0,f:0})});
      if(prop==='canvas')return canvas;
      if(typeof prop==='symbol')return undefined;
      return (...args)=>{
        if(prop==='stroke')strokes.push({style:sets.strokeStyle,width:sets.lineWidth});
        if(prop==='translate')translates.push(args);
      };
    },
    set(target,prop,value){sets[prop]=value;return true;},
  });
  const canvas={width:0,height:0,getContext:()=>ctx};
  const row=makeElement({parentElement:null,isConnected:true,matches:()=>false,
    querySelector:sel=>sel==='.pick-name'?{textContent:'Test Song'}:null});
  const list=makeElement({children:[row],scrollTop:0,scrollHeight:360,clientHeight:360,
    querySelector:()=>null});
  row.parentElement=list;
  const rail=makeElement({setPointerCapture(){}});
  const root=makeElement({clientWidth:480,clientHeight:360,dataset:{all:'false'},children:[],
    querySelector:sel=>{
      if(sel==='#pick-list')return list;
      if(sel==='.pick-scroll-rail')return rail;
      if(sel==='#offset-readout')return {textContent:'0'};
      return null;
    },
    querySelectorAll:()=>[],
    getBoundingClientRect:()=>({top:0,left:0})});
  const {mountPickerStage}=await import('../web/picker-stage.mjs');
  const enter=mountPickerStage(root,canvas,()=>wasm,{});
  await new Promise(resolve=>setImmediate(resolve));
  await new Promise(resolve=>setImmediate(resolve));

  const runFrames=()=>{
    const queued=rafQueue.splice(0);
    for(const fn of queued)fn();
  };
  // The ring is the only blue stroke wider than 200: the left operation
  // panel also paints blue pen strokes (15 and 125 wide) on every frame.
  const ringAt=()=>strokes.filter(s=>s.style==='#aaccff'&&s.width>200);
  const rowSlide=()=>translates.filter(([x,y])=>y===0).map(([x])=>x);

  body.dataset.phase='songs';
  strokes.length=0;translates.length=0;
  enter('songs','title');
  assert.equal(root.inert,true,'the picker locks while the landing plays');
  assert.equal(ringAt().length,1,'one blue ring stroke on the first entry');
  assert.ok(ringAt()[0].width>=280&&ringAt()[0].width<=300,`ring pen starts near 300, got ${ringAt()[0].width}`);
  // The authored 360-unit slide is normalised to the actual list width
  // (rows run to the stage edge now: 369/349), so it starts near 381.
  assert.ok(rowSlide().some(x=>x>300&&x<=390),`rows start near 381, got ${rowSlide()}`);

  await sleep(200);strokes.length=0;translates.length=0;runFrames();
  assert.equal(ringAt().length,1,'the ring still draws mid-landing');
  assert.ok(ringAt()[0].width>=190&&ringAt()[0].width<=240,`ring pen thins to ~220 at 200ms, got ${ringAt()[0].width}`);

  await sleep(300);strokes.length=0;translates.length=0;runFrames();
  assert.equal(ringAt().length,0,'the ring is gone from 400ms, rows keep sliding');
  assert.ok(rowSlide().some(x=>x>=0&&x<=40),`rows nearly settled at ~500ms, got ${rowSlide()}`);

  await sleep(150);runFrames();
  assert.equal(root.inert,false,'the picker unlocks once the 600ms landing ends');

  // A repeat entry without the reset must not replay the ring.
  strokes.length=0;translates.length=0;
  enter('songs','title');
  assert.equal(ringAt().length,0,'no ring on a repeat entry before the reset');
  assert.equal(root.inert,false,'a repeat entry does not lock the picker');
  assert.ok(rowSlide().some(x=>x>300&&x<=390),'the row slide itself still runs');

  // The reset re-arms the landing, as each return to the title does.
  enter.resetTitleLanding();
  strokes.length=0;translates.length=0;
  enter('songs','title');
  assert.equal(root.inert,true,'the picker locks again after the reset');
  assert.equal(ringAt().length,1,'the blue ring replays after the reset');
  assert.ok(ringAt()[0].width>=280&&ringAt()[0].width<=300,`ring pen starts near 300 again, got ${ringAt()[0].width}`);
});
