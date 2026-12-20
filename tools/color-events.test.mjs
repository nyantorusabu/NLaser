import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {chartColors,chartDefaults} from '../web/color-events.mjs';
import {parseProject} from '../web/charts.mjs';

test('color timing preserves strict start, sweep and end, plus clear and res',()=>{
  const player=chartColors({chart_beat:t=>t},[
    ['1','2','0','0','0'],
    ['4','1','clear','clear','clear'],
    ['6','1','res','res','res'],
  ]);
  let p=player.sample(1);
  assert.deepEqual([p.background,p.lane,p.notes],chartDefaults);
  assert.deepEqual(p.circles,[]);
  p=player.sample(2);
  assert.deepEqual([p.background,p.lane,p.notes],['#ffffff','#707070','#333380']);
  assert.deepEqual(p.circles,[{y:-570,color:'#000000'}]);
  assert.deepEqual(player.sample(1.99),p);
  p=player.sample(3);
  assert.deepEqual([p.background,p.lane,p.notes],['#000000','#000000','#000000']);
  assert.deepEqual(p.circles,[]);
  player.sample(4);
  p=player.sample(5);
  assert.deepEqual([p.background,p.lane,p.lanePressed,p.notes],['#000000',null,null,null]);
  player.sample(6);
  p=player.sample(6.5);
  assert.deepEqual([p.background,p.lane,p.notes],['#000000','#707070','#333380']);
  assert.deepEqual(player.sample(7).notes,'#6666ff');
  player.reset();
  p=player.sample(0);
  assert.deepEqual([p.background,p.lane,p.notes],chartDefaults);
});

function originalColorLoop(rows) {
  const rgb = n=>[Math.floor(n/65536)%256,Math.floor(n/256)%256,n%256,Math.floor(n/16777216)||255];
  const defaults=[16777215,14671839,6711039];
  const trueColors=defaults.map(rgb);
  const list=rows.map(([a,d,...c])=>[+a,+a + +d,c.map((v,i)=>v==='res'?defaults[i]:v==='clear'||v==='null'?v:+v)]);
  const asCode=c=>c.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
  let previous=-Infinity;
  return beat=>{
    const circles=[];
    for(let row=0;row<list.length;row++){
      const [start,end,values]=list[row];
      if (beat<=start)break;
      const [bg]=values;
      if(typeof bg==='number'){
        if(beat>=end)trueColors[0]=rgb(bg);
        else circles.push({y:420*((beat-start)/(end-start))-780,color:'#'+asCode(rgb(bg).slice(0,3))});
      }
      for(let i=1;i<3;i++){
        const v=values[i];
        if(v==='null')continue;
        const a=trueColors[i];
        if(beat>=end){
          if(v==='clear')a[3]=0;
          else trueColors[i]=rgb(v);
        }else{
          const b=v==='clear'?[a[0],a[1],a[2],0]:rgb(v);
          if(v!=='clear' && a[3]===0)[a[0],a[1],a[2]]=b;
          const f=Number.isFinite(previous)?(beat-previous)/(end-previous):0;
          trueColors[i]=a.map((x,j)=>Math.max(Math.min(x,b[j]),Math.min(Math.max(x,b[j]),(b[j]-x)*f+x)));
        }
      }
      if(beat>=end)list.splice(row--,1);
    }
    previous=beat;
    const colors=trueColors.map(([r,g,b,a],i)=>!a?null:'#'+asCode(!i||a===255?[r,g,b]:[r,g,b].map((x,j)=>trueColors[0][j]+(x-trueColors[0][j])*a/255)));
    return {colors,circles};
  };
}
test('official chart col events match independent Scratch list-loop reference', {skip:!process.env.RELASER_REFERENCE},()=>{
  const src=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const vars=Object.fromEntries(Object.values(src.targets.find(t=>t.isStage).variables).map(v=>v.slice(0,2)));
  assert.deepEqual(['backGround','lane','notes'].map(v=>vars['%PLAYER.color.'+v+'.default']),chartDefaults);
  const {charts}=parseProject(src);
  assert.equal(charts.length,29);
  let count=0;
  for(const chart of charts){
    const rows=chart.colors;
    count+=rows.length;
    const actual=chartColors({chart_beat:t=>t},rows),expected=originalColorLoop(rows);
    const frames=new Set(rows.flatMap(([s,d])=>[+s-.0001,+s,+s+.0001,+s+ +d/2,+s+ +d,+s+ +d+.0001]));
    for(const t of [...frames].sort((a,b)=>a-b)){
      const a=actual.sample(t),e=expected(t);
      assert.deepEqual([a.background,a.lane,a.notes],e.colors,chart.title+' @'+t);
      assert.deepEqual(a.circles,e.circles,chart.title+' @'+t);
    }
  }
  assert.equal(count,1811);
});
