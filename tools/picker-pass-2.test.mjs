import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickerLayout,drawPicker,PICK_COLORS,pickerEntrance} from '../web/picker-stage.mjs';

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
