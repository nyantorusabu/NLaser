import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorViewport,editorViewportCell,editorHitTargets,hitEditorTarget,snapNoteColour,resolveOpenedChart,buildSampleNotes,editorSheetHeight,formatRulerTimecode,rulerBarLabel} from '../web/editor-stage.mjs';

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
 // Compact top bar, timing strip on the ruler row, lanes, event rail,
 // bottom thumb dock, bottom toolbar, safe margin below the toolbar.
 assert.ok(v.topH===44&&v.rulerH===44&&v.railH===28&&v.thumbDockH===56&&v.toolbarH===56);
 assert.equal(v.safeMargin,16);
 assert.equal(v.lanesTop,88);
 assert.equal(v.lanesBottom,v.height-156);
 assert.equal(v.grid.y,v.lanesBottom-72);
 // Full-width lanes minus the inset minimap: the lanes end 28 dp
 // short of the right edge and the minimap sits inside that gap.
 assert.equal(v.grid.x,0);
 assert.ok(Math.abs(v.grid.pitch*4-(v.width-44))<1e-9);
 assert.deepEqual(v.minimap,[v.width-44,v.lanesTop,16,v.lanesH]);
 assert.deepEqual(v.eventRail,[0,v.height-156,v.width,28]);
 assert.deepEqual(v.ruler,[110,44,v.width-110-48,44]);
 assert.equal(v.toolbarY,v.height-16-56);
 assert.equal(v.thumbDockY,v.toolbarY-56);
 // The dock grid spans to the bottom (uniform-scaling contract) while
 // the lanes themselves stop above the rail and toolbar.
 assert.equal(v.dock.grid[3]+v.dock.grid[1],v.height);
 assert.ok(v.dock.grid[2]>v.width*0.54);
 assert.deepEqual(v.lanesClip,[0,v.lanesTop,v.width-44,v.lanesH]);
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
 for(const id of ['back','save','more','bpm','snap','guide',
  'playHere','playStart','rate','metronome','loop',
  'ruler','minimap','events','undo','redo','move','note','selectNotes','erase','grid'])assert.ok(ids.has(id),id);
 // Meta / inspect / Mods / export / recording live in the More sheet,
 // not on the canvas.
 for(const id of ['meta','inspect','mods','export','recording'])assert.ok(!ids.has(id),id);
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
 // Top bar and thumb dock segments are each a real 44 CSS px hit area,
 // so no inflation is needed and neighbours never overlap.
 assert.deepEqual(v.dock.back,[0,0,44,44]);
 assert.deepEqual(v.dock.rate,[132,v.thumbDockY,126,56]);
 assert.deepEqual(v.dock.more,[336,0,54,44]);
 assert.deepEqual(v.dock.bpm,[0,44,52,44]);
 assert.deepEqual(v.dock.guide,[v.width-48,44,48,44]);
 // The minimap sits 28 dp in from the right edge, not flush against it.
 assert.equal(hitEditorTarget(targets,v.width-36,v.lanesTop+100)?.id,'minimap');
 assert.equal(hitEditorTarget(targets,v.width-8,v.lanesTop+100)?.id,'grid');
 // The event rail wins over the grid below the lanes.
 assert.equal(hitEditorTarget(targets,v.width/2,v.lanesBottom+14)?.id,'events');
 // The ruler wins over the grid above the lanes.
 assert.equal(hitEditorTarget(targets,v.width/2,44+22)?.id,'ruler');
 // The timing-strip controls win over the ruler row.
 assert.equal(hitEditorTarget(targets,26,44+22)?.id,'bpm');
 assert.equal(hitEditorTarget(targets,v.width-24,44+22)?.id,'guide');
 // Bottom toolbar: undo | Move Note Select Erase | redo, in order.
 const bar=targets.filter(t=>['undo','move','note','selectNotes','erase','redo'].includes(t.id))
  .sort((a,b)=>a.rect[0]-b.rect[0]).map(t=>t.id);
 assert.deepEqual(bar,['undo','move','note','selectNotes','erase','redo']);
 // Bottom thumb dock: playtest from playhead / from start, rate,
 // metronome, loop, in order, above the toolbar.
 const dock=targets.filter(t=>['playHere','playStart','rate','metronome','loop'].includes(t.id))
  .sort((a,b)=>a.rect[0]-b.rect[0]).map(t=>t.id);
 assert.deepEqual(dock,['playHere','playStart','rate','metronome','loop']);
 for(const t of targets.filter(t=>['playHere','playStart','rate','metronome','loop'].includes(t.id))){
  assert.ok(t.rect[1]+t.rect[3]<=v.toolbarY+1e-9,t.id);
 }
});

test('stance A: the judgement line stays above the peek inspector sheet',()=>{
 // The stage reserves only the visible sheet height: at peek the dock
 // is 329 px tall but the sheet shows 82, so the chart is 915-82 tall
 // and the judgement line sits above the sheet's top edge.
 assert.equal(editorSheetHeight(412,915,'peek'),82);
 assert.equal(editorSheetHeight(412,915,'half'),181);
 assert.equal(editorSheetHeight(412,915,'full'),329);
 for(const detent of ['peek','half','full']){
  const sheetH=editorSheetHeight(412,915,detent);
  const v=editorViewport(412,915-sheetH,'native','ne013');
  assert.ok(v.judgeY*v.sy<915-sheetH,`${detent} judge line`);
  assert.ok(v.lanesBottom*v.sy<915-sheetH,`${detent} lanes end`);
  // The toolbar and thumb dock ride above the sheet too.
  assert.ok((v.toolbarY+v.toolbarH)*v.sy<915-sheetH,`${detent} toolbar`);
 }
 // A handle drag part-way between detents reserves its own height.
 assert.equal(editorSheetHeight(412,915,'peek',200),200);
 assert.equal(editorSheetHeight(412,915,'peek',500),329);
 assert.equal(editorSheetHeight(412,915,'peek',10),80);
});

test('stance A: ruler labels are m.42 bars with mm:ss.ms timecodes',()=>{
 assert.equal(rulerBarLabel(42),'m.42');
 assert.equal(rulerBarLabel(0),'m.0');
 assert.equal(formatRulerTimecode(0),'00:00.000');
 assert.equal(formatRulerTimecode(83456),'01:23.456');
 assert.equal(formatRulerTimecode(60000),'01:00.000');
 assert.equal(formatRulerTimecode(59999),'00:59.999');
 assert.equal(formatRulerTimecode(-5),'00:00.000');
});

test('stance A: minimap is inset 28 dp and the lanes shrink to fit',()=>{
 for(const [w,h] of [[412,915],[393,851],[320,568]]){
  const v=editorViewport(w,h,'native','ne013');
  const [mx,my,mw,mh]=v.minimap;
  assert.equal(mx+mw,v.width-28,[w,h].join('/'));
  assert.equal(mw,16,[w,h].join('/'));
  assert.equal(my,v.lanesTop,[w,h].join('/'));
  assert.equal(mh,v.lanesH,[w,h].join('/'));
  assert.ok(Math.abs(v.grid.pitch*4-(v.width-44))<1e-9,[w,h].join('/'));
  assert.equal(v.lanesClip[2],v.width-44,[w,h].join('/'));
  assert.equal(v.minimapInset,28,[w,h].join('/'));
 }
});

test('stance A: safe-area inset plus 16 dp dead margin sit below the toolbar',()=>{
 const plain=phone();
 assert.equal(plain.safeMargin,16);
 assert.equal(plain.toolbarY+plain.toolbarH,plain.height-16);
 // A 34 CSS px bottom inset pushes the toolbar up by 34/unit more.
 const inset=editorViewport(412,915,'native','ne013',undefined,'note',{safeBottomPx:34});
 assert.ok(Math.abs(inset.safeMargin-(16+34/inset.unit))<1e-9);
 assert.ok(Math.abs(inset.toolbarY+inset.toolbarH-(inset.height-inset.safeMargin))<1e-9);
 assert.ok(inset.toolbarY<plain.toolbarY);
 // The lanes shrink by the same amount; nothing else moves.
 assert.ok(Math.abs((plain.lanesH-inset.lanesH)-(34/inset.unit))<1e-9);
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
