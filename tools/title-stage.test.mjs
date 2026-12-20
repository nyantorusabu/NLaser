import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {titleTiming as sampleTitle} from '../web/title-stage.mjs';
import {pickerLayout} from '../web/picker-stage.mjs';
import {settingsLayout} from '../web/settings-stage.mjs';

let wasm;
const titleTiming=(at,exit)=>sampleTitle(wasm,at,exit);
test('uses source splash boundaries and quadratic logo entrance through WASM',async()=>{
 wasm=(await WebAssembly.instantiate(await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url)))).instance.exports;
 assert.deepEqual(titleTiming(0),{part:'creator',alpha:0});
 assert.deepEqual(titleTiming(400),{part:'creator',alpha:1});
 assert.equal(titleTiming(1400).part,'icon');
 assert.deepEqual(titleTiming(1400).trail,[-150,-150,-150]);
 assert.equal(titleTiming(1400).center,false);
 assert.equal(titleTiming(2099).trail.length,3);
 assert.deepEqual(titleTiming(2101),{part:'icon',trail:[],center:true});
 assert.deepEqual(titleTiming(2201),{part:'icon',trail:[],center:false});
 assert.equal(titleTiming(2399).part,'icon');
 assert.equal(titleTiming(2400).part,'title');
 assert.equal(titleTiming(2400).zoom,1390);
 assert.equal(titleTiming(2400).logoY,-10);
 assert.equal(titleTiming(2800).zoom,750);
 assert.deepEqual(titleTiming(500,true),{part:'exit',x:-100,y:-25,size:550,angle:125});
 assert.deepEqual(titleTiming(801,true),{part:'departed'});
});
test('Full stretches the Scratch coordinate plane; Native reflows list and settings bounds',()=>{
 for(const [w,h] of [[390,780],[844,390],[1009,467],[325,200]]){
  const full=pickerLayout(w,h,'full','difficulty'),native=pickerLayout(w,h,'native','difficulty');
  assert.deepEqual([full.width,full.height,full.sx,full.sy],[480,360,w/480,h/360]);
  assert.deepEqual([full.rows[0],full.controls['picker-settings'][2]],[111,55]);
  assert.equal(native.sx,native.sy);
  assert.equal(native.rows[0]+native.rows[2]+20,native.width);
  assert.equal(native.rows[1]+native.rows[3],native.height);
  const fs=settingsLayout(w,h,'full'),ns=settingsLayout(w,h,'native');
  assert.deepEqual([fs.width,fs.height,fs.controls['settings-screen'][1]],[480,360,303]);
  assert.equal(ns.controls['settings-screen'][1]+57,ns.height);
  assert.deepEqual(ns.controls['settings-close'],[0,0,50,ns.height]);
  assert.equal(ns.options[0]+ns.options[2]+12,ns.width);
 }
});
test('all named original sprites are packaged as images, not recast controls',async()=>{
 const {default:app}=await import('../dist/server/index.js');
 for(const name of ['creator','logo','icon','settings','back']){
  const r=await app.fetch(new Request('https://rustlaser.invalid/original-art/'+name+'.png'));
  assert.equal(r.status,200);
  assert.equal(r.headers.get('content-type'),'image/png');
  assert.equal(new Uint8Array(await r.arrayBuffer())[0],137);
 }
});
