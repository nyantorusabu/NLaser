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

test('model: addSlide stamps two notes + a link in one undo step',()=>{
 const editor=openChartEdit(chart([note(1,0,1)]));
 assert.equal(editor.addSlide(2,2,4,3),true);
 assert.equal(editor.notes.length,3);
 assert.equal(editor.connections.length,1);
 assert.equal(editor.canUndo,true);
 editor.undo();
 assert.equal(editor.notes.length,1);
 assert.equal(editor.connections.length,0);
 // Reuses existing endpoints instead of duplicating them.
 assert.equal(editor.addSlide(0,1,4,3),true);
 assert.equal(editor.notes.length,2);
 assert.equal(editor.connections.length,1);
 // Same cell twice, and an already-linked pair, are no-ops.
 assert.equal(editor.addSlide(2,2,2,2),false);
 assert.equal(editor.addSlide(0,1,4,3),false);
 assert.equal(editor.canUndo,true);
 editor.undo();
 assert.equal(editor.notes.length,1);
 assert.equal(editor.connections.length,0);
});

test('model: moveMany moves a group by one delta, keeping relative beats',()=>{
 const editor=openChartEdit(chart([note(1,0,1),note(2,1,2),note(3,4,3)]));
 editor.selectOnly(editor.notes[0]);editor.select(editor.notes[1],{additive:true});
 assert.equal(editor.moveMany([...editor.selected],2,1),true);
 assert.deepEqual(editor.notes.map(n=>[n.beat,n.lane]),[[2,2],[3,3],[4,3]]);
 assert.equal(editor.canUndo,true);
 editor.undo();
 assert.deepEqual(editor.notes.map(n=>[n.beat,n.lane]),[[0,1],[1,2],[4,3]]);
 // A move that would stack two notes on one cell is refused whole.
 assert.throws(()=>editor.moveMany([...editor.selected],4,2),/同じ位置/);
 assert.deepEqual(editor.notes.map(n=>[n.beat,n.lane]),[[0,1],[1,2],[4,3]]);
});

test('model: tap-toggle flips one note and keeps the rest; box select replaces unless additive',()=>{
 const editor=openChartEdit(chart([note(1,0,1),note(2,1,2),note(3,2,3),note(4,3,4)]));
 editor.selectOnly(editor.notes[0]);
 editor.select(editor.notes[1],{toggle:true});
 assert.deepEqual([...editor.selected].map(n=>n.id),[1,2]);
 editor.select(editor.notes[0],{toggle:true});
 assert.deepEqual([...editor.selected].map(n=>n.id),[2]);
 // Box select replaces: only the boxed notes stay.
 editor.selectInRect({beatMin:0,beatMax:2,laneMin:1,laneMax:2});
 assert.deepEqual([...editor.selected].map(n=>n.id),[1,2]);
 // Additive box keeps the pre-drag selection and adds the box.
 editor.selectInRect({beatMin:3,beatMax:3,laneMin:4,laneMax:4},{additive:true});
 assert.deepEqual([...editor.selected].map(n=>n.id),[1,2,4]);
});
