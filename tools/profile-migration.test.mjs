import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readProfileMigration,planProfileMigration,applyProfileMigration} from '../web/profile-migration.mjs';

const key=(pack='original')=>'rustlaser-play-record-v1:'+JSON.stringify([pack,0,0,'Song','NORMAL','0.abc.def']);
const pack=(x={})=>new Blob([JSON.stringify({kind:'ne013-portable-profile',version:1,catalogueEdition:'a'.repeat(64),settings:{},scores:[],replays:[],...x})]);
function memory(rows={}){
 const m=new Map(Object.entries(rows));
 return {get length(){return m.size;},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,
  setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
}
test('dry run does not write; sum is not repeated and existing settings cannot be changed',async()=>{
 const scoreKey=key(),storage=memory({'rustlaser-offset':'30',[scoreKey]:JSON.stringify([900000,'A',5,95])});
 const profile=await readProfileMigration(pack({settings:{'rustlaser-offset':'0','rustlaser-screen-mode':'full'},
  scores:[[scoreKey,[850000,'A',7,97]],[key('local:fixture'),[1,'C',1]]]}));
 const context={storage,catalogueEdition:'a'.repeat(64),scoreKeys:new Set([scoreKey])};
 const plan=await planProfileMigration(profile,context);
 assert.deepEqual(plan,{settings:1,scores:1,kept:1,unresolved:1,replays:0,duplicate:0,conflicts:0});
 assert.equal(storage.getItem('rustlaser-screen-mode'),null);
 assert.deepEqual(await applyProfileMigration(profile,context),{settings:1,scores:1,kept:1,unresolved:1,replays:0,skippedReplays:0});
 assert.equal(storage.getItem('rustlaser-offset'),'30');
 assert.equal(storage.getItem('rustlaser-screen-mode'),'native');
 assert.equal(storage.getItem(key('local:fixture')),null);
 assert.deepEqual(JSON.parse(storage.getItem(scoreKey)),[900000,'A',7,97]);
 assert.deepEqual(await applyProfileMigration(profile,context),{settings:0,scores:0,kept:2,unresolved:1,replays:0,skippedReplays:0});
});
test('explicit schema rejects unknown credentials, wrong file formats and duplicate records',async()=>{
 for(const file of [
  pack({catalogueEdition:'unknown'}),pack({token:'forbidden'}),pack({settings:{nyaitterToken:'forbidden'}}),
  pack({settings:{'rustlaser-ui-style':'<script>'}}),pack({settings:{'rustlaser-offset':'q'}}),
  pack({scores:[[key(),[100,'A',3]],[key(),[150,'A',2]]]}),pack({scores:[[key('other-app'),[1,'C',1]]]}),
  pack({replays:[{item:{id:'foreign'},replay:{version:0}}]}),new Blob([Uint8Array.of(1,2,3)]),
 ])await assert.rejects(readProfileMigration(file),/Ne:013移行/);
});
test('settings already written by this attempt are rolled back on a later quota error',async()=>{
 const storage=memory(),set=storage.setItem;
 storage.setItem=(k,v)=>{if(k==='rustlaser-screen-mode')throw Error('quota');set(k,v);};
 const profile=await readProfileMigration(pack({settings:{'rustlaser-offset':'2','rustlaser-screen-mode':'native'}}));
 await assert.rejects(applyProfileMigration(profile,{storage}),/quota/);
 assert.equal(storage.length,0);
});

test('unknown edition and unknown score key never write otherwise valid records',async()=>{
 const storage=memory(),profile=await readProfileMigration(pack({scores:[[key(),[4200,'A',3]]]}));
 for(const context of [{catalogueEdition:'b'.repeat(64),scoreKeys:new Set([key()])},
    {catalogueEdition:'a'.repeat(64),scoreKeys:new Set()}]){
  assert.equal((await applyProfileMigration(profile,{...context,storage})).unresolved,1);
  assert.equal(storage.length,0);
 }
});
