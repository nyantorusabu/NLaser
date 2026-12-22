import test from 'node:test';
import assert from 'node:assert/strict';
import {collectFilterDifficulties} from '../web/filter-model.mjs';

test('chart names do not leak into the FILTER difficulty column',()=>{
 const packs=[{songs:[
  {title:'start!',charts:[{difficulty:'start!'},{difficulty:'modをつくる'}]},
  {title:'start!',charts:[{difficulty:'EASY'}]},
  {title:'ライアーダンサー',charts:[{difficulty:'EASY'},{difficulty:'HARD'}]},
 ]}];
 const found=[...collectFilterDifficulties(packs)].sort();
 assert.deepEqual(found,['EASY','HARD','modをつくる']);
});

test('the same value still counts as a difficulty under another title',()=>{
 const packs=[{songs:[
  {title:'EASY',charts:[{difficulty:'EASY'}]},
  {title:'another song',charts:[{difficulty:'EASY'}]},
 ]}];
 assert.deepEqual([...collectFilterDifficulties(packs)],['EASY']);
});

test('empty and missing difficulties are skipped',()=>{
 const packs=[{songs:[
  {title:'a',charts:[{difficulty:''},{difficulty:null},{},{difficulty:'NORMAL'}]},
  {title:'b',charts:[]},
  {title:'c'},
 ]}];
 assert.deepEqual([...collectFilterDifficulties(packs)],['NORMAL']);
 assert.deepEqual([...collectFilterDifficulties([])],[]);
 assert.deepEqual([...collectFilterDifficulties(null)],[]);
});
