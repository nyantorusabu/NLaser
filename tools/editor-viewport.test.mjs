import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorViewport,editorViewportCell} from '../web/editor-stage.mjs';

test('4:3 and Full preserve the same editor dock and input geometry',()=>{
 for(const [w,h] of [[320,568],[393,873],[568,320],[844,390],[1440,900]]){
  for(const style of ['re013','ne013','nodenote']){
   const a=editorViewport(w,h,'scratch',style),v=editorViewport(w,h,'native',style);
   assert.deepEqual(v,a);
   assert.equal(v.sx,v.sy);
   assert.equal(2*v.px+v.width*v.sx,w);
   assert.equal(2*v.py+v.height*v.sy,h);
   assert.equal(v.dock.grid[2],200);
   for(let lane=1;lane<=4;lane++){
    const x=v.grid.x+v.grid.pitch*(lane-.5);
    assert.deepEqual(editorViewportCell(v,x,v.grid.y-1.25*v.grid.distance,0),{beat:1.25,lane});
   }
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
