import test from 'node:test';import assert from 'node:assert/strict';
import {nodeCardShape,pickerLayout,drawPicker,NODE_CHROME as N} from '../web/picker-stage.mjs';

test('raised Map card moves ten stage units without resizing or losing its cut corner',()=>{
 for(const [width,height] of [[480,360],[960,540],[393,851]]){
  const l=pickerLayout(width,height,'native','songs',false,'nodenote');
  const idle=nodeCardShape(l.rows[2],false),raised=nodeCardShape(l.rows[2],true);
  assert.deepEqual(raised.map(([x,y])=>[x+10,y]),idle);
  assert.equal(raised[3][0]-raised[4][0],12);
  assert.equal(raised[3][1]-raised[4][1],12);
 }
});
test('inversion applies to every field of a difficulty including variant source and score; sort accent is reserved',()=>{
 for(const raised of [false,true]){
  const drawn=[],polys=[];const state={};
  const ctx=new Proxy(state,{get(o,k){if(k==='fillText')return (v,x,y)=>drawn.push([v,x,y,ctx.fillStyle]);if(k==='measureText')return v=>({width:v.length*3});if(k==='fill')return ()=>polys.push(ctx.fillStyle);if(k==='drawImage')return undefined;return o[k]??(()=>{});}});
  drawPicker(ctx,pickerLayout(480,360,'scratch','difficulty',false,'nodenote'),{
    title:'Title',uiStyle:'nodenote',offset:'+0',scroll:0,hovered:raised?0:-1,selected:-1,
    rows:[{name:'Expert+',level:'12',groupSource:'Pack A',groupByline:'Mapper',record:'123456'}]});
  const fields=['LEVEL','12','Expert+','Pack A','Mapper · 123456'];
  const sample=drawn.filter(d=>fields.includes(d[0]));assert.equal(sample.length,fields.length);
  assert.ok(sample.every(d=>d[3]===(raised?N.white:N.ink)));
  assert.ok(polys.includes(raised?N.ink:N.blue));
 }
});
