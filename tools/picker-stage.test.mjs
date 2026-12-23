import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickerLayout,drawPicker,PICK_COLORS,pickerEntrance,difficultyExit,pickerRailFraction} from '../web/picker-stage.mjs';
test('Scratch row definitions keep each mode’s coordinate transform',()=>{
 for(const [mode,w,h] of [['scratch',480,360],['native',390,780],['native',844,390]]){
  const l=pickerLayout(w,h,mode,'difficulty');
  assert.equal(l.rows[0],l.edge+111);
  assert.equal(l.rows[0]+l.rows[2],l.width);
  assert.equal(l.first-l.top,26);
  assert.ok(Math.abs(l.height*l.sy+2*l.py-h)<1e-8);
  assert.ok(Math.abs(l.width*l.sx+2*l.px-w)<1e-8);
  if(mode==='scratch')assert.deepEqual([l.width,l.height],[480,360]);
  else assert.ok(l.width>480||l.height>360);
  assert.equal(l.sx,l.sy);
 }
});
test('draws difficulty pills at the Scratch renderer positions and clips the list',()=>{
 const ops=[];
 const target={};
 const ctx=new Proxy(target,{get(t,key){return key==='drawImage'?undefined:t[key]??((...a)=>ops.push([key,...a]));}});
 drawPicker(ctx,pickerLayout(480,360,'scratch','difficulty'),{
  offset:'+350',scroll:0,focus:'',selected:-1,hovered:-1,
  rows:[{name:'START!',level:'–'},{name:'MODをつくろう',level:'–'}],
 });
 // The difficulty list starts below the back header (top=104, first
 // centre 130); the clip follows it to the stage's right edge.
 assert.ok(ops.some(x=>x[0]==='rect'&&x[2]===104&&x[3]===480));
 for(const y of [130,190])assert.ok(ops.some(x=>x[0]==='arc'&&x[1]===136&&x[2]===y&&x[3]===25));
 assert.ok(ops.some(x=>x[0]==='fillText'&&x[1]==='START!'&&x[2]===230));
 assert.equal(PICK_COLORS.blue,'#aaccff');
});

test('difficulty header shows the song title settled and SONG SELECT while going back',()=>{
 const layout=pickerLayout(480,360,'scratch','difficulty');
 const draw=(state)=>{
  const ops=[],fills=[];
  const target={};
  const ctx=new Proxy(target,{get(t,key){return key==='drawImage'?undefined:t[key]??((...a)=>{
   ops.push([key,...a]);
   if(key==='fillRect')fills.push([t.fillStyle,...a]);
  });},set(t,key,value){ops.push(['set',key,value]);t[key]=value;return true;}});
  drawPicker(ctx,layout,{offset:'0',scroll:0,focus:state.focus??'',hover:state.hover??null,selected:-1,hovered:-1,rows:[],headerTitle:'Test Song',motion:state.motion??null});
  return {ops,fills};
 };
 // The header bar is the only fillRect as wide as the stage and 95 tall
 // (the original's topBar, stage y 0..95).
 const headerFill=({fills})=>fills.find(([color,...box])=>box[2]===layout.width&&box[3]===95);
 const shows=(r,text)=>r.ops.some(x=>x[0]==='fillText'&&x[1]===text);
 // Settled: the chosen song's title on light blue (topBar, project.json 2.17).
 let r=draw({});
 assert.ok(shows(r,'Test Song'));
 assert.equal(shows(r,'SONG SELECT'),false);
 assert.equal(headerFill(r)[0],PICK_COLORS.blue);
 // Hovering the back control flips it to SONG SELECT on purple.
 r=draw({hover:'picker-back'});
 assert.ok(shows(r,'SONG SELECT'));
 assert.equal(shows(r,'Test Song'),false);
 assert.equal(headerFill(r)[0],PICK_COLORS.active);
 // Keyboard focus on the back control flips it the same way.
 r=draw({focus:'picker-back'});
 assert.ok(shows(r,'SONG SELECT'));
 assert.equal(headerFill(r)[0],PICK_COLORS.active);
 // Outgoing leg of the difficulty→songs route (WASM frame phase 0):
 // SONG SELECT on purple while the bar rises.
 r=draw({motion:{phase:0,rows:180,selectedRows:180,top:-54,left:0,right:36}});
 assert.ok(shows(r,'SONG SELECT'));
 assert.equal(headerFill(r)[0],PICK_COLORS.active);
 // Incoming leg (phase 1): back to the title on light blue.
 r=draw({motion:{phase:1,rows:90,selectedRows:90,top:-54,left:0,right:36}});
 assert.ok(shows(r,'Test Song'));
 assert.equal(headerFill(r)[0],PICK_COLORS.blue);
 // Leaving for play (difficultyExit carries no route phase): the title stays.
 r=draw({motion:difficultyExit(500)});
 assert.ok(shows(r,'Test Song'));
 assert.equal(shows(r,'SONG SELECT'),false);
 assert.equal(headerFill(r)[0],PICK_COLORS.blue);
});

test('a difficulty name draws in its own colour from the `*:` declaration',()=>{
 const layout=pickerLayout(480,360,'scratch','difficulty');
 const ops=[];
 const target={};
 const ctx=new Proxy(target,{get(t,key){return key==='drawImage'?undefined:t[key]??((...a)=>ops.push([key,...a]));},set(t,key,value){ops.push(['set',key,value]);t[key]=value;return true;}});
 drawPicker(ctx,layout,{offset:'0',scroll:0,focus:'',selected:-1,hovered:-1,rows:[
  {name:'ABNORMAL',level:'13',nameColor:'#ff88ff'},
  {name:'EASY',level:'3'},
 ]});
 const colorBefore=text=>{
  const i=ops.findIndex(x=>x[0]==='fillText'&&x[1]===text);
  assert.notEqual(i,-1);
  return ops.slice(0,i).filter(x=>x[0]==='set'&&x[1]==='fillStyle').at(-1)?.[2];
 };
 assert.equal(colorBefore('ABNORMAL'),'#ff88ff');
 assert.equal(colorBefore('EASY'),'#fff');
});

test('entry uses the original 0.6-second quadratic offsets and retains the adjacent rail',()=>{
 const ms=[0,300,600], sample=(phase,from)=>ms.map(t=>pickerEntrance(phase,from,t));
 assert.deepEqual(sample('difficulty','songs'),[
  {rows:360,top:-216,left:0,right:144},{rows:90,top:-54,left:0,right:36},null,
 ]);
 assert.deepEqual(sample('difficulty','player')[1],{rows:90,top:-54,left:-36,right:36});
 assert.deepEqual(sample('songs','difficulty')[1],{rows:90,top:0,left:0,right:36});
 assert.deepEqual(sample('songs','title')[1],{rows:90,top:0,left:-36,right:36});
});

test('difficulty exit delays only the highlighted row by 0.15s',()=>{
 assert.deepEqual(difficultyExit(0),{rows:0,selectedRows:0,top:-0,left:-0,right:0});
 assert.deepEqual(difficultyExit(150),{rows:45,selectedRows:0,top:-13.5,left:-9,right:9});
 const mid=difficultyExit(500);
 assert.deepEqual(mid,{rows:500,selectedRows:2000*(.5-.15)**2,top:-150,left:-100,right:100});
 const end=difficultyExit(1000);
 assert.deepEqual(end,{rows:2000,selectedRows:2000*(1-.15)**2,top:-600,left:-400,right:400});
 assert.deepEqual(difficultyExit(1500),end);
});

test('the Maps list has no header; the difficulty screen has the back header',()=>{
 for(const [w,h,mode] of [[480,360,'scratch'],[390,780,'full'],[844,390,'full']]){
  for(const phase of ['songs','difficulty']){
   for(const isAll of [false,true]){
    const layout=pickerLayout(w,h,mode,phase,isAll),ops=[],fills=[];
    // WS1 (B1/B3, user decision 2026-12-22 22:44 JST): no header band, no
    // back plate, no header chips on the Maps/Pack screens. The 曲情報
    // button is gone too (2026-12-23 voice decision).
    // 2026-12-23 voice decision (items 3+4): the difficulty screen DOES
    // get the original's topBar back — the expanded chosen-song bar, the
    // whole bar a back control — and its pills start below it. The bar
    // sits at stage y 0..95 with the pills' first centre at 130, the
    // original MENU.draw.topBar / MENU.scroll.nanido rest positions.
    if(phase==='difficulty'){
     assert.deepEqual(layout.header,[0,0,layout.width,95]);
     assert.deepEqual(layout.controls['picker-back'],[0,0,layout.width,95]);
     assert.equal(layout.top,104);
     assert.equal(layout.first,130);
     assert.equal(layout.railTop,0);
     assert.equal(layout.rail[0],15);
     assert.deepEqual(layout.rows,[111,104,layout.width-111,layout.height-104]);
    }else{
     assert.equal(layout.header,null);
     assert.equal(Object.hasOwn(layout.controls,'picker-back'),false);
     // First row centre 37: the original MENU.scroll.senkyoku rest position.
     assert.equal(layout.top,11);
     assert.equal(layout.first,37);
     assert.equal(layout.railTop,0);
     assert.equal(layout.rail[0],15);
     assert.deepEqual(layout.rows,[111,11,layout.width-111,layout.height-11]);
    }
    assert.equal(Object.hasOwn(layout.controls,'picker-song-info'),false);
    assert.equal(Object.hasOwn(layout.controls,'picker-audio'),false);
    // 2026-12-23 voice decision (supersedes B3): sort, FILTER and the
    // Pack chip live in the left rail, not the list. Roomy stages stack
    // them below PRACTICE; short stages use the free rail gaps.
    const roomy=layout.height>=500;
    // Roomy chips fit inside the dock (fill ends at stage x 82.5):
    // FILTER/PACK 76 wide, sort 36+32 with a 10-unit gap. Short stages
    // keep the voice-decision rects (see the overflow audit).
    assert.deepEqual(layout.controls['picker-sort-type'],roomy?[4,324,36,32]:[4,172,48,22]);
    assert.deepEqual(layout.controls['picker-sort-order'],roomy?[50,324,32,32]:[56,172,48,22]);
    assert.deepEqual(layout.controls['picker-packs'],roomy?[4,368,76,32]:[36,88,70,24]);
    assert.equal(Object.hasOwn(layout.controls,'picker-filter'),isAll);
    if(isAll)assert.deepEqual(layout.controls['picker-filter'],roomy?[4,280,76,32]:[36,60,70,24]);
    const target={};
    const ctx=new Proxy(target,{get(t,key){return key==='drawImage'?undefined:t[key]??((...a)=>{
     ops.push([key,...a]);
     if(key==='fillRect')fills.push([t.fillStyle,...a]);
    });},set(t,key,value){ops.push(['set',key,value]);t[key]=value;return true;}});
    drawPicker(ctx,layout,{offset:'0',scroll:0,focus:'picker-settings',selected:-1,hovered:-1,rows:[]});
    // No blue header band at the top edge on songs, and the settings
    // focus ring still draws. On difficulty the back header paints its own
    // blue bar at stage y 0..95, full width.
    if(phase==='difficulty')
     assert.ok(fills.some(([color,...box])=>color===PICK_COLORS.blue&&box[0]===0&&box[1]===0&&box[2]===layout.width&&box[3]===95));
    else
     assert.equal(fills.some(([color,...box])=>color===PICK_COLORS.blue&&box[0]===0&&box[1]===0&&box[2]===layout.width&&box[3]===95),false);
    assert.ok(ops.some(op=>op[0]==='strokeRect'));
   }
  }
 }
});

test('the left rail is the original three pen strokes, not one polygon',()=>{
 const layout=pickerLayout(480,360,'scratch','songs'),ops=[];
 const target={};
 const ctx=new Proxy(target,{get(t,key){return key==='drawImage'?undefined:t[key]??((...a)=>ops.push([key,...a]));},
  set(t,key,value){ops.push(['set',key,value]);t[key]=value;return true;}});
 drawPicker(ctx,layout,{offset:'0',scroll:0,focus:'',selected:-1,hovered:-1,rows:[]});
 // Original MENU.draw.leftBar l~/C/ma: 15-wide diagonal+vertical with round
 // caps/joins, then the 125-wide fill. No filled polygon for the rail.
 assert.ok(ops.some(o=>o[0]==='set'&&o[1]==='lineCap'&&o[2]==='round'));
 assert.ok(ops.some(o=>o[0]==='set'&&o[1]==='lineJoin'&&o[2]==='round'));
 const width15=ops.findIndex(o=>o[0]==='set'&&o[1]==='lineWidth'&&o[2]===15);
 const stroke1=ops.findIndex((o,i)=>i>width15&&o[0]==='stroke');
 assert.ok(width15>=0&&stroke1>width15);
 assert.deepEqual(ops.slice(width15,stroke1).filter(o=>o[0]==='moveTo'||o[0]==='lineTo'),
  [['moveTo',0,120],['lineTo',80,149],['lineTo',80,360]]);
 const width125=ops.findIndex((o,i)=>i>stroke1&&o[0]==='set'&&o[1]==='lineWidth'&&o[2]===125);
 const stroke2=ops.findIndex((o,i)=>i>width125&&o[0]==='stroke');
 assert.ok(width125>stroke1&&stroke2>width125);
 assert.deepEqual(ops.slice(width125,stroke2).filter(o=>o[0]==='moveTo'||o[0]==='lineTo'),
  [['moveTo',20,187],['lineTo',20,360]]);
 // The sort base left the top-right corner with the sort chips (2026-12-23
 // voice decision): no corner strokes and no corner dot any more, so the
 // first row's capsule runs clean to the scroll rail.
 assert.equal(ops.some(o=>o[0]==='moveTo'&&o[1]===480&&o[2]===50),false);
 assert.equal(ops.some(o=>o[0]==='arc'&&o[1]===480&&o[2]===0&&o[3]===54),false);
});

test('AUTO and replay history keep their authored rail anchors',()=>{
 for(const phase of ['songs']){
  const controls=pickerLayout(480,360,'scratch',phase).controls;
  assert.deepEqual(controls['picker-auto'],[57.5,107.5,25,25]);
  assert.deepEqual(controls['picker-replay-history'],[3,60,30,30]);
 }
 // The difficulty header bar (stage y 0..95) covers their band, so they
 // leave the rail there rather than sitting invisible under the header.
 const controls=pickerLayout(480,360,'scratch','difficulty').controls;
 assert.equal(Object.hasOwn(controls,'picker-auto'),false);
 assert.equal(Object.hasOwn(controls,'picker-replay-history'),false);
});

test('scroll input maps the painted track in both viewport orientations',()=>{
 for(const mode of ['scratch','native'])for(const [w,h] of [[480,360],[390,780],[960,360]]){
  const L=pickerLayout(w,h,mode,'songs'),[top,length]=L.rail;
  const at=t=>pickerRailFraction(L,L.py+(top+length*t)*L.sy);
  for(const [input,output] of [[-.5,0],[0,0],[.5,.5],[1,1],[1.5,1]])
   assert.ok(Math.abs(at(input)-output)<1e-10);
 }
});


test('an outgoing selected capsule clears the ultra-wide Full list without delaying the authored phase',()=>{
 const L=pickerLayout(2560,1080,'native','difficulty');
 const ctx=new Proxy({}, {get(target,key){return target[key]??(()=>{});}});
 const moves=[];
 ctx.translate=(x,y)=>moves.push([x,y]);
 const authoredTravel=2000*(.6-.15)**2,plainTravel=720;
 drawPicker(ctx,L,{rows:[{name:'First',level:'3'},{name:'Second',level:'5'}],scroll:0,
  title:'Title',exiting:0,motion:{rows:plainTravel,selectedRows:authoredTravel,top:-216,left:-144,right:144}});
 assert.ok(moves.some(([x,y])=>y===0&&Math.abs(x-authoredTravel*L.rows[2]/349)<1e-9));
 assert.ok(101+authoredTravel<=L.width,'uncorrected travel leaves part visible');
 assert.ok(101+authoredTravel*L.rows[2]/349>L.width,'corrected travel clears the clip');
});

test('the two settings plates use their own stage-local input region in Full and 4:3',()=>{
 for(const [w,h,mode] of [[480,360,'scratch'],[960,540,'native'],[393,851,'native']]){
  const L=ui=>pickerLayout(w,h,mode,'songs',false,ui).controls['picker-settings'];
  assert.deepEqual(L('nelaser'),[0,0,60,50]);assert.deepEqual(L('nodenote'),[0,0,62,58]);
 }
});
test('original offset/skip/practice share their authored hit/drawing frame; NODENOTE keeps its own',()=>{
 for(const [w,h,mode] of [[480,360,'scratch'],[960,540,'native'],[393,851,'native'],[786,1702,'native']]){
  for(const phase of ['songs','difficulty']){
   const L=ui=>pickerLayout(w,h,mode,phase,false,ui);
   const source=L('nelaser'),flat=L('nodenote');
   assert.deepEqual(source.controls['offset-minus'],[0,152,20,20]);assert.deepEqual(source.controls['offset-plus'],[70,152,20,20]);
   assert.deepEqual(source.controls['picker-practice'],[5,246.5,75,15]);assert.deepEqual(source.controls['picker-skip-intro'],[5,201.5,50,15]);
   assert.deepEqual(flat.controls['offset-plus'],[63,153,26,42]);assert.deepEqual(flat.controls['picker-practice'],[4,233,80,34]);assert.deepEqual(flat.controls['picker-skip-intro'],[4,197,80,32]);
   const ops=[],ctx=new Proxy({},{get(t,k){return k==='drawImage'?undefined:t[k]??((...a)=>ops.push([k,...a]));}});
   drawPicker(ctx,source,{rows:[],title:'X',offset:'+490',skipIntro:'9999',practice:'fc',scroll:0});
   for(const f of ['picker-practice','picker-skip-intro'])assert.ok(ops.some(x=>JSON.stringify(x)===JSON.stringify(['fillRect',...source.controls[f]])));
   for(const [t,x,y] of [['+490',45,162],['9999',30,209],['sec',58.25,214],['FC',42.5,254]])assert.ok(ops.some(o=>o[0]==='fillText'&&o[1]===t&&o[2]===x&&o[3]===y),t);
  }
 }
});
