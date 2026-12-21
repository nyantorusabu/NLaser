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
test('Full preserves settings and picker coordinates within the original plane',()=>{
 for(const [w,h] of [[390,780],[844,390],[1009,467],[325,200]]){
  const fixed=pickerLayout(480,360,'scratch','difficulty'),full=pickerLayout(w,h,'native','difficulty');
  assert.deepEqual(full.rows,fixed.rows);
  assert.deepEqual(full.controls,fixed.controls);
  assert.equal(full.sx,full.sy);
  assert.equal(full.px,(w-480*full.sx)/2);assert.equal(full.py,(h-360*full.sy)/2);
  const settings=settingsLayout(w,h,'native');
  assert.deepEqual(settings.controls,settingsLayout(480,360,'scratch').controls);
  assert.deepEqual(settings.controls['settings-close'],[0,0,50,360]);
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
