import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickerAllMapRows,UNPACKAGED,nextPickerSortType,pickerLayout} from '../web/picker-stage.mjs';
const make=(id,title,sourceKind)=>({id,title,sourceKind,songs:[{title:'Same',charts:[
 {songRow:12,difficulty:'Normal',level:'3'},{songRow:12,difficulty:'Hard',level:'9'},
]}]});
const packs=new Map(['Z','A','standalone'].map(id=>[id,make(id,id,id==='standalone'?'standalone-map':undefined)]));
test('ALL keeps each source and difficulty, including explicitly standalone maps',()=>{
 const rows=pickerAllMapRows(packs);
 assert.equal(rows.length,3);assert.equal(new Set(rows.map(r=>r.key)).size,3);
 assert.deepEqual(JSON.parse(rows[1].key),['A',0]);
 assert.deepEqual(rows.map(r=>r.packageTitle),['Z','A','Unpackaged']);
 assert.deepEqual(pickerAllMapRows(packs,{sources:new Set([UNPACKAGED,'Z'])}).map(r=>r.packId),['Z','standalone']);
 assert.equal(pickerAllMapRows(packs,{difficulties:new Set(['Hard']),levels:new Set(['3'])}).length,0);
 assert.deepEqual(pickerAllMapRows(packs,{types:new Set(['standalone']),levels:new Set(['9'])})[0].charts.map(c=>c.difficulty),['Hard']);
 // Pack order keeps the stable Pack insertion order with each Pack's song
 // and difficulty order; reversing only flips that overall listing.
 assert.deepEqual(pickerAllMapRows(packs).map(r=>r.packId),['Z','A','standalone']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'pack'}).map(r=>r.packId),['Z','A','standalone']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'pack',order:'max'}).map(r=>r.packId),['standalone','A','Z']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'package'}).map(r=>r.packId),['Z','A','standalone']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'level',order:'max'}).map(r=>r.charts.map(c=>c.level)),[['3','9'],['3','9'],['3','9']]);
});
test('sorting cycles keep song and difficulty order while ALL offers Pack order and the Pack filter',()=>{
 assert.equal(nextPickerSortType('songs','name'),'ID');
 assert.equal(nextPickerSortType('all','name'),'pack');
 assert.equal(nextPickerSortType('all','pack'),'ID');
 assert.equal(pickerLayout(390,760,'native','songs').controls['picker-filter'],undefined);
 assert.equal(pickerLayout(390,760,'native','songs').controls['picker-packs'],undefined);
 const L=pickerLayout(390,760,'native','songs',true);
 // FILTER sits in the list footer, so its y depends on the stage height;
 // each layout gets its own expected footer value, below the sort chip.
 assert.deepEqual(L.controls['picker-filter'],[L.right-96,L.height-30,96,20]);
 assert.deepEqual(pickerLayout(480,360,'scratch','songs',true).controls['picker-filter'],[364,330,96,20]);
 assert.equal(L.controls['picker-packs'],undefined);
 assert.ok(L.controls['picker-filter'][1]>L.controls['picker-sort-type'][1]+20);
 assert.ok(L.controls['picker-filter'][1]+20<=L.height-10);
});
