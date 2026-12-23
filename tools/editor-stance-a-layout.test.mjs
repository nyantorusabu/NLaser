import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorViewport,editorViewportCell,editorHitTargets,hitEditorTarget,snapNoteColour,resolveOpenedChart,buildSampleNotes} from '../web/editor-stage.mjs';

const phone=(w=412,h=915)=>editorViewport(w,h,'native','ne013');
const state=(over={})=>({style:'ne013',mode:'move',guideActive:false,previewing:false,
 confirming:false,saving:false,exportHidden:false,recordingBusy:false,
 canUndo:true,canRedo:true,selectedCount:0,recordingAvailable:true,
 eventCounts:{tempo:1,speed:1,camera:1,colors:1},timingLocked:false,...over});

test('stance A: portrait phone gets the new top-to-bottom layout',()=>{
 const v=phone();
 assert.equal(v.stanceA,true);
 assert.equal(v.portrait,true);
 assert.equal(v.sx,v.sy);
 assert.ok(Math.abs(v.width*v.sx-412)<1e-8);
 // Thin top bar, transport row, ruler, lanes, event rail, bottom toolbar.
 assert.ok(v.topH===44&&v.transportH===44&&v.rulerH===30&&v.railH===28&&v.toolbarH===56);
 assert.equal(v.lanesTop,118);
 assert.equal(v.lanesBottom,v.height-84);
 assert.equal(v.grid.y,v.lanesBottom-72);
 // Full-width lanes: four lanes across the width minus the minimap strip.
 assert.equal(v.grid.x,0);
 assert.ok(Math.abs(v.grid.pitch*4-(v.width-16))<1e-9);
 assert.deepEqual(v.minimap,[v.width-16,v.lanesTop,16,v.lanesH]);
 assert.deepEqual(v.eventRail,[0,v.height-84,v.width,28]);
 assert.deepEqual(v.ruler,[0,88,v.width,30]);
 // The dock grid spans to the bottom (uniform-scaling contract) while
 // the lanes themselves stop above the rail and toolbar.
 assert.equal(v.dock.grid[3]+v.dock.grid[1],v.height);
 assert.ok(v.dock.grid[2]>v.width*0.54);
 assert.deepEqual(v.lanesClip,[0,v.lanesTop,v.width-16,v.lanesH]);
});

test('stance A: layout is scale-invariant and cells map to beats and lanes',()=>{
 const a=editorViewport(393,851,'native','ne013'),b=editorViewport(786,1702,'native','ne013');
 assert.equal(a.sx,a.sy);assert.equal(b.sx,2*a.sx);
 assert.deepEqual(a.dock,b.dock);assert.deepEqual(a.grid,b.grid);
 assert.equal(a.dock.grid[3]+a.dock.grid[1],a.height);
 const [left,,span]=a.dock.grid;
 for(let lane=1;lane<=4;lane++){
  assert.deepEqual(editorViewportCell(a,left+span*(lane-.5)/4,a.grid.y-1.25*a.grid.distance,0),{beat:1.25,lane});
 }
 // Landscape and the other styles keep their existing layouts.
 assert.equal(editorViewport(915,412,'native','ne013').stanceA,undefined);
 assert.equal(editorViewport(412,915,'native','re013').stanceA,undefined);
 assert.equal(editorViewport(412,915,'native','nodenote').stanceA,undefined);
 assert.equal(editorViewport(412,915,'scratch','ne013').stanceA,undefined);
});

test('stance A: guide tool and height slider exist without overlapping another tool',()=>{
 for(const [w,h] of [[412,915],[393,851],[320,568]]){
  const v=editorViewport(w,h,'native','ne013'),{dock}=v;
  for(const key of ['guide','guideHeight']){
   const [x,y,gw,gh]=dock[key];
   assert.ok(gw>0&&gh>0,[w,h,key].join('/'));
   for(const [id,[a,b,c,d]] of Object.entries({...dock,export:v.exportBox})){
    if(id===key||['confirm','discard','outside','more','grid'].includes(id))continue;
    assert.ok(x+gw<=a||a+c<=x||y+gh<=b||b+d<=y,[w,h,key,id].join('/'));
   }
  }
 }
});

test('stance A: hit targets cover the four tools, transport, ruler, minimap and rail at 44pt',()=>{
 const v=phone(),targets=editorHitTargets(v,state());
 const ids=new Set(targets.map(t=>t.id));
 for(const id of ['back','save','meta','bpm','snap','guide','recording','mods','export',
  'playHere','playStart','rate','metronome','loop','inspect',
  'ruler','minimap','events','undo','redo','move','note','selectNotes','erase','grid'])assert.ok(ids.has(id),id);
 // Every non-grid target is at least 44 CSS px on each side.
 for(const t of targets){
  if(t.kind==='grid')continue;
  const [,,w,h]=t.rect;
  assert.ok(w*v.sx>=44-1e-6&&h*v.sy>=44-1e-6,`${t.id} ${w}x${h} @ ${v.sx}`);
 }
 // The three rates share one 'rate' target with three tap zones inside.
 const rate=targets.find(t=>t.id==='rate');
 assert.ok(rate);
 assert.ok(rate.rect[2]*v.sx>=44);
 // Top bar and transport segments are each a real 44 CSS px hit area,
 // so no inflation is needed and neighbours never overlap.
 assert.deepEqual(v.dock.back,[0,0,44,44]);
 assert.deepEqual(v.dock.rate,[88,44,90,44]);
 assert.deepEqual(v.dock.recording,[346,0,44,44]);
 assert.equal(hitEditorTarget(targets,v.width-8,v.lanesTop+100)?.id,'minimap');
 // The event rail wins over the grid below the lanes.
 assert.equal(hitEditorTarget(targets,v.width/2,v.height-84+14)?.id,'events');
 // The ruler wins over the grid above the lanes.
 assert.equal(hitEditorTarget(targets,v.width/2,88+15)?.id,'ruler');
 // Bottom toolbar: undo | Move Note Select Erase | redo, in order.
 const bar=targets.filter(t=>['undo','move','note','selectNotes','erase','redo'].includes(t.id))
  .sort((a,b)=>a.rect[0]-b.rect[0]).map(t=>t.id);
 assert.deepEqual(bar,['undo','move','note','selectNotes','erase','redo']);
});

test('stance A: note tools are visibly disabled until timing is confirmed',()=>{
 const v=phone();
 const locked=editorHitTargets(v,state({timingLocked:true}));
 const byId=new Map(locked.map(t=>[t.id,t]));
 assert.equal(byId.get('note').disabled,true);
 assert.equal(byId.get('selectNotes').disabled,true);
 assert.equal(byId.get('erase').disabled,true);
 assert.equal(byId.get('move').disabled,false);
 assert.equal(byId.get('undo').disabled,false);
 const open=editorHitTargets(v,state({timingLocked:false}));
 assert.equal(new Map(open.map(t=>[t.id,t])).get('note').disabled,false);
 // Undo/redo honesty is kept.
 assert.equal(new Map(editorHitTargets(v,state({canUndo:false})).map(t=>[t.id,t])).get('undo').disabled,true);
 assert.equal(new Map(editorHitTargets(v,state({canRedo:false})).map(t=>[t.id,t])).get('redo').disabled,true);
});

test('stance A: snap colours spot a stray note at a glance',()=>{
 assert.equal(snapNoteColour(2,4),'#ff4d55');
 assert.equal(snapNoteColour(2.5,4),'#ff8c1a');
 assert.equal(snapNoteColour(2.25,4),'#6666ff');
 assert.equal(snapNoteColour(1/3,3),'#a600cc');
 assert.equal(snapNoteColour(0.3,4),'#9a9a9a');
 assert.equal(snapNoteColour(0.3,10),'#12a594');
});

test('stance A: first open of a blank chart loads a playable sample once',()=>{
 const store=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,v);},removeItem:k=>{m.delete(k);}};};
 const blank={title:'T',difficulty:'EASY',bpm:120,offset:0,notes:[],edges:[]};
 const storage=store();
 const first=resolveOpenedChart(blank,storage);
 assert.equal(first.sampled,true);
 assert.equal(first.restored,false);
 assert.deepEqual(first.chart.notes,buildSampleNotes());
 assert.ok(first.chart.notes.length>=4);
 assert.ok(first.chart.notes.every(n=>n.beat>=0&&n.lane>=1&&n.lane<=4));
 const second=resolveOpenedChart(blank,storage);
 assert.equal(second.sampled,false);
 assert.deepEqual(second.chart.notes,[]);
 // A non-blank chart is never overwritten.
 const full={...blank,notes:[{id:1,beat:0,lane:1,width:1,height:0,links:[]}]};
 assert.equal(resolveOpenedChart(full,store()).sampled,false);
 // A blank chart with no timing gets BPM 120 / offset 0 with the sample.
 const bare={title:'T',difficulty:'EASY',notes:[],edges:[]};
 assert.equal(resolveOpenedChart(bare,store()).chart.bpm,120);
 assert.equal(resolveOpenedChart(bare,store()).chart.offset,0);
});

test('stance A: a crash backup is restored automatically when it differs',()=>{
 const store=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,v);},removeItem:k=>{m.delete(k);}};};
 const chart={title:'T',difficulty:'EASY',bpm:120,offset:0,notes:[{id:1,beat:0,lane:1,width:1,height:0,links:[]}],edges:[]};
 const storage=store();
 const backup={...chart,notes:[{id:1,beat:0,lane:1,width:1,height:0,links:[]},{id:2,beat:1,lane:2,width:1,height:0,links:[]}]};
 const key='rustlaser-editor-backup:'+encodeURIComponent('T')+'|'+encodeURIComponent('EASY')+'|0';
 storage.setItem(key,JSON.stringify(backup));
 const restored=resolveOpenedChart(chart,storage);
 assert.equal(restored.restored,true);
 assert.equal(restored.chart.notes.length,2);
 // An identical backup does not count as a restore.
 storage.setItem(key,JSON.stringify(chart));
 assert.equal(resolveOpenedChart(chart,storage).restored,false);
 // A corrupt backup is ignored, not fatal.
 storage.setItem(key,'{not json');
 assert.equal(resolveOpenedChart(chart,storage).restored,false);
});
