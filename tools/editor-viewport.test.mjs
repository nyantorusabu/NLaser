import {classicGuideCell,selectionNeeded} from '../web/editor-stage.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorViewport,editorViewportCell} from '../web/editor-stage.mjs';

test('Full anchors the editor dock and usable lanes to the actual viewport without stretching',()=>{
 for(const [w,h] of [[320,568],[393,873],[568,320],[844,390],[1440,900]]){
  for(const style of ['re013']){
   const a=editorViewport(w,h,'scratch',style),v=editorViewport(w,h,'native',style);
   assert.equal(v.px,0);assert.equal(v.py,0);
   assert.deepEqual(v.dock.save,a.dock.save);
   assert.equal(v.dock.grid[0]+v.dock.grid[2],v.width-(v.width>=565?72:40));
   assert.equal(v.dock.grid[3],v.height);
   assert.equal(v.grid.y,v.height-30);
   assert.ok(v.grid.pitch>=a.grid.pitch);
   assert.equal(v.grid.distance,a.grid.distance);
   assert.equal(v.sx,v.sy);
   assert.ok(Math.abs(v.width*v.sx-w)<1e-8);
   assert.ok(Math.abs(v.height*v.sy-h)<1e-8);
   assert.ok(v.dock.grid[2]>=200);
   for(let lane=1;lane<=4;lane++){
    const x=v.grid.x+v.grid.pitch*(lane-.5);
    assert.deepEqual(editorViewportCell(v,x,v.grid.y-1.25*v.grid.distance,0),{beat:1.25,lane});
   }
  }
 }
});
test('wide Re:013 Full uses its added canvas for the real, non-distorted editor and event gutters',()=>{
 for(const [w,h] of [[844,390],[1280,720],[640,360],[1920,1080]]) {
  const v=editorViewport(w,h,'native','re013');
  const a=editorViewport(w,h,'scratch','re013');
  assert.deepEqual(v.dock.grid,[293,0,v.width-72-293,v.height]);
  assert.equal(v.grid.distance,a.grid.distance);
  assert.equal(v.grid.y,a.grid.y);
  assert.ok(v.dock.grid[2]>a.dock.grid[2]);
  assert.ok(293+(v.grid.pitch/2)-110<(v.width-240)+25-110);
  const [ex,,,eh]=v.dock.earlier,[lx,ly,lw,lh]=v.dock.later;
  assert.equal(ex,v.width-46);assert.equal(lx,ex);
  assert.equal(eh,44);assert.equal(lh,44);assert.equal(lw,44);
  assert.equal(ly+lh,v.height);
  assert.ok(ex-(v.dock.grid[0]+v.dock.grid[2])>23,'color event column has independent space');
  for(const lane of [1,2,3,4]){
   const x=v.grid.x+(lane-.5)*v.grid.pitch;
   assert.deepEqual(editorViewportCell(v,x,v.grid.y-2*v.grid.distance,0),{beat:2,lane});
  }
 }
});
test('Full workspaces grow uniformly at the same ratio; Re:013 and Ne:013 share the authored 4:3 canvas',()=>{
 for(const style of ['re013','ne013']){
  for(const [w,h] of [[393,851],[640,360],[480,360]]){
   const a=editorViewport(w,h,'native',style),b=editorViewport(w*2,h*2,'native',style);
   assert.equal(a.sx,a.sy);assert.equal(b.sx,2*a.sx);
   assert.deepEqual(a.dock,b.dock);assert.deepEqual(a.grid,b.grid);
   if(w===480){assert.deepEqual(a.dock,editorViewport(w,h,'scratch',style).dock);continue;}
   if(style!=='re013'){
    assert.ok(a.dock.grid[2]>a.width*.54);
    assert.equal(a.dock.grid[3]+a.dock.grid[1],a.height);
    const [left,,span]=a.dock.grid;
    for(let lane=1;lane<=4;lane++){
     assert.deepEqual(editorViewportCell(a,left+span*(lane-.5)/4,a.grid.y-1.25*a.grid.distance,0),{beat:1.25,lane});
    }
   }
  }
 }
});
test('one pixel near 4:3 cannot reshuffle the Full toolbar or squeeze its staff',()=>{
 for(const style of ['re013','ne013']){
  const source=editorViewport(480,360,'scratch',style);
  for(const [w,h] of [[479,360],[481,360],[480,359],[480,361],[960,721]]){
   const v=editorViewport(w,h,'native',style);assert.deepEqual(v.dock.back,source.dock.back);
   assert.equal(v.grid.pitch,source.grid.pitch);assert.equal(v.grid.distance,source.grid.distance);
   assert.equal(v.px,0);assert.equal(v.py,0);
  }
 }
});
test('recovered zoom and division map pointer coordinates to the same editable beat',()=>{
 for(const mode of ['scratch','native'])for(const distance of [10,90,1000]){
  const v=editorViewport(844,390,mode,distance);
  assert.equal(v.grid.distance,distance);
  const divide=16,beat=5+1/divide;
  const x=v.grid.x+1.5*v.grid.pitch;
  const y=v.grid.y-distance/divide;
  assert.deepEqual(editorViewportCell(v,x,y,5,divide),{beat,lane:2});
  for(const id of ['zoom','snap']){
   const [rx,ry,rw,rh]=v.dock[id], [gx,gy,gw,gh]=v.dock.grid;
   assert.ok(rw>0&&rh>0&&rx>=0&&ry>=0&&rx+rw<=v.width&&ry+rh<=v.height,id);
   assert.ok(rx+rw<=gx||rx>=gx+gw||ry+rh<=gy||ry>=gy+gh,id);
  }
 }
});

test('craft buttons are honestly disabled without a selection',()=>{
 for(const id of ['craftResizeMinus','craftResizePlus','craftRotate','craftBend','craftSubdivide','craftRandom','craftFlip','gridFit'])
  assert.equal(selectionNeeded(id),1,id);
 assert.equal(selectionNeeded('craftIntersect'),2);
 for(const id of ['note','move','undo','redo','save','link','guide','meta'])assert.equal(selectionNeeded(id),0,id);
});

test('classic Guide uses authored fractional lanes and never overlaps another tool',()=>{
 for(const [width,height] of [[480,360],[412,915],[915,412],[390,260]])for(const mode of ['scratch','native']){
  const g=editorViewport(width,height,mode,'re013'),{dock}=g;
  for(const key of ['guide','link','guideHeight','move']){
   const [x,y,w,h]=dock[key];
   for(const [id,[a,b,c,d]] of Object.entries({...dock,export:g.exportBox})){
    if(id===key||['confirm','discard','outside','more'].includes(id))continue;
    assert.ok(x+w<=a||a+c<=x||y+h<=b||b+d<=y,[mode,width,height,key,id].join('/'));
   }
  }
 }
 assert.deepEqual(classicGuideCell({inField:true,lane:2.13,beat:1/3},3),{lane:2.125,beat:.333});
 assert.deepEqual(classicGuideCell({inField:true,lane:4.499,beat:1.75},4),{lane:4.5,beat:1.75});
 assert.deepEqual(classicGuideCell({inField:true,lane:3.72,beat:-1/3},3,3.6),{lane:3.725,beat:-.333});
 assert.deepEqual(classicGuideCell({inField:true,lane:4.499,beat:0},4,3.53),{lane:4.5,beat:0});
 assert.equal(classicGuideCell({inField:false,lane:2,beat:0},4),null);
});

test('Ne:013 shows the guide tool and its height slider without overlapping another tool',()=>{
 for(const [width,height] of [[480,360],[412,915],[915,412]])for(const mode of ['scratch','native']){
  for(const guideMode of ['note','guide']){
   const v=editorViewport(width,height,mode,'ne013',90,guideMode),{dock}=v;
   for(const key of ['guide','guideHeight']){
    if(guideMode==='note'&&key==='guideHeight')continue;
    const [x,y,w,h]=dock[key];
    assert.ok(w>0&&h>0,[mode,width,height,guideMode,key].join('/'));
    for(const [id,[a,b,c,d]] of Object.entries({...dock,export:v.exportBox})){
     if(id===key||['confirm','discard','outside','more','grid'].includes(id))continue;
     assert.ok(x+w<=a||a+c<=x||y+h<=b||b+d<=y,[mode,width,height,guideMode,key,id].join('/'));
    }
   }
  }
 }
});


test('NODENOTE style has its own structure: ink header, grid rows, bands, info bar, 7 slots and craft',()=>{
 for(const [w,h,portrait] of [[412,915,true],[915,412,false],[480,360,false]]){
  const v=editorViewport(w,h,'native','nodenote');
  assert.equal(v.node,true);
  assert.equal(v.portrait,portrait);
  // header buttons (play / undo / redo / back) sit inside the top header
  for(const id of ['back','undo','redo','playHere','playStart'])assert.ok(v.dock[id][1]<=1&&v.dock[id][3]>0,id);
  // X grid and Y grid rows with their +/- controls
  assert.ok(v.dock.xMinus[0]<v.dock.xGrid[0]&&v.dock.xGrid[0]<v.dock.xPlus[0]);
  assert.ok(v.dock.xMinus[1]<v.dock.yMinus[1]);
  assert.ok(v.dock.gridFit[0]>v.dock.xGrid[0]&&v.dock.gridReset[0]>v.dock.gridFit[0]);
  // left bands exist left of the edit grid and do not overlap it
  for(const id of ['bandTempo','bandSpeed','bandCamera','bandColors','bandGuides']){
   const [bx,by,bw,bh]=v.dock[id],gx=v.dock.grid[0];
   assert.ok(bx+bw<=gx+1e-6,id);
   assert.ok(by>=v.dock.grid[1]-1e-6&&by+bh<=v.dock.grid[1]+v.dock.grid[3]+1e-6,id);
  }
  // 7 slots + craft
  for(const id of ['note','move','selectNotes','copyNotes','pasteNotes','link','guide']){
   const [x,y,sw,sh]=v.dock[id];
   assert.ok(sw>0&&sh>0,id);
  }
  for(const id of ['craftResizeMinus','craftResizePlus','craftRotate','craftBend','craftSubdivide','craftIntersect','craftRandom','craftFlip']){
   assert.ok(v.dock[id][2]>0&&v.dock[id][3]>0,id);
  }
  // A tap inside the edit grid maps to lane 1..4 / beat coordinates.
  const [left,,span]=v.dock.grid;
  for(let lane=1;lane<=4;lane++){
   assert.deepEqual(editorViewportCell(v,left+span*(lane-.5)/4,v.grid.y-1.25*v.grid.distance,0),{beat:1.25,lane});
  }
  // Every tested tool stays inside the logical viewport, and a 44-unit target is >=44 CSS px on a phone.
  for(const id of ['meta','inspect','events','playHere','playStart','save','back','undo','redo']){
   const [x,y,bw,bh]=v.dock[id];
   assert.ok(x>=0&&y>=0&&x+bw<=v.width+1e-6&&y+bh<=v.height+1e-6,id);
  }
 }
 const phone=editorViewport(412,915,'native','nodenote');
 for(const id of ['meta','inspect','events','playHere','playStart']){
  const [,,bw,bh]=phone.dock[id];
  assert.ok(bw*phone.sx>=44-1e-6&&bh*phone.sy>=44-1e-6,id+' touch target');
 }
});
