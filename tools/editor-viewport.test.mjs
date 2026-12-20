import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorViewport,editorViewportCell} from '../web/editor-stage.mjs';

test('Scratch letterboxes and Full stretches the same authored editor geometry',()=>{
 for(const [w,h] of [[390,844],[844,390]]){
  const scratch=editorViewport(w,h,'scratch'),full=editorViewport(w,h,'full');
  assert.deepEqual(scratch.dock,full.dock);
  assert.equal(scratch.sx,scratch.sy);
  assert.equal(full.px,0);assert.equal(full.py,0);
  assert.equal(full.sx,w/480);assert.equal(full.sy,h/360);
  assert.deepEqual(full.dock.grid,[240,0,200,360]);
  assert.deepEqual(editorViewportCell(full,315,215),{beat:1.25,lane:2});
 }
});
test('Native reflows tools and preserves beat/input alignment in both orientations',()=>{
 for(const [w,h] of [[320,568],[393,873],[568,320],[844,390],[1440,900]]){
  const v=editorViewport(w,h,'native'),{sx,sy,dock,grid,width,height}=v;
  const [left,top,fieldWidth,fieldHeight]=dock.grid;
  assert.equal(sx,sy);assert.equal(v.px,0);assert.equal(v.py,0);
  assert.equal(left,grid.x);assert.equal(top,grid.top);assert.equal(fieldHeight,height-top);
  assert.ok(fieldWidth>w/sx*.54);
  const contained=([x,y,w,h])=>x>=0&&y>=0&&x+w<=width+1e-9&&y+h<=height+1e-9;
  for(const id of ['back','save','move','note','earlier','later','recording','mods']){
   const [x,y,tw,th]=dock[id];
   assert.ok(contained(dock[id]),id);
   assert.ok(tw*sx>=44&&th*sy>=44,id);
   assert.ok(x+tw<=left||x>=left+fieldWidth||y+th<=top||y>=top+fieldHeight,id);
  }
  for(let lane=1;lane<=4;lane++){
   const x=left+grid.pitch*(lane-.5);
   assert.deepEqual(editorViewportCell(v,x,grid.y-1.25*grid.distance,0),{beat:1.25,lane});
   assert.deepEqual(editorViewportCell(v,x,grid.y-.25*grid.distance,5),{beat:5.25,lane});
  }
  assert.equal(editorViewportCell(v,left-1,grid.y),null);
  assert.equal(editorViewportCell(v,left+1,top-1),null);
  assert.equal(editorViewportCell(v,left+fieldWidth,grid.y),null);
 }
});

test('narrow Native moves additional editor tools to a second row with no overlap',()=>{
 const {dock,width}=editorViewport(250,460,'native');
 const used=['back','save','move','note','recording','mods'].map(key=>dock[key]);
 assert.ok(dock.mods[1]>dock.back[1]);
 for(const [i,[x,y,w,h]] of used.entries()){
  assert.ok(x+w<=width&&y+h<=dock.grid[1]);
  for(const [X,Y,W,H] of used.slice(0,i))assert.ok(x+w<=X||X+W<=x||y+h<=Y||Y+H<=y);
 }
});

test('recovered zoom and division map pointer coordinates to the same editable beat',()=>{
 for(const mode of ['scratch','full','native'])for(const distance of [10,90,1000]){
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
