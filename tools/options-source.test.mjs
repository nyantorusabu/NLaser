import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {settingsLayout,drawSettings,settingsFocusFrame} from '../web/settings-stage.mjs';

test('OPTION.draw anchors the back rail and four keys on the authored stage',()=>{
 const stage=settingsLayout(480,360,'scratch');
 assert.deepEqual(stage.controls['settings-close'],[0,0,50,360]);
 assert.deepEqual(stage.controls['rebind-1'],[120,120,40,40]);
 assert.deepEqual(stage.controls['rebind-4'],[270,120,40,40]);
 assert.equal(stage.controls['option-mode-native'][1],271);
 assert.deepEqual(stage.controls['option-music'],[220,190,170,20]);
 assert.deepEqual(stage.controls['option-sfx'],[220,220,170,20]);
 assert.deepEqual(stage.controls['option-sfx-offset'],[360,240,120,20]);
 const portrait=settingsLayout(390,780,'native');
 assert.equal(portrait.sx,portrait.sy,'portrait settings do not distort art or text');
 assert.ok(portrait.py>0,'portrait adds room around the original settings');
 assert.deepEqual(portrait.controls,stage.controls);
 assert.deepEqual(settingsLayout(1560,480,'native').controls,stage.controls);
});
test('OPTION.bar emits the original spacing and rail sizes without a DOM',async()=>{
 const wasm=(await WebAssembly.instantiate(await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url)))).instance.exports;
 assert.equal(settingsFocusFrame(wasm,'settings-close').backSize,360);
 assert.equal(settingsFocusFrame(wasm,'option-offset').caption,'adjust timing/タイミングを ちょうせいする');
 assert.equal(settingsFocusFrame(wasm,'settings-packs').caption,'');

 const calls=[];
 const ctx=new Proxy({}, {get(t,k){return t[k]??((...args)=>calls.push([k,...args]));}});
 drawSettings(ctx,settingsLayout(480,360,'scratch'),{tab:'settings-screen',mode:'scratch',
  timing:[{id:'option-offset',ratio:.5,text:'0'},{id:'option-speed',ratio:.5,text:'×4.0'},{id:'option-music',ratio:.2,text:'20'},{id:'option-sfx',ratio:.2,text:'20'},{id:'option-sfx-offset',ratio:.5,text:'0'}],
  keys:[{name:'D'},{name:'F'},{name:'J'},{name:'K'}]},settingsFocusFrame(wasm));
 assert.ok(calls.some(a=>a[0]==='moveTo'&&a[1]===230&&a[2]===40));
 assert.ok(calls.some(a=>a[0]==='lineTo'&&a[1]===460&&a[2]===70));
 assert.ok(calls.some(a=>a[0]==='lineTo'&&a[1]===380&&a[2]===200));
 assert.ok(calls.some(a=>a[0]==='arc'&&a[1]===260&&a[2]===230&&a[3]===4));
 assert.ok(calls.some(a=>a[0]==='arc'&&a[1]===420&&a[2]===250&&a[3]===4));
 assert.ok(calls.some(a=>a[0]==='fillRect'&&a[1]===105&&a[2]===102.5&&a[3]===220&&a[4]===55));
});

test('OPTION uses byte-identical original GAMEicon and VOICEicon_ON costumes',async()=>{
 const {default:packed}=await import('../dist/server/index.js');
 const {createHash}=await import('node:crypto');
 for(const [name,id] of [['option-game','5e7fb2bcfbdeb4c1a4b5f15dce23e480'],['option-voice','3bac5e5109e02063e411a91315d7882f']]){
  const response=await packed.fetch(new Request('https://rustlaser.invalid/original-art/'+name+'.png'));
  assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');
  assert.equal(createHash('md5').update(new Uint8Array(await response.arrayBuffer())).digest('hex'),id);
 }
});
