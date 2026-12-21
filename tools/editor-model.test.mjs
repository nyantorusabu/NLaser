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
test('linked notes are fully editable and removals keep the remaining links consistent',()=>{
 const source=chart(),editor=openChartEdit(source);
 // A linked head can be moved: its outgoing link follows the note object.
 assert.equal(editor.move(editor.at(2,1),1,4),true);
 assert.deepEqual(editor.value().edges,[[0,2]]);assert.deepEqual(editor.at(1,4).links,[3]);
 assert.equal(editor.undo(),true);assert.deepEqual(editor.value().edges,[[0,2]]);
 // Deleting a linked head removes its connection and the stale id in the draft, undo restores it.
 assert.equal(editor.toggle(2,1),true);
 assert.equal(editor.notes.length,2);assert.deepEqual(editor.value().edges,[]);
 assert.equal(editor.undo(),true);assert.equal(editor.notes.length,3);assert.deepEqual(editor.value().edges,[[0,2]]);
 // Moving a linked tail keeps the edge and ordering.
 assert.equal(editor.move(editor.at(4,2),1,2),true);
 assert.equal(editor.value().edges.length,1);assert.deepEqual(editor.value().edges,[[1,0]]);
 // The final note may be removed, producing a valid empty draft.
 const single=openChartEdit({...chart(),edges:[],notes:[{id:1,beat:1,lane:1,width:1,height:0,links:[]}]});
 assert.equal(single.toggle(1,1),true);assert.deepEqual(single.value().notes,[]);assert.deepEqual(single.value().edges,[]);
 assert.equal(single.undo(),true);assert.equal(single.notes.length,1);
});
test('keeps the original relative order of chart rows in non-monotone input',()=>{
 const source=chart();
 source.notes=[source.notes[2],source.notes[0],source.notes[1]];
 source.edges=[[1,0]];
 const editor=openChartEdit(source);editor.toggle(3.5,3);
 assert.deepEqual(editor.value().notes.filter(n=>n.id<=3).map(n=>n.id),[3,1,2]);
 assert.deepEqual(editor.value().edges,[[2,1]]);
});
test('empty drafts open and metadata, note attributes, links and events edit with undo',()=>{
 const editor=openChartEdit({title:'Blank',difficulty:'NORMAL',level:'1',bpm:120,offset:0,
  tempo:[],speed:[],colors:[],camera:[],guides:[],notes:[],edges:[],missingLinks:0});
 assert.equal(editor.notes.length,0);assert.equal(editor.dirty,false);
 assert.equal(editor.updateMeta({title:'  My Song ',difficulty:'HARD',level:'12',bpm:150,offset:-20}),true);
 assert.equal(editor.value().title,'My Song');assert.equal(editor.value().bpm,150);assert.equal(editor.value().offset,-20);
 assert.throws(()=>editor.updateMeta({bpm:0}),/BPM/);assert.throws(()=>editor.updateMeta({title:'a/b'}),/スラッシュ/);
 assert.equal(editor.undo(),true);assert.equal(editor.value().title,'Blank');
 // add two notes, edit attributes and link/branch/unlink them
 editor.toggle(1,1);editor.toggle(3,2);editor.toggle(5,3);
 const [a,b,c]=editor.notes;
 assert.equal(a.id,1);assert.equal(b.id,2);assert.equal(c.id,3);
 assert.equal(editor.updateNote(a,{width:1.5,height:4}),true);
 assert.equal(a.width,1.5);assert.equal(a.height,4);assert.throws(()=>editor.updateNote(a,{width:0}),/幅/);
 assert.equal(editor.updateNote(a,{beat:1.5,lane:2}),true);assert.equal(a.beat,1.5);
 assert.equal(editor.linkNotes(a,b),true);assert.equal(editor.linkNotes(a,c),true);
 assert.deepEqual(editor.value().edges.length,2); // branch from a to b and c
 assert.equal(editor.unlinkNotes(a,b),true);assert.deepEqual(a.links,[3]);assert.equal(editor.value().edges.length,1);
 assert.equal(editor.setLinks(a,[b.id]),true);assert.deepEqual(a.links,[2]);assert.equal(editor.value().edges.length,1);
 assert.throws(()=>editor.setLinks(a,[999]),/見つかりません/);
 // events: BPM, speed jump/stop/reverse, camera, color, guide
 assert.equal(editor.addEvent('tempo',[8,180]),true);
 assert.equal(editor.addEvent('speed',[4,0]),true);assert.equal(editor.addEvent('speed',[2,99999]),true);
 assert.equal(editor.addEvent('camera',['6','1','abs']),true);
 assert.equal(editor.addEvent('colors',['7','3','null','255','0']),true);
 assert.equal(editor.addEvent('guides',['9','2','7','1']),true);
 assert.deepEqual(editor.events().speed,[[2,99999],[4,0]]);
 assert.equal(editor.updateEvent('speed',0,[2,-1]),true);assert.equal(editor.events().speed[0][1],-1);
 assert.equal(editor.removeEvent('camera',0),true);assert.deepEqual(editor.events().camera,[]);
 assert.throws(()=>editor.addEvent('tempo',[1,0]),/BPM/);
 assert.throws(()=>editor.addEvent('camera',['1','a/b']),/使えない文字/);
 // undo covers events as well
 assert.equal(editor.undo(),true);assert.deepEqual(editor.events().camera,[['6','1','abs']]);
 const value=editor.value();assert.equal(value.tempo.length,1);assert.equal(value.speed.length,2);
 assert.equal(value.guides.length,1);assert.equal(value.colors.length,1);
});
test('removeAllNotes clears notes and links but can be undone',()=>{
 const editor=openChartEdit(chart());
 assert.equal(editor.removeAllNotes(),true);
 assert.equal(editor.notes.length,0);assert.deepEqual(editor.value().edges,[]);
 assert.equal(editor.undo(),true);assert.equal(editor.notes.length,3);assert.deepEqual(editor.value().edges,[[0,2]]);
});
