import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {webcrypto} from 'node:crypto';
import {previewNodenoteData} from '../web/nodenote-data-preview.mjs';
import {ndntCharts,NODENOTE_HIT_WIDTH} from '../web/ndnt-playable.mjs';
import {readBeatmapPackage} from '../web/package-formats.mjs';
import {loadReplayJudger,replayChartDigest,replayJudgementSummary} from '../web/replay.mjs';

const noteTag=[{name:'notes'}];
// Synthetic chart with exactly the attached chart's counts (Tasks.md D10):
// 460 taps, 539 longs (62 same-beat horizontal, 464 lenient), 6384
// decoration lines, 75 isolated decoration points. No original data.
function attachedShapeChart(){
 let nextNode=1,nextLink=1;
 const nodes=[],links=[];
 const node=(beat,x,tags)=>{const n={id:nextNode++,beat,x,...(tags?{tags}:{})};nodes.push(n);return n;};
 const link=(from,to,tags)=>{links.push({id:nextLink++,from:from.id,to:to.id,...(tags?{tags}:{})});};
 const xs=[-1.5,-0.5,0.5,1.5];
 for(let i=0;i<460;i++)node(i,xs[i%4],noteTag);
 for(let i=0;i<62;i++)link(node(1000+i,-1.5),node(1000+i,1.5),noteTag);
 for(let i=0;i<402;i++)link(node(2000+i*2,-1.5),node(2001+i*2,0.5),noteTag);
 for(let i=0;i<75;i++)link(node(3000+i*2,0.5),node(3001+i*2,0.5),noteTag);
 const chain=[];
 for(let j=0;j<6385;j++)chain.push(node(5000+j*0.5,0));
 for(let j=0;j<6384;j++)link(chain[j],chain[j+1]);
 for(let k=0;k<75;k++)node(20000+k,0);
 return {formatVersion:1,metadata:{format:'nodenote_chart',chartId:'synthetic-d10',title:'Synthetic D10'},
  bpmCurve:[{startBeat:'-Infinity',endBeat:'Infinity',startBpm:179,endBpm:179,interpolation:'STEP'}],
  chartOffsetMs:70,difficulties:[{name:'HARD',author:'synthetic',level:16,nodes,links}]};
}
function smallChart(){
 let n=1,l=1;const nodes=[],links=[];
 const node=(beat,x,tags)=>{const p={id:n++,beat,x,...(tags?{tags}:{})};nodes.push(p);return p;};
 const link=(a,b,tags)=>{links.push({id:l++,from:a.id,to:b.id,...(tags?{tags}:{})});};
 node(2,-0.5,noteTag); // pure tap, beat 2 lane 2
 const d1=node(1,-1.5),d2=node(3,0.5);link(d1,d2,noteTag); // diagonal, lenient
 const v1=node(4,0.5),v2=node(6,0.5);link(v1,v2,noteTag); // vertical 2 beats, not lenient
 const s1=node(8,-1.5),s2=node(8,1.5);link(s1,s2,noteTag); // same-beat, lenient
 return {formatVersion:1,metadata:{format:'nodenote_chart',chartId:'synthetic-small',title:'Small'},
  bpmCurve:[{startBeat:'-Infinity',endBeat:'Infinity',startBpm:120,endBpm:120,interpolation:'STEP'}],
  chartOffsetMs:0,difficulties:[{name:'EASY',level:2,nodes,links}]};
}

test('preview counts the attached chart shape: 460 taps, 539 longs, 6384 lines, 75 dots',()=>{
 const preview=previewNodenoteData(attachedShapeChart());
 const d=preview.difficulties[0];
 assert.equal(d.taps.length,460);
 assert.equal(d.holds.length,539);
 assert.equal(d.holds.filter(h=>h.kind==='same-beat').length,62);
 assert.equal(d.holds.filter(h=>h.lenient).length,464);
 assert.equal(d.lines.length,6384);
 assert.equal(d.dots.length,75);
});

test('ndntCharts converts the attached shape with the NODENOTE hit width and lenient spans',()=>{
 const {charts,beatZeroMs}=ndntCharts(attachedShapeChart());
 assert.equal(charts.length,1);
 const c=charts[0];
 assert.equal(c.difficulty,'HARD');assert.equal(c.level,'16');
 assert.ok(Math.abs(c.bpm-179)<0.01);
 assert.equal(c.offset,70);assert.equal(beatZeroMs,70);
 assert.equal(c.notes.length,460+539*2); // taps + both endcaps of every long
 assert.equal(c.edges.length,402+75); // same-beat longs become two taps, no edge
 assert.ok(c.notes.every(n=>n.width===1.5&&n.hitWidth===NODENOTE_HIT_WIDTH));
 assert.equal(c.lenientSpans.length,464);
 assert.equal(c.lenientSpans.filter(s=>s[0]===s[1]).length,62);
 assert.equal(c.missingLinks,0);
});

test('lenient spans carry exact times and lanes; same-beat longs become two taps',()=>{
 const {charts}=ndntCharts(smallChart());
 const c=charts[0];
 // 120 BPM: beat 1 = 500ms. Diagonal 500->1500ms lanes 1->3; same-beat 4000ms lanes 1->4.
 assert.deepEqual(c.lenientSpans,[[500,1500,1,3],[4000,4000,1,4]]);
 assert.equal(c.notes.length,7);
 assert.equal(c.edges.length,2);
 assert.ok(c.notes.every(n=>n.hitWidth===0.500022));
});

test('readBeatmapPackage reads a bare .ndnt chart without audio',async()=>{
 const file=new File([JSON.stringify(smallChart())],'small.ndnt',{type:'application/json'});
 const parsed=await readBeatmapPackage(file);
 assert.equal(parsed.packageFormat,'ndnt-chart-v1');
 assert.equal(parsed.title,'Small');
 assert.equal(parsed.charts.length,1);
 assert.equal(parsed.charts[0].notes.length,7);
 assert.deepEqual(parsed.maps,[{media:null,glyphs:[],modSources:[]}]);
 await assert.rejects(readBeatmapPackage(new File(['not json'],'bad.ndnt')),/読み込めません/);
 await assert.rejects(readBeatmapPackage(new File(['{}'],'empty.ndnt')),/読み込めません/);
});

test('replay digest separates hit width and lenient spans from the visual chart',async()=>{
 const {charts}=ndntCharts(smallChart());
 const [c]=charts;
 const base=await replayChartDigest(c,webcrypto.subtle);
 const noSpans=await replayChartDigest({...c,lenientSpans:[]},webcrypto.subtle);
 const noHit=await replayChartDigest({...c,notes:c.notes.map(n=>{const {hitWidth,...rest}=n;return rest;})},webcrypto.subtle);
 const same=await replayChartDigest(structuredClone(c),webcrypto.subtle);
 assert.equal(same,base);
 assert.equal(new Set([base,noSpans,noHit]).size,3);
});

test('the converted chart grades a lenient tap JUST through the real judge',async()=>{
 const {charts}=ndntCharts(smallChart());
 const load=async chart=>{
  const {instance}=await WebAssembly.instantiate(await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url)));
  loadReplayJudger(instance.exports,chart,null);return instance.exports;
 };
 // Notes by time: diagonal head 500ms, tap 1000ms lane 2, diagonal tail 1500ms.
 // The tap is overlapped by the diagonal lenient span at 1090ms (+90ms).
 const w=await load(charts[0]);
 w.judge_frame(1090,2,2);
 assert.equal(w.note_state(1),1,'lenient +90ms tap is JUST');
 assert.equal(w.judgment_count(),3);
 assert.equal(w.judgment_kind(2),1);
 assert.equal(w.judgment_error_ms(2),0,'lenient JUST records no timing error');
 assert.deepEqual(replayJudgementSummary(w,null).counts,[1,0,2]);
 const plain=structuredClone(charts[0]);delete plain.lenientSpans;
 const w2=await load(plain);
 w2.judge_frame(1090,2,2);
 assert.equal(w2.note_state(1),3,'same tap without a span is a late FAR');
 assert.deepEqual(replayJudgementSummary(w2,null).counts,[0,1,2]);
});
