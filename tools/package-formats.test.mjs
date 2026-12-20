import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRows} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {readBeatmapPackage,readPackagedAudio,readPackagedGlyph,readPackagedMod} from '../web/package-formats.mjs';
import {readPackageZipMember} from '../web/package-zip.mjs';
import {preparePackageAudio} from '../web/prepared-assets.mjs';
import {packageZipFixture} from './package-format-fixture.mjs';
import {glyphA,glyphPng} from './local-glyph-fixture.mjs';
import {wav} from './scratch-audio-fixture.mjs';

const bytes=s=>Buffer.from(s);
const read=async blob=>Buffer.from(await blob.arrayBuffer());
const file=(rows,name='Fixture.zip')=>new File([packageZipFixture(rows)],name);
const song=(title='猫')=>['#'+title+'/120/0','*EASY/1','1/1/4/1/null'];
const sheet=(lines,name='chart.txt')=>({name,body:bytes(lines.join('\r\n')),compress:true,descriptor:true});
const sound=(name,body=wav)=>({name,body});

test('legacy ZIP decodes Japanese Shift_JIS chart and file names, and associates sibling charts to one file',async()=>{
 // Shift_JIS 猫 is 0x94 0x4c. Legacy ZIP names may lack the UTF-8 bit.
 const chart=Buffer.concat([bytes('#'),Buffer.from([0x94,0x4c]),bytes('/138/0\r\n*EASY/2\r\n1/1/0/1/null\r\n*HARD/10\r\n1/4/8/1/null')]);
 const filename=Buffer.concat([Buffer.from([0x94,0x4c]),bytes('.WAV')]);
 const src=file([{name:'chart.txt',body:chart},{name:filename,utf8:false,body:wav}]);
 const parsed=await readBeatmapPackage(src);
 assert.equal(parsed.packageFormat,'legacy');assert.equal(parsed.title,'Fixture');
 assert.deepEqual(parsed.charts.map(c=>c.title),['猫','猫']);
 assert.deepEqual(parsed.charts.map(c=>c.songRow),[0,0]);
 assert.deepEqual(parsed.maps[0].media,{kind:'legacy',entry:'猫.WAV'});
 assert.deepEqual(await read(await readPackagedAudio(src,parsed.maps[0].media)),wav);
 const expected=[], result=await preparePackageAudio(parsed,src,{job:{progress:(...p)=>expected.push(p)},validate:async b=>assert.equal(b.byteLength,wav.length)});
 assert.deepEqual(expected,[[1,3],[2,3]]);assert.equal(result.total,3);
});

test('legacy ZIP refuses missing, ambiguous, orphan, unsafe, repeated, and malformed files',async()=>{
 await assert.rejects(readBeatmapPackage(file([sheet(song())])),/音源がありません/);
 await assert.rejects(readBeatmapPackage(file([sheet(song()),sound('猫.wav'),sound('猫.ogg')])),/複数/);
 await assert.rejects(readBeatmapPackage(file([sheet(song()),sound('猫.wav'),sound('他.wav')])),/対応する譜面がない/);
 await assert.rejects(readBeatmapPackage(file([sheet(song()),sound('../猫.wav')])),/安全な名前/);
 await assert.rejects(readBeatmapPackage(file([sheet(song()),sound('猫.wav'),sound('猫.wav')])),/重複/);
 await assert.rejects(readBeatmapPackage(file([sheet(song()),sound('猫.wav'),sound('bad.constructor')])),/音源だけ/);
 await assert.rejects(readBeatmapPackage(file([sheet([...song(),...song()]),sound('猫.wav')])),/別の曲/);
 const damaged=file([sheet(song()),{...sound('猫.wav'),crc:0}]);
 await assert.rejects(readPackageZipMember(damaged,'猫.wav'),/破損/);
 const over=file([sheet(song()),{...sound('猫.wav'),compress:true,declaredSize:64*1024*1024}]);
 await assert.rejects(readBeatmapPackage(over),/64 MB/);
 const bomb=file([sheet(song()),{...sound('猫.wav'),compress:true,declaredSize:12}]);
 await assert.rejects(readPackageZipMember(bomb,'猫.wav'),/展開サイズ/);
 const rejected=file([sheet(song('one')),sound('one.wav')]);
 const parsed=await readBeatmapPackage(rejected);
 await assert.rejects(preparePackageAudio(parsed,rejected,{validate:()=>{throw Error('unplayable');}}),/one の音源を取り込めません/);
});

test('rmpack v1 keeps same title, glyph IDs and Mod entry names separate by ordered Map',async()=>{
 const audioId='1'.repeat(32)+'.wav',name='同じ曲';
 const alt=Buffer.from(wav);alt[alt.length-5]^=1;
 const originals=[
  {entry:'First.rlmap',audio:wav,png:glyphPng('left'),mod:bytes('export const variant = 1;')},
  {entry:'Second.rlmap',audio:alt,png:glyphPng('right'),mod:bytes('export const variant = 2;')},
 ];
 const manifest={kind:'rustlaser-package',version:1,title:'Package 一',maps:originals.map(m=>m.entry)};
 const members=[{name:'package.json',body:bytes(JSON.stringify(manifest))}];
 for(const entry of originals){
  const map=await writeNativeMap({title:name,charts:parseRows(song(name)),glyphs:[['猫',glyphA,3.5,4]],
   embeddedAudio:{0:audioId},files:new Map([[audioId,entry.audio],[glyphA,entry.png]]),
   modSources:[{id:'same',name:'same.ts',language:'hikkaku-ts',bytes:entry.mod}]});
  members.push({name:entry.entry,body:await read(map)});
 }
 const archive=file([...members].reverse(),'Bundle.rmpack'),parsed=await readBeatmapPackage(archive);
 assert.equal(parsed.title,manifest.title);
 assert.deepEqual(parsed.charts.map(c=>c.songRow),[0,1]);
 assert.deepEqual(parsed.charts.map(c=>c.title),[name,name]);
 for(const [i,map] of parsed.maps.entries()){
  assert.equal(map.entry,originals[i].entry);
  assert.deepEqual(await read(await readPackagedAudio(archive,map.media)),originals[i].audio);
  assert.deepEqual(await read(await readPackagedGlyph(archive,map.entry,glyphA)),originals[i].png);
  assert.deepEqual(await read(await readPackagedMod(archive,map.entry,map.modSources[0].entry)),originals[i].mod);
 }
 const calls=[];
 await preparePackageAudio(parsed,archive,{validate:buffer=>calls.push(Buffer.from(buffer))});
 assert.equal(calls.length,2);
 assert.notDeepEqual(calls[0],calls[1]);
 await assert.rejects(readBeatmapPackage(file([...members,sound('Other.wav')],'Bad.rmpack')),/一覧/);
 const invalid={...manifest,maps:['Second.rlmap','Second.rlmap']};
 await assert.rejects(readBeatmapPackage(file([{name:'package.json',body:bytes(JSON.stringify(invalid))},...members.slice(1)],'Bad.rmpack')),/一覧/);
});
