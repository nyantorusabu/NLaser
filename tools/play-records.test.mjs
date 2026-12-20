import assert from 'node:assert/strict';
import {test} from 'node:test';
import {playRecordKey,playRecordRevision,readPlayRecord,recordCompletedPlay} from '../web/play-records.mjs';
import {groupSongs,parseRows} from '../web/charts.mjs';
import {indexModule} from './original-pack.mjs';

const fixture=['#Test/120/0','*Normal/2','1/1/0/1/null','*Hard/2','1/1/0/1/null',
 '#Test/120/0','*Normal/2','1/1/0/1/null'];
const [song,duplicate]=groupSongs(parseRows(fixture));
const [normal,hard]=song.charts;
const store=()=>{const items=new Map();return {getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v)};};

test('records distinguish installed pack, song, difficulty even with identical notes, and revision',async()=>{
 const key=playRecordKey('local:1',song,normal);
 assert.ok(key);
 assert.notEqual(key,playRecordKey('local:2',song,normal));
 assert.notEqual(key,playRecordKey('local:1',duplicate,duplicate.charts[0]));
 assert.notEqual(key,playRecordKey('local:1',song,hard));
 const revisedSong=groupSongs(parseRows(fixture.map((line,i)=>i===2?'2/1/0/1/null':line)))[0];
 assert.notEqual(key,playRecordKey('local:1',revisedSong,revisedSong.charts[0]));
 const artChanged=groupSongs(parseRows(fixture.map((line,i)=>i===1?'*Normal/99':line)))[0];
 assert.equal(key,playRecordKey('local:1',artChanged,artChanged.charts[0]));
 assert.equal(playRecordKey('local:1',song,duplicate.charts[0]),null);
 assert.equal(playRecordRevision(normal),playRecordRevision(JSON.parse(JSON.stringify(normal))));
 const source=indexModule(parseRows(fixture));
 const {default:catalogue}=await import('data:text/javascript,'+encodeURIComponent(source));
 assert.equal(catalogue[0].recordRevision,playRecordRevision(normal));
 const originalSongs=groupSongs(catalogue);
 assert.notEqual(playRecordKey('original',originalSongs[0],catalogue[0]),playRecordKey('original',originalSongs[0],catalogue[1]));
});

test('completed runs increment only this record and preserve a higher best between sessions',()=>{
 const storage=store(),key=playRecordKey('local:1',song,normal),other=playRecordKey('local:1',song,hard);
 assert.equal(readPlayRecord(key,storage),null);
 assert.deepEqual(recordCompletedPlay(key,0,'F',storage),{best:0,rank:'F',plays:1});
 assert.deepEqual(recordCompletedPlay(key,900001,'B',storage),{best:900001,rank:'B',plays:2});
 assert.deepEqual(recordCompletedPlay(key,11,'F',storage),{best:900001,rank:'B',plays:3});
 assert.deepEqual(readPlayRecord(key,storage),{best:900001,rank:'B',plays:3});
 assert.equal(readPlayRecord(other,storage),null);
 assert.equal(recordCompletedPlay(other,-1,'F',storage),null);
 assert.equal(recordCompletedPlay(other,1,'invalid',storage),null);
 storage.setItem(other,'broken');
 assert.equal(readPlayRecord(other,storage),null);
 assert.ok(recordCompletedPlay(other,1,'F',storage));
 assert.equal(recordCompletedPlay(other,1,'F',{getItem(){throw Error('storage disabled');}}),null);
});

test('Just% is stored beside score/plays without changing existing records or letting a lower score replace the best',()=>{
 const storage=store(),key=playRecordKey('local:1',song,normal);
 // A v1 three-element record stays byte-identical after a play without Just%.
 storage.setItem(key,JSON.stringify([123456,'C',2]));
 assert.deepEqual(readPlayRecord(key,storage),{best:123456,rank:'C',plays:2});
 assert.deepEqual(recordCompletedPlay(key,100,'F',storage),{best:123456,rank:'C',plays:3});
 assert.equal(storage.getItem(key),JSON.stringify([123456,'C',3]));
 // Just% is independent: a lower score can raise the best Just%.
 assert.deepEqual(recordCompletedPlay(key,200000,'C',storage,91.25),{best:200000,rank:'C',plays:4,just:91.25});
 assert.deepEqual(readPlayRecord(key,storage),{best:200000,rank:'C',plays:4,just:91.25});
 assert.deepEqual(recordCompletedPlay(key,100000,'F',storage,95.5),{best:200000,rank:'C',plays:5,just:95.5});
 assert.deepEqual(recordCompletedPlay(key,300000,'B',storage,80),{best:300000,rank:'B',plays:6,just:95.5});
 assert.equal(storage.getItem(key),JSON.stringify([300000,'B',6,95.5]));
 // Invalid Just% values leave the existing value untouched.
 assert.deepEqual(recordCompletedPlay(key,400000,'A',storage,-1),{best:400000,rank:'A',plays:7,just:95.5});
 assert.deepEqual(recordCompletedPlay(key,400000,'A',storage,NaN),{best:400000,rank:'A',plays:8,just:95.5});
 assert.deepEqual(recordCompletedPlay(key,400000,'A',storage,101),{best:400000,rank:'A',plays:9,just:95.5});
 // Malformed fourth values are ignored on read.
 storage.setItem(key,JSON.stringify([1,'F',1,'99%']));
 assert.deepEqual(readPlayRecord(key,storage),{best:1,rank:'F',plays:1});
});
