import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRows,readRustLaserMap,readScratchAudio,readScratchGlyph} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {crc32,storedZip} from '../web/beatmap-archive.mjs';
import {glyphA,glyphPng} from './local-glyph-fixture.mjs';
import {wav} from './scratch-audio-fixture.mjs';

const sound='1'.repeat(32)+'.wav';
const font=glyphPng();
const chart=parseRows(['#short:愛猫/170/-0','*color:異形/14','1/1.25/-8/1.2/3,5','cam/1.5/1/abs',
 '2/3/12/1.3/null','line/2/2/7/1','3/2/-15/2/nUlL','bpm/2/190','spd/2/0','col/2/3/null/255/0'])[0];
chart.notes[0].links=[3,5];chart.edges=[[0,1],[0,2]];
chart.nativeFuture={message:'保持する',zero:-0,data:[true,null,{color:'#08c'}]};
const packet={title:'長いパックタイトル'.repeat(14),charts:[chart],embeddedAudio:{0:sound},
 glyphs:[['猫',glyphA,3.5,4]],mods:['MOD-reference-only'],files:new Map([[sound,wav],[glyphA,font]])};
const file=zip=>new File([zip],'portable.rlmap');

test('native v2 keeps exact authored order, irregular geometry, graph, native data, titles, and media',async()=>{
 const a=await writeNativeMap(packet),b=await writeNativeMap(packet);
 assert.deepEqual(await a.arrayBuffer(),await b.arrayBuffer());
 const restored=await readRustLaserMap(file(a));
 assert.equal(restored.nativeArchive,true);assert.equal(restored.title,packet.title);
 assert.deepEqual(restored.charts,[chart]);assert.deepEqual(restored.glyphs,packet.glyphs);
 assert.deepEqual(restored.mods,packet.mods);
 assert.deepEqual(restored.embeddedAudio,packet.embeddedAudio);
 assert.deepEqual(Buffer.from(await (await readScratchAudio(file(a),sound)).arrayBuffer()),wav);
 assert.deepEqual(Buffer.from(await (await readScratchGlyph(file(a),glyphA)).arrayBuffer()),font);
});

test('native v2 refuses missing, unreferenced, corrupt, and unrepresentable data before registering it',async()=>{
 await assert.rejects(writeNativeMap({...packet,files:new Map([[sound,wav]])}),/添付データ/);
 await assert.rejects(writeNativeMap({...packet,files:new Map([...packet.files,['2'.repeat(32)+'.wav',wav]])}),/添付データ/);
 await assert.rejects(writeNativeMap({...packet,charts:[{...chart,edges:[[0,99]]}]}),/リンク/);
 await assert.rejects(writeNativeMap({...packet,charts:[{...chart,nativeFuture:new Map()}]}),/追加データ/);
 const bytes=new Uint8Array(await (await writeNativeMap(packet)).arrayBuffer());
 const target=Buffer.from(bytes).indexOf(wav);
 assert.ok(target>0);bytes[target+40]^=1;
 await assert.rejects(readRustLaserMap(file(bytes)),/添付データが破損/);
 assert.equal(crc32(Buffer.from('123456789')),0xcbf43926);
 await assert.rejects(storedZip([['../project.json',new Uint8Array([1])]]),/ファイル名/);
});

test('v1 JSON light read remains compatible without silently claiming audio',async()=>{
 const project={targets:[{isStage:true,lists:{chart:['譜面データ/charts',['#Legacy/120/0','*H/3','1/1/0/1/null']]}}]};
 const archive=await readRustLaserMap(file(JSON.stringify({kind:'rustlaser-map',version:1,title:'Light v1',project})));
 assert.equal(archive.title,'Light v1');assert.equal(archive.charts[0].notes.length,1);
 assert.equal(archive.nativeArchive,undefined);assert.equal(Object.keys(archive.embeddedAudio).length,0);
});

import {readNativeModMember} from '../web/charts.mjs';
import {scratchAssetDigest,scratchRowsFor,exportNativeChart,exportScratchChart} from '../web/beatmap-export.mjs';
import {createHash} from 'node:crypto';
test('native Mod sources keep distinct language IDs and exact source bytes without execution',async()=>{
 const modSources=[
  {id:'vanilla',name:'Vanilla',language:'sprite3',bytes:new Uint8Array([80,75,3,4,0xff])},
  {id:'dsl',name:'TypeScript DSL',language:'hikkaku-ts',bytes:new TextEncoder().encode('export const 日本語=1;\r\n')},
  {id:'native',name:'Native TypeScript',language:'rustlaser-ts',bytes:new TextEncoder().encode('throw new Error("no execution");')},
 ];
 const saved=file(await writeNativeMap({...packet,modSources})),parsed=await readRustLaserMap(saved);
 assert.deepEqual(parsed.nativeMods.map(({id,language})=>[id,language]),modSources.map(({id,language})=>[id,language]));
 for(const [i,entry] of parsed.nativeMods.entries()){
  const source=await readNativeModMember(saved,entry.entry);
  assert.deepEqual(new Uint8Array(await source.arrayBuffer()),modSources[i].bytes);
 }
 await assert.rejects(writeNativeMap({...packet,modSources:[{...modSources[0],language:'js'}]}),/言語/);
 assert.equal(await readNativeModMember(saved,'../a.ts'),null);
});

test('Scratch exporter rewrites equivalent native data, refuses unavailable features, and names binary assets faithfully',async()=>{
 for(const n of [0,55,56,64,512,10001]){
  const bytes=Uint8Array.from({length:n},(_,i)=>i%131);
  assert.equal(scratchAssetDigest(bytes),createHash('md5').update(bytes).digest('hex'));
 }
 const compatible={...chart};
 delete compatible.nativeFuture;
 const parsed=parseRows(scratchRowsFor(compatible).rows)[0];
 assert.deepEqual(parsed.edges,compatible.edges);
 assert.deepEqual(parsed.camera,compatible.camera);
 assert.deepEqual(parsed.guides,compatible.guides);
 assert.deepEqual(parsed.notes.map(n=>n.height),compatible.notes.map(n=>n.height));
 assert.throws(()=>scratchRowsFor(chart),/\.rlmap/);
 assert.throws(()=>scratchRowsFor(compatible,{mods:['Example']}),/Mod/);
 await assert.rejects(exportScratchChart({chart:compatible}),/元\.sb3/);
 const exported=await exportNativeChart({title:'Portable',chart:compatible,recording:new Blob([wav]),glyphs:packet.glyphs,readGlyph:()=>font});
 assert.equal(Object.values((await readRustLaserMap(file(exported))).embeddedAudio)[0],createHash('md5').update(wav).digest('hex')+'.wav');
});

test('two sibling difficulties store independent chart-owned sources, not an external shared Mod',async()=>{
 const charts=[chart,{...chart,difficulty:'Sibling'}];
 const base={id:'same-human-id',name:'A',language:'hikkaku-ts'};
 const modSources=[{...base,chartIndex:0,bytes:new Uint8Array([11])},
  {...base,name:'B',chartIndex:1,bytes:new Uint8Array([22])}];
 const saved=file(await writeNativeMap({...packet,charts,modSources})),parsed=await readRustLaserMap(saved);
 assert.deepEqual(parsed.nativeMods.map(({chartIndex,name})=>[parsed.charts[chartIndex].difficulty,name]),[[chart.difficulty,'A'],['Sibling','B']]);
 for(const [i,entry] of parsed.nativeMods.entries())
  assert.deepEqual(new Uint8Array(await (await readNativeModMember(saved,entry.entry)).arrayBuffer()),modSources[i].bytes);
 await assert.rejects(writeNativeMap({...packet,charts,modSources:[{...modSources[0],chartIndex:undefined}]}),/Mod/);
 await assert.rejects(writeNativeMap({...packet,charts,modSources:[modSources[0],modSources[0]]}),/Mod/);
});

test('native v2 enforces byte and count caps before a loose archive can enter storage',async()=>{
 const code={id:'code',name:'sample.ts',language:'hikkaku-ts'};
 await assert.rejects(writeNativeMap({...packet,modSources:[{...code,bytes:new Uint8Array(512*1024+1)}]}),/Modソース/);
 const tooMany=Array.from({length:25},(_,i)=>({...code,id:String(i),bytes:new Uint8Array([1])}));
 await assert.rejects(writeNativeMap({...packet,modSources:tooMany}),/1譜面/);
 const bigGlyph=new Uint8Array(32769);bigGlyph.set(font);
 await assert.rejects(writeNativeMap({...packet,files:new Map([[sound,wav],[glyphA,bigGlyph]])}),/サイズ/);
 const data=JSON.stringify({kind:'rustlaser-map',version:2,title:'Loose',charts:[chart],embeddedAudio:{},
  glyphs:[],mods:[],modSources:[],assets:{}});
 const loose=await storedZip([['rustlaser.json',new TextEncoder().encode(data)],[sound,wav]]);
 await assert.rejects(readRustLaserMap(file(loose)),/一覧/);
 await assert.rejects(storedZip([['rustlaser.json',{size:64*1024*1024}]]),/64 MB/);
});

test('Scratch Mod references belong exclusively to the preceding difficulty and block only its unsupported export',async()=>{
 const rows=['#Song/122/0','*A/3','1/2/0/1/null','mod/only-a','*B/3','1/1/0/1/null'];
 const [a,b]=parseRows(rows,{preserveModReferences:true});
 assert.deepEqual(a.modReferences,['only-a']);assert.equal(b.modReferences,undefined);
 assert.throws(()=>scratchRowsFor(a),/Mod/);
 assert.doesNotThrow(()=>scratchRowsFor(b));
 await assert.rejects(exportScratchChart({chart:b,modSources:[{id:'source',language:'rustlaser-ts'}]}),/Mod/);
});
