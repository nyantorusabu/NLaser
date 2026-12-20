import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {captureHow2PlayState,HOW2PLAY_HOST,readHow2PlayChannel} from '../web/mod-host-state.mjs';
import {inspectMods} from './mod-inspect.mjs';
import {releaseSource} from './original-pack.mjs';

test('only reads allowed channels, snapshots camera/key values, and exposes no writable renderer or state',()=>{
 const offsets=[0,130,-200,0,-15,0];
 const readers=new Proxy({
  chart_beat(ms){assert.equal(ms,-450);return -1.5;},
  camera_event_axis(axis){assert.ok(Number.isInteger(axis)&&axis>=0&&axis<6);return offsets[axis];},
 },{get(target,prop){assert.ok(Object.hasOwn(target,prop),'unexpected engine capability: '+String(prop));return target[prop];}});
 const codes=['KeyA','Digit3','ArrowRight','Space'];
 const state=captureHow2PlayState(readers,{chartMs:-450,keyCodes:codes});
 assert.equal(Object.getPrototypeOf(state),null);
 assert.deepEqual(Object.keys(state),['CHART.haku','3D.camera','PLAYER.keys.config']);
 assert.equal(readHow2PlayChannel(state,'CHART.haku'),-1.5);
 assert.deepEqual(readHow2PlayChannel(state,'3D.camera'),[0,130,-200,0,-15,0,0,0,1]);
 assert.deepEqual(readHow2PlayChannel(state,'PLAYER.keys.config'),['a','3','right arrow','space']);
 offsets.fill(5);codes.fill('KeyB');
 assert.equal(state['3D.camera'][1],130);
 assert.equal(state['PLAYER.keys.config'][0],'a');
 assert.throws(()=>{state['CHART.haku']=0;},TypeError);
 assert.throws(()=>{state['3D.camera'][6]=25;},TypeError);
 assert.throws(()=>{state['PLAYER.keys.config'].push('x');},TypeError);
 for(const name of ['easyRenderer','PLAYER.score','__proto__','constructor','chart.haku',null])
  assert.equal(readHow2PlayChannel(state,name),undefined);
 assert.equal(readHow2PlayChannel({...state,'PLAYER.score':123},'PLAYER.score'),undefined);
});

test('rejects invalid input and unavailable engine values before a Mod can read them',()=>{
 const host={chart_beat:()=>0,camera_event_axis:()=>0}, valid=['KeyD','KeyF','KeyJ','KeyK'];
 const capture=(chartMs,keyCodes=valid,readers=host)=>captureHow2PlayState(readers,{chartMs,keyCodes});
 assert.throws(()=>capture(Infinity),/clock/);
 assert.throws(()=>capture('0'),/clock/);
 assert.throws(()=>capture(0,['KeyD','KeyD','KeyJ','KeyK']),/Duplicate/);
 assert.throws(()=>capture(0,['KeyD','F1','KeyJ','KeyK']),/lane key/);
 assert.throws(()=>capture(0,new Array(4)),/lane key/);
 assert.throws(()=>capture(0,valid,{...host,chart_beat:()=>NaN}),/beat/);
 assert.throws(()=>capture(0,valid,{...host,camera_event_axis:()=>Infinity}),/camera axis/);
});

test('samples real Rust beat, independent of reversed scroll, and never advances the camera',async()=>{
 const bytes=readFileSync(process.env.RELASER_TEST_WASM??new URL('../web-dist/rustlaser.wasm',import.meta.url));
 const w=(await WebAssembly.instantiate(bytes)).instance.exports;
 w.configure(120,300);w.tempo(4,60);w.speed(2,-1);w.compile();
 w.camera_events_clear();
 w.camera_event_add(0,4,0,4,0,0,0,0,0,0);
 assert.equal(w.camera_events_tick(0,1),1);
 const before=Array.from({length:6},(_,axis)=>w.camera_event_axis(axis));
 const read=(chartMs)=>captureHow2PlayState(w,{chartMs,keyCodes:['KeyD','KeyF','KeyJ','KeyK']});
 const first=read(2300),second=read(4300);
 assert.equal(first['CHART.haku'],4);
 assert.equal(second['CHART.haku'],6);
 assert.ok(w.position(4300)<w.position(2300),'scroll direction is not beat direction');
 assert.deepEqual(second['3D.camera'],[...before,0,0,1]);
 assert.deepEqual(Array.from({length:6},(_,i)=>w.camera_event_axis(i)),before);
 assert.deepEqual(second['PLAYER.keys.config'],['d','f','j','k']);
 assert.equal(w.stat(0)+w.stat(1)+w.stat(2)+w.stat(3),0);
});

test('pins tutorial state names, exact camera writes and currently uncovered sprite/text rows', {skip:!process.env.RELASER_REFERENCE},()=>{
 const bytes=readFileSync(process.env.RELASER_REFERENCE);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),releaseSource);
 const project=JSON.parse(bytes);
 const audit=inspectMods(project),stage=project.targets.find(t=>t.isStage);
 const tutorial=project.targets[HOW2PLAY_HOST.targetIndex];
 assert.equal(tutorial.name,HOW2PLAY_HOST.target);
 assert.equal(stage.variables.T[0],HOW2PLAY_HOST.beat);
 assert.deepEqual(stage.lists['~'][0],HOW2PLAY_HOST.camera);
 assert.deepEqual(stage.lists.Qe,[HOW2PLAY_HOST.keys,['d','f','j','k']]);
 assert.equal(stage.lists.e[0],'easyRenderer');
 assert.deepEqual(audit.chartBindings.map(x=>[x.row,x.signal,x.listeners[0].target,x.listeners[0].blockId,x.legacyExact]),[
  [102,'how2play','MOD-playtutorial','cBC',true],
  [121,'how2mod','MOD-HOW2','cxR',true],
  [22389,'binarybullethell_hard','MOD-STG','cVM',false],
 ]);
 const mod=audit.mods.find(x=>x.name===tutorial.name);
 assert.equal(mod.blockCount,419);
 assert.deepEqual(mod.globalRefs,['lists:3D.camera','lists:PLAYER.keys.config','lists:easyRenderer','variables:CHART.haku']);
 const blocks=Object.values(tutorial.blocks);
 const cameraWrites=blocks.filter(b=>b?.opcode==='data_replaceitemoflist'&&b.fields.LIST[1]==='~');
 assert.deepEqual(cameraWrites.map(b=>Number(b.inputs.INDEX[1][1])).sort(),[7,7,8,8,9,9]);
 const calls=name=>blocks.filter(b=>b?.opcode==='procedures_call'&&b.mutation.proccode.startsWith(name+'('));
 const param=(block,i)=>block.inputs[JSON.parse(block.mutation.argumentids)[i]][1];
 assert.deepEqual(calls('easyRenderer.add').map(b=>Number(param(b,1)[1])).sort(),[1,2,3]);
 assert.deepEqual(calls('easyRenderer.image').map(b=>param(b,0)[1]).sort(),['013chan','arrow','arrow','arrow']);
 const main=project.targets.find(t=>t.name==='main');
 assert.deepEqual(Object.fromEntries(main.costumes.filter(c=>['013chan','arrow'].includes(c.name)).map(c=>[c.name,c.md5ext])),{
  '013chan':'ab263270492b1beaddf4869a123e161a.png',arrow:'176eb89592d8f154b63a5e345772db85.png',
 });
});
