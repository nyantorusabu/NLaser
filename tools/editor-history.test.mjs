import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openChartEdit,parseNoteClipboard,serializeNoteClipboard,CLIPBOARD_FORMAT,EDIT_GRID} from '../web/editor-model.mjs';
import {editorViewport,editorGraphCell,editorViewportCell,graphLaneGrid,snapGraphLane} from '../web/editor-stage.mjs';
import {createStylePreferences,EDIT_STYLE_KEY,normalizeEditStyle,readEditStyle} from '../web/style-preferences.mjs';

const linkedChart=()=>({title:'Linked fixture',difficulty:'EASY',level:'1',originalId:7,catalogueRevision:'untouched',
 bpm:120,offset:0,tempo:[[4,140]],speed:[[8,-1]],camera:[['foo']],colors:[['bar']],guides:[['baz']],modSources:[],
 notes:[{id:1,beat:1,lane:1,width:1,height:0,links:[3]},{id:2,beat:2,lane:2,width:1,height:0,links:[]},
  {id:3,beat:3,lane:1,width:1,height:0,links:[]},{id:4,beat:4,lane:3,width:1,height:0,links:[]}],
 edges:[[0,2]]});

test('undo/redo restores notes, links, mods and selection, and Save is a history boundary',()=>{
 const source=linkedChart(),editor=openChartEdit(source);
 assert.equal(editor.dirty,false);assert.equal(editor.canUndo,false);assert.equal(editor.canRedo,false);
 editor.toggle(2,4);assert.equal(editor.dirty,true);assert.equal(editor.canUndo,true);
 const added=editor.at(2,4);assert.ok(added);
 editor.addMod({id:'mod-1',name:'a.ts',language:'hikkaku-ts',bytes:new TextEncoder().encode('export default 1;').buffer});
 editor.select(added);assert.equal(editor.selected.size,1);
 assert.equal(editor.undo(),true);assert.equal(editor.mods.length,0);assert.ok(editor.at(2,4)); // undo mod only
 assert.equal(editor.undo(),true);assert.equal(editor.at(2,4),undefined);assert.equal(editor.dirty,false);
 assert.equal(editor.canRedo,true);
 assert.equal(editor.redo(),true);assert.ok(editor.at(2,4));
 assert.equal(editor.redo(),true);assert.equal(editor.mods.length,1);
 // A new edit clears the redo branch.
 editor.select(editor.at(2,4));editor.move(editor.at(2,4),2.5,4);assert.equal(editor.canRedo,false);
 assert.equal(editor.undo(),true);assert.deepEqual(editor.at(2,4)?.beat,2);
 editor.toggle(2.25,1);
 assert.equal(editor.undo(),true);assert.equal(editor.at(2.25,1),undefined); // undo new edit
 assert.equal(editor.undo(),true);assert.equal(editor.mods.length,0);assert.ok(editor.at(2,4)); // undo Mod add
 assert.equal(editor.undo(),true);assert.equal(editor.at(2,4),undefined);assert.equal(editor.dirty,false); // undo note add
 assert.equal(editor.undo(),false);
 assert.deepEqual(editor.value().edges,[[0,2]]);assert.deepEqual(editor.value().notes.map(n=>n.id),[1,2,3,4]);
 editor.saved();assert.equal(editor.dirty,false);assert.equal(editor.canUndo,false);assert.equal(editor.canRedo,false);
 assert.deepEqual(source.edges,[[0,2]]);
});

test('a fresh draft starts without history and undo never mutates the source chart',()=>{
 const source=linkedChart(),editor=openChartEdit(source);
 editor.toggle(4,2);editor.undo();
 assert.equal(editor.canUndo,false);assert.equal(editor.dirty,false);
 const next=openChartEdit(source);assert.equal(next.canUndo,false);assert.equal(next.canRedo,false);assert.equal(next.dirty,false);
 assert.equal(source.notes.length,4);
});

test('selection supports additive toggling, rectangular ranges, delete and stable-order undo',()=>{
 const editor=openChartEdit(linkedChart());
 const n1=editor.at(1,1),n2=editor.at(2,2),n3=editor.at(3,1),n4=editor.at(4,3);
 editor.select(n2);assert.equal(editor.selected.size,1);
 editor.select(n4,{additive:true});assert.equal(editor.selected.size,2);
 editor.select(n2,{toggle:true});assert.equal(editor.selected.size,1);assert.equal(editor.selected.has(n4),true);
 editor.clearSelection();assert.equal(editor.selected.size,0);
 const picked=editor.selectInRect({beatMin:.5,beatMax:2.5,laneMin:1,laneMax:2});
 assert.deepEqual(picked,[n1,n2]);assert.deepEqual([...editor.selected],[n1,n2]);
 editor.selectInRect({beatMin:3,laneMin:1,laneMax:1,beatMax:3},{additive:true});
 assert.deepEqual([...editor.selected],[n1,n2,n3]);
 // Linked notes can be removed too; edges and incoming link ids are cleaned and undo restores them.
 assert.equal(editor.removeSelected(),true);assert.equal(editor.notes.length,1);
 assert.deepEqual(editor.value().edges,[]);
 assert.equal(editor.undo(),true);assert.equal(editor.notes.length,4);
 assert.deepEqual(editor.value().edges,[[0,2]]);
 assert.deepEqual(editor.value().notes.map(n=>n.id),[1,2,3,4]);
 editor.clearSelection();editor.select(editor.at(2,2));editor.select(editor.at(4,3),{additive:true});
 assert.equal(editor.removeSelected(),true);assert.equal(editor.notes.length,2);
 assert.equal(editor.dirty,true);assert.equal(editor.undo(),true);assert.equal(editor.notes.length,4);
 assert.deepEqual(editor.value().notes.map(n=>n.id),[1,2,3,4]);
 editor.selectAll();assert.equal(editor.removeSelected(),true);assert.equal(editor.notes.length,0);
 assert.equal(editor.undo(),true);assert.equal(editor.notes.length,4);
 assert.deepEqual(editor.value().edges,[[0,2]]);
});

test('copy/paste preserves internal link references, stable ids and row order',()=>{
 const editor=openChartEdit(linkedChart());
 editor.selectAll();
 const copy=editor.copyNotes();
 assert.equal(copy.format,CLIPBOARD_FORMAT);assert.deepEqual(copy.notes.map(n=>n.beat),[1,2,3,4]);
 assert.deepEqual(copy.notes[0].links,[2]);assert.equal(copy.originBeat,1);assert.equal(copy.originLane,1);
 const text=serializeNoteClipboard(copy);const parsed=parseNoteClipboard(text);assert.deepEqual(parsed,copy);
 const created=editor.pasteNotes(parsed,{beat:5,lane:1});
 assert.deepEqual(created.map(n=>n.id),[5,6,7,8]);assert.deepEqual(created.map(n=>n.beat),[5,6,7,8]);
 assert.deepEqual(created.map(n=>n.lane),[1,2,1,3]);assert.deepEqual(created[0].links,[7]);
 assert.deepEqual(created[2].links,[]);
 const value=editor.value();
 assert.deepEqual(value.edges,[[0,2],[4,6]]);
 assert.deepEqual(value.notes.map(n=>n.id),[1,2,3,4,5,6,7,8]);
 assert.deepEqual(value.notes[0].links,[3]); // original references are untouched
 assert.equal(editor.selected.size,4);assert.deepEqual([...editor.selected],[...created]);
 assert.equal(editor.canUndo,true);assert.equal(editor.undo(),true);assert.equal(editor.notes.length,4);
 assert.deepEqual(editor.value().edges,[[0,2]]);
 // Collision and out-of-range pastes fail without changing the draft.
 const small=openChartEdit(linkedChart());
 assert.throws(()=>small.pasteNotes(copy,{beat:1,lane:1}),/同じ位置/);
 assert.throws(()=>small.pasteNotes(copy,{beat:20,lane:4}),/範囲外/);
 assert.equal(small.notes.length,4);assert.equal(small.dirty,false);
});

test('invalid clipboard text is rejected rather than pasted',()=>{
 assert.equal(parseNoteClipboard(''),null);
 assert.equal(parseNoteClipboard('{bad'),null);
 assert.equal(parseNoteClipboard(JSON.stringify({format:CLIPBOARD_FORMAT,version:99,originBeat:0,originLane:1,notes:[]})),null);
 assert.equal(parseNoteClipboard(JSON.stringify({format:CLIPBOARD_FORMAT,version:1,originBeat:0,originLane:1,
  notes:[{beat:1,lane:1,width:1,height:0,links:[0]}]})),null);
 assert.equal(parseNoteClipboard(JSON.stringify({format:CLIPBOARD_FORMAT,version:1,originBeat:0,originLane:1,
  notes:[{beat:1,lane:1,width:0,height:0,links:[]}]})),null);
});

test('group move is one history entry and linking standalone nodes is undone safely',()=>{
 const editor=openChartEdit(linkedChart());
 const n2=editor.at(2,2),n4=editor.at(4,3);
 editor.select(n2);editor.select(n4,{additive:true});
 assert.equal(editor.moveMany([n2,n4],.5,1),true);
 assert.equal(editor.at(2.5,3),n2);assert.equal(editor.at(4.5,4),n4);
 assert.equal(editor.undo(),true);
 assert.ok(editor.at(2,2));assert.ok(editor.at(4,3));assert.equal(editor.at(2.5,3),undefined);
 assert.equal(editor.canUndo,false);
 assert.equal(editor.linkNotes(editor.at(2,2),editor.at(4,3)),true);
 assert.deepEqual(editor.at(2,2).links,[4]);assert.deepEqual(editor.value().edges,[[0,2],[1,3]]);
 assert.equal(editor.protectedNote(editor.at(2,2)),true);assert.equal(editor.protectedNote(editor.at(4,3)),true);
 // A linked note still moves; undo restores the link and position.
 assert.equal(editor.move(editor.at(2,2),3,3),true);assert.equal(editor.undo(),true);
 assert.equal(editor.undo(),true);assert.deepEqual([...editor.value().edges],[[0,2]]);assert.deepEqual(editor.at(2,2).links,[]);
 // Linking an already linked head branches (a to b and c).
 assert.equal(editor.linkNotes(editor.at(1,1),editor.at(2,2)),true);
 assert.deepEqual(editor.at(1,1).links,[3,2]);assert.equal(editor.value().edges.length,2);
 assert.equal(editor.unlinkNotes(editor.at(1,1),editor.at(2,2)),true);
 assert.deepEqual(editor.at(1,1).links,[3]);assert.deepEqual([...editor.value().edges],[[0,2]]);
});

test('NODENOTE node toggle accepts fractional X-grid lanes inside the playable 1..4 range',()=>{
 const editor=openChartEdit(linkedChart());
 const lane=snapGraphLane(2,8);assert.ok(lane>=1&&lane<=4&&Math.abs(lane-2)>1e-6);
 editor.toggle(2.25,lane);assert.ok(editor.at(2.25,lane));
 assert.equal(editor.value().notes.some(n=>n.beat===2.25&&n.lane===lane),true);
 assert.equal(editor.toggleNote(editor.at(2.25,lane)),true);assert.equal(editor.at(2.25,lane),undefined);
 assert.equal(editor.toggle(2.25,0.5),false);assert.equal(editor.toggle(2.25,4.5),false);
});

test('Edit Style preferences persist, validate and notify without touching storage on failure',()=>{
 const map=new Map();const storage={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>{map.set(k,String(v));}};
 assert.equal(normalizeEditStyle('unknown'),'ne013');assert.equal(readEditStyle(null),'ne013');
 const prefs=createStylePreferences(storage);assert.equal(prefs.edit,'ne013');
 let notified=[];const off=prefs.subscribe(v=>notified.push(v));
 assert.equal(prefs.set('nodenote'),true);assert.equal(prefs.edit,'nodenote');assert.equal(map.get(EDIT_STYLE_KEY),'nodenote');
 assert.equal(prefs.set('nodenote'),false);assert.equal(prefs.set('bogus'),true);assert.equal(prefs.edit,'ne013');
 assert.deepEqual(notified,['nodenote','ne013']);
 off();prefs.set('re013');assert.deepEqual(notified,['nodenote','ne013']);
 map.set(EDIT_STYLE_KEY,'re013');assert.equal(readEditStyle(storage),'re013');
 map.set(EDIT_STYLE_KEY,'broken');assert.equal(readEditStyle(storage),'ne013');
 const throwing={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
 const safe=createStylePreferences(throwing);safe.set('re013');assert.equal(safe.edit,'re013');
 assert.equal(createStylePreferences(undefined).edit,'ne013');
});

test('Re:013, Ne:013 and NODENOTE each drive distinct docks, palettes and distance',()=>{
 const re=editorViewport(480,360,'scratch','re013'),ne=editorViewport(480,360,'scratch','ne013'),graph=editorViewport(480,360,'scratch','nodenote');
 assert.notDeepEqual(re.dock,ne.dock);
 assert.equal(re.timingPanel!==null,true);assert.equal(re.clipboard,null);
 assert.equal(ne.timingPanel,null);assert.ok(ne.clipboard);assert.equal(ne.dock.xGrid,undefined);
 assert.ok(graph.dock.xGrid);assert.ok(graph.dock.link);
 assert.equal(ne.grid.distance,EDIT_GRID.distance);
 // NODENOTE fits its own ink edit area: about four beats are visible at zoom x1.
 {const gridH=graph.editBottom-graph.editTop-22;assert.ok(Math.abs(graph.grid.distance-gridH/4*graph.unit)<1e-9);}
 for(const [style,original] of [['re013',re],['ne013',ne],['nodenote',graph]]){
  assert.deepEqual(editorViewport(480,360,'native',style).dock,original.dock,style);
  for(const [w,h] of [[412,915],[915,412],[1280,800]]){
   const v=editorViewport(w,h,'native',style),aspect=`${style} ${w}×${h}`;
   assert.notDeepEqual(v.dock.grid,original.dock.grid,aspect);
   assert.equal(v.sx,v.sy,aspect);
   assert.equal(v.px,0,aspect);assert.equal(v.py,0,aspect);
   for(const id of ['undo','redo','selectNotes','copyNotes','pasteNotes']){
    const [x,y,width,height]=v.dock[id];
    assert.ok(width>0&&height>0&&x>=0&&y>=0&&x+width<=v.width&&y+height<=v.height,`${aspect} ${id}`);
   }
   assert.equal(Boolean(v.timingPanel),style==='re013',aspect);
   assert.equal(Boolean(v.dock.xGrid),style==='nodenote',aspect);
   if(style==='nodenote')assert.ok(v.dock.link,aspect);
   else assert.equal(v.grid.distance,original.grid.distance,aspect);
  }
 }
});

test('NODENOTE X grid maps safely between lane units and graph cells and keeps beat alignment',()=>{
 assert.deepEqual(graphLaneGrid(4),[1,2,3,4]);
 assert.equal(snapGraphLane(2,4),2);
 assert.equal(snapGraphLane(4.9,4),4);
 const layout=editorViewport(412,915,'native','nodenote');
 const {x:left,y:line,pitch,distance}=layout.grid;
 const cell=(lane,beat)=>editorGraphCell(layout,left+(lane-.5)*pitch,line-beat*distance,0,4,4);
 for(let lane=1;lane<=4;lane++)assert.deepEqual(cell(lane,1.25),{beat:1.25,lane});
 assert.deepEqual(cell(2,2.75),{beat:2.75,lane:2});
 assert.equal(editorGraphCell(layout,left-1,line,0,4,4),null);
 assert.equal(editorGraphCell(layout,left+1,layout.grid.top-1,0,4,4),null);
 const fine=editorGraphCell(layout,left+(2-.5)*pitch,line-2*distance,0,4,8);
 assert.equal(fine.beat,2);assert.ok(fine.lane>=1&&fine.lane<=4);
 const ne=editorViewport(412,915,'native','ne013');
 assert.equal(editorViewportCell(ne,ne.grid.x+1.5*ne.grid.pitch,ne.grid.y-ne.grid.distance/16,5,16).lane,2);
});

test('classic event rails use one sorted event per beat/type, exact defaults, and existing undo',()=>{
 const chart={...linkedChart(),tempo:[],speed:[],camera:[],colors:[],guides:[]},draft=openChartEdit(chart);
 assert.equal(draft.toggleClassicEvent('tempo',2,4),true);
 assert.deepEqual(draft.events().tempo,[[2,120]]);
 draft.toggleClassicEvent('speed',2,4);
 draft.toggleClassicEvent('camera',2,3);
 draft.toggleClassicEvent('colors',2,3);
 assert.deepEqual(draft.events(),{
  tempo:[[2,120]],speed:[[2,1]],camera:[['2','0.333','0','0','0','0','0','0']],
  colors:[['2','0.333','null','null','null']],guides:[],
 });
 draft.updateEvent('tempo',0,[2,180]);
 draft.toggleClassicEvent('tempo',2,4);
 assert.deepEqual(draft.events().tempo,[]);
 assert.deepEqual(draft.events().speed,[[2,1]]);
 assert.equal(draft.undo(),true);
 assert.deepEqual(draft.events().tempo,[[2,180]]);
 draft.toggleClassicEvent('tempo',0,4);
 assert.deepEqual(draft.events().tempo,[[0,120],[2,180]]);
 assert.throws(()=>draft.toggleClassicEvent('guides',2,4));
 assert.equal(draft.value().notes.length,chart.notes.length);
 assert.deepEqual(draft.value().edges,chart.edges);
});
