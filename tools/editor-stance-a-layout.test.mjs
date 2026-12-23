import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorViewport,editorViewportCell,editorHitTargets,hitEditorTarget,snapNoteColour,resolveOpenedChart,buildSampleNotes,editorSheetHeight,formatRulerTimecode,rulerBarLabel,timingBadgeText,editorSaveStatusText} from '../web/editor-stage.mjs';

const phone=(w=412,h=915)=>editorViewport(w,h,'native','ne013');
const state=(over={})=>({style:'ne013',mode:'move',guideActive:false,previewing:false,
 confirming:false,saving:false,exportHidden:false,recordingBusy:false,
 canUndo:true,canRedo:true,selectedCount:0,recordingAvailable:true,
 eventCounts:{tempo:1,speed:1,camera:1,colors:1},timingLocked:false,transportExpanded:false,...over});

test('stance A: portrait phone gets the new top-to-bottom layout',()=>{
 const v=phone();
 assert.equal(v.stanceA,true);
 assert.equal(v.portrait,true);
 assert.equal(v.sx,v.sy);
 assert.ok(Math.abs(v.width*v.sx-412)<1e-8);
 // One compact top bar (back, title, BPM, timing badge, snap,
 // Fine/Snap, save, more), the ruler row, lanes, event rail, the slim
 // transport strip above the one bottom toolbar, safe margin below it.
 assert.ok(v.topH===44&&v.rulerH===44&&v.railH===28&&v.toolbarH===56);
 assert.equal(v.transportStripH,24);
 assert.equal(v.transportExpandedH,80);
 assert.equal(v.safeMargin,16);
 assert.equal(v.lanesTop,88);
 assert.equal(v.lanesBottom,v.height-124);
 assert.equal(v.grid.y,v.lanesBottom-72);
 // Lanes end at the 48 dp minimap interaction column; the visual strip
 // sits 28 dp in from the right edge, inside that column.
 assert.equal(v.grid.x,0);
 assert.ok(Math.abs(v.grid.pitch*4-(v.width-48))<1e-9);
 assert.deepEqual(v.minimap,[v.width-44,v.lanesTop,16,v.lanesH]);
 assert.deepEqual(v.minimapColumn,[v.width-48,v.lanesTop,48,v.lanesH]);
 assert.equal(v.minimapColumnW,48);
 assert.deepEqual(v.eventRail,[0,v.height-124,v.width,28]);
 assert.deepEqual(v.ruler,[0,44,v.width-48,44]);
 assert.equal(v.toolbarY,v.height-16-56);
 assert.equal(v.transportY,v.toolbarY-80);
 assert.deepEqual(v.dock.transportExpand,[0,v.toolbarY-24,v.width,24]);
 // Top bar: back, title, BPM, timing badge, snap, Fine/Snap, save,
 // more — every segment a real 44 CSS px hit area at 412 px wide.
 assert.deepEqual(v.dock.back,[0,0,42,44]);
 assert.deepEqual(v.dock.meta,[42,0,66,44]);
 assert.deepEqual(v.dock.bpm,[108,0,44,44]);
 assert.deepEqual(v.dock.timingBadge,[152,0,66,44]);
 assert.deepEqual(v.dock.snap,[218,0,44,44]);
 assert.deepEqual(v.dock.snapMode,[262,0,42,44]);
 assert.deepEqual(v.dock.save,[304,0,44,44]);
 assert.deepEqual(v.dock.more,[348,0,42,44]);
 assert.deepEqual(v.timingBadge,[152,0,66,44]);
 assert.deepEqual(v.snapMode,[262,0,42,44]);
 // The dock grid spans to the bottom (uniform-scaling contract) while
 // the lanes themselves stop above the rail and toolbar.
 assert.equal(v.dock.grid[3]+v.dock.grid[1],v.height);
 assert.ok(v.dock.grid[2]>v.width*0.54);
 assert.deepEqual(v.lanesClip,[0,v.lanesTop,v.width-48,v.lanesH]);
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

test('stance A: hit targets cover the four tools, top bar, ruler, minimap column and rail at 44pt',()=>{
 const v=phone(),targets=editorHitTargets(v,state());
 const ids=new Set(targets.map(t=>t.id));
 for(const id of ['back','save','more','bpm','snap','guide','transportExpand',
  'ruler','minimap','events','undo','redo','move','note','selectNotes','erase','grid'])assert.ok(ids.has(id),id);
 // Transport controls exist only while the strip is expanded; collapsed
 // it is one tap away, not a second permanent band.
 for(const id of ['playHere','playStart','rate','metronome','loop'])assert.ok(!ids.has(id),id);
 // Meta / inspect / Mods / export / recording live in the More sheet,
 // not on the canvas.
 for(const id of ['meta','inspect','mods','export','recording'])assert.ok(!ids.has(id),id);
 // The timing badge and the Fine/Snap mode are layout slots the top bar
 // reserves and paints, not hit targets (deltas 6 and 9 own them).
 for(const id of ['timingBadge','snapMode'])assert.ok(!ids.has(id),id);
 // Every non-grid target is at least 44 CSS px on each side — except
 // the transport expand strip, a full-width 24-unit affordance whose
 // tap area is the whole width, not a 44 px button.
 for(const t of targets){
  if(t.kind==='grid'||t.id==='transportExpand')continue;
  const [,,w,h]=t.rect;
  assert.ok(w*v.sx>=44-1e-6&&h*v.sy>=44-1e-6,`${t.id} ${w}x${h} @ ${v.sx}`);
 }
 const strip=targets.find(t=>t.id==='transportExpand');
 assert.ok(strip);
 assert.equal(strip.rect[2],v.width);
 assert.equal(strip.rect[3],24);
 assert.ok(strip.rect[2]*v.sx>=44);
 // The three rates share one 'rate' target with three tap zones inside.
 const expanded=editorHitTargets(v,state({transportExpanded:true}));
 const rate=expanded.find(t=>t.id==='rate');
 assert.ok(rate);
 assert.ok(rate.rect[2]*v.sx>=44);
 // Top bar segments are each a real 44 CSS px hit area, so no
 // inflation is needed and neighbours never overlap.
 assert.deepEqual(v.dock.back,[0,0,42,44]);
 assert.deepEqual(v.dock.more,[348,0,42,44]);
 assert.deepEqual(v.dock.bpm,[108,0,44,44]);
 assert.deepEqual(v.dock.snap,[218,0,44,44]);
 assert.deepEqual(v.dock.snapMode,[262,0,42,44]);
 assert.deepEqual(v.dock.save,[304,0,44,44]);
 assert.deepEqual(v.dock.guide,[v.width-48,44,48,44]);
 // The 48 dp minimap column is a hit target, not just an inset: its
 // padding (right edge) and its visual strip both hit the minimap,
 // while the lanes end at the column's left edge.
 assert.equal(hitEditorTarget(targets,v.width-8,v.lanesTop+100)?.id,'minimap');
 assert.equal(hitEditorTarget(targets,v.width-36,v.lanesTop+100)?.id,'minimap');
 assert.equal(hitEditorTarget(targets,v.width-60,v.lanesTop+100)?.id,'grid');
 // The event rail wins over the grid below the lanes.
 assert.equal(hitEditorTarget(targets,v.width/2,v.lanesBottom+14)?.id,'events');
 // The ruler wins over the grid above the lanes.
 assert.equal(hitEditorTarget(targets,v.width/2,44+22)?.id,'ruler');
 // The top-bar controls win over their rows.
 assert.equal(hitEditorTarget(targets,130,22)?.id,'bpm');
 assert.equal(hitEditorTarget(targets,240,22)?.id,'snap');
 assert.equal(hitEditorTarget(targets,v.width-24,44+22)?.id,'guide');
 // The collapsed strip wins over the grid at its height.
 assert.equal(hitEditorTarget(targets,v.width/2,v.toolbarY-12)?.id,'transportExpand');
 // Bottom toolbar: undo | Move Note Select Erase | redo, in order.
 const bar=targets.filter(t=>['undo','move','note','selectNotes','erase','redo'].includes(t.id))
  .sort((a,b)=>a.rect[0]-b.rect[0]).map(t=>t.id);
 assert.deepEqual(bar,['undo','move','note','selectNotes','erase','redo']);
 // Expanded transport strip: playtest from playhead / from start, rate,
 // metronome, loop, in order, above the toolbar and the strip.
 const dock=expanded.filter(t=>['playHere','playStart','rate','metronome','loop'].includes(t.id))
  .sort((a,b)=>a.rect[0]-b.rect[0]).map(t=>t.id);
 assert.deepEqual(dock,['playHere','playStart','rate','metronome','loop']);
 for(const t of expanded.filter(t=>['playHere','playStart','rate','metronome','loop'].includes(t.id))){
  assert.ok(t.rect[1]+t.rect[3]<=v.toolbarY-24+1e-9,t.id);
 }
 assert.deepEqual(v.dock.rate,[132,v.transportY,126,56]);
 // The expand affordance stays a hit target while expanded (one tap
 // collapses again).
 assert.ok(expanded.some(t=>t.id==='transportExpand'));
});

test('stance A: the judgement line is fixed regardless of sheet detent',()=>{
 // Refined delta 7: the line stays at ONE playfield position. The
 // stage reserves only the peek height while a sheet is open (delta 1:
 // on deselect it collapses again and the lanes use the full height),
 // never the sheet's current detent — so the line does not move when
 // the sheet changes detent.
 assert.equal(editorSheetHeight(412,915,'peek'),82);
 assert.equal(editorSheetHeight(412,915,'half'),181);
 assert.equal(editorSheetHeight(412,915,'full'),329);
 // With a sheet open the chart is 915-82 tall at every detent, so the
 // line is identical at peek, half and full.
 const judgeYs=new Set();
 for(const detent of ['peek','half','full']){
  const v=editorViewport(412,915-editorSheetHeight(412,915,'peek'),'native','ne013');
  judgeYs.add(v.judgeY);
  // The peek and half sheet tops stay below the line; the toolbar rides
  // above the peek sheet too.
  const sheetH=editorSheetHeight(412,915,detent);
  if(detent!=='full')assert.ok(v.judgeY*v.sy<915-sheetH,`${detent} sheet top below line`);
  assert.ok((v.toolbarY+v.toolbarH)*v.sy<915-editorSheetHeight(412,915,'peek'),`${detent} toolbar above peek sheet`);
 }
 assert.equal(judgeYs.size,1,'judge line identical at every detent');
 // A full-detent sheet is a deliberate overlay the user dragged up, so
 // its top passes the line; the line itself still does not move.
 const open=editorViewport(412,915-82,'native','ne013');
 assert.ok(open.judgeY*open.sy<915-82,'peek sheet top below line');
 assert.ok(open.judgeY*open.sy<915-181,'half sheet top below line');
 assert.ok(open.judgeY*open.sy>915-329,'full sheet overlays the line by design');
 // With no selection the lanes use the full height, so the line sits
 // lower than with a sheet open — the only move the line ever makes.
 const closed=editorViewport(412,915,'native','ne013');
 assert.ok(closed.judgeY*closed.sy>open.judgeY*open.sy,'no-selection line lower');
 assert.equal(closed.judgeY,closed.lanesBottom-72);
 assert.equal(open.judgeY,open.lanesBottom-72);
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

test('stance A: minimap interaction column is 48 dp, visual strip 16 dp inset 28 dp',()=>{
 for(const [w,h] of [[412,915],[393,851],[320,568]]){
  const v=editorViewport(w,h,'native','ne013');
  const [mx,my,mw,mh]=v.minimap;
  // Visual strip: 16 dp wide, its right edge 28 dp from the screen edge.
  assert.equal(mx+mw,v.width-28,[w,h].join('/'));
  assert.equal(mw,16,[w,h].join('/'));
  assert.equal(my,v.lanesTop,[w,h].join('/'));
  assert.equal(mh,v.lanesH,[w,h].join('/'));
  assert.equal(v.minimapInset,28,[w,h].join('/'));
  // Interaction column: 48 dp wide, the hit target — the visual strip
  // sits inside it with safe-area padding on both sides.
  assert.deepEqual(v.minimapColumn,[v.width-48,v.lanesTop,48,v.lanesH],[w,h].join('/'));
  assert.equal(v.minimapColumnW,48,[w,h].join('/'));
  // Lanes shrink to the column's left edge, not the visual strip.
  assert.ok(Math.abs(v.grid.pitch*4-(v.width-48))<1e-9,[w,h].join('/'));
  assert.equal(v.lanesClip[2],v.width-48,[w,h].join('/'));
  // The column is a real 48 dp hit target at phone width (inflated to
  // the 44 CSS px minimum on narrower screens, as every target is).
  const targets=editorHitTargets(v,state());
  const column=targets.find(t=>t.id==='minimap');
  assert.ok(column,[w,h].join('/'));
  assert.ok(column.rect[2]>=48,[w,h].join('/'));
  assert.ok(column.rect[2]*v.sx>=44-1e-6,[w,h].join('/'));
  assert.equal(hitEditorTarget(targets,v.width-8,v.lanesTop+10)?.id,'minimap',[w,h].join('/'));
  assert.equal(hitEditorTarget(targets,v.width-60,v.lanesTop+10)?.id,'grid',[w,h].join('/'));
 }
 // At 412 px wide the 48-unit column is 48 CSS px or more.
 const v=phone();
 assert.ok(v.minimapColumn[2]*v.sx>=48);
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

test('stance A: top bar reserves BPM, timing badge, snap, Fine/Snap and save slots',()=>{
 const v=phone();
 // Slots exist in the layout with a real 44 CSS px hit area each.
 for(const id of ['timingBadge','snapMode']){
  const [x,y,w,h]=v.dock[id];
  assert.ok(w*v.sx>=44-1e-6&&h*v.sy>=44-1e-6,`${id} ${w}x${h}`);
  assert.deepEqual(v[id],v.dock[id],id);
 }
 assert.deepEqual(v.dock.timingBadge,[152,0,66,44]);
 assert.deepEqual(v.dock.snapMode,[262,0,42,44]);
 // Badge text comes from the timing state (delta 6 owns the badge).
 assert.equal(timingBadgeText(true),'Verified');
 assert.equal(timingBadgeText(false),'Timing Unverified');
 // Save status text: Saving… in flight, Could not save on failure
 // (delta 10 owns the failure form + Retry), Saved otherwise.
 assert.equal(editorSaveStatusText({saving:true}),'Saving…');
 assert.equal(editorSaveStatusText({saveFailed:true}),'Could not save');
 assert.equal(editorSaveStatusText({}),'Saved');
 assert.equal(editorSaveStatusText(),'Saved');
 // No second top row: everything timing-related lives in the one bar
 // or the ruler row, and the lanes start right below the ruler.
 assert.equal(v.lanesTop,v.topH+v.rulerH);
 assert.equal(v.title[1],2);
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
