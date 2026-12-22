import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {MOD_VARIABLE_CHANNELS, MOD_KNOWN_DISABLED_CHANNELS, MOD_LENS_BOUNDS, boundLens, mergeCameraLens} from '../web/mod-variable-api.mjs';
import {MOD_PLAYTUTORIAL_TARGET, MOD_PLAYTUTORIAL_SOURCE} from '../web/mod-tutorial-target.mjs';

test('variable API names the tutorial channels pinned to the original',()=>{
  assert.deepEqual(MOD_VARIABLE_CHANNELS.beat,{name:'CHART.haku',kind:'variable',direction:'host-to-mod'});
  assert.deepEqual(MOD_VARIABLE_CHANNELS.camera,{name:'3D.camera',kind:'list',direction:'shared',
    hostItems:[0,1,2,3,4,5],modItems:[6,7,8]});
  assert.deepEqual(MOD_VARIABLE_CHANNELS.keysConfig,{name:'PLAYER.keys.config',kind:'list',direction:'host-to-mod'});
  // Score is fed read-only (direction host-to-mod) for HOW2's monitors;
  // there is no channel that lets a Mod write the host score back (B5).
  for (const channel of Object.values(MOD_VARIABLE_CHANNELS)) {
    if (channel.name.startsWith('PLAYER.score')) assert.equal(channel.direction, 'host-to-mod');
  }
  assert.ok(!Object.values(MOD_VARIABLE_CHANNELS).some(c => c.direction !== 'host-to-mod' && c.name !== '3D.camera'));
  assert.deepEqual(MOD_KNOWN_DISABLED_CHANNELS.how2, []);
  assert.ok(MOD_KNOWN_DISABLED_CHANNELS.stg.includes('PLAYER.score.combo'));
  assert.ok(MOD_KNOWN_DISABLED_CHANNELS.stg.includes('TIME.deltaMs'));
});

test('lens bounds clamp wild Mod output instead of rejecting it',()=>{
  assert.deepEqual(boundLens([9999,-9999,99]),[MOD_LENS_BOUNDS.offsetX,-MOD_LENS_BOUNDS.offsetY,MOD_LENS_BOUNDS.maxZoom]);
  assert.deepEqual(boundLens([-9999,9999,0]),[-MOD_LENS_BOUNDS.offsetX,MOD_LENS_BOUNDS.offsetY,MOD_LENS_BOUNDS.minZoom]);
  assert.deepEqual(boundLens([10,-20,2]),[10,-20,2]);
  assert.deepEqual(boundLens([]),[0,0,1]);
  assert.deepEqual(boundLens(['a',null,NaN]),[0,0,1]);
  // The Mod writes list items as Scratch text; string numbers coerce.
  assert.deepEqual(boundLens(['-50','37.5','0.7917']),[-50,37.5,0.7917]);
});

test('camera merge keeps host axes and the Mod lens apart',()=>{
  assert.deepEqual(mergeCameraLens([0,250,80,0,-90,0],[5,-6,2]),[0,250,80,0,-90,0,5,-6,2]);
  assert.deepEqual(mergeCameraLens([0,250,80,0,-90,0,999,999,999],[9999,9999,99]),
    [0,250,80,0,-90,0,480,360,4]);
  assert.throws(()=>mergeCameraLens([0,250],'x'),RangeError);
});

test('bundled tutorial target is the pinned original sprite, verbatim', {skip:!process.env.RELASER_REFERENCE},()=>{
  const data=readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(data).digest('hex'),MOD_PLAYTUTORIAL_SOURCE.sha256);
  const project=JSON.parse(data);
  assert.deepEqual(MOD_PLAYTUTORIAL_TARGET,project.targets.find(t=>t.name==='MOD-playtutorial'));
  assert.equal(Object.keys(MOD_PLAYTUTORIAL_TARGET.blocks).length,MOD_PLAYTUTORIAL_SOURCE.blocks);
  assert.equal(MOD_PLAYTUTORIAL_TARGET.name,'MOD-playtutorial');
  // The channels the loader feeds are exactly the host-owned names the
  // sprite reads; the rest are its own sprite-local variables. Names come
  // from primitive [12]/[13] inputs and from data_* block fields alike.
  const reads=new Set();
  const scan=v=>{
    if(Array.isArray(v)){if(v[0]===12&&typeof v[1]==='string')reads.add(v[1]);if(v[0]===13&&typeof v[1]==='string')reads.add(v[1]);v.forEach(scan);}
    else if(v&&typeof v==='object'){if(v.fields?.VARIABLE)reads.add(v.fields.VARIABLE[0]);if(v.fields?.LIST)reads.add(v.fields.LIST[0]);Object.values(v).forEach(scan);}
  };
  scan(MOD_PLAYTUTORIAL_TARGET.blocks);
  // The sprite reads its own 5 local variables the same way, plus the
  // host-fed channels; the loader feeds exactly the host-owned names.
  assert.deepEqual([...reads].sort(),['3D.camera','@CALC.map','@frame','CHART.haku','MOD.STAT','PLAYER.keys.config','easyRenderer','r1','r2']);
  const hostFed=[MOD_VARIABLE_CHANNELS.beat.name,MOD_VARIABLE_CHANNELS.camera.name,MOD_VARIABLE_CHANNELS.keysConfig.name];
  assert.deepEqual(hostFed.filter(name=>reads.has(name)),hostFed);
});
