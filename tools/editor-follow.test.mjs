import test from 'node:test';
import assert from 'node:assert/strict';
import {createBeatClock,tempoBeatSpanMs} from '../web/playback-clock.mjs';
import {openChartEdit} from '../web/editor-model.mjs';

test('preview inverts tempo across zero and simultaneous markers',()=>{
 const tempo=[[4,60],[-2,150],[4,180],[8,90]],beatAt=createBeatClock(120,tempo);
 for(const beat of [-7,-2,-.1,0,.5,4,4.25,8,10]){
  const ms=Math.sign(beat)*tempoBeatSpanMs(120,tempo,Math.min(0,beat),Math.abs(beat));
  assert.ok(Math.abs(beatAt(ms)-beat)<1e-8);
 }
});
test('selection fills missing links and removes a complete chain in one undo',()=>{
 const model=openChartEdit({notes:[2,1,3].map(id=>({id,beat:id,lane:1,links:id===2?[1]:[]})),edges:[[0,1]]});
 model.selectAll();
 model.toggleSelectionLinks();
 assert.deepEqual(model.value().edges,[[0,1],[0,2]]);
 model.toggleSelectionLinks();
 assert.deepEqual(model.value().edges,[]);
 assert.deepEqual(model.value().notes[0].links,[]);
 model.undo();
 assert.equal(model.connections.length,2);
 model.undo();
 assert.deepEqual(model.value().edges,[[0,1]]);
});
test('two selected notes connect and disconnect with one link tap',()=>{
 const model=openChartEdit({notes:[
  {id:1,beat:1,lane:1,links:[]},{id:2,beat:2,lane:2,links:[]},
 ],edges:[]});
 model.select(model.notes[0]);model.select(model.notes[1],{additive:true});
 assert.equal(model.selected.size,2);
 model.toggleSelectionLinks();
 assert.deepEqual(model.value().edges,[[0,1]]);
 assert.deepEqual(model.notes[0].links,[2]);
 model.toggleSelectionLinks();
 assert.deepEqual(model.value().edges,[]);
 model.undo();
 assert.deepEqual(model.value().edges,[[0,1]]);
});
test('one selected note does not link on its own',()=>{
 const model=openChartEdit({notes:[{id:1,beat:1,lane:1,links:[]},{id:2,beat:2,lane:2,links:[]}],edges:[]});
 model.select(model.notes[0]);
 assert.equal(model.toggleSelectionLinks(),false);
 assert.deepEqual(model.value().edges,[]);
});
