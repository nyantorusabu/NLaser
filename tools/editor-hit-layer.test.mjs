import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 editorViewport,editorHitTargets,hitEditorTarget,editorFocusList,
 nextEditStyle,sliderValueAt,sliderFractionAt,eventTrackRect,selectionNeeded,
} from '../web/editor-stage.mjs';
import {classicEventTracks} from '../web/editor-model.mjs';

const state=(over={})=>({style:'ne013',mode:'note',guideActive:false,previewing:false,
 confirming:false,saving:false,modVisible:false,exportOpen:false,recordingBusy:false,
 canUndo:true,canRedo:true,selectedCount:1,recordingAvailable:true,
 eventCounts:{tempo:1,speed:1,camera:1,colors:1},...over});
const layout=(w=480,h=360,mode='scratch',style='ne013')=>editorViewport(w,h,mode,style);
const at=(targets,x,y)=>hitEditorTarget(targets,x,y)?.id??null;
const centre=rect=>[rect[0]+rect[2]/2,rect[1]+rect[3]/2];

test('hit layer: toolbar tools and the grid are hit by their drawn rects',()=>{
 const g=layout(),targets=editorHitTargets(g,state());
 const byId=new Map(targets.map(t=>[t.id,t]));
 for(const id of ['back','save','move','note','undo','redo','selectNotes','copyNotes','pasteNotes','link','meta','inspect','guide','events','playHere','playStart','mods','export','preview','recording','editStyle'])
  assert.ok(byId.has(id),id);
 assert.equal(byId.get('grid').kind,'grid');
 assert.equal(targets.at(-1).id,'grid');
 const [sx,sy]=centre(g.dock.save);
 assert.equal(at(targets,sx,sy),'save');
 const [gx,gy]=centre(g.dock.grid);
 assert.equal(at(targets,gx,gy),'grid');
 assert.equal(at(targets,-10,-10),null);
});

test('hit layer: style-specific tools appear only in their style',()=>{
 const classic=editorHitTargets(layout(480,360,'scratch','re013'),state({style:'re013'}));
 const classicIds=new Set(classic.map(t=>t.id));
 assert.equal(classicIds.has('xGrid'),false);
 assert.equal(classicIds.has('craftRotate'),false);
 assert.equal(classicIds.has('bandTempo'),false);
 const node=editorHitTargets(layout(480,360,'scratch','nodenote'),state({style:'nodenote'}));
 const nodeIds=new Set(node.map(t=>t.id));
 for(const id of ['xGrid','craftRotate','craftIntersect','bandTempo','seek','xMinus','gridFit'])assert.ok(nodeIds.has(id),id);
 assert.equal(nodeIds.has('earlier'),false);
 assert.equal(nodeIds.has('later'),false);
 const modern=editorHitTargets(layout(480,360,'scratch','ne013'),state());
 const modernIds=new Set(modern.map(t=>t.id));
 assert.equal(modernIds.has('craftRotate'),false);
 assert.equal(modernIds.has('bandTempo'),false);
});

test('hit layer: guide height slider exists only while placing guides',()=>{
 const g=layout();
 assert.equal(editorHitTargets(g,state()).some(t=>t.id==='guideHeight'),false);
 assert.equal(editorHitTargets(g,state({guideActive:true})).some(t=>t.id==='guideHeight'),true);
 const node=layout(480,360,'scratch','nodenote');
 assert.equal(editorHitTargets(node,state({style:'nodenote',guideActive:true})).some(t=>t.id==='guideHeight'),true);
});

test('hit layer: the preview tool lives on its dock rect in every style',()=>{
 // Authored (ne013/re013): right of the link tool; Full: toolbar slot 15;
 // NODENOTE: the X-grid row, between the offset label and gridFit.
 for(const style of ['ne013','re013']){
  const g=editorViewport(480,360,'scratch',style),targets=editorHitTargets(g,state({style}));
  const found=targets.find(t=>t.id==='preview');
  assert.ok(found,style);
  assert.deepEqual(found.rect,[196,190,40,40],style);
 }
 const full=editorViewport(1200,800,'native','ne013'),fullTargets=editorHitTargets(full,state());
 assert.ok(fullTargets.some(t=>t.id==='preview'));
 const node=editorViewport(390,760,'native','nodenote'),nodeTargets=editorHitTargets(node,state({style:'nodenote'}));
 const nodeFound=nodeTargets.find(t=>t.id==='preview');
 assert.ok(nodeFound);
 // The X-grid row: 40 wide, between the offset label and gridFit.
 assert.equal(nodeFound.rect[3],26*node.unit);
 assert.ok(nodeFound.rect[0]>=node.dock.xPlus[0]+node.dock.xPlus[2]);
 assert.ok(nodeFound.rect[0]+nodeFound.rect[2]<=node.dock.gridFit[0]);
});

test('hit layer: the export tool lives on layout.exportBox and is omitted while hidden',()=>{
 const g=layout(),targets=editorHitTargets(g,state());
 const found=targets.find(t=>t.id==='export');
 assert.ok(found);
 assert.deepEqual(found.rect,g.exportBox);
 // No export callback available (or the editor is busy): no export tool.
 assert.equal(editorHitTargets(g,state({exportHidden:true})).some(t=>t.id==='export'),false);
 // An open export panel is a dock beside the chart, not a modal: the
 // toolbar stays live while it is open.
 const open=editorHitTargets(g,state({exportOpen:true}));
 for(const id of ['undo','note','save','export'])assert.equal(open.find(t=>t.id===id).disabled,false,id);
});

test('hit layer: an open Mod sheet does not disable the toolbar',()=>{
 // The Mod screen is a dock panel beside the chart now, not a modal:
 // tools stay live while it is open. The legacy modVisible state field
 // is ignored (an open sheet is not a busy state).
 const g=layout();
 const open=editorHitTargets(g,state({modVisible:true}));
 for(const id of ['undo','note','save','mods'])assert.equal(open.find(t=>t.id===id).disabled,false,id);
});

test('hit layer: disabled states are honest',()=>{
 const g=layout();
 const noUndo=editorHitTargets(g,state({canUndo:false}));
 assert.equal(noUndo.find(t=>t.id==='undo').disabled,true);
 assert.equal(noUndo.find(t=>t.id==='redo').disabled,false);
 const none=editorHitTargets(g,state({selectedCount:0}));
 assert.equal(none.find(t=>t.id==='copyNotes').disabled,true);
 const busy=editorHitTargets(g,state({confirming:true}));
 for(const t of busy)assert.equal(t.disabled,true,t.id);
 const node=layout(480,360,'scratch','nodenote');
 const one=editorHitTargets(node,state({style:'nodenote',selectedCount:1}));
 assert.equal(one.find(t=>t.id==='craftIntersect').disabled,true);
 assert.equal(one.find(t=>t.id==='craftRotate').disabled,false);
 const two=editorHitTargets(node,state({style:'nodenote',selectedCount:2}));
 assert.equal(two.find(t=>t.id==='craftIntersect').disabled,false);
 assert.equal(selectionNeeded('craftIntersect'),2);
 const recording=editorHitTargets(g,state({recordingBusy:true}));
 assert.equal(recording.find(t=>t.id==='save').disabled,true);
 const noRecording=editorHitTargets(g,state({recordingAvailable:false}));
 assert.equal(noRecording.some(t=>t.id==='recording'),false);
});

test('hit layer: tools win over the grid and over event tracks',()=>{
 // Synthetic layout with a tool rect inside the grid rect and an event
 // track overlapping a tool: pointer priority is tools, then tracks, then grid.
 const g={dock:{back:[10,10,40,40],grid:[0,0,200,360],save:[50,10,40,40]},grid:{x:0,top:0,pitch:50,height:360},exportBox:[200,10,40,40]};
 const targets=editorHitTargets(g,state({style:'re013',mode:'addevent'}));
 assert.equal(at(targets,30,30),'back');
 assert.equal(at(targets,100,100),'grid');
 assert.equal(targets.at(-1).id,'grid');
});

test('hit layer: classic event tracks are hit only in addevent/event-edit/move',()=>{
 const g=layout(480,360,'scratch','re013');
 const placing=editorHitTargets(g,state({style:'re013',mode:'addevent'}));
 for(const track of classicEventTracks){
  const t=placing.find(t=>t.id===track.type);
  assert.ok(t,track.type);
  assert.equal(t.kind,'event-track');
  // The track is a tall strip; its centre can sit under a toolbar tool
  // (the link tool covers the speed column at y 145..185), so probe a
  // point three quarters down the strip, clear of the toolbar rows.
  const [x,y,,h]=t.rect;
  assert.equal(at(placing,x+10,y+h*.75),track.type);
 }
 const idle=editorHitTargets(g,state({style:'re013',mode:'note'}));
 assert.equal(idle.some(t=>t.kind==='event-track'),false);
 const emptyMove=editorHitTargets(g,state({style:'re013',mode:'move',eventCounts:{tempo:0,speed:0,camera:0,colors:0}}));
 assert.equal(emptyMove.some(t=>t.kind==='event-track'),false);
 const fullMove=editorHitTargets(g,state({style:'re013',mode:'move'}));
 assert.equal(fullMove.filter(t=>t.kind==='event-track').length,4);
 const modern=editorHitTargets(layout(),state({mode:'addevent'}));
 assert.equal(modern.some(t=>t.kind==='event-track'),false);
});

test('hit layer: event track rects match the drawn columns',()=>{
 const g=layout(480,360,'scratch','re013');
 const speed=classicEventTracks.find(t=>t.type==='speed');
 const rect=eventTrackRect(g,speed);
 // Authored speed column x=187, track width 20, full grid height.
 assert.deepEqual(rect,[177,0,20,360]);
 const colors=classicEventTracks.find(t=>t.type==='colors');
 const [cx]=eventTrackRect(g,colors);
 assert.ok(cx>g.dock.grid[0]+g.dock.grid[2]-20);
});

test('hit layer: slider pointer math maps the drawn track',()=>{
 const rect=[40,230,120,28];
 assert.equal(sliderFractionAt(rect,47),0);
 assert.equal(sliderFractionAt(rect,153),1);
 assert.equal(sliderFractionAt(rect,100),0.5);
 assert.equal(sliderValueAt(rect,47,1,16,1),1);
 assert.equal(sliderValueAt(rect,153,1,16,1),16);
 assert.equal(sliderValueAt(rect,100,1,16,1),9);
 assert.equal(sliderValueAt(rect,100,0,100,10),50);
 assert.equal(sliderValueAt(rect,60,0,100,10),10);
});

test('hit layer: style cycles in the select order',()=>{
 assert.equal(nextEditStyle('re013'),'ne013');
 assert.equal(nextEditStyle('ne013'),'nodenote');
 assert.equal(nextEditStyle('nodenote'),'re013');
 assert.equal(nextEditStyle('unknown'),'ne013');
});

test('hit layer: keyboard focus order skips disabled and hidden targets',()=>{
 const g=layout();
 const list=editorFocusList(editorHitTargets(g,state({canUndo:false,selectedCount:0})));
 const ids=list.map(t=>t.id);
 assert.equal(ids[0],'grid');
 assert.equal(ids.includes('undo'),false);
 assert.equal(ids.includes('copyNotes'),false);
 assert.ok(ids.includes('save'));
 assert.ok(ids.indexOf('save')<ids.indexOf('zoom'));
 assert.ok(ids.indexOf('zoom')<ids.indexOf('snap'));
 const node=layout(480,360,'scratch','nodenote');
 const nodeList=editorFocusList(editorHitTargets(node,state({style:'nodenote'})));
 assert.ok(nodeList.map(t=>t.id).includes('craftRotate'));
 assert.equal(nodeList.map(t=>t.id).includes('earlier'),false);
});

test('hit layer: toolbar rects do not overlap each other',()=>{
 for(const [w,h,mode,style] of [[480,360,'scratch','re013'],[480,360,'scratch','ne013'],[480,360,'scratch','nodenote'],[412,915,'native','ne013'],[915,412,'native','nodenote'],[800,450,'native','re013']]){
  const g=layout(w,h,mode,style);
  const targets=editorHitTargets(g,state({style,guideActive:true,mode:style==='re013'?'addevent':'note'}));
  const solid=targets.filter(t=>t.kind==='tool'||t.kind==='slider');
  for(let i=0;i<solid.length;i++)for(let j=i+1;j<solid.length;j++){
   const [x1,y1,w1,h1]=solid[i].rect,[x2,y2,w2,h2]=solid[j].rect;
   // Adjacent rects share an edge exactly; allow float error there.
   assert.ok(x1+w1<=x2+1e-6||x2+w2<=x1+1e-6||y1+h1<=y2+1e-6||y2+h2<=y1+1e-6,
    [w,h,mode,style,solid[i].id,solid[j].id].join('/'));
  }
 }
});

test('hit layer: snap mode is a tool; note pills and the pan edge are stance-A only',()=>{
 const g=layout(412,915,'native','ne013');
 const noteState=state({guideActive:false,mode:'note'});
 const targets=editorHitTargets(g,noteState);
 const byId=new Map(targets.map(t=>[t.id,t]));
 assert.ok(byId.has('snapMode'));
 assert.deepEqual(byId.get('snapMode').rect,[262,0,42,44]);
 assert.equal(byId.get('snapMode').kind,'tool');
 for(const id of ['noteTap','noteHold','noteSlide'])assert.ok(byId.has(id),id);
 assert.ok(byId.has('panEdge'));
 assert.equal(byId.get('panEdge').kind,'pan-edge');
 assert.deepEqual(byId.get('panEdge').rect,[0,g.lanesTop,48,g.lanesH]);
 // The Notes/Events layer lock and the Lock Notes toggle (refined
 // deltas 4/12) live at the event column head, at x=48 — right of the
 // pan edge, inside the lanes. Each is a real 48x44 hit target.
 for(const id of ['layerMode','lockNotes'])assert.ok(byId.has(id),id);
 assert.deepEqual(byId.get('layerMode').rect,[48,g.lanesTop,48,44]);
 assert.deepEqual(byId.get('lockNotes').rect,[48,g.lanesTop+44,48,44]);
 // The event column target exists only in Events mode (delta 4): in
 // Notes mode the same point hits the grid, so Lane 1 notes stay
 // tappable; in Events mode the column wins, and the pan edge still
 // wins at x=10.
 assert.equal(targets.some(t=>t.id==='eventColumn'),false);
 const eventsTargets=editorHitTargets(g,state({layerMode:'events'}));
 assert.ok(eventsTargets.some(t=>t.id==='eventColumn'));
 assert.equal(hitEditorTarget(eventsTargets,72,g.lanesTop+100)?.id,'eventColumn');
 assert.equal(hitEditorTarget(eventsTargets,10,g.lanesTop+100)?.id,'panEdge');
 assert.equal(hitEditorTarget(targets,72,g.lanesTop+100)?.id,'grid');
 // The pills and the pan edge do not exist in the other styles.
 const classic=editorHitTargets(layout(480,360,'scratch','re013'),state({style:'re013'}));
 assert.equal(classic.some(t=>['noteTap','panEdge','snapMode'].includes(t.id)),false);
});
