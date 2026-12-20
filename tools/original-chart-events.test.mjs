import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseProject,parseRows,scratchChartRows} from '../web/charts.mjs';
import {releaseSource} from './original-pack.mjs';

test('mod references are retained on their chart as data, never turned into note rows',()=>{
 const rows=['#Fixture/120/0','*EASY/2','1/1/0/1/3','MOD/tutorial','2/2/0/1/null','*HARD/5','1/4/0/1/null'];
 const [easy,hard]=parseRows(rows);
 assert.deepEqual(easy.modReferences,['tutorial']);
 assert.deepEqual(easy.edges,[[0,1]],'an event occupies its original authored row ordinal');
 assert.equal(hard.modReferences,undefined);
});

test('preserves the original large and reverse speed jumps without clamping',()=>{
 const fixture=['#Test/180/0','*HARD/5','spd/60/99999','spd/60.25/-999999','spd/103/999999999999','60/1/0/1/null'];
 assert.deepEqual(parseRows(fixture)[0].speed,[[60,99999],[60.25,-999999],[103,999999999999]]);
 assert.throws(()=>parseRows([...fixture,'spd/61/1e200']),/速度値/);
});

test('pinned original uses five native event families plus chart-local Mod references',{
 skip:!process.env.RELASER_REFERENCE,
},async()=>{
 const bytes=await readFile(process.env.RELASER_REFERENCE);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),releaseSource);
 const project=JSON.parse(bytes),{rows}=scratchChartRows(project);
 const counts={};
 for(const item of rows){
  const op=String(item).trim().split('/')[0];
  if(!op||op.startsWith('#')||op.startsWith('*')||Number.isFinite(Number(op)))continue;
  counts[op]=(counts[op]??0)+1;
 }
 assert.deepEqual(counts,{spd:1665,col:1811,mod:3,cam:1611,line:2403,bpm:76});
 const {charts}=parseProject(project);
 assert.equal(charts.length,29);
 const sum=(key)=>charts.reduce((n,c)=>n+(c[key]?.length??0),0);
 for(const [op,key] of Object.entries({spd:'speed',col:'colors',mod:'modReferences',cam:'camera',line:'guides',bpm:'tempo'})){
  assert.equal(sum(key),counts[op],op+' must survive the importer');
 }
 assert.equal(charts.flatMap(c=>c.speed).filter(([,rate])=>Math.abs(rate)>100).length,250);
 assert.deepEqual(charts.flatMap(c=>c.modReferences??[]),['how2play','how2mod','binarybullethell_hard']);
});
