import test from 'node:test';
import assert from 'node:assert/strict';
import {settingsLayout,drawSettings} from '../web/settings-stage.mjs';

const VIEWPORTS=[
 ['scratch 480x360',480,360,'scratch'],
 ['native 844x390',844,390,'native'],
 ['native 540x1170',540,1170,'native'],
 ['native 1280x720',1280,720,'native'],
];
const TABS=['settings-screen','settings-touch','settings-display','settings-system','settings-files','settings-ui-style','settings-account','settings-resources'];
const CHROME={backActive:false,railWidth:55,backSize:100,caption:'',captionX:267.5,captionY:345,captionSize:10.5,focusedLane:0,keySize:32};

// Recording fake ctx with a transform stack, enough to bound every draw call.
function makeCtx(){
 const stack=[];let t={a:1,b:0,c:0,d:1,e:0,f:0};
 const rec={rects:[],texts:[]};
 const apply=(x,y)=>({x:t.a*x+t.c*y+t.e,y:t.b*x+t.d*y+t.f});
 return {rec,ctx:{
  canvas:{width:4000,height:4000},
  fillStyle:'',strokeStyle:'',lineWidth:1,lineCap:'',globalAlpha:1,font:'',
  textAlign:'',textBaseline:'',imageSmoothingEnabled:false,
  save(){stack.push({...t});},restore(){const s=stack.pop();if(s)t=s;},
  translate(x,y){t={...t,e:t.a*x+t.c*y+t.e,f:t.b*x+t.d*y+t.f};},
  scale(x,y){t={...t,a:t.a*x,b:t.b*x,c:t.c*y,d:t.d*y};},
  rotate(){},setTransform(a,b,c,d,e,f){t={a,b,c,d,e,f};},
  getTransform(){return {...t};},
  beginPath(){},moveTo(){},lineTo(){},arcTo(){},arc(){},closePath(){},clip(){},rect(){},
  fill(){},stroke(){},
  fillRect(x,y,w,h){const p1=apply(x,y),p2=apply(x+w,y+h);
   rec.rects.push({x:Math.min(p1.x,p2.x),y:Math.min(p1.y,p2.y),w:Math.abs(p2.x-p1.x),h:Math.abs(p2.y-p1.y)});},
  strokeRect(){},clearRect(){},
  fillText(text,x,y,max){const p=apply(x,y);const w=max??String(text).length*8;
   rec.texts.push({text:String(text),x:p.x-w/2,y:p.y,w,rx:p.x,ry:p.y,align:this.textAlign});},
  measureText(text){return {width:String(text).length*6};},
  drawImage(){},
 }};
}
function stateFor(L,tab,uiStyle='nelaser',scroll=null){
 return {tab,mode:'scratch',rows:[],status:'',focus:'',captionId:'',scroll,uiStyle,
  keys:[1,2,3,4].map(()=>({name:'D',selected:false})),
  timing:Object.keys(L.bars).map(id=>({id,text:'0',ratio:.5}))};
}

test('settings tabs, bars and hint line stay inside the stage',()=>{
 for(const [name,w,h,mode] of VIEWPORTS){
  const L=settingsLayout(w,h,mode,{});
  for(const id of TABS){
   const [x,y,bw,bh]=L.controls[id];
   assert.ok(x>=0&&y>=0&&x+bw<=L.width&&y+bh<=L.height,`${name}: tab ${id} inside the stage`);
  }
  const last=L.controls['settings-resources'];
  assert.ok(last[0]+last[2]<=L.width,`${name}: RESOURCES ends inside the stage`);
  for(const [id,bar] of Object.entries(L.bars)){
   assert.ok(bar.x-bar.length/2>=0&&bar.x+bar.length/2<=L.width,`${name}: bar ${id} inside the stage`);
   const c=L.controls[id];
   assert.ok(c[0]>=0&&c[0]+c[2]<=L.width,`${name}: control ${id} inside the stage`);
  }
  // The hint line is centred in the content area, never flush to the edge.
  assert.ok(L.captionY>=0&&L.captionY<=L.height,`${name}: caption row inside the stage`);
 }
});

test('tall Full packs the screen rows at their authored rows',()=>{
 const scratch=settingsLayout(480,360,'scratch');
 const tall=settingsLayout(540,1170,'native');
 assert.equal(tall.tall,true);
 const rows=['option-offset','option-speed','option-music','option-sfx','option-sfx-offset']
  .map(id=>tall.bars[id].y);
 assert.deepEqual(rows,[45,75,205,235,255],'tall Full keeps the authored rows');
 assert.equal(tall.controls['option-mode-native'][1],271,'the mode row stays on its authored row');
 assert.equal(tall.headings.game,20,'the GAME heading stays on its authored row');
 assert.equal(tall.headings.voice,180,'the VOICE heading stays on its authored row');
 assert.ok(tall.captionY>tall.controls['option-mode-native'][1],'the hint line sits below the modes row');
 assert.ok(tall.captionY<tall.controls['settings-screen'][1],'the hint line stays above the tabs');
 // 4:3 and wide Full keep the authored rows exactly.
 assert.equal(scratch.bars['option-offset'].y,45);
 assert.equal(settingsLayout(1280,720,'native').bars['option-offset'].y,45);
 assert.equal(scratch.headings.voice,180);
 assert.equal(scratch.captionY,345);
});

test('settings draw calls stay inside the stage in both skins',()=>{
 for(const [name,w,h,mode] of VIEWPORTS){
  for(const uiStyle of ['nelaser','nodenote']){
   const L=settingsLayout(w,h,mode,{});
   for(const tab of TABS){
    const {ctx,rec}=makeCtx();
    drawSettings(ctx,L,stateFor(L,tab,uiStyle),CHROME);
    for(const t of rec.texts){
     assert.ok(t.x>=-1&&t.x+t.w<=L.width+1,`${name} ${uiStyle} ${tab}: text ${t.text} inside the stage`);
     assert.ok(t.y>=-1&&t.y<=L.height+1,`${name} ${uiStyle} ${tab}: text ${t.text} inside the height`);
    }
    for(const r of rec.rects){
     assert.ok(r.x>=-1&&r.x+r.w<=L.width+1,`${name} ${uiStyle} ${tab}: rect inside the stage width`);
     assert.ok(r.y>=-1&&r.y+r.h<=L.height+1,`${name} ${uiStyle} ${tab}: rect inside the stage height`);
    }
   }
  }
 }
});

test('the SFX OFFSET spur keeps a right margin in 4:3',()=>{
 const L=settingsLayout(480,360,'scratch');
 // The spur's white 16-unit span is the widest draw call on that row; its
 // round cap must not be clipped by the stage edge. The marker line and the
 // spur spans are strokes, so bound them via the layout instead.
 const spur=L.bars['option-sfx-offset'];
 assert.ok(spur.x+spur.length/2<=L.width-10,'spur bar keeps a right margin');
});

test('all slider tracks share one right edge, spur included',()=>{
 for(const [name,w,h,mode] of VIEWPORTS){
  const L=settingsLayout(w,h,mode,{});
  const rights=new Set(['option-offset','option-speed','option-music','option-sfx']
   .map(id=>L.bars[id].x+L.bars[id].length/2));
  assert.equal(rights.size,1,`${name}: OFFSET/SPEED/MUSIC/SFX end together`);
  const spur=L.bars['option-sfx-offset'];
  assert.equal(spur.x+spur.length/2,[...rights][0],`${name}: the spur ends on the same edge`);
  assert.equal(spur.length,100,`${name}: the spur keeps its authored length`);
  assert.equal(L.bars['option-offset'].x-L.bars['option-offset'].length/2,230,`${name}: tracks keep the authored left edge`);
 }
});

test('the SFX OFFSET spur clears the SFX pill above it',()=>{
 for(const [name,w,h,mode] of VIEWPORTS){
  const L=settingsLayout(w,h,mode,{});
  const spur=L.bars['option-sfx-offset'],sfx=L.bars['option-sfx'];
  // The spur pill is 16 units tall around y+2; the SFX pill is 25 around
  // its own y. The spur's top must sit below the SFX pill's bottom.
  assert.ok(spur.y+2-8>sfx.y+12.5,`${name}: spur top clears the SFX pill`);
 }
});

test('the screen tab draws its direction and keybind guidance lines',()=>{
 for(const uiStyle of ['nelaser','nodenote']){
  const L=settingsLayout(480,360,'scratch');
  const {ctx,rec}=makeCtx();
  drawSettings(ctx,L,stateFor(L,'settings-screen',uiStyle),CHROME);
  const lines=new Map();
  for(const t of rec.texts){
   const key=Math.round(t.y);
   lines.set(key,(lines.get(key)??[]).concat(t));
  }
  const joined=[...lines.values()].map(ts=>ts.sort((a,b)=>a.x-b.x).map(t=>t.text).join(''));
  assert.ok(joined.some(s=>s.includes('＋にすると判定が遅くなり、−にすると早くなります')),
   `${uiStyle}: the OFFSET direction line is drawn`);
  assert.ok(joined.some(s=>s.includes('タップしてから新しいキーを押すと変更できます')),
   `${uiStyle}: the KEYBINDS guidance line is drawn`);
 }
});

test('the screen-mode row carries its heading and ends at the shared margin',()=>{
 for(const [name,w,h,mode] of VIEWPORTS){
  const L=settingsLayout(w,h,mode,{});
  assert.equal(L.controls['option-mode-scratch'][0],150,`${name}: mode buttons start past the heading`);
  const native=L.controls['option-mode-native'];
  assert.equal(native[0]+native[2],L.width-11,`${name}: mode row ends at the shared right margin`);
  const {ctx,rec}=makeCtx();
  drawSettings(ctx,L,stateFor(L,'settings-screen'),CHROME);
  assert.ok(rec.texts.some(t=>t.text==='画'&&t.y>=280&&t.y<=292),`${name}: the 画面モード heading is drawn`);
 }
});

test('no settings text starts inside the left return band',()=>{
 for(const [name,w,h,mode] of VIEWPORTS){
  for(const uiStyle of ['nelaser','nodenote']){
   const L=settingsLayout(w,h,mode,{});
   for(const tab of TABS){
    const {ctx,rec}=makeCtx();
    drawSettings(ctx,L,stateFor(L,tab,uiStyle),CHROME);
    for(const t of rec.texts){
     assert.ok(t.x>=CHROME.railWidth-1,`${name} ${uiStyle} ${tab}: text ${t.text} starts past the rail (x=${t.x})`);
    }
   }
  }
 }
});

test('a scrollable settings panel draws a scrollbar, a fitting one does not',()=>{
 const L=settingsLayout(480,360,'scratch');
 const [ox,oy,ow,oh]=L.options;
 const trackX=ox+ow-6;
 const scrollable=stateFor(L,'settings-system','nelaser',{top:0,height:500,client:250});
 const {ctx:ctx1,rec:rec1}=makeCtx();
 drawSettings(ctx1,L,scrollable,CHROME);
 assert.ok(rec1.rects.some(r=>r.x===trackX&&r.y===oy&&r.w===4&&r.h===125),'scrollbar thumb starts at the track top when unscrolled');
 const fitting=stateFor(L,'settings-system','nelaser',{top:0,height:250,client:250});
 const {ctx:ctx2,rec:rec2}=makeCtx();
 drawSettings(ctx2,L,fitting,CHROME);
 assert.ok(!rec2.rects.some(r=>r.x===trackX&&r.w===4),'no scrollbar when the panel fits');
 const scrolled=stateFor(L,'settings-system','nelaser',{top:250,height:500,client:250});
 const {ctx:ctx3,rec:rec3}=makeCtx();
 drawSettings(ctx3,L,scrolled,CHROME);
 const thumb=rec3.rects.find(r=>r.x===trackX&&r.w===4&&r.h===125);
 assert.ok(thumb,'the thumb is drawn when scrolled');
 assert.equal(thumb.y,oy+oh-125,'the thumb sits at the track bottom when scrolled to the end');
});
