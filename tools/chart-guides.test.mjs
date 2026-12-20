import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {compileGuides,createGuideTrack} from '../web/chart-guides.mjs';
import {parseProject,parseRows} from '../web/charts.mjs';

const file=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
const equal=(a,b)=>assert(Math.abs(a-b)<1e-5,`${a} vs ${b}`);
function frame(track,scroll){
  const seen=[];
  const height=track.visit(scroll,(a,b)=>seen.push([a,b]));
  return {seen,height};
}
test('guide-only index, ordered fan-out, reversed speed and clipping at both ends',()=>{
  const rows=parseRows(['#Test/120/0','*Test/1','3/4/0/1/null','line/bad/4/0/null',
    'line/2/1/0/3,4,1','line/-2/4/40/null','line/0/3/80/null'])[0].guides;
  const w={chart_position_at_beat:b=>-b*400};
  const links=compileGuides(w,rows);
  assert.deepEqual(links,[[[-75,0,-1120],[75,30,1120]],[[-75,0,-1120],[25,60,0]]]);
  const guide=createGuideTrack(links);
  const {seen,height}=frame(guide,0);
  assert.equal(seen.length,2);assert.equal(height,60);
  assert.equal(seen[0][0][2],-100);assert.equal(seen[0][1][2],1000);
  equal(seen[0][1][1],28.392857142857142);
  assert.deepEqual(frame(guide,2000),{seen:[],height:0});
  assert.deepEqual(frame(createGuideTrack([]),0),{seen:[],height:0});
  assert.equal(createGuideTrack([]).hasGuides,false);
  assert.equal(compileGuides(w,rows,{mirror:true})[0][0][0],75);
  assert.deepEqual(frame(createGuideTrack([[[0,20,0],[5,20,0]]]),0),{seen:[[[0,20,0],[5,20,0]]],height:0});
});

// Integrate a step function independently for the original chart clocks.
function integral(points,k,base){
  if(k===0)return 0;
  const low=Math.min(0,k),high=Math.max(0,k);
  let total=0,at=low,value=base;
  for(const [start,next] of points){
    if(start<=low){value=next;continue;}
    if(start>=high)break;
    total+=(start-at)*value;at=start;value=next;
  }
  return Math.sign(k)*(total+(high-at)*value);
}
function scratchGuides(chart,mirror,scroll){
  const tempo=chart.tempo.map(([b,bpm])=>[b,60000/bpm]).sort((a,b)=>a[0]-b[0]);
  const ms=b=>integral(tempo,b,60000/chart.bpm);
  const sp=chart.speed.map(([b,value])=>[ms(b),value]).sort((a,b)=>a[0]-b[0]);
  const p=([b,x,y])=>[(mirror?5-Number(x):Number(x))*50-125,Number(y)*.75,integral(sp,ms(Number(b)),1)*scroll];
  return chart.guides.flatMap((row,i,all)=>{
    if(row[3]==='null')return [];
    return row[3].split(',').map(link=>{
      const l=p(all[i]),r=p(all[Number(link)-1]);
      return l[2]>r[2]+1e-8?[r,l]:[l,r];
    });
  });
}
function scratchFrame(lines,offset){
  const seen=[];let height=0;
  for(const [a,b] of lines){
    const s=a[2]-offset,e=b[2]-offset;
    if(s>1000 || e< -100)continue;
    const y=t=>((t-s)*b[1]+(e-t)*a[1])/(e-s);
    const x=t=>((t-s)*b[0]+(e-t)*a[0])/(e-s);
    if(s<=0&&e>=0&&s!==e)height=Math.max(height,y(0));
    seen.push([s< -100?[x(-100),y(-100),-100]:[a[0],a[1],s], e>1000?[x(1000),y(1000),1000]:[b[0],b[1],e]]);
  }
  return {seen,height};
}
test('the two authored original charts preserve all links and clipped world geometry', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const source=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const {charts}=parseProject(source);
  const read=(target,name)=>Object.values(target.variables).find(([n])=>n===name)[1];
  const scroll=read(source.targets.find(t=>t.name==='main'),'OPTION.speed')
    *read(source.targets.find(t=>t.isStage),'%PLAYER.speed');
  assert.equal(charts.length,29);assert.equal(charts.reduce((n,c)=>n+c.guides.length,0),2403);
  const marked=charts.filter(c=>c.guides.length);assert.equal(marked.length,2);
  let count=0;
  for(const c of marked)for(const mirror of [false,true]){
    const w=(await WebAssembly.instantiate(file)).instance.exports;
    w.configure(c.bpm,c.offset);
    for(const [a,b] of c.tempo)w.tempo(a,b);
    for(const [a,b] of c.speed)w.speed(a,b);
    w.compile();
    const links=compileGuides(w,c.guides,{mirror}),ref=scratchGuides(c,mirror,scroll);
    if(!mirror)count+=links.length;
    assert.equal(links.length,ref.length);
    for(let i=0;i<links.length;i++)for(let j=0;j<2;j++)for(let k=0;k<3;k++)equal(links[i][j][k],ref[i][j][k]);
    const track=createGuideTrack(links);
    for(let i=0;i<links.length;i+=17){
      // Offset by 0.117 world units to avoid comparing machine rounding of an exact clip boundary.
      const offset=links[i][0][2]+.117;
      const a=frame(track,offset),b=scratchFrame(ref,offset);
      assert.equal(a.seen.length,b.seen.length);
      equal(a.height,b.height);
      a.seen.forEach((l,x)=>l.forEach((p,y)=>p.forEach((v,z)=>equal(v,b.seen[x][y][z]))));
    }
  }
  assert.equal(count,2203);
});
