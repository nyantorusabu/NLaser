import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickerLayout,drawPicker,PICK_COLORS,pickerEntrance,pickerInfoScene,pickerInfoHit} from '../web/picker-stage.mjs';

// A Canvas stand-in that records calls and answers measureText with a fixed
// per-character width, so the flat skin's truncation can be observed.
function stageCtx(ops){
 const target={};
 return new Proxy(target,{get(t,key){
  if(key==='measureText')return text=>({width:String(text).length*8});
  if(key==='drawImage')return undefined;
  return t[key]??((...a)=>ops.push([key,...a]));
 },set(t,key,value){ops.push(['set',key,value]);t[key]=value;return true;}});
}

test('difficulty header rides the entrance motion from above the stage',()=>{
 const layout=pickerLayout(480,360,'scratch','difficulty');
 for(const [motion,barY] of [
  [pickerEntrance('difficulty','songs',0),-171],
  [pickerEntrance('difficulty','songs',300),-9],
  [null,45],
 ]){
  const ops=[],fills=[];
  const ctx=stageCtx(ops);
  const proxy=new Proxy(ctx,{get(t,key){
   if(key==='fillRect')return (...a)=>{fills.push([t.fillStyle,...a]);return ops.push(['fillRect',...a]);};
   return t[key];
  }});
  drawPicker(proxy,layout,{offset:'0',scroll:0,focus:'',selected:-1,hovered:-1,
   headerTitle:'ライアーダンサー',motion,rows:[{name:'EASY',level:'3'}]});
  assert.ok(fills.some(([color,...box])=>color===PICK_COLORS.blue&&box[0]===0&&box[1]===barY&&box[2]===480&&box[3]===100),
   `header bar at y=${barY}`);
 }
 // The settled header shows the song title at stage x 160, size 15,
 // left-aligned, white — the original topBar text (Scratch x −80, size 150).
 const ops=[];
 drawPicker(stageCtx(ops),layout,{offset:'0',scroll:0,focus:'',selected:-1,hovered:-1,
  headerTitle:'ライアーダンサー',motion:null,rows:[{name:'EASY',level:'3'}]});
 assert.ok(ops.some(x=>x[0]==='fillText'&&x[1]==='ライアーダンサー'&&x[2]===160&&x[3]===95&&x[4]===292));
});

test('difficulty header is the back control on both skins',()=>{
 for(const uiStyle of ['nelaser','nodenote']){
  const layout=pickerLayout(540,1170,'native','difficulty',false,uiStyle);
  assert.deepEqual(layout.header,[0,45,layout.width,100]);
  assert.deepEqual(layout.controls['picker-back'],[0,45,layout.width,100]);
  const ops=[];
  drawPicker(stageCtx(ops),layout,{offset:'0',scroll:0,focus:'picker-back',selected:-1,hovered:-1,
   headerTitle:'Long Song',motion:null,rows:[],uiStyle});
  // Focus ring on the whole bar.
  assert.ok(ops.some(x=>x[0]==='strokeRect'&&x[1]===2&&x[2]===47&&x[3]===layout.width-4&&x[4]===96));
 }
});

test('i-mark truncates the name beneath it and paints last, both skins',()=>{
 const long='あ'.repeat(40);
 for(const uiStyle of ['nelaser','nodenote']){
  const layout=pickerLayout(480,360,'scratch','songs',true,uiStyle);
  const draw=info=>{
   const ops=[];
   drawPicker(stageCtx(ops),layout,{offset:'0',scroll:0,focus:'',selected:-1,hovered:-1,
    uiStyle,rows:[{name:long,level:'3',packageTitle:'Re:LASER',info}]});
   return ops;
  };
  const withInfo=draw(true),withoutInfo=draw(false);
  const nameOp=ops=>ops.find(x=>x[0]==='fillText'&&typeof x[1]==='string'&&x[1].startsWith('あ'));
  const markOp=ops=>ops.find(x=>x[0]==='fillText'&&x[1]==='i');
  assert.ok(nameOp(withInfo),'name draws with the mark');
  assert.ok(markOp(withInfo),'mark draws');
  // The name stops at the mark's left edge (stage right−44) instead of
  // running under it. The classic skin passes the full name with a
  // maxWidth; the flat skin truncates the text itself.
  if(uiStyle==='nodenote')
   assert.ok(nameOp(withInfo)[1].length<nameOp(withoutInfo)[1].length,
    `${uiStyle}: ${nameOp(withInfo)[1].length} < ${nameOp(withoutInfo)[1].length}`);
  else
   assert.ok(nameOp(withInfo)[4]<nameOp(withoutInfo)[4],
    `${uiStyle}: max ${nameOp(withInfo)[4]} < ${nameOp(withoutInfo)[4]}`);
  // The mark paints after the name (and after the selection outline),
  // so no later row paint can cover it.
  assert.ok(withInfo.indexOf(markOp(withInfo))>withInfo.indexOf(nameOp(withInfo)));
  assert.equal(markOp(withInfo)[2],428,'mark centre is the fixed row-right position');
 }
});

test('info scene fits the panel, scrolls a five-field form on short stages',()=>{
 const short=pickerLayout(480,360,'scratch','difficulty');
 const model={title:'曲と難易度の情報',duplicateLabel:'難易度を複製',message:'',
  fields:[{id:'picker-info-title-input',label:'曲名'},{id:'picker-info-bpm-input',label:'BPM'},
   {id:'picker-info-offset-input',label:'初期 offset (ms)'},{id:'picker-info-difficulty-input',label:'難易度名'},
   {id:'picker-info-level-input',label:'レベル'}]};
 const scene=pickerInfoScene(short,model,0);
 assert.deepEqual(scene.panel,[35,10,410,336]);
 assert.deepEqual(scene.header,[35,10,410,40]);
 assert.deepEqual(scene.close,[405,15,32,30]);
 assert.deepEqual(scene.viewport,[49,50,382,246]);
 assert.ok(scene.contentHeight>scene.bodyH,'five fields scroll on a 360-tall stage');
 assert.deepEqual(scene.fields[0].inputRect,[0,20,382,36]);
 assert.deepEqual(scene.fields[0].drawInput,[49,70,382,36]);
 assert.deepEqual(scene.fields[4].inputRect,[0,260,382,36]);
 const save=scene.footer.find(b=>b.id==='save'),cancel=scene.footer.find(b=>b.id==='cancel'),
  duplicate=scene.footer.find(b=>b.id==='duplicate');
 assert.deepEqual(save.rect,[373,305,58,32]);
 assert.deepEqual(cancel.rect,[307,305,58,32]);
 assert.deepEqual(duplicate.rect,[49,305,88,32]);
 // A tall stage fits the whole form without scrolling.
 const tall=pickerLayout(540,1170,'native','difficulty');
 const tallScene=pickerInfoScene(tall,model,0);
 assert.equal(tallScene.bodyH,tallScene.contentHeight);
});

test('info hit-testing maps points to fields, actions, panel and scrim',()=>{
 const layout=pickerLayout(480,360,'scratch','difficulty');
 const model={title:'曲の情報',duplicateLabel:'曲を複製',message:'',
  fields:[{id:'picker-info-title-input',label:'曲名'},{id:'picker-info-bpm-input',label:'BPM'},
   {id:'picker-info-offset-input',label:'初期 offset (ms)'}]};
 const scene=pickerInfoScene(layout,model,0);
 // Three fields fit without scrolling, so the panel is shorter than the
 // five-field scene above: footer at y 283, close at y 31.
 assert.deepEqual(pickerInfoHit(scene,402,299),{type:'action',id:'save'});
 assert.deepEqual(pickerInfoHit(scene,336,299),{type:'action',id:'cancel'});
 assert.deepEqual(pickerInfoHit(scene,421,46),{type:'action',id:'close'});
 assert.deepEqual(pickerInfoHit(scene,59,104),{type:'field',id:'picker-info-title-input'});
 assert.deepEqual(pickerInfoHit(scene,200,36),{type:'panel'});
 assert.equal(pickerInfoHit(scene,0,0),null);
 assert.equal(pickerInfoHit(scene,479,359),null);
 // A scrolled form hit-tests the visible field, not the scrolled-away one.
 const scrolled=pickerInfoScene(layout,model,60);
 assert.deepEqual(pickerInfoHit(scrolled,59,104),{type:'field',id:'picker-info-bpm-input'});
});

// The info panel's first-open Tab seed: on open the redraw runs after the
// microtask that focused the first input, so resetting focus to null here
// would lose it and the first Tab would jump to Close instead of the next
// field. The seed keeps the focus on the first field.
test('info panel seeds focus to the first field on first open',async()=>{
 const rafQueue=[];
 globalThis.requestAnimationFrame=fn=>{rafQueue.push(fn);return rafQueue.length;};
 globalThis.cancelAnimationFrame=()=>{};
 globalThis.window={devicePixelRatio:1,matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})};
 globalThis.MutationObserver=class{observe(){}disconnect(){}};
 globalThis.ResizeObserver=class{observe(){}disconnect(){}};
 const makeStyle=()=>{const props=new Map();return {getPropertyValue:n=>props.get(n)??'',setProperty(n,v){props.set(n,v);}};};
 const makeElement=(extra={})=>({style:makeStyle(),dataset:{},hidden:false,classList:{add(){},remove(){},toggle(){}},addEventListener(){},removeEventListener(){},...extra});
 globalThis.document={body:{dataset:{phase:'songs',screenMode:'scratch',uiStyle:'nelaser'}},activeElement:null,fonts:{load:async()=>{}}};
 const ctx=new Proxy({},{get(t,p){
  if(p==='measureText')return ()=>({width:10});
  if(p==='getTransform')return ()=>({a:1,b:0,c:0,d:1,e:0,f:0,inverse:()=>({a:1,b:0,c:0,d:1,e:0,f:0})});
  if(p==='canvas')return canvas;
  if(typeof p==='symbol')return undefined;
  return (...a)=>{};
 },set(t,p,v){t[p]=v;return true;}});
 const canvas={width:480,height:360,getContext:()=>ctx};
 const list=makeElement({children:[],scrollTop:0,scrollHeight:360,clientHeight:360,querySelector:()=>null,querySelectorAll:()=>[]});
 const rail=makeElement({setPointerCapture(){}});
 const scroller=makeElement({scrollTop:0});
 const fields=makeElement({querySelector:id=>makeElement({focus(){}}),style:makeStyle()});
 const infoLayer=makeElement({querySelector:sel=>sel==='#picker-info-scroll'?scroller:sel==='#picker-info-fields'?fields:null,setAttribute(){}});
 const root=makeElement({clientWidth:480,clientHeight:360,dataset:{all:'false'},children:[],
  querySelector:sel=>{
   if(sel==='#pick-list')return list;
   if(sel==='.pick-scroll-rail')return rail;
   if(sel==='#offset-readout')return {textContent:'0'};
   if(sel==='#picker-info-layer')return infoLayer;
   if(sel==='#pick-title')return {textContent:'Test'};
   return null;
  },
  querySelectorAll:()=>[],
  getBoundingClientRect:()=>({top:0,left:0})});
 const model={title:'曲の情報',duplicateLabel:'曲を複製',message:'',
  fields:[{id:'picker-info-title-input',label:'曲名'},{id:'picker-info-bpm-input',label:'BPM'}]};
 const {mountPickerStage}=await import('../web/picker-stage.mjs');
 mountPickerStage(root,canvas,()=>null,{info:{getModel:()=>model,onSave(){},onCancel(){},onDuplicate(){}}});
 await new Promise(resolve=>setImmediate(resolve));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(infoLayer.dataset.focus,'field|picker-info-title-input');
});
