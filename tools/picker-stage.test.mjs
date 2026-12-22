import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickerLayout,drawPicker,PICK_COLORS,pickerEntrance,difficultyExit,pickerRailFraction} from '../web/picker-stage.mjs';
test('Scratch row definitions keep each mode’s coordinate transform',()=>{
 for(const [mode,w,h] of [['scratch',480,360],['native',390,780],['native',844,390]]){
  const l=pickerLayout(w,h,mode,'difficulty');
  assert.equal(l.rows[0],l.edge+111);
  assert.equal(l.rows[0]+l.rows[2],l.right);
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
  title:'あそびかた / HOWTO',offset:'+350',scroll:0,focus:'',selected:-1,hovered:-1,
  rows:[{name:'START!',level:'–'},{name:'MODをつくろう',level:'–'}],
 });
 assert.ok(ops.some(x=>x[0]==='rect'&&x[2]===104&&x[3]===460));
 for(const y of [130,190])assert.ok(ops.some(x=>x[0]==='arc'&&x[1]===136&&x[2]===y&&x[3]===25));
 assert.ok(ops.some(x=>x[0]==='fillText'&&x[1]==='START!'&&x[2]===230));
 assert.equal(PICK_COLORS.blue,'#aaccff');
});

test('entry uses the original 0.6-second quadratic offsets and retains the adjacent rail',()=>{
 const ms=[0,300,600], sample=(phase,from)=>ms.map(t=>pickerEntrance(phase,from,t));
 assert.deepEqual(sample('difficulty','songs'),[
  {rows:360,top:-216,left:0,right:144},{rows:90,top:-54,left:0,right:36},null,
 ]);
 assert.deepEqual(sample('difficulty','player')[1],{rows:90,top:-54,left:-36,right:36});
 assert.deepEqual(sample('songs','difficulty')[1],{rows:90,top:0,left:0,right:36});
 assert.deepEqual(sample('songs','title')[1],{rows:90,top:0,left:-36,right:36});
 assert.equal(pickerEntrance('packs','songs',1),null);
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

test('only the arrow in the song header returns; packs have no header',()=>{
 for(const [w,h,mode] of [[480,360,'scratch'],[390,780,'full'],[844,390,'full']]){
  for(const phase of ['packs','songs','difficulty']){
   const layout=pickerLayout(w,h,mode,phase),ops=[],fills=[];
   assert.equal(Object.hasOwn(layout.controls,'pick-back'),phase!=='packs');
   assert.equal(Object.hasOwn(layout.controls,'picker-packs'),false);
   assert.equal(Object.hasOwn(layout.controls,'picker-audio'),false);
   assert.equal(layout.top,phase==='packs'?11:104);
   if(phase==='packs'){
    assert.equal(layout.header,null);
    assert.equal(layout.railTop,0);
   }else{
    assert.deepEqual(layout.header,[0,0,layout.width,95]);
    assert.deepEqual(layout.controls['pick-back'],[64,8,86,70]);
    assert.equal(layout.railTop,95);
   }
   const ctx=new Proxy({}, {get(t,key){return key==='drawImage'?undefined:t[key]??((...a)=>{
    ops.push([key,...a]);
    if(key==='fillRect')fills.push([t.fillStyle,...a]);
   });}});
   drawPicker(ctx,layout,{title:phase==='packs'?'パック':'Title',offset:'0',scroll:0,focus:'pick-back',selected:-1,hovered:-1,rows:[]});
   assert.equal(ops.some(op=>op[0]==='strokeRect'),phase!=='packs');
   assert.equal(fills.some(([color,...box])=>color===PICK_COLORS.blue&&box[0]===0&&box[1]===0&&box[3]===95&&box[2]===layout.width),phase!=='packs');
  }
 }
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
 assert.ok(101+authoredTravel<=L.right,'uncorrected travel leaves part visible');
 assert.ok(101+authoredTravel*L.rows[2]/349>L.right,'corrected travel clears the clip');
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
