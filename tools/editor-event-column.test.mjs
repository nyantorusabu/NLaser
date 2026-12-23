import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editorViewport,editorHitTargets,hitEditorTarget,editorPanEdgeRect,editorEventColumnRect,clusterEventMarks,eventColumnHitAt} from '../web/editor-stage.mjs';

// Refined deltas 4 + 8: the vertical event column beside Lane 1.
// Every event hit region is >=48x48 dp even though the visual mark is
// 12 dp; events closer than 48 dp vertically stack into one xN badge.
// The column sits right of the 48 dp pan edge and far left of the
// minimap column, with a clear gap to both.

const phone=(w=412,h=915)=>editorViewport(w,h,'native','ne013');
const state=(over={})=>({style:'ne013',mode:'move',guideActive:false,previewing:false,
 confirming:false,saving:false,exportHidden:false,recordingBusy:false,
 canUndo:true,canRedo:true,selectedCount:0,recordingAvailable:true,
 eventCounts:{tempo:1,speed:1,camera:1,colors:1},timingLocked:false,transportExpanded:false,
 layerMode:'notes',...over});

test('event column rect: Stance A only, right of the pan edge, 48 dp wide',()=>{
 const v=phone();
 const col=editorEventColumnRect(v);
 assert.deepEqual(col,[48,v.lanesTop+88,48,v.lanesH-88]);
 assert.equal(v.lanesTop,88);
 assert.equal(v.lanesBottom,v.height-96);
 // The old horizontal rail is gone: no eventRail, no railH.
 assert.equal(v.eventRail,undefined);
 assert.equal(v.railH,undefined);
 // Non-Stance-A layouts have no column.
 assert.equal(editorEventColumnRect(editorViewport(412,915,'native','re013')),null);
 assert.equal(editorEventColumnRect(editorViewport(800,600,'native','ne013')),null);
});

test('event column and pan edge abut but never overlap',()=>{
 const v=phone();
 const edge=editorPanEdgeRect(v);
 const col=editorEventColumnRect(v);
 assert.deepEqual(edge,[0,v.lanesTop,48,v.lanesH]);
 // Pan edge x in [0,48), column x in [48,96): adjacent, no overlap.
 assert.equal(edge[0]+edge[2],col[0]);
 // The minimap column sits at the right edge; the gap to the column
 // is the whole lane width, not a shared border.
 const targets=editorHitTargets(v,state({layerMode:'events'}));
 const minimap=targets.find(t=>t.id==='minimap');
 assert.ok(minimap);
 assert.ok(minimap.rect[0]- (col[0]+col[2])>200);
});

test('clusterEventMarks: empty, single, within-48, 48-apart, chaining, unsorted',()=>{
 assert.deepEqual(clusterEventMarks([]),[]);
 const one=clusterEventMarks([{type:'tempo',index:0,beat:0,pos:100}]);
 assert.equal(one.length,1);
 assert.equal(one[0].count,1);
 assert.equal(one[0].pos,100);
 const pair=clusterEventMarks([
  {type:'tempo',index:0,beat:0,pos:100},
  {type:'speed',index:0,beat:1,pos:120}]);
 assert.equal(pair.length,1);
 assert.equal(pair[0].count,2);
 assert.equal(pair[0].pos,100);
 assert.equal(pair[0].items[0].type,'tempo');
 assert.equal(pair[0].items[1].type,'speed');
 // Exactly 48 apart is NOT closer than 48: two separate clusters.
 const apart=clusterEventMarks([
  {type:'tempo',index:0,beat:0,pos:100},
  {type:'tempo',index:1,beat:2,pos:148}]);
 assert.equal(apart.length,2);
 // Chaining is anchored on the first mark: 0, 30, 55 -> [2, 1].
 const chain=clusterEventMarks([
  {type:'tempo',index:0,beat:0,pos:100},
  {type:'speed',index:0,beat:1,pos:130},
  {type:'camera',index:0,beat:2,pos:155}]);
 assert.equal(chain.length,2);
 assert.equal(chain[0].count,2);
 assert.equal(chain[1].count,1);
 // Unsorted input is clustered by position.
 const unsorted=clusterEventMarks([
  {type:'camera',index:0,beat:2,pos:155},
  {type:'tempo',index:0,beat:0,pos:100}]);
 assert.equal(unsorted.length,2);
 assert.equal(unsorted[0].pos,100);
 assert.equal(unsorted[1].pos,155);
});

test('eventColumnHitAt: hit within the 48 dp window, nearest wins, empty time is null',()=>{
 const events=[
  {type:'tempo',index:0,beat:0,pos:200},
  {type:'speed',index:0,beat:4,pos:260},
 ];
 const spacing=20;
 // Beat 0 at pos 200; beat 0.5 is 10 dp down, still inside the window.
 assert.deepEqual(eventColumnHitAt(events,0.5,spacing),{type:'tempo',index:0,count:1});
 // Beat 2 is 40 dp from the tempo mark: outside the 24 dp half-window.
 assert.equal(eventColumnHitAt(events,2,spacing),null);
 // Beat 4 hits the speed mark.
 assert.deepEqual(eventColumnHitAt(events,4,spacing),{type:'speed',index:0,count:1});
 // A stacked pair: the window is centred on the first mark, the
 // nearest event inside it wins.
 const stacked=[
  {type:'tempo',index:0,beat:0,pos:200},
  {type:'tempo',index:1,beat:1,pos:210},
 ];
 assert.deepEqual(eventColumnHitAt(stacked,0.25,spacing),{type:'tempo',index:0,count:2});
 assert.deepEqual(eventColumnHitAt(stacked,0.75,spacing),{type:'tempo',index:1,count:2});
 // Exactly between the two, the first mark wins the tie.
 assert.deepEqual(eventColumnHitAt(stacked,0.5,spacing),{type:'tempo',index:0,count:2});
 // No events at all: no hit.
 assert.equal(eventColumnHitAt([],0,spacing),null);
 // The window scales with the grid spacing: at spacing 10, beat 1 is
 // 10 dp from the mark and still inside; beat 3 is 30 dp from either
 // mark and outside both windows. (Beats 0 and 6 are 60 dp apart at
 // this spacing, so they do not stack.)
 const far=[
  {type:'tempo',index:0,beat:0,pos:200},
  {type:'speed',index:0,beat:6,pos:260},
 ];
 assert.deepEqual(eventColumnHitAt(far,1,10),{type:'tempo',index:0,count:1});
 assert.equal(eventColumnHitAt(far,3,10),null);
});

test('event column hit target exists only in Events layer mode',()=>{
 const v=phone();
 const notes=editorHitTargets(v,state({layerMode:'notes'}));
 assert.equal(notes.some(t=>t.id==='eventColumn'),false);
 const events=editorHitTargets(v,state({layerMode:'events'}));
 const col=events.find(t=>t.id==='eventColumn');
 assert.ok(col);
 assert.equal(col.kind,'event-column');
 assert.deepEqual(col.rect,[48,v.lanesTop+88,48,v.lanesH-88]);
 // The column wins inside its strip in Events mode; the grid wins
 // the same point in Notes mode (Lane 1 notes stay tappable).
 assert.equal(hitEditorTarget(events,72,300)?.id,'eventColumn');
 assert.notEqual(hitEditorTarget(notes,72,300)?.id,'eventColumn');
 // The pan edge still wins at x=10 even in Events mode.
 assert.equal(hitEditorTarget(events,10,300)?.id,'panEdge');
 // The layer lock and Lock Notes toggles are hit targets in both modes.
 for(const targets of [notes,events]){
  assert.ok(targets.some(t=>t.id==='layerMode'));
  assert.ok(targets.some(t=>t.id==='lockNotes'));
  const lock=targets.find(t=>t.id==='lockNotes');
  assert.deepEqual(lock.rect,[48,v.lanesTop+44,48,44]);
  const layer=targets.find(t=>t.id==='layerMode');
  assert.deepEqual(layer.rect,[48,v.lanesTop,48,44]);
 }
});
