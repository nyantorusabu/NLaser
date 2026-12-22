import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as model from '../web/editor-model.mjs';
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

test('typed event rows round-trip chart.txt strings: tempo speed camera colors guides',()=>{
 const {parseEventRow,serializeEventRow,validateEventRow}=model;
 // tempo / speed: numbers, rounded to 3 decimals
 assert.deepEqual(parseEventRow('tempo',['4','140']),{kind:'tempo',beat:4,bpm:140});
 assert.deepEqual(serializeEventRow('tempo',{kind:'tempo',beat:4.0004,bpm:139.9996}),[4,140]);
 assert.deepEqual(serializeEventRow('speed',{kind:'speed',beat:2.12345,speed:-1.5}),[2.123,-1.5]);
 assert.deepEqual(validateEventRow('tempo',{kind:'tempo',beat:1,bpm:120}),{kind:'tempo',beat:1,bpm:120});
 assert.throws(()=>validateEventRow('tempo',{kind:'tempo',beat:1,bpm:0}),/BPM/);
 assert.throws(()=>validateEventRow('tempo',{kind:'tempo',beat:10001,bpm:120}),/拍/);
 assert.throws(()=>validateEventRow('speed',{kind:'speed',beat:1,speed:1e101}),/速度/);
 // camera move keeps 6 axes, abs/res trim trailing zeroes and preserve mode
 const move=parseEventRow('camera',['1.5','0.25','1','2.0004','3','4','5','6']);
 assert.deepEqual(move,{kind:'camera',beat:1.5,length:0.25,mode:'move',values:[1,2,3,4,5,6]});
 assert.deepEqual(serializeEventRow('camera',move),['1.5','0.25','1','2','3','4','5','6']);
 const abs=parseEventRow('camera',['6','1','abs']);
 assert.deepEqual(serializeEventRow('camera',abs),['6','1','abs']);
 const absShort=parseEventRow('camera',['6','1','abs','10.5','20']);
 assert.deepEqual(absShort.values,[10.5,20,0,0,0,0]);
 assert.deepEqual(serializeEventRow('camera',absShort),['6','1','abs','10.5','20']);
 const res=parseEventRow('camera',['0','1','res']);
 assert.equal(res.mode,'res');assert.deepEqual(serializeEventRow('camera',res),['0','1','res']);
 assert.deepEqual(serializeEventRow('camera',{kind:'camera',beat:0,length:1,mode:'res',values:[0,0,0,0,0,0]}),['0','1','res']);
 // colors: decimal INT (alpha in the top byte) and null/clear/res
 const col=parseEventRow('colors',['0','0','16185341','111','null']);
 assert.deepEqual(col.bg,{kind:'int',value:16185341});
 assert.deepEqual(col.lane,{kind:'int',value:111});
 assert.deepEqual(col.notes,{kind:'null'});
 assert.deepEqual(serializeEventRow('colors',col),['0','0','16185341','111','null']);
 assert.deepEqual(serializeEventRow('colors',{kind:'colors',beat:2,length:3,bg:{kind:'clear'},lane:{kind:'res'},notes:{kind:'int',value:16777215}}),
  ['2','3','clear','res','16777215']);
 // guides: lane 0.5..4.5, height 0..100, 1-based comma links
 const guide=parseEventRow('guides',['7','2','10','1']);
 assert.deepEqual(guide,{kind:'guides',beat:7,lane:2,height:10,links:[1]});
 assert.deepEqual(serializeEventRow('guides',guide),['7','2','10','1']);
 assert.deepEqual(serializeEventRow('guides',{kind:'guides',beat:8,lane:3.5,height:0,links:[]}),['8','3.5','0','null']);
 assert.throws(()=>validateEventRow('guides',{kind:'guides',beat:1,lane:4.6,height:0,links:[]}),/レーン/);
 assert.throws(()=>validateEventRow('guides',{kind:'guides',beat:1,lane:2,height:101,links:[]}),/高さ/);
 assert.throws(()=>validateEventRow('camera',{kind:'camera',beat:0,length:1,mode:'move',values:[10000,0,0,0,0,0]}),/カメラ/);
});

test('hex / HSV / colour token conversions match the Re:LASER colour integer',()=>{
 const {colorIntToHex,hsvToInt,intToHsv,parseColorInput,intToHexRgb,hexToColorInt}={
  colorIntToHex:model.intToHexRgb,hsvToInt:model.hsvToInt,intToHsv:model.intToHsv,
  parseColorInput:model.parseColorInput,intToHexRgb:model.intToHexRgb,hexToColorInt:model.hexToColorInt,
 };
 assert.equal(intToHexRgb(0xffffffff),'#ffffff');
 assert.equal(intToHexRgb(0xff112233),'#112233');
 assert.equal(intToHexRgb(0x80112233),'#11223380');
 assert.equal(hexToColorInt('#ff0000'),0xffff0000);
 assert.equal(hexToColorInt('#00ff0080'),0x8000ff00);
 assert.throws(()=>hexToColorInt('#12345'),/色/);
 // HSV sliders: H 0..360, S/V 0..255 -> int; round trip at full saturation/value
 assert.equal(hsvToInt(240,255,255),0xff0000ff);
 assert.equal(hsvToInt(0,255,255),0xffff0000);
 assert.equal(hsvToInt(0,0,255),0xffffffff);
 assert.equal(hsvToInt(120,255,255),0xff00ff00);
 const hsv=intToHsv(0xffff0000);assert.equal(hsv.h,0);assert.equal(hsv.s,255);assert.equal(hsv.v,255);assert.equal(hsv.alpha,255);
 const blue=intToHsv(0xff0000ff);assert.equal(Math.round(blue.h),240);
 assert.deepEqual(parseColorInput('#ffffff'),{kind:'int',value:0xffffffff});
 assert.deepEqual(parseColorInput('null'),{kind:'null'});
 assert.deepEqual(parseColorInput('clear'),{kind:'clear'});
 assert.deepEqual(parseColorInput('res'),{kind:'res'});
 assert.deepEqual(parseColorInput('16185341'),{kind:'int',value:16185341});
 assert.deepEqual(model.parseColorToken('255'),{kind:'int',value:255});
 assert.throws(()=>parseColorInput('xyz'),/色/);
});

test('model event API: setEvent/addEventObj/moveEventBeat/setEventColor/toggleTempoAt and one-button links',()=>{
 const editor=openChartEdit({title:'API',difficulty:'N',bpm:120,offset:0,tempo:[],speed:[],camera:[],colors:[],guides:[],notes:[],edges:[]});
 assert.equal(editor.addEventObj('camera',{kind:'camera',beat:4,length:1,mode:'move',values:[0,0,0,0,0,0]}),true);
 assert.equal(editor.addEventObj('colors',{kind:'colors',beat:2,length:1,bg:{kind:'null'},lane:{kind:'null'},notes:{kind:'null'}}),true);
 assert.equal(editor.addEventObj('tempo',{kind:'tempo',beat:8,bpm:150}),true);
 assert.deepEqual(editor.events().camera,[['4','1','0','0','0','0','0','0']]);
 assert.equal(editor.setEventColor('colors',0,'bg',{kind:'int',value:0xffff0000}),true);
 assert.deepEqual(editor.events().colors[0],['2','1','4294901760','null','null']);
 assert.equal(editor.moveEventBeat('tempo',0,3),true);
 assert.deepEqual(editor.events().tempo,[[3,150]]);
 assert.equal(editor.toggleTempoAt(3,120),true);assert.deepEqual(editor.events().tempo,[]);
 assert.equal(editor.toggleTempoAt(6,180),true);assert.deepEqual(editor.events().tempo,[[6,180]]);
 editor.toggle(1,1);editor.toggle(2,2);editor.toggle(3,3);
 const [a,b,c]=editor.notes;
 // one-button toggle link: add, remove, clear all links touching the note
 assert.equal(editor.toggleNoteLink(a,b),true);assert.equal(editor.value().edges.length,1);
 assert.equal(editor.toggleNoteLink(b,a),true);assert.equal(editor.value().edges.length,0);
 assert.equal(editor.toggleNoteLink(a,b),true);assert.equal(editor.toggleNoteLink(a,c),true);assert.equal(editor.value().edges.length,2);
 assert.equal(editor.clearLinks(a),true);assert.equal(editor.value().edges.length,0);
 assert.deepEqual(a.links,[]);
});
