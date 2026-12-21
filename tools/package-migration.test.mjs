import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {parseRows,parseProject} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {readPackageTransfer} from '../web/package-migration.mjs';
import {replayChartDigest} from '../web/replay.mjs';
import {wav} from './scratch-audio-fixture.mjs';
import {packageZipFixture} from './package-format-fixture.mjs';
const rows=['#Source/120/0','*NORMAL/6','1/1/0/1/null'];
const asset='a'.repeat(32)+'.wav';
const charts=parseRows(rows);
const scratch={targets:[{isStage:true},{name:'main',lists:{charts:['songsdata',rows]},sounds:[{name:'Source',md5ext:asset}]}]};
const fixtures=[
 ['sb3',packageZipFixture([{name:'project.json',body:Buffer.from(JSON.stringify(scratch))},{name:asset,body:wav}]),parseProject(scratch).charts],
 ['rlmap-v2',Buffer.from(await (await writeNativeMap({title:'Source',charts,embeddedAudio:{0:asset},files:new Map([[asset,wav]])})).arrayBuffer()),charts],
];
const sha=body=>createHash('sha256').update(body).digest('hex');
const record=async (format,body,charts)=>{
 const id='local:fixture',key=JSON.stringify([id,0,'Source',120,0]);
 const manifest={kind:'ne013-portable-package',version:1,id,title:'Source',format,
  archive:{size:body.length,sha256:sha(body)},
  overrides:[{id:key,name:'replacement.wav',type:'audio/wav',size:wav.length,sha256:sha(wav)}],
  maps:await Promise.all(charts.map(c=>replayChartDigest(c)))};
 const make=(m=manifest,media=wav)=>{
  const b=Buffer.from(JSON.stringify(m)),header=Buffer.alloc(12);header.write('NE013PK1');header.writeUInt32LE(b.length,8);
  return new Blob([header,b,body,media]);
 };
 return {manifest,make};
};
for(const [format,raw,source] of fixtures)test(format+' restores source metadata, exact bytes, and only an owned override',async()=>{
 const {manifest,make}=await record(format,raw,source);
 const transfer=await readPackageTransfer(make());
 assert.equal(transfer.manifest.format,format);
 assert.equal(transfer.audio[0].name,'replacement.wav');
 assert.equal(sha(Buffer.from(await transfer.archive.arrayBuffer())),sha(raw));
 assert.equal(sha(Buffer.from(transfer.audio[0].bytes)),sha(wav));
 const modified=structuredClone(manifest);modified.overrides[0].id='foreign';
 await assert.rejects(readPackageTransfer(make(modified)),/別の譜面/);
 const different=new Uint8Array(wav);different[44]^=1;
 await assert.rejects(readPackageTransfer(make(manifest,different)),/目次と一致しません/);
 const maps={...manifest,maps:['0'.repeat(64)]};
 await assert.rejects(readPackageTransfer(make(maps)),/元の譜面版/);
});
