import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {openChartEdit} from '../web/editor-model.mjs';
import {compileGuides} from '../web/chart-guides.mjs';
import {parseProject,parseRows,readRustLaserMap} from '../web/charts.mjs';
import {scratchRowsFor,exportNativeChart} from '../web/beatmap-export.mjs';

const start=['0','1','20','2,3'],middle=['2','4','80','3'],end=['4','2','15','null'];
const chart=()=>({
 ...parseRows(['#Guides/120/0','*NORMAL/1','8/1/0/1/null'])[0],
 guides:[start.slice(),middle.slice(),end.slice()],
});
const rows=editor=>editor.events().guides;
const geometry=data=>compileGuides({chart_position_at_beat:b=>500*b},data);
const graph=(data)=>data.flatMap((row,i)=>row[3]==='null'?[]:
 row[3].split(',').map(link=>[i+1,Number(link)]));
test('inserting before a target changes numbers but preserves every authored guide segment',()=>{
 const source=chart(),editor=openChartEdit(source);
 const before=geometry(source.guides);
 assert.equal(editor.addEvent('guides',['1','2','35','null']),true);
 assert.deepEqual(rows(editor),[['0','1','20','3,4'],['1','2','35','null'],['2','4','80','4'],end]);
 assert.deepEqual(geometry(rows(editor)),before);
 assert.deepEqual(source.guides,[start,middle,end]);
 assert.equal(editor.undo(),true);assert.deepEqual(rows(editor),source.guides);
 assert.equal(editor.redo(),true);assert.deepEqual(geometry(rows(editor)),before);
});

test('moving a guide preserves inbound and outbound targets; deleting removes only touching links',()=>{
 const editor=openChartEdit(chart());
 assert.equal(editor.updateEvent('guides',1,['5','4','80','3']),true);
 assert.deepEqual(rows(editor),[['0','1','20','3,2'],end,['5','4','80','2']]);
 assert.deepEqual(graph(rows(editor)),[[1,3],[1,2],[3,2]]);
 assert.equal(editor.removeEvent('guides',1),true);
 assert.deepEqual(rows(editor),[['0','1','20','2'],['5','4','80','null']]);
 assert.equal(editor.undo(),true);assert.deepEqual(graph(rows(editor)),[[1,3],[1,2],[3,2]]);
 assert.equal(editor.redo(),true);assert.deepEqual(graph(rows(editor)),[[1,2]]);
 assert.equal(editor.removeEvent('guides',1),true);
 assert.deepEqual(rows(editor),[['0','1','20','null']]);
});

test('same-beat points use the original height order and dangling indices do not become links',()=>{
 const source=chart();source.guides=[['0','1','20','3,bad'],['0','4','80','null']];
 const editor=openChartEdit(source);
 assert.equal(editor.addEvent('guides',['0','2','50','1']),true);
 assert.deepEqual(rows(editor),[['0','1','20','bad'],['0','2','50','1'],['0','4','80','null']]);
 assert.equal(geometry(rows(editor)).length,1);
 assert.equal(editor.updateEvent('guides',1,['0','3','50','1']),true);
 assert.deepEqual(rows(editor).map(row=>row[1]),['1','3','4']);
 assert.deepEqual(source.guides,[['0','1','20','3,bad'],['0','4','80','null']]);
});

test('renumbered guide topology survives native .rlmap and Scratch chart export',async()=>{
 const editor=openChartEdit(chart());
 editor.addEvent('guides',['1','2','35','2,3']);
 editor.removeEvent('guides',2);
 const edited=editor.value();
 assert.deepEqual(graph(edited.guides),[[1,3],[2,3]]);
 const native=await exportNativeChart({title:'Guides',chart:edited});
 const restored=(await readRustLaserMap(new File([native],'edited.rlmap'))).charts[0];
 assert.deepEqual(restored.guides,edited.guides);
 const scratch=parseRows(scratchRowsFor(edited).rows)[0];
 assert.deepEqual(scratch.guides,edited.guides);
 assert.deepEqual(geometry(scratch.guides),geometry(edited.guides));
});

test('track geometry survives insertion and removal in both original guide charts',
 {skip:!process.env.RELASER_REFERENCE},()=>{
 const project=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
 const charts=parseProject(project).charts.filter(c=>c.guides.length);
 assert.equal(charts.length,2);
 for(const source of charts){
  const editor=openChartEdit(source);
  const expected=geometry(source.guides);
  const beat=Number(source.guides[Math.floor(source.guides.length/2)][0]);
  const extra=[String(beat),'1','321','null'];
  assert.ok(!source.guides.some(row=>row[2]===extra[2]));
  assert.equal(editor.addEvent('guides',extra),true);
  assert.deepEqual(geometry(rows(editor)),expected);
  const index=rows(editor).findIndex(row=>row[2]===extra[2]);
  assert.ok(index>0&&index<source.guides.length);
  assert.equal(editor.removeEvent('guides',index),true);
  assert.deepEqual(geometry(rows(editor)),expected);
 }
});


test('classic Guide toggles only the exact beat, fractional lane and height',()=>{
 const original=[['1','2.125','10','2'],['2','3','0','null']];
 const w=openChartEdit({notes:[],guides:original});
 assert.ok(w.toggleGuide(1,2.125));
 assert.deepEqual(w.value().guides,[['1','2.125','0','null'],['1','2.125','10','3'],['2','3','0','null']]);
 assert.ok(w.toggleGuide(1,2.125));
 assert.deepEqual(w.value().guides,original);
 assert.ok(w.undo());
 assert.equal(w.value().guides.length,3);
 assert.ok(w.redo());
 assert.deepEqual(w.value().guides,original);
 assert.equal(w.toggleGuide(1,.25),false);
});


test('classic Guide linking orders beats, toggles reverse links and clears only outgoing edges',()=>{
 const source=chart();
 const editor=openChartEdit(source);
 assert.ok(editor.toggleClassicGuideLink(2,0));
 assert.deepEqual(graph(rows(editor)),[[1,2],[2,3]]);
 assert.ok(editor.toggleClassicGuideLink(2,0));
 assert.deepEqual(graph(rows(editor)),[[1,2],[1,3],[2,3]]);
 assert.ok(editor.toggleClassicGuideLink(1,1));
 assert.deepEqual(graph(rows(editor)),[[1,2],[1,3]]);
 assert.ok(editor.undo());assert.deepEqual(rows(editor),source.guides);
 assert.ok(editor.redo());assert.deepEqual(graph(rows(editor)),[[1,2],[1,3]]);
 assert.equal(editor.toggleClassicGuideLink(1,1),false);
 assert.equal(editor.toggleClassicGuideLink(3,1),false);
 const imported=openChartEdit({...source,guides:[['0','1','20','null'],['2','4','80','01']]});
 assert.ok(imported.toggleClassicGuideLink(0,1));
 assert.equal(rows(imported)[1][3],'null');
 assert.equal(rows(imported)[0][3],'null');
});

test('classic note links use authored beat direction and retain other branches',()=>{
 const source=parseRows(['#Notes/120/0','*NORMAL/1','1/1/0/1/null','2/2/0/1/null','3/3/0/1/null'])[0];
 const editor=openChartEdit(source),[a,b,c]=editor.notes;
 assert.ok(editor.toggleClassicNoteLink(c,a));
 assert.ok(editor.toggleClassicNoteLink(b,a));
 assert.deepEqual(editor.value().edges,[[0,2],[0,1]]);
 assert.ok(editor.toggleClassicNoteLink(a,b));
 assert.deepEqual(editor.value().edges,[[0,2]]);
 assert.ok(editor.toggleClassicNoteLink(a,a));
 assert.equal(editor.value().edges.length,0);
 assert.ok(editor.undo());assert.deepEqual(editor.value().edges,[[0,2]]);
});


test('raised classic points export and preserve separate heights at one beat and lane',async()=>{
 const editor=openChartEdit(chart());
 assert.ok(editor.toggleGuide(1,2.125,0));
 assert.ok(editor.toggleGuide(1,2.125,50));
 assert.ok(editor.toggleGuide(1,2.125,100));
 const expected=editor.events().guides;
 assert.deepEqual(expected.filter(r=>r[0]==='1').map(r=>r[2]),['0','50','100']);
 const model=editor.value();
 const blob=await exportNativeChart({title:'Guides',chart:model});
 const restored=(await readRustLaserMap(new File([blob],'raised.rlmap'))).charts[0];
 assert.deepEqual(restored.guides,expected);
 assert.deepEqual(parseRows(scratchRowsFor(model).rows)[0].guides,expected);
 assert.ok(editor.toggleGuide(1,2.125,50));
 assert.deepEqual(editor.events().guides.filter(r=>r[0]==='1').map(r=>r[2]),['0','100']);
 assert.ok(editor.undo());
 assert.deepEqual(editor.events().guides,expected);
});

test('classic MOVE reverses only crossed branches and undoes the entire edit in one step',()=>{
 const source=chart(),editor=openChartEdit(source),before=editor.value();
 assert.equal(editor.moveClassicGuide(1,2,4,80),false);
 assert.equal(editor.moveClassicGuide(1,4,0,50),false);
 assert.equal(editor.moveClassicGuide(3,4,3,50),false);
 assert.equal(editor.moveClassicGuide(1,4,3,101),false);
 assert.equal(editor.canUndo,false);
 assert.ok(editor.moveClassicGuide(1,5,3.725,70));
 const later=[['0','1','20','2,3'],['4','2','15','3'],['5','3.725','70','null']];
 assert.deepEqual(editor.value(),{...before,guides:later});
 assert.ok(editor.undo());assert.deepEqual(editor.value(),before);assert.equal(editor.canUndo,false);
 assert.ok(editor.redo());assert.deepEqual(rows(editor),later);
 assert.ok(editor.moveClassicGuide(2,-.333,1.125,70));
 assert.deepEqual(rows(editor),[['-0.333','1.125','70','2,3'],['0','1','20','3'],end]);
 assert.deepEqual(source.guides,[start,middle,end]);
});

test('classic MOVE keeps coincident points, tie directions, extension fields and unrelated edges',()=>{
 const source=chart();
 source.guides=[['0','1','15','2','ext'],['1','2','20','3'],['2','3','50','2,bad']];
 const editor=openChartEdit(source);
 assert.ok(editor.moveClassicGuide(0,1,2,20));
 assert.deepEqual(rows(editor),[['1','2','20','3'],['1','2','20','1','ext'],['2','3','50','1,bad']]);
 assert.ok(editor.moveClassicGuide(1,1,2,10));
 assert.deepEqual(rows(editor),[['1','2','10','2','ext'],['1','2','20','3'],['2','3','50','2,bad']]);
});

test('classic MOVE preserves the graph of each original 2.17 Guide chart across a beat crossing',
 {skip:!process.env.RELASER_REFERENCE},()=>{
 const project=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
 const sources=parseProject(project).charts.filter(c=>c.guides.length);
 assert.equal(sources.length,2);
 for(const source of sources){
  const editor=openChartEdit(source),before=source.guides,edges=graph(before);
  const heads=new Set(edges.map(([a])=>a)),tails=new Set(edges.map(([,b])=>b));
  const index=before.findIndex((row,i)=>heads.has(i+1)&&tails.has(i+1));
  assert.ok(index>=0);
  const beat=Math.max(...before.map(row=>Number(row[0])))+1;
  assert.ok(editor.moveClassicGuide(index,beat,3.725,50));
  const after=rows(editor);
  assert.deepEqual(after.at(-1),[String(beat),'3.725','50','null']);
  const moved=i=>i===index+1?before.length:i>index+1?i-1:i;
  const expected=edges.map(([a,b])=>a===index+1?[moved(b),moved(a)]:[moved(a),moved(b)]);
  assert.deepEqual(graph(after).sort(),expected.sort());
  assert.deepEqual(editor.value().edges,source.edges);
  assert.ok(editor.undo());assert.deepEqual(rows(editor),before);
  assert.ok(editor.redo());assert.deepEqual(rows(editor),after);
 }
});
