import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saveIndicatorLabel,autosaveBackupKey,writeAutosaveBackup,readAutosaveBackup,parseAutosaveBackup} from '../web/editor-autosave.mjs';

const store=()=>{
 const map=new Map();
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>{map.set(k,v);},removeItem:k=>{map.delete(k);}};
};

test('save indicator distinguishes saving, saved and backed-up states',()=>{
 assert.equal(saveIndicatorLabel({dirty:false,saving:true}),'保存中…');
 assert.equal(saveIndicatorLabel({dirty:true,saving:true}),'保存中…');
 assert.equal(saveIndicatorLabel({dirty:false,saving:false}),'saved!');
 assert.match(saveIndicatorLabel({dirty:false,saving:false,lastSavedAt:Date.UTC(2026,11,23,1,2,3)}),/^saved! \d\d:\d\d:\d\d$/);
 assert.equal(saveIndicatorLabel({dirty:true,saving:false}),'not saved');
 assert.match(saveIndicatorLabel({dirty:true,saving:false,autosavedAt:Date.UTC(2026,11,23,1,2,3)}),/^not saved · 自動保存 \d\d:\d\d:\d\d$/);
 // A real save wins over a backup.
 assert.match(saveIndicatorLabel({dirty:false,saving:false,lastSavedAt:1,autosavedAt:2}),/^saved! /);
});

test('autosave backup key is per chart and survives a storage round-trip',()=>{
 const a=autosaveBackupKey({title:'Song',difficulty:'EASY',songRow:0});
 const b=autosaveBackupKey({title:'Song',difficulty:'HARD',songRow:0});
 const c=autosaveBackupKey({title:'Song',difficulty:'EASY',songRow:1});
 assert.notEqual(a,b);assert.notEqual(a,c);
 assert.equal(a,autosaveBackupKey({title:'Song',difficulty:'EASY',songRow:0}));
 const storage=store();
 const chartJson=JSON.stringify({title:'Song',difficulty:'EASY',notes:[{beat:0,lane:1}]});
 assert.equal(writeAutosaveBackup(storage,a,chartJson),true);
 assert.equal(readAutosaveBackup(storage,a),chartJson);
 assert.deepEqual(parseAutosaveBackup(readAutosaveBackup(storage,a)),JSON.parse(chartJson));
 assert.equal(readAutosaveBackup(storage,b),null);
});

test('parseAutosaveBackup rejects unusable backups',()=>{
 assert.equal(parseAutosaveBackup(null),null);
 assert.equal(parseAutosaveBackup(''),null);
 assert.equal(parseAutosaveBackup('{not json'),null);
 assert.equal(parseAutosaveBackup(JSON.stringify({title:'x'})),null);
 assert.equal(parseAutosaveBackup(JSON.stringify({title:'x',notes:'no'})),null);
 assert.deepEqual(parseAutosaveBackup(JSON.stringify({title:'x',notes:[]})),{title:'x',notes:[]});
});
