import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {settingsLayout,drawSettings,settingsFocusFrame,drawOptionButton,roundedStroke} from '../web/settings-stage.mjs';

test('OPTION.draw anchors the back rail and four keys on the authored stage',()=>{
 const stage=settingsLayout(480,360,'scratch');
 assert.deepEqual(stage.controls['settings-close'],[0,0,50,360]);
 assert.deepEqual(stage.controls['rebind-1'],[120,120,40,40]);
 assert.deepEqual(stage.controls['rebind-4'],[270,120,40,40]);
 assert.equal(stage.controls['option-mode-native'][1],271);
 assert.deepEqual(stage.controls['option-music'],[220,190,250,28]);
 assert.deepEqual(stage.controls['option-sfx'],[220,220,250,28]);
 assert.deepEqual(stage.controls['option-sfx-offset'],[350,240,120,28]);
 const portrait=settingsLayout(390,780,'native');
 assert.equal(portrait.sx,portrait.sy,'portrait settings do not distort art or text');
 assert.equal(portrait.py,0,'portrait exposes the full settings stage');
 assert.equal(portrait.controls['settings-close'][3],portrait.height);
 // Tall Full keeps the screen rows on their authored rows; the content
 // packs to the top of the content area instead of spreading down it.
 assert.equal(portrait.controls['option-mode-native'][1],271);
 assert.equal(portrait.bars['option-music'].y,205);
 const wide=settingsLayout(1560,480,'native');
 for(const l of [wide])for(let i=1;i<=4;i++)
  assert.deepEqual(l.controls['rebind-'+i],stage.controls['rebind-'+i]);
 for(let i=1;i<=4;i++)
  assert.deepEqual(portrait.controls['rebind-'+i],[stage.controls['rebind-'+i][0],120,40,40]);
 // The mode row carries its heading at the left, so its buttons start at
 // 150 and still end at the shared 11-unit right margin; the tab row
 // keeps the old linear distribution.
 const modeW=(wide.width-11-150-10)/2;
 assert.deepEqual(wide.controls['option-mode-scratch'],[150,271,modeW,30]);
 assert.deepEqual(wide.controls['option-mode-native'],[150+modeW+10,271,modeW,30]);
 assert.equal(150+modeW+10+modeW,wide.width-11);
 for(const ids of [['settings-screen','settings-touch','settings-display','settings-system','settings-files','settings-ui-style','settings-account','settings-resources']]){
  const dx=(wide.width-480)/ids.length;
  for(const [i,id] of ids.entries()){
   const [x,y,w,h]=stage.controls[id];assert.deepEqual(wide.controls[id],[x+i*dx,y,w+dx,h]);
  }
  const [left,,width]=wide.controls[ids.at(-1)];assert.equal(left+width,wide.width-11);
 }
 assert.equal(wide.bars['option-offset'].length,230+(wide.width-480));
 assert.equal(wide.bars['option-sfx-offset'].length,100);
 assert.equal(wide.bars['option-sfx-offset'].x,wide.width-70);
});
test('square option pills fill a closed rounded path instead of a zero-length stroke',()=>{
 const ops=[];
 const ctx=new Proxy({}, {get(t,k){return k in t?t[k]:(...a)=>ops.push([k,...a]);},set(t,k,v){t[k]=v;return true;}});
 drawOptionButton(ctx,10,303,35,35,'#6666ff');
 assert.equal(ctx.fillStyle,'#6666ff');
 assert.ok(ops.some(o=>o[0]==='arcTo'));
 assert.ok(ops.some(o=>o[0]==='closePath'));
 assert.ok(ops.some(o=>o[0]==='fill'));
 assert.ok(!ops.some(o=>o[0]==='stroke'),'the square tab must not rely on a zero-length line');
 ops.length=0;
 roundedStroke(ctx,17.5,17.5,320,35,'#aaa');
 assert.deepEqual(ops,[]);
});

test('portrait Full packs the rows at the top and trims right-edge caps around SFX',()=>{
 const stage=settingsLayout(480,360,'scratch');
 const tall=settingsLayout(393,851,'native');
 assert.ok(tall.height>1000,'portrait Full exposes a tall authored-width plane');
 assert.equal(tall.width,480);
 assert.equal(stage.controls['settings-screen'][1],303);
 assert.equal(tall.controls['settings-screen'][1],tall.height-35-22,'tabs sit at the bottom with the authored bottom gap');
 const safe=settingsLayout(393,851,'native',{safeBottomPx:34});
 assert.ok(Math.abs(safe.controls['settings-screen'][1]-(tall.height-35-22-34/tall.sy))<1e-9,'safe-area bottom moves the row up');
 for(const id of ['settings-touch','settings-display','settings-system','settings-files','settings-ui-style','settings-account','settings-resources']){
  assert.equal(tall.controls[id][1],tall.controls['settings-screen'][1]);
 }
 // OFFSET/SPEED keep the authored left edge (230); every track ends on
 // the shared right edge 20 units inside the stage, round cap included.
 for(const id of ['option-offset','option-speed']){
  const bar=tall.bars[id],sc=stage.bars[id];
  assert.ok(Math.abs(bar.x-bar.length/2-sc.x+sc.length/2)<1e-9,'left edge stays authored');
  assert.ok(bar.x+bar.length/2<=tall.width-20,id+' track ends on the shared right edge');
  assert.ok(bar.x+bar.length/2+12.5<=tall.width-7,id+' round cap keeps a right margin');
 }
 // The spur keeps its authored row and its authored 20-unit gap to SFX,
 // and ends on the same shared right edge instead of running past it.
 const spur=tall.bars['option-sfx-offset'];
 assert.equal(spur.y,255,'the spur row keeps its authored row');
 assert.equal(spur.y-tall.bars['option-sfx'].y,20,'the spur keeps its authored gap to SFX');
 assert.equal(spur.x+spur.length/2,460,'the spur ends on the shared right edge');
 assert.ok(spur.x+spur.length/2+8<=tall.width-7,'the spur cap keeps a right margin');
 assert.equal(settingsLayout(1560,480,'native').controls['settings-screen'][1],303,'wide Full keeps the authored row');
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
 assert.ok(calls.some(a=>a[0]==='lineTo'&&a[1]===460&&a[2]===200));
 assert.ok(calls.some(a=>a[0]==='arc'&&a[1]===276&&a[2]===230&&a[3]===4));
 assert.ok(calls.some(a=>a[0]==='arc'&&a[1]===410&&a[2]===252&&a[3]===4));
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
