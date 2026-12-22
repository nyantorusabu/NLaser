import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseProject} from '../web/charts.mjs';
import {addPlaybackJudgment,drawPlaybackProgress,playbackProgress,progressHover} from '../web/playfield.mjs';

test('the seekbar uses chart seconds, floors the label, and clamps the fill',()=>{
  const end=118545.45454545454;
  for(const [ms,ready,fraction,elapsed] of [[-4000,true,0,0],[-1,true,0,0],
    [0,false,0,0],[526,false,526/end,0],[10831,false,10831/end,10],
    [end,false,1,118],[end+800,false,1,118]]) {
    assert.deepEqual(playbackProgress(ms,end),{ready,fraction,elapsed,total:118});
  }
  assert.deepEqual(playbackProgress(0,0),{ready:false,fraction:0,elapsed:0,total:0});
});

test('stage placement and hover are identical with pillarbox or letterbox',()=>{
  const rect={left:10,top:20,width:800,height:680};
  assert.equal(progressHover(610,64,rect),120);
  assert.equal(progressHover(610,58,rect),null);
  assert.equal(progressHover(610,95,rect),null);
  assert.equal(progressHover(9,65,rect),null);
  const calls=[];
  const ctx={save(){},restore(){},beginPath(){},rect(){},clip(){},fillRect(...args){calls.push(['rect',this.fillStyle,this.globalAlpha,...args]);},
    fillText(...args){calls.push(['text',this.fillStyle,this.globalAlpha,...args]);}};
  drawPlaybackProgress(ctx,800,680,-100,118545,'#000000',null);
  assert.deepEqual(calls.map(c=>c.slice(0,4)),[
    ['rect','#000000',.5,0],['rect','#aaaaaa',1,0],['text','#000000',.5,'READY']]);
  assert(Math.abs(calls[0][4]-40)<1e-8);
  calls.length=0;drawPlaybackProgress(ctx,800,680,10831,118545,'#000000',120);
  assert(Math.abs(calls[2][5]-800*10831/118545)<1e-8);
  assert.deepEqual(calls.at(-1).slice(0,4),['text','#000000',.5,'88']);
  assert.equal(ctx.globalAlpha,1);
});

test('the original confirmed duration is the last note time before the audio offset', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const p=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const c=parseProject(p).charts.find(c=>c.title.toLowerCase()==='kill the night'&&c.difficulty.toLowerCase()==='hard');
  const B=p.targets.find(t=>t.name==='main').blocks;
  assert.equal(B['a?d'].next,'a?e');
  assert.equal(B.ciL.inputs.OPERAND1[1][1],'CHART.ms');
  assert.equal(B.ciM.inputs.t[1][1],'ready');
  assert.equal(B['a?Q'].fields.OPERATOR[0],'floor');
  assert.equal(B.ciR.inputs.NUM1[1][1],'CHART.endMs');
  assert.equal(B.yx.fields.LIST[0],'@PLAYER.HAKU2MS');
  const bytes=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
  const w=(await WebAssembly.instantiate(bytes)).instance.exports;
  w.configure(c.bpm,c.offset);
  for(const [a,b] of c.tempo)w.tempo(a,b);
  for(const n of c.notes)w.note(n.beat,n.lane,n.width);
  w.compile();
  const end=c.notes.reduce((m,_,i)=>Math.max(m,w.note_time(i)-c.offset),0);
  assert(Math.abs(end-118545.45454545454)<1e-6,String(end));
});

test('only the first strict same-kind overlap is merged; later rows keep their order',()=>{
  const m=[], end=24000, add=(kind,ms)=>addPlaybackJudgment(m,kind,ms,end);
  add(1,1000); add(4,-1);
  add(2,1000); add(2,1200); // touching at 1100 is not overlap
  add(3,1100); add(4,1100);
  add(2,1100); // joins the first row without swallowing the second
  assert.deepEqual(m,[
    {kind:2,center:1050,radius:150},{kind:2,center:1200,radius:100},
    {kind:3,center:1100,radius:100},{kind:4,center:1100,radius:100},
  ]);
  const ctx={save(){},restore(){},beginPath(){},rect(){},clip(){},fillRect(){},fillText(){},
    arc(x,y,r){trace.push([this.fillStyle,x,y,r]);},
    fill(){},moveTo(x,y){trace.push([this.strokeStyle,x,y]);},
    lineTo(x,y){trace.push([this.strokeStyle,x,y]);},stroke(){}};
  const trace=[];
  drawPlaybackProgress(ctx,480,440,1500,end,'#000',null,[m[3],...m.slice(0,3)]);
  assert.deepEqual(trace,[['#55ccff',20,42],['#55ccff',22,42],['#55ccff',24,42,2],
    ['#ffcc55',22,42,2],['#ff6666',22,42,2]]);
});

test('the original reads the note timestamp and draws the three judgment colors in their authored layers',
    {skip:!process.env.RELASER_REFERENCE},()=>{
  const p=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const b=p.targets.find(t=>t.name==='main').blocks;
  assert.equal(b['aSM'].inputs.custom_block[1],'.A');
  assert.equal(b['.F'].opcode,'operator_lt');
  assert.equal(b['ahi'].fields.VARIABLE[0],'CHART.misslog.ms');
  assert.equal(b['zV'].inputs.NUM2[1][1],'0.5');
  assert.deepEqual(b['a/s'].fields.LIST,['PLAYER.log.notesHit','rw']);
  assert.equal(b.cdB.inputs.NUM2[1][1],'3');
  for(const [colorBlock,layerBlock,color,layer] of [
    ['a?B','cix','#ff6666','1010.01'],['a?D','ciz','#55ccff','1010'],['a?F','ciB','#ffcc55','1010'],
  ]){
    assert.equal(b[colorBlock].inputs.VALUE[1][1],color);
    assert.equal(b[layerBlock].inputs.VALUE[1][1],layer);
  }
  assert.equal(b.L_.inputs.k[1][1],'4');
  assert.equal(b.L_.inputs.z[1][1],'178');
});

test('failed unstarted links log at their source while active-link breaks log the joint',async()=>{
  const w=(await WebAssembly.instantiate(readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url)))).instance.exports;
  w.configure(120,320);
  w.note(2,1,1);w.note(5,1,1);
  w.mark_head(0);w.link(0,1);w.compile();
  const trace=()=>Array.from({length:w.judgment_count()},(_,i)=>[
    w.judgment_kind(i),w.judgment_note(i),w.judgment_log_note(i),
  ]);
  w.judge_frame(1460,0,0);
  assert.deepEqual(trace(),[[4,0,0],[4,1,0]]);
  w.reset();
  w.judge_frame(1320,1,1);
  assert.deepEqual(trace(),[[1,0,0]]);
  w.judge_frame(1550,0,0);
  assert.deepEqual(trace(),[[4,1,1]]);
});

test('recorded original Kill the Night / Hard MISS spans match on the same render frames',
    {skip:!process.env.RELASER_REFERENCE},async()=>{
  const r=JSON.parse(readFileSync(new URL('./fixtures/kill-the-night-judgment-bar.json',import.meta.url),'utf8'));
  const p=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const c=parseProject(p).charts.find(c=>c.title.toLowerCase()===r.song.toLowerCase()
    &&c.difficulty.toLowerCase()===r.difficulty.toLowerCase());
  assert.equal(c.offset,r.offsetMs);
  const w=(await WebAssembly.instantiate(readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url)))).instance.exports;
  w.configure(c.bpm,c.offset);
  for(const values of c.tempo)w.tempo(...values);
  for(const values of c.speed)w.speed(...values);
  c.notes.forEach((n,i)=>{w.note(n.beat,n.lane,n.width);if(n.links.length)w.mark_head(i);});
  for(const values of c.edges)w.link(...values);
  w.compile();
  const end=c.notes.reduce((max,_,i)=>Math.max(max,w.note_time(i)-c.offset),0);
  assert(Math.abs(end-r.endMs)<1e-6);
  const marks=[];
  let next=0;
  for(const ms of r.frames){
    if(ms===r.snapshots[next]?.[0]){
      const expected=r.snapshots[next][1];
      const actual=marks.flatMap(m=>[m.kind,m.center,m.radius]);
      assert.equal(actual.length,expected.length,`chart time ${ms}`);
      for(let i=0;i<actual.length;i++){
        if(i%3===0){assert.equal(expected[i],'miss');assert.equal(actual[i],4);}
        else assert(Math.abs(actual[i]-expected[i])<1e-6,`chart time ${ms}, mark entry ${i}`);
      }
      next++;
    }
    w.judge_frame(ms+c.offset,0,0);
    for(let i=0;i<w.judgment_count();i++){
      addPlaybackJudgment(marks,w.judgment_kind(i),w.note_time(w.judgment_log_note(i))-c.offset,end);
    }
  }
  assert.equal(next,r.snapshots.length);
});

test('Full extends the playback bar without changing its unit (and offsets it below the safe-area top)',()=>{
  const portrait={left:12,top:34,width:360,height:780};
  const wide={left:12,top:34,width:960,height:360};
  // Native top = 3*scale below the viewport/safe-area top (scale .75/.1).
  assert.equal(progressHover(12+270,34+3*.75+2,portrait,'native'),120);
  assert.equal(progressHover(12+270,34+3*.75+2,portrait,'scratch'),null);
  assert.equal(progressHover(12+270,34+20,portrait,'native'),null);
  assert.equal(progressHover(12+900,34+3+2,wide,'scratch'),null);
  assert.equal(progressHover(12+900,34+3+2,wide,'native'),210);
  assert.equal(progressHover(12,34+3,wide,'native'),-240);
  assert.equal(progressHover(12+480,34+3,wide,'native'),0);
  assert.equal(progressHover(12+960,34+3,wide,'native'),240);
  // Safe-area inset shifts the hover strip down with the painted bar.
  assert.equal(progressHover(12+900,34+24+3+2,wide,'native',{top:24}),210);
  assert.equal(progressHover(12+900,34+3+2,wide,'native',{top:24}),null);
  const fills=[];
  const ctx={fillRect(...rect){fills.push(rect);},fillText(){}};
  drawPlaybackProgress(ctx,960,360,1500,5000,'#000',null,[],'native');
  assert.deepEqual(fills,[[0,3,960,8],[0,3,960,6],[0,3,288,6]]);
  fills.length=0;
  drawPlaybackProgress(ctx,960,360,1500,5000,'#000',null,[],'native',{top:24});
  assert.deepEqual(fills,[[0,27,960,8],[0,27,960,6],[0,27,288,6]]);
});
