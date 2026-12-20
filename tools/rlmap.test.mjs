import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseProject,readRustLaserMap} from '../web/charts.mjs';

const sample=await readFile(new URL('./fixtures/rustlaser-example.rlmap',import.meta.url),'utf8');
const map=JSON.parse(sample);
const file=(value=map,name='fixture.rlmap')=>new File(
 [typeof value==='string'||value instanceof Uint8Array?value:JSON.stringify(value)],name);

test('self-authored .rlmap v1 reuses Scratch chart parsing',async()=>{
 const parsed=await readRustLaserMap(file());
 assert.equal(parsed.title,'Offset Grid');
 assert.deepEqual(parsed.charts,parseProject(map.project).charts);
 assert.deepEqual(parsed.charts[0].notes.map(note=>[note.beat,note.lane]),[[1,1],[2,2],[3,3],[4,4]]);
 assert.deepEqual(parsed.mods,[]);assert.equal(Object.keys(parsed.embeddedAudio).length,0);
 const legacy={...map,title:undefined,project:{targets:[{name:'main',
  variables:{t:['Editor-TIM',0]},lists:{s:['songsdata',['#Legacy/120/0','*EASY/1','1/1/3/1/null']]}}]}};
 const old=await readRustLaserMap(file(legacy,'Legacy.RLMAP'));
 assert.equal(old.title,'Legacy');assert.equal(old.charts[0].notes[0].height,6);
});

test('rejects wrong extension, bytes, version, missing/empty charts, and oversize before reading',async()=>{
 await assert.rejects(readRustLaserMap(file(map,'plain.json')),/拡張子/);
 await assert.rejects(readRustLaserMap(file(new Uint8Array([255,0,20]))),/UTF-8/);
 await assert.rejects(readRustLaserMap(file('no JSON')),/UTF-8/);
 await assert.rejects(readRustLaserMap(file('')),/空でない/);
 await assert.rejects(readRustLaserMap(file(map.project)),/v1/);
 await assert.rejects(readRustLaserMap(file({...map,version:2})),/v1/);
 await assert.rejects(readRustLaserMap(file({...map,project:{targets:[]}})),/Mapリスト/);
 const noNotes={...map,project:{targets:[{isStage:true,lists:{a:['譜面データ/charts',['#Empty/120/0']]}}]}};
 await assert.rejects(readRustLaserMap(file(noNotes)),/4キーMap/);
 const tooLarge={name:'big.rlmap',size:16*1024*1024+1,arrayBuffer(){assert.fail('Do not read oversize file');}};
 await assert.rejects(readRustLaserMap(tooLarge),/16 MB/);
});
