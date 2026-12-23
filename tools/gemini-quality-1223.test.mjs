import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pickerLayout,drawPicker,capsulePath} from '../web/picker-stage.mjs';
import {mountTitleAudio,titleVolumeLayout} from '../web/title-audio.mjs';
import {audioPreferences} from '../web/audio-preferences.mjs';
import {overlayScene} from '../web/replay-overlay.mjs';
import {pressStartHit,PRESS_START_HIT,titleCenterPoint,titleStartPoint} from '../web/title-stage.mjs';
import {drawStageText} from '../web/glyph-stage.mjs';
import {settingsLayout,drawSettings} from '../web/settings-stage.mjs';

// Gemini real-device playtest, 2026-12-23 19:34 JST: title/loading,
// song-select cards, difficulty EDIT overlap, leftovers, naming.

function recordingCtx(){
 const ops=[];
 const target={};
 const ctx=new Proxy(target,{get(t,key){
  if(key==='drawImage')return undefined;
  if(key==='measureText')return ()=>({width:10});
  return t[key]??((...a)=>ops.push([key,...a]));
 },set(t,key,value){ops.push(['set',key,value]);t[key]=value;return true;}});
 return {ctx,ops};
}
function pickerState(over={}){
 return {offset:'0',scroll:0,focus:'',selected:-1,hovered:-1,rows:[],uiStyle:'nelaser',...over};
}

test('song rows label a multi-difficulty Map with DIFFS, not DIFS',()=>{
 const app=readFileSync(new URL('../web/app.mjs',import.meta.url),'utf8');
 assert.match(app,/\$\{charts\.length\} DIFFS/);
 assert.doesNotMatch(app,/DIFS/);
});

test('an unplayed difficulty shows no record subline, never NODATA',()=>{
 const {ctx,ops}=recordingCtx();
 const layout=pickerLayout(480,360,'scratch','difficulty');
 drawPicker(ctx,layout,pickerState({rows:[
  {name:'START!',level:'–',record:'NODATA',editId:'1'},
  {name:'MODをつくる',level:'1',record:'012345 S · 2回',editId:'2'},
 ]}));
 const texts=ops.filter(o=>o[0]==='fillText').map(o=>o[1]);
 assert.equal(texts.includes('NODATA'),false);
 assert.ok(texts.includes('012345 S · 2回'));
 // The unplayed row's name stays centred (no subline row offset).
 assert.ok(ops.some(o=>o[0]==='fillText'&&o[1]==='START!'&&Math.abs(o[3]-(layout.first+1))<1));
});

test('the EDIT id chip sits fully inside the card',()=>{
 const {ctx,ops}=recordingCtx();
 const layout=pickerLayout(480,360,'scratch','difficulty');
 drawPicker(ctx,layout,pickerState({editMode:true,rows:[
  {name:'START!',level:'–',record:'',editId:'1'},
  {name:'MODをつくる',level:'1',record:'',editId:'add'},
 ]}));
 // First row centre is layout.first (130 with the difficulty header),
 // second 60 below; card top is centre-25. A 7-unit glyph centred on its
 // baseline must clear the top edge: baseline 16 above the centre puts
 // the glyph top (baseline-3.5) 5.5 units inside the card.
 const ids=ops.filter(o=>o[0]==='fillText'&&/^ID:/.test(o[1]));
 assert.equal(ids.length,2);
 const centres=[layout.first,layout.first+60];
 for(const [i,[,text,,y]] of ids.entries()){
  assert.equal(y,centres[i]-16,`${text} baseline sits 16 above its row centre`);
  assert.ok(y-3.5>=centres[i]-25,`${text} glyph clears the card top edge`);
 }
 assert.ok(ids.some(([,t])=>t==='ID:1'));
 assert.ok(ids.some(([,t])=>t==='ID:add'));
});

test('the classic card runs under the scroll rail to the right edge',()=>{
 const {ctx,ops}=recordingCtx();
 const layout=pickerLayout(480,360,'scratch','songs');
 drawPicker(ctx,layout,pickerState({rows:[{name:'シャイニングスター',level:'13',packageTitle:'Re:LASER'}]}));
 // The card path's right cap centres 25 units before its end; the end is
 // the stage's right edge (480), so the cap hides under the rail band
 // the way the original's row lines run past 480.
 const arcs=ops.filter(o=>o[0]==='arc');
 assert.ok(arcs.some(([,x,,r])=>x===455&&r===25),`right cap at 455, got ${JSON.stringify(arcs)}`);
 // The rail band paints over the card's right end, after the rows.
 const capAt=ops.findIndex(o=>o[0]==='arc'&&o[1]===455);
 const railAt=ops.findIndex(o=>o[0]==='fillRect'&&o[1]===460&&o[2]===0&&o[3]===20&&o[4]===360);
 assert.ok(capAt>=0&&railAt>capAt,'rail band covers the card end');
});

test('the selected row focus follows the capsule, not a rectangle',()=>{
 const {ctx,ops}=recordingCtx();
 const layout=pickerLayout(480,360,'scratch','songs');
 drawPicker(ctx,layout,pickerState({selected:0,rows:[{name:'シャイニングスター',level:'13',packageTitle:'Re:LASER'}]}));
 const strokes=ops.filter(o=>o[0]==='stroke');
 assert.ok(strokes.length>=1);
 // The focus ring is stroked from the capsule path (two arcs), and no
 // rectangular strokeRect is drawn for the selected row.
 assert.ok(ops.some(o=>o[0]==='arc'&&o[1]===455));
 assert.equal(ops.some(o=>o[0]==='strokeRect'),false);
});

test('capsulePath is round at both ends',()=>{
 const {ctx,ops}=recordingCtx();
 capsulePath(ctx,136,37,452);
 const arcs=ops.filter(o=>o[0]==='arc');
 assert.deepEqual(arcs.map(([,x,y,r])=>[x,y,r]),[[427,37,25],[136,37,25]]);
});

test('title volume has no close mark; the pill tap toggles it',()=>{
 const panel=mountTitleAudio(()=>{},{});
 panel.layout(true);
 audioPreferences.set('music',20);audioPreferences.set('sfx',20);
 // Past the open pill's right edge there is no close mark to hit.
 assert.equal(panel.hit(84,126),null);
 assert.deepEqual(panel.hit(0,126),{channel:'music',part:'pill'});
 panel.pointerMove(0,126,'mouse');
 assert.equal(panel.expanded,'music');
 assert.deepEqual(panel.hit(78,126),{channel:'music',part:'pill'});
 assert.deepEqual(panel.hit(-15,126),{channel:'music',part:'slider'});
 // A touch tap on the pill label area opens it, a second tap collapses it.
 const calls=[];const panel2=mountTitleAudio(()=>{},{push:()=>calls.push('push')});
 panel2.layout(true);
 panel2.pointerDown(-200,126,'touch');
 panel2.pointerUp(-200,126,'touch');
 assert.equal(panel2.expanded,'music');
 panel2.pointerDown(-200,126,'touch');
 panel2.pointerUp(-200,126,'touch');
 assert.equal(panel2.expanded,null);
 assert.deepEqual(calls,['push','push']);
 // The layout fixture exposes no close rect any more.
 const layout=titleVolumeLayout(540,1170);
 assert.equal(layout.music.close,undefined);
 audioPreferences.set('music',20);audioPreferences.set('sfx',20);
});

test('title volume draws no value while closed',()=>{
 const panel=mountTitleAudio(()=>{},{});
 panel.layout(true);
 audioPreferences.set('music',20);
 const {ctx,ops}=recordingCtx();
 panel.draw(ctx,null);
 const values=ops.filter(o=>o[0]==='fillText'&&o[1]==='20');
 assert.equal(values.length,0,'closed MUSIC pill shows no 20');
 audioPreferences.set('music',20);audioPreferences.set('sfx',20);
});

test('PRESS START hover bounds match the keyboard focus ring',()=>{
 assert.deepEqual(PRESS_START_HIT,[-114,29,228,42]);
 assert.equal(pressStartHit(0,50),true);
 assert.equal(pressStartHit(-114,29),true);
 assert.equal(pressStartHit(113,70),true);
 assert.equal(pressStartHit(115,50),false);
 assert.equal(pressStartHit(0,28),false);
 assert.equal(pressStartHit(0,72),false);
});

test('Resources links read in the system font with an external mark',()=>{
 const L=settingsLayout(480,360,'scratch');
 const {ctx,ops}=recordingCtx();
 const state={tab:'settings-resources',mode:'scratch',uiStyle:'nelaser',status:'',focus:'',
  rows:[{text:'原作 Re:LASER / ZVA6・こむぎ湖',box:[78,60,370,30],button:true,link:true,hover:false,selected:false,focus:false}],
  keys:[1,2,3,4].map(()=>({name:'D',selected:false})),
  timing:Object.keys(L.bars).map(id=>({id,text:'0',ratio:.5}))};
 drawSettings(ctx,L,state,{backActive:false,railWidth:55,backSize:100,caption:'',captionX:267.5,captionY:345,captionSize:10.5,focusedLane:0,keySize:32});
 const texts=ops.filter(o=>o[0]==='fillText').map(o=>o[1]);
 // System-font rendering (plainText), not the pixel glyphs where 6 reads
 // as G, with the external-link arrow appended.
 assert.ok(texts.some(t=>t==='原作 Re:LASER / ZVA6・こむぎ湖 ↗'),`got ${JSON.stringify(texts)}`);
 // The attribution itself is unchanged: the original keeps its own name.
 assert.ok(texts.some(t=>t.includes('Re:LASER')));
 // An underline is stroked under the link.
 assert.ok(ops.some(o=>o[0]==='moveTo'||o[0]==='lineTo'));
});

test('the boot line leaves room between the Latin and Japanese glyphs',()=>{
 const css=readFileSync(new URL('../web/style.css',import.meta.url),'utf8');
 const rule=/\.boot-content p\{[^}]*letter-spacing:([^;}]*)/.exec(css);
 assert.ok(rule, 'boot rule has a letter-spacing');
 assert.ok(parseFloat(rule[1])>=0.1, `boot letter-spacing ${rule[1]} is not cramped`);
});

test('the PRESS START hover hit is the visible button in portrait and landscape',()=>{
 // The 480-box corner offsets displace the old mapping by cornerY in
 // portrait (340) and cornerX in landscape (120), so hovering the visible
 // button never lit it. The centre-frame point must land on (0,50).
 for(const [w,h,mode] of [[540,1170,'native'],[1920,959,'native']]){
  const start=titleStartPoint(w,h,mode);
  const view={w,h,sx:Math.min(w/480,h/360),sy:Math.min(w/480,h/360)};
  const p=titleCenterPoint(start.x,start.y,{left:0,top:0},view);
  assert.ok(Math.abs(p.x)<1e-9&&Math.abs(p.y-50)<1e-9,`centre point ${JSON.stringify(p)} at ${w}x${h}`);
  assert.equal(pressStartHit(p.x,p.y),true);
 }
});

test('the sort chip reads Pack順, not bare Pack next to the PACK button',()=>{
 const app=readFileSync(new URL('../web/app.mjs',import.meta.url),'utf8');
 assert.match(app,/sort\.type==='pack'\?'Pack順'/);
 const picker=readFileSync(new URL('../web/picker-stage.mjs',import.meta.url),'utf8');
 assert.match(picker,/state\.sortType==='Pack順'\?8/);
});

test('the replay-history empty state is two centred lines',()=>{
 const L={width:480,height:360};
 const scene=overlayScene(L,{kind:'history',title:'リプレイ',rows:[],loaded:true,buttons:[]});
 const texts=scene.content.filter(c=>c.kind==='text');
 assert.equal(texts.length,2);
 assert.equal(texts[0].text,'保存されたリプレイはありません。');
 assert.equal(texts[0].size,12);
 assert.equal(texts[0].align,'center');
 assert.equal(texts[1].text,'プレイが終わるとここに保存されます。');
 assert.equal(texts[1].align,'center');
});

test('a fallback glyph keeps its measured width instead of being crushed',()=>{
 const calls=[];
 const ctx={
  canvas:{width:4000,height:4000},
  fillStyle:'',strokeStyle:'',lineWidth:1,font:'',textAlign:'',textBaseline:'',imageSmoothingEnabled:false,
  save(){},restore(){},translate(){},scale(){},rotate(){},beginPath(){},moveTo(){},lineTo(){},
  arc(){},closePath(){},clip(){},rect(){},fill(){},stroke(){},fillRect(){},strokeRect(){},
  drawImage(){calls.push(['drawImage']);},
  fillText(text,x,y,...rest){calls.push(['fillText',text,x,y,...rest]);},
  measureText(text){return {width:text==='㋜'?20:16};},
 };
 drawStageText(ctx,'㋜責',0,0,16,1000,'left','#fff');
 const texts=calls.filter(c=>c[0]==='fillText');
 assert.equal(texts.length,2);
 // ㋜ takes its measured 20-unit advance (centred at 10); the next glyph
 // starts after it instead of overlapping a 16-unit slot.
 assert.deepEqual(texts[0],['fillText','㋜',10,0,20]);
 assert.deepEqual(texts[1],['fillText','責',28,0,16]);
 // The maxWidth clamp equals the measured width, so nothing squeezes the
 // glyph; the authored per-char squeeze for unmeasured text stays.
 assert.equal(texts[0][4],20);
});

test('the tutorial dialogue keeps the original wording',()=>{
 // mod-tutorial-target.mjs is the SHA-verified extraction of the pinned
 // original (7eff6921…b2b68): its 're::laser' line is the original's own
 // script, not Ne:Laser labelling, so it stays.
 const target=readFileSync(new URL('../web/mod-tutorial-target.mjs',import.meta.url),'utf8');
 assert.match(target,/リレイザー/);
 assert.match(target,/こうざを/);
});
