import {test} from 'node:test';
import assert from 'node:assert/strict';
import {NODE_CHROME,NODE_PALETTE,nodeText,drawNButton,drawNodeWindowFrame,drawNodeHeaderBand,
 nodeSearchMatch,nodeSpannerZone,NODE_SPANNER_WIDTH,drawNodeSpanner,nodePlayWindowGeometry,
 drawNodeThumbnail,nodeThumbnailGeometry} from '../web/nodenote-style.mjs';
import {NODE_CHROME as pickerChrome,pickerLayout,drawPicker} from '../web/picker-stage.mjs';
import {stylePalette,editorViewport,editorHitTargets,readEditorInventory,EDITOR_INVENTORY_KEY} from '../web/editor-stage.mjs';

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
 // The field runs the full list width now: the sort tab left the
 // top-right corner for the rail (2026-12-23 voice decision).
 assert.deepEqual(songs.controls['picker-search'],[111,11,349,28]);
 assert.equal(songs.top,47);assert.equal(songs.first,73);
 const difficulty=pickerLayout(480,360,'scratch','difficulty',false,'nodenote');
 assert.equal(Object.hasOwn(difficulty.controls,'picker-search'),false);
 // The difficulty screen carries the back header now (voice item 4), so
 // its rows start below the header band.
 assert.equal(difficulty.top,104);assert.equal(difficulty.first,130);
 const classic=pickerLayout(480,360,'scratch','songs',false,'nelaser');
 assert.equal(Object.hasOwn(classic.controls,'picker-search'),false);
 assert.equal(classic.top,11);
});

test('picker draws the search field and the difficulty spanner on hover',()=>{
 const {ops,ctx}=recordingCtx();
 const layout=pickerLayout(480,360,'scratch','songs',false,'nodenote');
 drawPicker(ctx,layout,{offset:'+350',scroll:0,focus:'',selected:-1,hovered:-1,uiStyle:'nodenote',
  rows:[{name:'START!',level:'–'},{name:'MODをつくろう',level:'–'}],pickerArt:true});
 assert.ok(ops.some(([op,x,y,w,h])=>op==='fillRect'&&x===111&&y===11&&w===349&&h===28),
  'search field white rect');
 const hovered=recordingCtx();
 const dLayout=pickerLayout(480,360,'scratch','difficulty',false,'nodenote');
 drawPicker(hovered.ctx,dLayout,{offset:'+350',scroll:0,focus:'',selected:-1,hovered:0,uiStyle:'nodenote',
  rows:[{name:'EASY',level:'1'},{name:'HARD',level:'9'}],pickerArt:true});
 // The spanner is a dim rect at the hovered card's right end: the card
 // runs to the stage edge now, so the spanner sits at 422 (card right
 // 462 less its 40 width), and the first row centre is 130.
 assert.ok(hovered.ops.some(([op,x,y,w,h])=>op==='fillRect'&&w===40&&h===50&&x===422&&y===105),
  'spanner rect on the hovered difficulty card');
 const idle=recordingCtx();
 drawPicker(idle.ctx,dLayout,{offset:'+350',scroll:0,focus:'',selected:-1,hovered:-1,uiStyle:'nodenote',
  rows:[{name:'EASY',level:'1'},{name:'HARD',level:'9'}],pickerArt:true});
 assert.equal(idle.ops.filter(([op,x,y,w,h])=>op==='fillRect'&&w===40&&h===50).length,0,
  'no spanner without a hovered or selected card');
});

test('editor inventory row, craft settings and thumbnail exist in both orientations',()=>{
 for(const [w,h] of [[412,915],[915,412],[480,360]]){
  const v=editorViewport(w,h,'native','nodenote');
  for(const id of ['invSave','invLoad','invReset','craftParams','thumbnail']){
   const [x,y,bw,bh]=v.dock[id];
   assert.ok(bw>0&&bh>0,id+' rect');
   assert.ok(x>=0&&y>=0&&x+bw<=v.width+1e-6&&y+bh<=v.height+1e-6,id+' inside the viewport');
  }
  // The inventory row sits above the slots; the thumbnail floats at the
  // edit area's top-right corner.
  const [,iy,,ih]=v.dock.invSave;
  assert.ok(iy+ih<=v.dock.note[1]+1e-6,'inventory above the slots');
  const t=nodeThumbnailGeometry(v.editX,v.editW,v.editTop);
  assert.deepEqual(v.dock.thumbnail.map(n=>Math.round(n*100)/100),
   [t.x*v.unit,t.y*v.unit,t.w*v.unit,t.h*v.unit].map(n=>Math.round(n*100)/100));
  assert.ok(v.editBottom<v.slotsTop||!v.portrait,'edit area shrinks for the inventory row in portrait');
 }
});

test('editor hit targets carry inventory, craft settings and thumbnail in the graph style only',()=>{
 const v=editorViewport(412,915,'native','nodenote');
 const targets=editorHitTargets(v,{style:'nodenote',selectedCount:2,inventoryEmpty:true});
 const ids=new Set(targets.map(t=>t.id));
 for(const id of ['invSave','invLoad','invReset','craftParams','thumbnail'])assert.ok(ids.has(id),id);
 assert.equal(targets.find(t=>t.id==='invSave').disabled,false);
 assert.equal(targets.find(t=>t.id==='invLoad').disabled,true,'load needs a stored inventory');
 assert.equal(targets.find(t=>t.id==='invReset').disabled,true,'reset needs a stored inventory');
 const none=editorHitTargets(v,{style:'nodenote',selectedCount:0,inventoryEmpty:true});
 assert.equal(none.find(t=>t.id==='invSave').disabled,true,'save needs a selection');
 assert.equal(none.find(t=>t.id==='craftParams').disabled,true,'craft settings need a selection');
 const classic=editorViewport(412,915,'native','ne013');
 const classicIds=new Set(editorHitTargets(classic,{style:'ne013',selectedCount:2}).map(t=>t.id));
 for(const id of ['invSave','invLoad','invReset','craftParams','thumbnail'])assert.equal(classicIds.has(id),false,id+' stays out of Ne:013');
});

test('inventory stash round-trips through the clipboard serialisation',async ()=>{
 const {serializeNoteClipboard}=await import('../web/editor-model.mjs');
 const store=new Map();
 const fake={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
 const previous=globalThis.localStorage;
 globalThis.localStorage=fake;
 try{
  assert.equal(readEditorInventory(),null,'empty stash reads null');
  const clip=serializeNoteClipboard({originBeat:0,originLane:1,
   notes:[{beat:0,lane:1,width:1,height:0,links:[]},{beat:2,lane:3,width:1,height:2,links:[]}]});
  fake.setItem(EDITOR_INVENTORY_KEY,clip);
  const back=readEditorInventory();
  assert.equal(back.notes.length,2);
  assert.deepEqual(back.notes.map(n=>[n.beat,n.lane]),[[0,1],[2,3]]);
  fake.setItem(EDITOR_INVENTORY_KEY,'not json');
  assert.equal(readEditorInventory(),null,'a corrupt stash reads null');
 }finally{globalThis.localStorage=previous;}
});

test('thumbnail draws the visible notes as white plates on the ink canvas',()=>{
 const {ops,ctx}=recordingCtx();
 drawNodeThumbnail(ctx,0,0,96,96,[{lane:1,beat:0,width:1,height:0},{lane:4,beat:8,width:1,height:4}],0,16);
 assert.ok(ops.some(([op,x,y,w,h])=>op==='fillRect'&&x===0&&y===0&&w===96&&h===96),'ink canvas');
 assert.ok(ops.some(([op,key,value])=>op==='set'&&key==='fillStyle'&&value==='#ffffff'),'white note plates');
});
