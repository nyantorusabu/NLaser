import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseProject} from '../web/charts.mjs';

const binary=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
const engine=async()=>(await WebAssembly.instantiate(binary)).instance.exports;
function fill(w,total,just,far,miss) {
  w.configure(120,0);
  for(let i=0;i<total;i++)w.note(i,1,1);
  w.compile();
  for(let i=0;i<just+far+miss;i++){
    const t=i*500;
    if(i<just)w.judge_frame(t,1,1);
    else if(i<just+far)w.judge_frame(t+85,1,1);
    else w.judge_frame(t+200,0,0);
    w.judge_frame(t+220,0,0);
  }
  assert.deepEqual([w.stat(0),w.stat(1),w.stat(2),w.chart_combo()],[just,far,miss,total]);
}

test('WASM reports six-digit score input, ranks, and a clean score on replay',async()=>{
  const w=await engine();
  fill(w,8,3,1,2);
  assert.equal(w.score_points(0),437_500);
  assert.equal(w.score_points(1),687_500);
  assert.equal(w.score_rank(0),0);
  w.reset();
  assert.equal(w.score_points(0),0);
  assert.equal(w.score_points(1),1_000_000);
  fill(w,8,8,0,0);
  assert.equal(w.score_points(0),1_000_000);
  assert.equal(w.score_rank(0),7);
});

test('WASM totals and ranks agree with the two original Scratch score expressions', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const p=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const stage=p.targets.find(t=>t.isStage);
  const main=p.targets.find(t=>t.name==='main');
  const mode=Object.values(stage.variables).find(v=>v[0]==='PLAYER.option.scoreType');
  assert.equal(mode[1],'plus');
  const {blocks}=main;
  const evaluate=(key,values)=>{
    if(Array.isArray(key))return key[0]===12?values.get(key[1]):key[1];
    const b=blocks[key], a=Object.values(b.inputs).map(v=>evaluate(v[1],values));
    switch(b.opcode){
      case 'operator_add':return +a[0]+ +a[1];
      case 'operator_subtract':return +a[0]- +a[1];
      case 'operator_multiply':return +a[0]* +a[1];
      case 'operator_divide':return +a[0]/ +a[1];
      default:throw new Error(b.opcode);
    }
  };
  const branch=blocks.mR;
  assert.equal(branch.opcode,'control_if_else');
  assert.equal(blocks.hS.inputs.he[1][1],'6');
  assert.equal(blocks.hS.inputs.ze[1][1],''); // numberFormat default: round
  assert.equal(blocks.hS.inputs.ce[1][1],'0');
  const thresholds=Object.values(main.lists).find(v=>v[0]==='%PLAYER.rankData')[1]
    .map(row=>Number(row.split('/')[1]));
  const charts=parseProject(p).charts,w=await engine();
  assert.equal(charts.length,29);
  for(const chart of charts){
    const incoming=new Array(chart.notes.length).fill(0);
    for(const [,to] of chart.edges)incoming[to]++;
    const total=incoming.reduce((sum,n)=>sum+(n||1),0);
    const half=Math.floor(total/2);
    for(const [just,far,miss] of [[0,0,0],[0,0,total],[total,0,0],[half,1,0],[half,total-half,0],
      [total-2,1,1],[Math.floor(total*.99),0,total-Math.floor(total*.99)]]){
      fill(w,total,just,far,miss);
      const values=new Map([['PLAYER.score.chartCombo',total],['PLAYER.score.just',just],
        ['PLAYER.score.far',far],['PLAYER.score.miss',miss]]);
      for(const [key,minus] of [['SUBSTACK',1],['SUBSTACK2',0]]){
        const write=blocks[branch.inputs[key][1]];
        const original=Math.round(evaluate(write.inputs.VALUE[1],values));
        assert.equal(w.score_points(minus),original,chart.title);
        assert.equal(w.score_rank(minus),thresholds.findLastIndex(t=>original>=t),chart.title);
      }
    }
  }
});
