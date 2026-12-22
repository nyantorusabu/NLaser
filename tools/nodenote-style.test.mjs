import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NODE_CHROME,NODE_PALETTE,nodeText,drawNButton,drawNodeWindowFrame,drawNodeHeaderBand,
 nodeSearchMatch,nodeSpannerZone,NODE_SPANNER_WIDTH,drawNodeSpanner,nodePlayWindowGeometry} from '../web/nodenote-style.mjs';
import {NODE_CHROME as pickerChrome,pickerLayout,drawPicker} from '../web/picker-stage.mjs';
import {stylePalette} from '../web/editor-stage.mjs';

// WS4: the NODENOTE accent is #88ddff only. The earlier #99d9f9 and the
// stray #bfbfbd are gone from every NODENOTE path (picker, settings via
// NODE_CHROME, editor palette, CSS).
test('NODENOTE accent is #88ddff only; #99d9f9 and #bfbfbd are gone',()=>{
 assert.equal(NODE_CHROME.active,'#88ddff');
 assert.equal(pickerChrome,NODE_CHROME);
 for(const [name,palette] of [['NODE_CHROME',NODE_CHROME],['NODE_PALETTE',NODE_PALETTE],['editor node',stylePalette('nodenote')]]){
  for(const [key,value] of Object.entries(palette)){
   if(typeof value!=='string')continue;
   assert.notEqual(value.toLowerCase(),'#99d9f9',name+'/'+key);
   assert.notEqual(value.toLowerCase(),'#bfbfbd',name+'/'+key);
  }
 }
 assert.equal(stylePalette('nodenote').accent,'#88ddff');
 assert.equal(stylePalette('nodenote').background,'#262626');
 assert.equal(stylePalette('nodenote').panel,'#f7f9fa');
 assert.equal(stylePalette('nodenote').chosen,'#ff4d55');
 assert.equal(stylePalette('ne013').accent,'#6666ff');
});

function recordingCtx(){
 const ops=[],target={measureText:text=>({width:String(text).length*8})};
 return {ops,ctx:new Proxy(target,{get(t,key){
  if(key==='measureText')return t.measureText;
  if(key in t)return t[key];
  return (...a)=>ops.push([key,...a]);
 },set(t,key,value){t[key]=value;ops.push(['set',key,value]);return true;}})};
}

test('N button is a 72-unit rounded square with an ink fill and white N',()=>{
 const {ops,ctx}=recordingCtx();
 const rect=drawNButton(ctx,10,20,72);
 assert.deepEqual(rect,{x:10,y:20,size:72,radius:12});
 const roundRect=ops.find(([op])=>op==='roundRect');
 assert.ok(roundRect,'roundRect drawn');
 assert.equal(roundRect[3],72);assert.equal(roundRect[4],72);assert.equal(roundRect[5],12);
 const fills=ops.filter(([op])=>op==='fillText');
 assert.ok(fills.some(([,text])=>text==='N'));
 assert.ok(ops.some(([op,key,value])=>op==='set'&&key==='fillStyle'&&value==='#262626'));
 assert.ok(ops.some(([op,key,value])=>op==='set'&&key==='strokeStyle'&&value==='#a3a3a1'));
});

test('window frame is an ink stroke with square corners; header band is ink with white title',()=>{
 const {ops,ctx}=recordingCtx();
 drawNodeWindowFrame(ctx,0,0,480,360);
 assert.ok(ops.some(([op,x,y,w,h])=>op==='strokeRect'&&x===0.8&&y===0.8&&w===478.4&&h===358.4));
 assert.equal(ctx.strokeStyle,'#262626');
 assert.equal(ctx.lineWidth,1.6);
 const head=recordingCtx();
 drawNodeHeaderBand(head.ctx,0,0,480,34,'NODENOTE','v1.0.2');
 assert.ok(head.ops.some(([op,x,y,w,h])=>op==='fillRect'&&x===0&&y===0&&w===480&&h===34));
 assert.ok(head.ops.some(([op,text])=>op==='fillText'&&text==='NODENOTE'));
});

test('nodeText truncates at a character boundary and never stretches',()=>{
 const {ops,ctx}=recordingCtx();
 nodeText(ctx,'abcdefghij',0,0,10,24);
 const drawn=ops.find(([op])=>op==='fillText');
 assert.ok(drawn[1].endsWith('…')&&drawn[1].length<=4);
 const empty=recordingCtx();
 nodeText(empty.ctx,'',0,0,10,24);
 assert.equal(empty.ops.filter(([op])=>op==='fillText').length,0);
});

test('search matches every term across title, author and level',()=>{
 assert.equal(nodeSearchMatch({title:'ライアーダンサー',author:'nyantoru',level:'12'},''),true);
 assert.equal(nodeSearchMatch({title:'ライアーダンサー',author:'nyantoru',level:'12'},'ライアー'),true);
 assert.equal(nodeSearchMatch({title:'ライアーダンサー',author:'nyantoru',level:'12'},'nyantoru 12'),true);
 assert.equal(nodeSearchMatch({title:'ライアーダンサー',author:'nyantoru',level:'12'},'ライアー 99'),false);
 assert.equal(nodeSearchMatch({title:'Star',author:'A',level:'5'},'star a'),true);
 assert.equal(nodeSearchMatch({title:'Star',author:'A',level:'5'},'star b'),false);
});

test('difficulty spanner zone is the rightmost 40 units of the card',()=>{
 assert.equal(NODE_SPANNER_WIDTH,40);
 assert.deepEqual(nodeSpannerZone(111,460,73),[420,48,40,50]);
 const {ops,ctx}=recordingCtx();
 drawNodeSpanner(ctx,420,48,40,50);
 assert.ok(ops.some(([op,x,y,w,h])=>op==='fillRect'&&x===420&&y===48&&w===40&&h===50));
});

test('in-screen play window keeps its frame and buttons inside the 480x360 plane',()=>{
 const {frame,back,reset}=nodePlayWindowGeometry();
 assert.deepEqual(frame,{x:0,y:0,w:480,h:360});
 assert.ok(back.x>=0&&back.y>=0&&back.x+back.w<=frame.w&&back.y+back.h<=frame.h);
 assert.ok(reset.x>back.x+back.w&&reset.x+reset.w<=frame.w);
});

test('nodenote select screens gain a search row; the difficulty screen does not',()=>{
 const songs=pickerLayout(480,360,'scratch','songs',false,'nodenote');
 assert.deepEqual(songs.controls['picker-search'],[111,11,303,28]);
 assert.equal(songs.top,47);assert.equal(songs.first,73);
 const packs=pickerLayout(480,360,'scratch','packs',false,'nodenote');
 assert.deepEqual(packs.controls['picker-search'],[111,11,303,28]);
 const difficulty=pickerLayout(480,360,'scratch','difficulty',false,'nodenote');
 assert.equal(Object.hasOwn(difficulty.controls,'picker-search'),false);
 assert.equal(difficulty.top,11);assert.equal(difficulty.first,37);
 const classic=pickerLayout(480,360,'scratch','songs',false,'nelaser');
 assert.equal(Object.hasOwn(classic.controls,'picker-search'),false);
 assert.equal(classic.top,11);
});

test('picker draws the search field and the difficulty spanner on hover',()=>{
 const {ops,ctx}=recordingCtx();
 const layout=pickerLayout(480,360,'scratch','songs',false,'nodenote');
 drawPicker(ctx,layout,{offset:'+350',scroll:0,focus:'',selected:-1,hovered:-1,uiStyle:'nodenote',
  rows:[{name:'START!',level:'–'},{name:'MODをつくろう',level:'–'}],pickerArt:true});
 assert.ok(ops.some(([op,x,y,w,h])=>op==='fillRect'&&x===111&&y===11&&w===303&&h===28),
  'search field white rect');
 const hovered=recordingCtx();
 const dLayout=pickerLayout(480,360,'scratch','difficulty',false,'nodenote');
 drawPicker(hovered.ctx,dLayout,{offset:'+350',scroll:0,focus:'',selected:-1,hovered:0,uiStyle:'nodenote',
  rows:[{name:'EASY',level:'1'},{name:'HARD',level:'9'}],pickerArt:true});
 // The spanner is a dim rect at the hovered card's right end.
 assert.ok(hovered.ops.some(([op,x,y,w,h])=>op==='fillRect'&&w===40&&h===50&&x>380&&y===12),
  'spanner rect on the hovered difficulty card');
 const idle=recordingCtx();
 drawPicker(idle.ctx,dLayout,{offset:'+350',scroll:0,focus:'',selected:-1,hovered:-1,uiStyle:'nodenote',
  rows:[{name:'EASY',level:'1'},{name:'HARD',level:'9'}],pickerArt:true});
 assert.equal(idle.ops.filter(([op,x,y,w,h])=>op==='fillRect'&&w===40&&h===50).length,0,
  'no spanner without a hovered or selected card');
});
