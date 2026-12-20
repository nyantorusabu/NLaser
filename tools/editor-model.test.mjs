import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorCell,openChartEdit} from '../web/editor-model.mjs';
const chart=()=>({title:'Editor fixture',difficulty:'easy',level:'1',originalId:13,catalogueRevision:'untouched',
 bpm:120,offset:0,tempo:[[4,140]],speed:[[8,-1]],camera:[['foo']],colors:[['bar']],guides:[['baz']],
 notes:[{id:1,beat:2,lane:1,width:1,height:0,links:[3]},{id:2,beat:3,lane:2,width:1,height:0,links:[]},
 {id:3,beat:4,lane:2,width:1,height:0,links:[]}],edges:[[0,2]]});
test('uses the original quarter-beat placement and preserves source/chart link structure',()=>{
 const source=chart(),editor=openChartEdit(source);
 assert.deepEqual(editorCell(315,215),{beat:1.25,lane:2});assert.equal(editorCell(180,215),null);
 assert.equal(editor.dirty,false);editor.toggle(1.25,2);assert.equal(editor.dirty,true);
 assert.deepEqual(editor.value().edges,[[1,3]]);assert.deepEqual(editor.value().notes[1].links,[3]);
 assert.equal(editor.value().originalId,undefined);assert.equal(source.originalId,13);assert.equal(source.notes.length,3);
 for(const key of ['tempo','speed','camera','colors','guides'])assert.deepEqual(editor.value()[key],source[key]);
 editor.toggle(1.25,2);assert.deepEqual(editor.value().edges,[[0,2]]);editor.saved();assert.equal(editor.dirty,false);
});
test('does not mutate a linked head or tail but can move and remove standalone notes',()=>{
 const editor=openChartEdit(chart());
 assert.throws(()=>editor.toggle(2,1),/リンク中/);assert.throws(()=>editor.move(editor.at(4,2),1,2),/リンク中/);
 editor.move(editor.at(3,2),1,4);assert.deepEqual(editor.value().edges,[[1,2]]);
 editor.toggle(1,4);assert.deepEqual(editor.value().edges,[[0,1]]);
 const value={...chart(),edges:[],notes:[{id:1,beat:1,lane:1,width:1,height:0,links:[]}]};
 assert.throws(()=>openChartEdit(value).toggle(1,1),/最後/);
});

test('keeps the original relative order of chart rows in non-monotone input',()=>{
 const source=chart();
 source.notes=[source.notes[2],source.notes[0],source.notes[1]];
 source.edges=[[1,0]];
 const editor=openChartEdit(source);editor.toggle(3.5,3);
 assert.deepEqual(editor.value().notes.filter(n=>n.id<=3).map(n=>n.id),[3,1,2]);
 assert.deepEqual(editor.value().edges,[[2,1]]);
});
