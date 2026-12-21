import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickerAllMapRows,UNPACKAGED,nextPickerSortType,pickerLayout} from '../web/picker-stage.mjs';
const make=(id,title,sourceKind)=>({id,title,sourceKind,songs:[{title:'Same',charts:[
 {songRow:12,difficulty:'Normal',level:'3'},{songRow:12,difficulty:'Hard',level:'9'},
]}]});
const packs=new Map(['Z','A','standalone'].map(id=>[id,make(id,id,id==='standalone'?'standalone-map':undefined)]));
test('ALL keeps each source and difficulty, including explicitly standalone maps',()=>{
 const rows=pickerAllMapRows(packs);
 assert.equal(rows.length,6);assert.equal(new Set(rows.map(r=>r.key)).size,6);
 assert.deepEqual(JSON.parse(rows[1].key),['Z',12,1]);
 assert.deepEqual(rows.map(r=>r.packageTitle),['Z','Z','A','A','Unpackaged','Unpackaged']);
 assert.deepEqual(pickerAllMapRows(packs,{sources:new Set([UNPACKAGED,'Z'])}).map(r=>r.packId),['Z','Z','standalone','standalone']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'package'}).map(r=>r.packId),['A','A','standalone','standalone','Z','Z']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'level',order:'max'}).map(r=>r.entry.level),['9','9','9','3','3','3']);
});
test('original sorting cycles do not gain Package sort; filter appears only for ALL',()=>{
 assert.equal(nextPickerSortType('songs','name'),'ID');
 assert.equal(nextPickerSortType('all','name'),'package');
 assert.equal(pickerLayout(390,760,'native','songs').controls['picker-filter'],undefined);
 const L=pickerLayout(390,760,'native','songs',true);
 assert.deepEqual(L.controls['picker-filter'],pickerLayout(480,360,'scratch','songs',true).controls['picker-filter']);
});
