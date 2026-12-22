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
   rec.texts.push({text:String(text),x:p.x-w/2,y:p.y,w});},
  measureText(text){return {width:String(text).length*6};},
  drawImage(){},
 }};
}
function stateFor(L,tab,uiStyle='nelaser'){
 return {tab,mode:'scratch',rows:[],status:'',focus:'',uiStyle,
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

test('tall Full spreads the screen rows down the content area',()=>{
 const scratch=settingsLayout(480,360,'scratch');
 const tall=settingsLayout(540,1170,'native');
 assert.equal(tall.tall,true);
 const rows=['option-offset','option-speed','option-music','option-sfx','option-sfx-offset']
  .map(id=>tall.bars[id].y);
 assert.deepEqual(rows,[...rows].sort((a,b)=>a-b),'rows keep their authored order');
 assert.ok(rows[0]>scratch.bars['option-offset'].y,'OFFSET moves down from its authored row');
 assert.ok(rows.at(-1)>700,'the last row reaches the lower content area');
 assert.ok(tall.controls['option-mode-native'][1]>800,'the mode row sits near the bottom');
 assert.ok(tall.headings.voice>tall.headings.game,'the VOICE heading follows the spread');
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
 // The spur's white 30-unit span is the widest draw call on that row; its
 // round cap must not be clipped by the stage edge. The marker line and the
 // spur spans are strokes, so bound them via the layout instead.
 const spur=L.bars['option-sfx-offset'];
 assert.ok(spur.x+spur.length/2<=L.width-10,'spur bar keeps a right margin');
});
