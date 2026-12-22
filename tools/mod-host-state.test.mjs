import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {captureHow2PlayState,HOW2PLAY_HOST,readHow2PlayChannel,captureHow2State,HOW2_HOST,captureStgReadState,STG_STAGE_CONSTANTS} from '../web/mod-host-state.mjs';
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

test('HOW2 capture feeds score, colours and key state from the host, read-only',()=>{
 const host={
  chart_beat:ms=>ms/100,
  camera_event_axis:i=>[0,250,80,0,-90,0][i],
  stat:k=>[453,7,2,120][k],
  chart_combo:()=>455,
  score_points:()=>453453.4,
 };
 const palette={background:'#fef9ec',lane:'#dfdfdf',lanePressed:'#b2aea5',notes:'#6666ff'};
 const frame={chartMs:5000,keyCodes:['KeyD','KeyF','KeyJ','KeyK'],palette,
  heldLanes:[0,3],prevHeldLanes:[1],prevBeat:49,remainingNoteIds:[3,7,9]};
 const state=captureHow2State(host,frame);
 assert.equal(Object.getPrototypeOf(state),null);
 // Beat and delta: haku 50, previous 49.
 assert.equal(state['CHART.haku'],50);
 assert.equal(state['CHART.hakuΔ'],1);
 assert.deepEqual(state['3D.camera'],[0,250,80,0,-90,0,0,0,1]);
 assert.deepEqual(state['PLAYER.keys.config'],['d','f','j','k']);
 assert.deepEqual(state['PLAYER.keys.now'],['true','false','false','true']);
 assert.deepEqual(state['PLAYER.keys.before'],['false','true','false','false']);
 // Score: the host points value, plain integer string like the original.
 assert.equal(state['PLAYER.score'],'453453');
 assert.equal(state['PLAYER.score.chartCombo'],455);
 assert.equal(state['PLAYER.score.combo'],120);
 assert.equal(state['PLAYER.score.just'],453);
 assert.equal(state['PLAYER.score.far'],7);
 assert.equal(state['PLAYER.score.miss'],2);
 assert.equal(state['PLAYER.color.backGround'],'#fef9ec');
 assert.equal(state['PLAYER.color.lane'],'#dfdfdf');
 assert.equal(state['PLAYER.color.lanePressed'],'#b2aea5');
 assert.equal(state['PLAYER.color.notes'],'#6666ff');
 assert.deepEqual(state['notes.ID'],[3,7,9]);
 assert.throws(()=>{state['PLAYER.score.combo']=0;},TypeError);
 // First tick: no previous beat, so the delta is 0, not Infinity.
 const first=captureHow2State(host,{...frame,prevBeat:undefined,prevHeldLanes:undefined});
 assert.equal(first['CHART.hakuΔ'],0);
 assert.deepEqual(first['PLAYER.keys.before'],['false','false','false','false']);
 // A transparent colour track samples null and is fed as ''.
 const clear=captureHow2State(host,{...frame,palette:{...palette,lane:null}});
 assert.equal(clear['PLAYER.color.lane'],'');
 assert.equal(clear['PLAYER.color.backGround'],'#fef9ec');
});

test('HOW2 capture rejects bad score, key and note inputs before a Mod reads them',()=>{
 const host={chart_beat:ms=>ms/100,camera_event_axis:()=>0,
  stat:()=>0,chart_combo:()=>0,score_points:()=>0};
 const frame={chartMs:0,keyCodes:['KeyD','KeyF','KeyJ','KeyK'],palette:null,
  heldLanes:[],prevHeldLanes:[],prevBeat:0,remainingNoteIds:[]};
 assert.throws(()=>captureHow2State({...host,score_points:()=>NaN},frame),/score/);
 assert.throws(()=>captureHow2State({...host,stat:()=>Infinity},frame),/combo|just|far|miss/);
 assert.throws(()=>captureHow2State(host,{...frame,heldLanes:[4]}),/held lane/);
 assert.throws(()=>captureHow2State(host,{...frame,remainingNoteIds:[1,'x']}),/note ids/);
 assert.throws(()=>captureHow2State(host,{...frame,palette:{lane:5}}),/palette colour/);
});

test('STG capture feeds only the read-only channels the variable API supports',()=>{
 const host={chart_beat:ms=>ms/100,camera_event_axis:()=>0};
 const frame={chartMs:5000,deltaMs:16,options:{autoPlay:true,offset:30,speed:5},
  fixedSfxOffset:-90,skipMs:40000,palette:{lane:'#dfdfdf',lanePressed:'#b2aea5',notes:'#6666ff'},
  prevBeat:49};
 const state=captureStgReadState(host,frame);
 assert.equal(state['CHART.ms'],5000);
 assert.equal(state['CHART.haku'],50);
 assert.equal(state['CHART.hakuΔ'],1);
 assert.equal(state['TIME.deltaMs'],16);
 assert.equal(state['TIME.delta'],0.016);
 assert.equal(state['PLAYER.option.autoPlay'],true);
 assert.equal(state['PLAYER.option.offset'],30);
 assert.equal(state['PLAYER.option.speed'],5);
 assert.equal(state['PLAYER.fixedSfxOffset'],-90);
 assert.equal(state['PLAYER.skipMs'],40000);
 assert.equal(state['PLAYER.color.lane'],'#dfdfdf');
 assert.equal(state['PLAYER.color.lanePressed'],'#b2aea5');
 assert.equal(state['PLAYER.color.notes'],'#6666ff');
 assert.equal(state['%3D.bigger'],STG_STAGE_CONSTANTS['%3D.bigger']);
 assert.equal(state['%3D.screenDist'],STG_STAGE_CONSTANTS['%3D.screenDist']);
 // Nothing score-shaped is in the STG read feed: STG's score writes are
 // blocked by B5, never fed as a writable channel.
 assert.equal('PLAYER.score.combo' in state,false);
 assert.equal('PLAYER.score.just' in state,false);
 assert.throws(()=>captureStgReadState(host,{...frame,deltaMs:-1}),/frame ms/);
 assert.throws(()=>captureStgReadState(host,{...frame,options:{autoPlay:'yes',offset:0,speed:5}}),/autoPlay/);
});

test('pins HOW2 state names against the original sprite', {skip:!process.env.RELASER_REFERENCE},()=>{
 const bytes=readFileSync(process.env.RELASER_REFERENCE);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),releaseSource);
 const project=JSON.parse(bytes);
 const audit=inspectMods(project);
 const how2=project.targets[HOW2_HOST.targetIndex];
 assert.equal(how2.name,HOW2_HOST.target);
 const mod=audit.mods.find(x=>x.name===how2.name);
 assert.equal(mod.blockCount,490);
 // Every host-owned name HOW2 reads is fed by captureHow2State, except
 // easyRenderer, which is Mod output, never a host input.
 const host={chart_beat:()=>0,camera_event_axis:()=>0,
  stat:()=>0,chart_combo:()=>0,score_points:()=>0};
 const fed=captureHow2State(host,{chartMs:0,keyCodes:['KeyD','KeyF','KeyJ','KeyK'],
  palette:null,heldLanes:[],prevHeldLanes:[],prevBeat:0,remainingNoteIds:[]});
 const refs=mod.globalRefs.filter(r=>r!=='lists:easyRenderer');
 for(const ref of refs){
  const name=ref.replace(/^(variables|lists):/,'');
  assert.ok(name in fed,`HOW2 reads ${name} but no channel feeds it`);
 }
 assert.deepEqual(mod.globalRefs.sort(),[
  'lists:PLAYER.keys.before','lists:PLAYER.keys.config',
  'lists:PLAYER.keys.now','lists:easyRenderer','lists:notes.ID',
  'variables:CHART.haku','variables:CHART.hakuΔ','variables:PLAYER.color.backGround',
  'variables:PLAYER.color.lane','variables:PLAYER.color.lanePressed',
  'variables:PLAYER.color.notes','variables:PLAYER.score','variables:PLAYER.score.chartCombo',
  'variables:PLAYER.score.combo','variables:PLAYER.score.far','variables:PLAYER.score.just',
  'variables:PLAYER.score.miss',
 ].sort());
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
