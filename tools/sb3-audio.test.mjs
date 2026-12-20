import {test} from 'node:test';
import assert from 'node:assert/strict';
import {groupSongs,parseProject,projectText,readScratchAudio} from '../web/charts.mjs';
import {manifest,scratchZip,wavA,wavB,invalid} from './sb3-audio-fixture.mjs';

test('MUSIC and legacy main map exact prefixed song headers to isolated stored and deflated sounds',async()=>{
  for(const legacy of [false,true]){
    const a=Buffer.from('fixture stored'),b=Buffer.from('fixture deflated');
    const file=new File([scratchZip([manifest(legacy),{name:wavA,bytes:a},{name:wavB,bytes:b,method:8}])],'fixture.sb3');
    file.arrayBuffer=()=>{throw Error('must not read whole archive');};
    const {charts,embeddedAudio,mods}=parseProject(JSON.parse(await projectText(file)));
    assert.equal(groupSongs(charts).length,3);
    assert.equal(charts[0].title,charts[1].title);
    assert.deepEqual({...embeddedAudio},{0:wavA,4:wavB});
    assert.deepEqual(mods,legacy?[]:['MOD-ref']);
    for(const [member,bytes] of [[wavA,a],[wavB,b]]){
      const audio=await readScratchAudio(file,member);
      assert.equal(audio.type,'audio/wav');
      assert.deepEqual(Buffer.from(await audio.arrayBuffer()),bytes);
    }
    assert.equal(await readScratchAudio(file,'../'+wavA),null);
    assert.equal(await readScratchAudio(file,invalid),null);
  }
});

test('refuses duplicate members, oversized entries and deflate streams beyond declared output',async()=>{
  const bytes=Buffer.from('a larger fixture');
  const sample={name:wavA,bytes};
  for(const entries of [
    [sample,sample],
    [{...sample,rawLength:64*1024*1024+1}],
    [{...sample,rawLength:1,method:8}],
  ]){
    const file=new File([scratchZip([manifest(),...entries])],'fixture.sb3');
    assert.ok((await projectText(file)).includes('MUSIC'));
    await assert.rejects(readScratchAudio(file,wavA),/不正|複数/);
  }
});
