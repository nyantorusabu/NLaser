import assert from 'node:assert/strict';
import {test} from 'node:test';
import {webcrypto,createHash} from 'node:crypto';
import {pickerAllMapRows} from '../web/picker-stage.mjs';
import {groupSongs,parseRows} from '../web/charts.mjs';
import {
 createSongRecordingProofResolver,pickerSongMapKey,projectSongAudioGroups,
 suggestRelatedSongListings,validatedSongRecordingBlob,verifiedSongRecordingDigest,
} from '../web/song-audio-grouping.mjs';
import {wav} from './scratch-audio-fixture.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const tone=Buffer.from(wav),different=Buffer.from(tone);
different.writeInt16LE(different.readInt16LE(500)+11,500);
const chunks=Buffer.concat([tone,Buffer.from([74,85,78,75,2,0,0,0,0,0])]); // valid extra RIFF JUNK; not a note or snippet change
chunks.writeUInt32LE(chunks.length-8,4);
const audio=body=>new Blob([body],{type:'audio/wav'});
const pack=(id,title,songTitle,levels,artist='Actual artist')=>{
 const songs=groupSongs(parseRows(['#'+songTitle+'/120/0',
  ...levels.flatMap(([name,level],i)=>['*'+name+'/'+level,(i+1)+'/1/0/1/null'])]));
 return {id,title,songs:songs.map(song=>({...song,artist})),sourceKind:'package'};
};
const packs=()=>new Map([
 ['a',pack('a','Starter','Song alias',[['EASY',2],['HARD',8]])],
 ['b',pack('b','Guest charts','Translated label',[['EXPERT',12]])],
 ['c',pack('c','Different recordings','Song Alias',[['NORMAL',4]])],
]);
function choiceRows(source=packs(),options){
 return pickerAllMapRows(source,options).map(row=>Object.freeze({...row,
  version:row.packId==='b'?'reviewed-2026':'local',
  author:row.packId==='a'?'Chart owner A':'Chart owner B',
  layoutMod:row.packId==='b'?Object.freeze({name:'chart-only mod'}):null,
 }));
}
function evidence(rows,byPack){return new Map(rows.map(row=>[pickerSongMapKey(row),byPack[row.packId]]));}
const audioSha=bytes=>verifiedSongRecordingDigest(sha(bytes));

test('actual ALL input combines source difficulties first, then different Packs with the exact same verified bytes',()=>{
 const rows=choiceRows(packs(),{type:'level',order:'min'});
 const proofs=evidence(rows,{a:audioSha(tone),b:audioSha(tone),c:audioSha(different)});
 const groups=projectSongAudioGroups(rows,{evidenceByMap:proofs});
 assert.equal(groups.length,2);
 const combined=groups[0];
 assert.equal(combined.verifiedSameRecording,true);
 assert.equal(combined.key,'audio:'+sha(tone));
 assert.deepEqual(combined.titles,['Song alias','Translated label']);
 assert.deepEqual(combined.maps.map(m=>[m.packId,m.choices.length]),[['a',2],['b',1]]);
 assert.deepEqual(combined.choices.map(c=>[c.entry.difficulty,c.packageTitle,c.version,c.author]),
  [['EASY','Starter','local','Chart owner A'],['HARD','Starter','local','Chart owner A'],
   ['EXPERT','Guest charts','reviewed-2026','Chart owner B']]);
 const callerRows=rows.filter(row=>row.packId!=='c');
 assert.equal(combined.choices[2].layoutMod,callerRows[2].layoutMod);
 combined.choices.forEach((option,i)=>assert.equal(option,callerRows[i],'the caller receives the same choice and launch IDs'));
 assert.equal(groups[1].verifiedSameRecording,false);
 assert.equal(groups[1].choices[0],rows.find(row=>row.packId==='c'));
 assert.deepEqual(projectSongAudioGroups([...rows].reverse(),{evidenceByMap:proofs}).find(g=>g.verifiedSameRecording).key,combined.key);
});

test('a selected Package stays alone and unknown, same-name, remaster, or metadata-only re-encode never merges',()=>{
 const fixture=packs();
 const rows=choiceRows(fixture);
 // These are real WAV bytes with the same label/artist; the JUNK-only cut
 // preserves audio sample bytes and still must remain a distinct identity.
 const proofs=evidence(rows,{a:audioSha(tone),b:audioSha(tone),c:audioSha(chunks)});
 const selected=choiceRows(fixture,{sources:new Set(['a'])});
 const focused=projectSongAudioGroups(selected,{evidenceByMap:proofs});
 assert.equal(focused.length,1);
 assert.equal(focused[0].verifiedSameRecording,false);
 assert.deepEqual(focused[0].choices,selected);
 assert.equal(projectSongAudioGroups(rows).length,3);
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:evidence(rows,{a:null,b:null,c:audioSha(different)})}).length,3);
 const nearby=suggestRelatedSongListings(projectSongAudioGroups(rows,{evidenceByMap:proofs}));
 assert.equal(nearby.length,1);
 assert.equal(nearby[0].kind,'similar-title-and-artist');
 assert.equal(nearby[0].listingKeys.length,2);
 // Same title, no artist byline: a Chart author is not an album artist.
 fixture.get('a').songs[0].artist=undefined;fixture.get('c').songs[0].artist=undefined;
 assert.deepEqual(suggestRelatedSongListings(projectSongAudioGroups(choiceRows(fixture))),[]);
 assert.equal(verifiedSongRecordingDigest('1'.repeat(32)),null,'never use a Scratch asset ID as a byte proof');
});

test('same-Pack recordings do not collapse two authored Maps, and mismatched/forged metadata is ignored',()=>{
 const fixture=packs();fixture.delete('b');fixture.delete('c');
 const a=fixture.get('a');a.songs.push({...a.songs[0],charts:parseRows(['#Other/120/0','*NORMAL/4','4/1/0/1/null']).map(c=>({...c,songRow:5}))});
 const rows=choiceRows(fixture),same=audioSha(tone);
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:evidence(rows,{a:same})}).length,2);
 const missingA={key:'a',title:'Song',audioDigest:sha(tone)},missingB={key:'b',title:'Song',audioDigest:sha(tone)};
 const unbound=projectSongAudioGroups([missingA,missingB]);
 assert.equal(unbound.length,2);
 const fake={sha256:sha(tone),verified:true};
 const other=choiceRows(packs());
 assert.equal(projectSongAudioGroups(other,{evidenceByMap:evidence(other,{a:fake,b:fake})}).length,3);
});

test('locally validated immutable recording blobs are hashed once and a replay digest can match their exact bytes',async()=>{
 let work=0;
 const verifier=createSongRecordingProofResolver({subtle:{digest(...args){++work;return webcrypto.subtle.digest(...args);}}});
 const rows=choiceRows();
 const resident=audio(tone);
 const one=validatedSongRecordingBlob(resident),two=validatedSongRecordingBlob(resident);
 const proofs=evidence(rows,{a:one,b:two,c:audioSha(different)});
 // Token creation, projector, and proof resolution cannot call an overridden
 // read, file picker, archive reader, fetcher, or network callback.
 Object.defineProperty(resident,'arrayBuffer',{value(){throw Error('do not call overridden reader');}});
 const receipt=await verifier.resolve(proofs);
 assert.equal(work,1);
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:proofs,receipt})[0].verifiedSameRecording,true);
 const replay=evidence(rows,{a:one,b:audioSha(tone),c:audioSha(different)});
 const replayReceipt=await verifier.resolve(replay);
 assert.equal(work,1);
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:replay,receipt:replayReceipt})[0].choices.length,3);
 assert.equal(validatedSongRecordingBlob(tone),null);
 assert.equal(validatedSongRecordingBlob('https://example.invalid/must-not-fetch'),null);
});

test('stale receipts never survive changed effective audio, removal, or a superseded list task',async()=>{
 const verifier=createSongRecordingProofResolver({subtle:webcrypto.subtle});
 const rows=choiceRows();
 const proofs=evidence(rows,{a:validatedSongRecordingBlob(audio(tone)),b:audioSha(tone)});
 const receipt=await verifier.resolve(proofs);
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:proofs,receipt}).length,2);
 const changed=evidence(rows,{a:validatedSongRecordingBlob(audio(different)),b:audioSha(tone)});
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:changed,receipt}).length,3);
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:changed,receipt:await verifier.resolve(changed)}).length,3);
 const removed=evidence(rows,{b:audioSha(tone)});
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:removed,receipt}).length,3);
 let start,finish;
 const began=new Promise(resolve=>{start=resolve;});
 const blocker=new Promise(resolve=>{finish=resolve;});
 const delayed=createSongRecordingProofResolver({subtle:{async digest(...input){start();await blocker;return webcrypto.subtle.digest(...input);}}});
 const old=delayed.resolve(proofs);await began;
 const newScope=delayed.resolve(removed);
 finish();
 await assert.rejects(old,{name:'AbortError'});
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:removed,receipt:await newScope}).length,3);
});

test('unavailable validation, byte/work budget or aborted hashing leaves all original choices intact',async()=>{
 const rows=choiceRows(),batch=evidence(rows,{a:validatedSongRecordingBlob(audio(tone)),b:audioSha(tone)});
 let work=0;
 const subtle={digest(...args){++work;return webcrypto.subtle.digest(...args);}};
 for(const limits of [{bytesPerPass:tone.byteLength-1},{bytesPerRecording:2},{newRecordingsPerPass:0},{mapEvidencePerPass:0}]){
  const receipt=await createSongRecordingProofResolver({subtle,limits}).resolve(batch);
  assert.equal(projectSongAudioGroups(rows,{evidenceByMap:batch,receipt}).length,3);
 }
 const absent=await createSongRecordingProofResolver({subtle:null}).resolve(batch);
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:batch,receipt:absent}).length,3);
 assert.equal(work,0);
 const broken=await createSongRecordingProofResolver({subtle:{digest(){throw new Error('not supported');}}}).resolve(batch);
 assert.equal(projectSongAudioGroups(rows,{evidenceByMap:batch,receipt:broken}).flatMap(group=>group.choices).length,rows.length);
 const controller=new AbortController();controller.abort();
 await assert.rejects(createSongRecordingProofResolver({subtle}).resolve(batch,{signal:controller.signal}),{name:'AbortError'});
 assert.equal(work,0);
});


test('rapid list changes retain only the latest queued byte job',async()=>{
 let began,release;
 const ready=new Promise(resolve=>{began=resolve;}),blocked=new Promise(resolve=>{release=resolve;});
 let hits=0;
 const resolver=createSongRecordingProofResolver({subtle:{async digest(...args){
  ++hits;began();await blocked;return webcrypto.subtle.digest(...args);
 }}});
 const rows=choiceRows(),first=evidence(rows,{a:validatedSongRecordingBlob(audio(tone)),b:audioSha(tone)});
 const old=resolver.resolve(first);
 const oldProof=assert.rejects(old,{name:'AbortError'});
 await ready;
 const middle=resolver.resolve(first);
 const midProof=assert.rejects(middle,{name:'AbortError'});
 const latest=resolver.resolve(evidence(rows,{b:audioSha(tone)}));
 // No third blob or network read, and the superseded pending request is
 // already rejected without waiting for the first WebCrypto call to finish.
 await midProof;
 assert.equal(hits,1);
 release();
 await oldProof;
 await latest;
 assert.equal(hits,1);
});
