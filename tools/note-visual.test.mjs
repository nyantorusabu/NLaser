import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {cameraProjection,visitAuthoredNote,visitAuthoredLink,projectNotePen,DEFAULT_SCROLL,LANE_START,LANE_END} from '../web/playfield.mjs';
import {parseProject} from '../web/charts.mjs';
import {originalOracle} from './mod-scratch-trace.mjs';

const ref=process.env.RELASER_REFERENCE;
const records=(note, z, shadow)=>{
  const out=[];
  visitAuthoredNote(note,z,shadow,(a,b)=>out.push([shadow?-1.1:0,...a,...b,3]));
  return out;
};
const same=(a,b,epsilon=1e-6)=>a.length===b.length&&a.every((n,i)=>Math.abs(n-b[i])<epsilon);

test('original normal note shapes keep distinct shadow and body layers and pencil-thin notes', {skip:!ref},()=>{
  const p=JSON.parse(readFileSync(ref,'utf8'));
  const {traceNote}=originalOracle(p);
  for(const [lane,height,width,depth] of [[2,50,1,100],[2,100,.12,100],[3.5,40,.1200005,2],
    [3.5,40,.120002,2],[4,-3,1,-7],[1,0,1,120],[4,100,1.5,1000]]) {
    const expected=traceNote([lane,height,width,depth,'#ffffff','#111111'])
      .map(r=>[Number(r[8]),...r.slice(0,6).map(Number),Number(r[7])]);
    const note={lane,height,width};
    const actual=[...records(note,depth,true),...records(note,depth,false)];
    assert.equal(actual.length,expected.length);
    actual.forEach((row,i)=>assert(same(row,expected[i]),JSON.stringify({row,at:expected[i]})));
  }
});

test('authored links preserve endpoint direction, boundary caps, thickness and raised shadows', {skip:!ref},()=>{
  const {traceLong}=originalOracle(JSON.parse(readFileSync(ref,'utf8')));
  for(const args of [
    [2,20,1,100,4,40,2,500], [2,20,1,-20,4,40,2,500], [4,40,2,500,2,20,1,-20],
    [2,20,1,-20,4,40,2,1100], [4,40,2,1100,2,20,1,-20], [4,40,2,1200,2,20,1,300],
    [2,20,.12,-20,4,40,.12,1200], [2,20,.12,100,4,40,2,500], [2,20,.1200005,100,4,40,.1200005,500],
    [2,20,1,300,4,40,2,300], [2,20,1,-50,4,40,2,-20], [2,20,1,1200,4,40,2,1550],
    [2,0,1,-10,4,0,1,1500], [2,-20,1,100,4,0,2,500], [2,-100,1,300,4,1,2,1200],
    [2,20,1,-20,4,40,2,0], [2,20,1,0,4,40,2,1000], [2,20,1,1000,4,40,2,1200],
  ]){
    const [lane,height,width,z,targetLane,targetHeight,targetWidth,targetZ]=args;
    const expected=traceLong([...args,'#ffffff','#222222'])
      .map(r=>[Number(r[8]),...r.slice(0,6).map(Number),Number(r[7])]);
    const actual=[];
    for(const shadow of [false,true])visitAuthoredLink({lane,height,width},z,
      {lane:targetLane,height:targetHeight,width:targetWidth},targetZ,shadow,
      (a,b)=>actual.push([shadow?-1.1:0,...a,...b,3]));
    assert.equal(actual.length,expected.length,args.join('/'));
    actual.forEach((r,i)=>assert(same(r,expected[i]),JSON.stringify({args,r,expected:expected[i]})));
  }
});

test('Scratch public play geometry matches the note edges emitted at the same WASM replay frames', {skip:!ref},async()=>{
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/kill-the-night-note-renderer.json',import.meta.url)));
  const p=JSON.parse(readFileSync(ref,'utf8'));
  const chart=parseProject(p).charts.find(x=>x.title.toLowerCase()===fixture.song.toLowerCase()
    &&x.difficulty.toLowerCase()===fixture.difficulty.toLowerCase());
  const bytes=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
  const w=(await WebAssembly.instantiate(bytes)).instance.exports;
  w.configure(chart.bpm,chart.offset);
  for(const row of chart.tempo)w.tempo(...row);
  for(const row of chart.speed)w.speed(...row);
  chart.notes.forEach((n,i)=>{w.note(n.beat,n.lane,n.width);if(n.links.length)w.mark_head(i);});
  for(const row of chart.edges)w.link(...row);
  w.compile();
  const joins=new Set(chart.edges.flat());
  const indexed=chart.notes.map((n,i)=>({...n,i,z:w.note_z(i)}));
  const drawn=indexed.slice().sort((a,b)=>b.z-a.z);
  let matched=0,matchedLinks=0,frames=0;
  const {traceSpatial,tracePen}=originalOracle(p,{
    camera:fixture.samples[0].camera,matrix:fixture.cameraMatrix,
  });
  for(const [ms,z,option,constant] of fixture.clockSamples){
    assert.equal(option*constant,DEFAULT_SCROLL);
    assert(Math.abs(w.position(ms+chart.offset)*DEFAULT_SCROLL-z)<1e-6);
  }
  for(const ms of fixture.frames){
    const t=ms+chart.offset;
    w.judge_frame(t,0,0);
    const sample=fixture.samples[frames];
    if(sample?.ms!==ms)continue;
    frames++;
    const visible=drawn.map(n=>[n,(n.z-w.position(t))*DEFAULT_SCROLL])
      .filter(([n,z])=>z>=LANE_START&&z<LANE_END&&!w.note_state(n.i)&&(!joins.has(n.i)||z>=0));
    const edges=[true,false].flatMap(shadow=>visible.flatMap(([n,z])=>records(n,z,shadow)));
    assert.equal(edges.length,sample.noteEdges,'drawn note edges at '+ms);
    let live=sample.rows.slice();
    const projection=cameraProjection(sample.camera,800,600);
    const renderedLinks=[];
    for(const [i,[from,to]] of chart.edges.entries()){
      if(w.link_done(i))continue;
      const a=indexed[from],b=indexed[to],at=w.position(t),za=(a.z-at)*DEFAULT_SCROLL,zb=(b.z-at)*DEFAULT_SCROLL;
      if(![za,zb].some(z=>z>=LANE_START&&z<LANE_END))continue;
      for(const shadow of [false,true])visitAuthoredLink(a,za,b,zb,shadow,
        (p,q)=>renderedLinks.push([shadow?-1.1:0,...p,...q,3]));
    }
    for(const [edge,link] of [...edges.map(row=>[row,false]),...renderedLinks.map(row=>[row,true])]){
      const i=live.findIndex(row=>same(edge,row));
      assert(i>=0,'missing source '+(link?'link':'note')+' edge at '+ms+': '+edge.join('/'));
      const original=live.splice(i,1)[0];
      const [layer,...xyz]=original;
      const projected=traceSpatial([...xyz,'#ffffff']);
      const a=edge.slice(1,4),b=edge.slice(4,7);
      const candidate=projectNotePen(projection,5/3,a,b);
      const pen=projected ? tracePen(...projected) : [];
      assert.equal(candidate.length,pen.length,JSON.stringify({layer,xyz,projected,candidate,pen}));
      candidate.forEach((stroke,j)=>assert(same(stroke.flat(),pen[j].flat()),ms+'ms pen width or coordinate'));
      if(link)matchedLinks++;else matched++;
    }
    // The remaining four original segments are the lane's key targets.
    assert.deepEqual(live,Array.from({length:4},(_,i)=>[-1.1,-100+50*i,0,0,-50+50*i,0,0,3]));
  }
  assert.equal(frames,7);
  assert.equal(matched,164);
  assert.equal(matchedLinks,20);
});
