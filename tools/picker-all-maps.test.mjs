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
 // Pack order keeps the stable Pack insertion order with each Pack's song
 // and difficulty order; reversing only flips that overall listing.
 assert.deepEqual(pickerAllMapRows(packs).map(r=>r.packId),['Z','Z','A','A','standalone','standalone']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'pack'}).map(r=>r.packId),['Z','Z','A','A','standalone','standalone']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'pack',order:'max'}).map(r=>r.packId),['standalone','standalone','A','A','Z','Z']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'package'}).map(r=>r.packId),['Z','Z','A','A','standalone','standalone']);
 assert.deepEqual(pickerAllMapRows(packs,{type:'level',order:'max'}).map(r=>r.entry.level),['9','9','9','3','3','3']);
});
test('sorting cycles keep song and difficulty order while ALL offers Pack order and the Pack filter',()=>{
 assert.equal(nextPickerSortType('songs','name'),'ID');
 assert.equal(nextPickerSortType('all','name'),'pack');
 assert.equal(nextPickerSortType('all','pack'),'ID');
 assert.equal(pickerLayout(390,760,'native','songs').controls['picker-filter'],undefined);
 assert.equal(pickerLayout(390,760,'native','songs').controls['picker-packs'],undefined);
 const L=pickerLayout(390,760,'native','songs',true);
 assert.deepEqual(L.controls['picker-filter'],pickerLayout(480,360,'scratch','songs',true).controls['picker-filter']);
 assert.deepEqual(L.controls['picker-packs'],pickerLayout(480,360,'scratch','songs',true).controls['picker-packs']);
 assert.equal(L.controls['picker-packs'][0]+L.controls['picker-packs'][2]<L.controls['picker-sort-type'][0],true,'the Pack list tag stays clear of the sort wedge');
});
