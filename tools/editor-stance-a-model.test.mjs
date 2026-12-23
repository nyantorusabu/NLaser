import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openChartEdit,snapBeat} from '../web/editor-model.mjs';

const chart=(notes)=>({title:'T',difficulty:'EASY',bpm:120,offset:0,tempo:[],notes,edges:[]});
const note=(id,beat,lane,height=0)=>({id,beat,lane,width:1,height,links:[]});

test('model: quantizeSelected resnaps the selection to the divisor in one undo step',()=>{
 const editor=openChartEdit(chart([note(1,0.3,1),note(2,1.7,2),note(3,4,3)]));
 editor.selectOnly(editor.notes[0]);editor.select(editor.notes[1],{additive:true});
 assert.equal(editor.quantizeSelected(4),true);
 assert.deepEqual(editor.notes.map(n=>n.beat),[0.25,1.75,4]);
 assert.equal(editor.canUndo,true);
 assert.equal(editor.undo(),true);
 assert.deepEqual(editor.notes.map(n=>n.beat),[0.3,1.7,4]);
 assert.equal(editor.quantizeSelected(4),true);
 assert.deepEqual(editor.notes.map(n=>n.beat),[0.25,1.75,4]);
 // Nothing selected: no-op, no history entry.
 const plain=openChartEdit(chart([note(1,0.3,1)]));
 assert.equal(plain.quantizeSelected(4),false);
 assert.equal(plain.canUndo,false);
 // A resnap that would stack two notes on one cell is refused.
 const clash=openChartEdit(chart([note(1,0.24,1),note(2,0.26,1)]));
 clash.selectAll();
 assert.throws(()=>clash.quantizeSelected(4),/同じ位置/);
});

test('model: mirrorSelected flips lanes across the centre',()=>{
 const editor=openChartEdit(chart([note(1,1,1),note(2,2,4),note(3,3,2)]));
 editor.selectAll();
 assert.equal(editor.mirrorSelected(),true);
 assert.deepEqual(editor.notes.map(n=>n.lane),[4,1,3]);
 assert.equal(editor.undo(),true);
 assert.deepEqual(editor.notes.map(n=>n.lane),[1,4,2]);
});

test('model: addHold places a hold in one undo step and refuses occupied cells',()=>{
 const editor=openChartEdit(chart([note(1,0,1)]));
 assert.equal(editor.addHold(2,2,90),true);
 const hold=editor.at(2,2);
 assert.equal(hold.height,90);
 assert.equal(editor.canUndo,true);
 assert.equal(editor.undo(),true);
 assert.equal(editor.at(2,2),undefined);
 assert.equal(editor.addHold(0,1,10),false);
 assert.throws(()=>editor.addHold(3,3,-1),/範囲外/);
 assert.equal(editor.addHold(3,3,0),true);
 assert.equal(editor.at(3,3).height,0);
});
