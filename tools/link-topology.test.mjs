import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseProject,parseRows} from '../web/charts.mjs';

const binary=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
async function engine(){return (await WebAssembly.instantiate(binary)).instance.exports;}
function configure(w,notes,edges){
  w.configure(120,0);
  for(const [beat,lane,width=1] of notes)w.note(beat,lane,width);
  for(const [from,to] of edges)w.link(from,to);
  w.compile();
}
const stats=w=>[w.stat(0),w.stat(1),w.stat(2),w.stat(3),w.stat(4)];
const diamond=[[0,1],[0,4],[1,2],[2,3]];
const connected=[[0,2],[1,2],[2,3]];

test('converging links each count at the joint and activate its next link once',async()=>{
  const w=await engine();
  configure(w,diamond,connected);
  assert.equal(w.chart_combo(),5);
  w.judge_frame(0,15,15);
  for(let ms=50;ms<=500;ms+=50)w.judge_frame(ms,15,0);
  assert.deepEqual(stats(w),[4,0,0,4,4]);
  assert.deepEqual([0,1,2].map(i=>Boolean(w.link_done(i))),[true,true,false]);
  for(let ms=550;ms<=1000;ms+=50)w.judge_frame(ms,15,0);
  assert.deepEqual(stats(w),[5,0,0,5,5]);
  assert.deepEqual([0,1,2].map(i=>Boolean(w.link_done(i))),[true,true,true]);
  w.reset();
  assert.deepEqual(stats(w),[0,0,0,0,0]);
  assert.deepEqual([0,1,2].map(i=>Boolean(w.link_done(i))),[false,false,false]);
  assert.equal(w.chart_combo(),5);
});

test('one missed parent leaves its sibling and continuation playable',async()=>{
  const w=await engine();
  configure(w,diamond,connected);
  w.judge_frame(0,1,1);
  for(let ms=50;ms<=1000;ms+=50)w.judge_frame(ms,3|4,0);
  assert.deepEqual(stats(w),[3,0,2,2,2]);
  assert.equal(w.note_state(2),1);
  assert.equal(w.note_state(3),1);
});
test('joint with all incoming links lost can recover without a new head score',async()=>{
  const w=await engine();
  configure(w,diamond,connected);
  w.judge_frame(0,15,15);
  for(let ms=50;ms<=450;ms+=50)w.judge_frame(ms,0,0);
  assert.deepEqual(stats(w),[2,0,2,0,2]);
  assert.equal(w.note_state(2),0);
  w.judge_frame(500,2,0);
  assert.deepEqual(stats(w),[2,0,2,0,2]);
  for(let ms=550;ms<=1000;ms+=50)w.judge_frame(ms,6,0);
  assert.deepEqual(stats(w),[3,0,2,1,2]);
});
test('source supports same-time chains and bounds malformed self loops',async()=>{
  const w=await engine();
  const c=parseRows(['#Graph/120/0','*Hard/8','0/1/0/1/2/3','0/2/0/1/4','0/3/0/1/4','0/4/0/1/null'])[0];
  configure(w,c.notes.map(n=>[n.beat,n.lane,n.width]),c.edges);
  assert.deepEqual(c.edges,[[0,1],[0,2],[1,3],[2,3]]);
  w.judge_frame(0,1,1);
  assert.deepEqual(stats(w),[5,0,0,5,5]);
  assert.equal(w.chart_combo(),5);
  configure(w,[[0,1]],[[0,0],[2,0],[0,2]]);
  w.judge_frame(0,15,15);
  assert.equal(w.chart_combo(),1);
  assert.deepEqual(stats(w),[0,0,0,0,0]);
});
test('missed backward equal-time links revisit one earlier row on each following frame',async()=>{
  const w=await engine();
  configure(w,[[0,2],[0,3],[0,1],[1,4]],[[2,1],[1,0],[0,3]]);
  w.judge_frame(0,0,0);
  w.judge_frame(144,0,0);
  assert.deepEqual(stats(w),[0,0,2,0,0]);
  assert.deepEqual([0,1,2].map(i=>Boolean(w.link_done(i))),[true,false,false]);
  w.judge_frame(160,0,0);
  assert.deepEqual(stats(w),[0,0,3,0,0]);
  w.judge_frame(176,0,0);
  assert.deepEqual(stats(w),[0,0,4,0,0]);
  assert.equal(w.chart_combo(),4);
  assert.deepEqual([0,1,2].map(i=>Boolean(w.link_done(i))),[true,true,true]);
  // Reset must discard any scheduled revisits from the prior play.
  w.reset();
  w.judge_frame(144,0,0);
  w.reset();
  w.judge_frame(0,0,0);
  assert.deepEqual(stats(w),[0,0,0,0,0]);
});

test('a forward link released by an expired revisited row is reconsidered in the same frame',async()=>{
  const w=await engine();
  configure(w,[[0,2],[0,3],[0,1],[1,4]],[[2,0],[0,1],[1,3]]);
  w.judge_frame(144,0,0);
  assert.deepEqual(stats(w),[0,0,2,0,0]);
  w.judge_frame(160,0,0);
  assert.deepEqual(stats(w),[0,0,4,0,0]);
  // Successful links still run through an equal-time chain in one frame.
  w.reset();
  w.judge_frame(0,15,1);
  assert.deepEqual(stats(w),[3,0,0,3,3]);
  assert.deepEqual([0,1,2].map(i=>Boolean(w.link_done(i))),[true,true,false]);
});

// Transcribe PLAYER.loadChart: raw row IDs are relative to the difficulty
// header (including skipped event rows), and each resolved Rlink entry counts.
function scratchReverseGraphs(rows){
  const charts=[];
  for(let i=0;i<rows.length;i++){
    if(!rows[i].startsWith('*'))continue;
    const positions=[], edges=[], reverse=[];
    const noteRows=[];
    for(let j=i+1;j<rows.length&&!/^[#*]/.test(rows[j]);j++){
      const fields=rows[j].split('/');
      if(['bpm','spd','cam','col','line','mod'].includes(fields[0]))continue;
      assert(Number.isFinite(+fields[0]),rows[j]);
      positions.push(j-i);
      noteRows.push(fields);
      reverse.push([]);
    }
    let missing=0;
    for(let row=0;row<noteRows.length;row++){
      const tokens=noteRows[row];
      if(tokens[4]==='null')continue;
      for(let j=4;j<tokens.length;j++){
        const dst=positions.indexOf(Number(tokens[j]));
        if(dst<0){missing++;continue;}
        reverse[dst].push(row);
        edges.push([row,dst]);
      }
    }
    charts.push({reverse,edges,missing,
      combo:reverse.reduce((acc,list)=>acc+(list.length||1),0)});
  }
  return charts;
}
test('reverse links and chartCombo match all 29 original charts', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const p=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const rows=Object.values(p.targets.find(t=>t.isStage).lists).find(([name])=>name==='譜面データ/charts')[1];
  const original=scratchReverseGraphs(rows), {charts}=parseProject(p);
  const w=await engine();
  assert.equal(original.length,29);
  assert.equal(charts.length,29);
  let notes=0,edges=0,combo=0,unresolved=0,multi=0,ties=0;
  charts.forEach((c,i)=>{
    const ref=original[i];
    assert.deepEqual(c.edges,ref.edges);
    assert.equal(c.missingLinks,ref.missing);
    assert.equal(c.notes.length,ref.reverse.length);
    w.configure(c.bpm,c.offset);
    for(const [beat,bpm] of c.tempo)w.tempo(beat,bpm);
    for(const [beat,multiplier] of c.speed)w.speed(beat,multiplier);
    c.notes.forEach((n,j)=>{
      w.note(n.beat,n.lane,n.width);
      if(n.links.length)w.mark_head(j);
    });
    for(const [from,to] of c.edges)w.link(from,to);
    w.compile();
    assert.equal(w.chart_combo(),ref.combo,`${c.title} / ${c.difficulty}`);
    // Allow one additional sweep after the final note deadline for authored backward rows.
    for(let t=w.note_time(0)-133;t<=w.note_time(c.notes.length-1)+186;t+=16)w.judge_frame(t,0,0);
    assert.deepEqual(stats(w),[0,0,ref.combo,0,0],`${c.title} / ${c.difficulty} no-input timeline`);
    assert(c.edges.every((_,j)=>w.link_done(j)));
    notes+=c.notes.length;
    edges+=c.edges.length;
    combo+=ref.combo;
    unresolved+=ref.missing;
    multi+=ref.reverse.filter(parents=>parents.length>1).length;
    ties+=c.edges.filter(([a,b])=>c.notes[a].beat===c.notes[b].beat).length;
  });
  assert.deepEqual({notes,edges,combo,unresolved,multi,ties},
    {notes:22739,edges:11476,combo:23300,unresolved:0,multi:452,ties:3121});
});


test('a delayed final frame leaves the actual Liar Dancer Easy result pending by one MISS', {skip:!process.env.RELASER_REFERENCE},async()=>{
 const project=JSON.parse(readFileSync(process.env.RELASER_REFERENCE));
 const c=parseProject(project).charts.find(c=>c.title==='ライアーダンサー'&&c.difficulty==='easy');
 const w=await engine();
 w.configure(c.bpm,c.offset);
 for(const [beat,bpm] of c.tempo)w.tempo(beat,bpm);
 for(const [beat,speed] of c.speed)w.speed(beat,speed);
 for(const n of c.notes)w.note(n.beat,n.lane,n.width);
 for(const [from,to] of c.edges)w.link(from,to);
 w.compile();
 const end=Math.max(...c.notes.map((_,i)=>w.note_time(i)));
 for(let t=-4000;t<end-200;t+=16.67)w.judge_frame(t,0,0);
 w.judge_frame(end+551,0,0);
 assert.equal(w.stat(2),286);
 assert.equal(w.has_pending_judgment_revisit(),1);
 assert.deepEqual(c.edges.filter((_,i)=>!w.link_done(i)),[[280,282]]);
 w.judge_frame(end+568,0,0);
 assert.equal(w.has_pending_judgment_revisit(),0);
 assert.equal(w.stat(2),287);
 assert.equal(w.stat(2),w.chart_combo());
 w.reset();
 assert.equal(w.has_pending_judgment_revisit(),0);
});
