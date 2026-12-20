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
