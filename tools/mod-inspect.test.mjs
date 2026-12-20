import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {projectText} from '../web/charts.mjs';
import {inspectMods} from './mod-inspect.mjs';

const fixture={
 name:'MOD-fixture',variables:{local:['local',0]},lists:{},costumes:[{md5ext:'fixture.svg'}],
 blocks:{
  hat:{opcode:'event_whenbroadcastreceived',fields:{BROADCAST_OPTION:['MOD','signal']}},
  input:{opcode:'event_whenkeypressed',fields:{KEY_OPTION:['n',null]}},
  body:{opcode:'data_setvariableto',fields:{VARIABLE:['local','local']},inputs:{VALUE:[3,[13,'easyRenderer','renderer'],[12,'counter','counter']]}},
  prototype:{opcode:'procedures_prototype',mutation:{proccode:'draw %s'}},
  monitor:[12,'counter','counter',0,0],
 },
};
function zip(name,entry,value){
 const raw=Buffer.from(JSON.stringify(value)), key=Buffer.from(entry), packed=deflateRawSync(raw);
 const a=Buffer.alloc(30), b=Buffer.alloc(46), e=Buffer.alloc(22);
 a.writeUInt32LE(0x04034b50,0);a.writeUInt16LE(8,8);a.writeUInt16LE(key.length,26);
 b.writeUInt32LE(0x02014b50,0);b.writeUInt16LE(8,10);b.writeUInt32LE(packed.length,20);b.writeUInt32LE(raw.length,24);b.writeUInt16LE(key.length,28);
 e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(b.length+key.length,12);e.writeUInt32LE(a.length+key.length+packed.length,16);
 return new File([a,key,packed,b,key,e],name);
}

test('inspects deflated Sprite3 manifest and names missing host dependencies without running blocks',async()=>{
 const f=zip('fixture.sprite3','sprite.json',fixture);
 const result=inspectMods(JSON.parse(await projectText(f)));
 const {mods:[mod]}=result;
 assert.equal(result.format,'sprite');
 assert.equal(mod.blockCount,4);
 assert.deepEqual(mod.keys,['n']);
 assert.deepEqual(mod.signals,['MOD']);
 assert.deepEqual(mod.procedures,['draw %s']);
 assert.deepEqual(mod.unresolvedRefs,['lists:easyRenderer','variables:counter']);
 assert.deepEqual(mod.assets.costumes,['fixture.svg']);
 assert.equal('blocks' in mod,false);
 await assert.rejects(projectText(zip('bad.sprite3','project.json',fixture)),/sprite.json/);
});

test('reuses SB3 manifest loader and resolves the same references only from the real stage',async()=>{
 const stage={isStage:true,variables:{counter:['counter',0]},lists:{renderer:['easyRenderer',[]]}};
 const f=zip('fixture.sb3','project.json',{targets:[stage,fixture],extensions:['pen']});
 const result=inspectMods(JSON.parse(await projectText(f)));
 assert.equal(result.format,'project');
 assert.deepEqual(result.declaredExtensions,['pen']);
 assert.deepEqual(result.mods[0].globalRefs,['lists:easyRenderer','variables:counter']);
 assert.deepEqual(result.mods[0].unresolvedRefs,[]);
 assert.throws(()=>inspectMods({targets:[stage]}),/No MOD/);
});

test('locally supplied NekoImage confirms keyboard, shared renderer and exact observed opcode surface', {skip:!process.env.RELASER_NEKOIMAGE_REFERENCE},()=>{
 const p=JSON.parse(readFileSync(process.env.RELASER_NEKOIMAGE_REFERENCE,'utf8'));
 const result=inspectMods(p);
 const mod=result.mods.find(x=>x.name==='MOD-NekoImage');
 assert.equal(mod.blockCount,523);
 assert.equal(Object.keys(mod.opcodes).length,40);
 assert.deepEqual(mod.keys,['n']);
 assert.deepEqual(mod.signals,['MOD']);
 assert.deepEqual(mod.globalRefs,['lists:easyRenderer']);
 assert.deepEqual(mod.unresolvedRefs,[]);
 const isolated=inspectMods(p.targets.find(x=>x.name==='MOD-NekoImage')).mods[0];
 assert.deepEqual(isolated.unresolvedRefs,['lists:easyRenderer']);
});


test('reports per-difficulty authored links, duplicate listeners, casing, and missing targets without execution',()=>{
 const rows=['#Duplicate/120/0','*EASY/1','mod/First','mod/Unknown','*HARD/5','mod/first','#Duplicate/120/0','*EASY/1','mod/Another'];
 const hat=(signal,topLevel=true)=>({opcode:'event_whenbroadcastreceived',topLevel,fields:{BROADCAST_OPTION:[signal,'id']},next:'unresolved'});
 const stage={isStage:true,lists:{songs:['譜面データ/charts',rows]},blocks:{stage:hat('Unknown')}};
 const a={name:'A',blocks:{a:hat('First'),b:hat('first'),d:hat('Another',false)}};
 const b={name:'MOD-b',blocks:{b:hat('ANOTHER')}};
 const run=inspectMods({targets:[stage,a,b]});
 assert.deepEqual(run.chartBindings.map(x=>[x.song.row,x.difficulty.row,x.signal,x.legacyExact,x.listeners.map(l=>l.target+':'+l.blockId)]),[
  [0,1,'First',true,['A:a','A:b']],
  [0,1,'Unknown',false,[]],
  [0,4,'first',true,['A:a','A:b']],
  [6,7,'Another',false,['MOD-b:b']],
 ]);
 assert.equal('blocks' in run.chartBindings[0].listeners[0],false);
 assert.deepEqual(inspectMods({targets:[stage,a]}).mods,[]);
 const legacy={name:'main',lists:{songs:['songsdata',rows]}};
 assert.deepEqual(inspectMods({targets:[{isStage:true},a,b,legacy]}).chartBindings,run.chartBindings);
});

test('links all three actual authored original markers to their Scratch listener sprites', {skip:!process.env.RELASER_REFERENCE},()=>{
 const p=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
 const result=inspectMods(p);
 assert.deepEqual(result.chartBindings.map(x=>[x.signal,x.difficulty.name,x.listeners.map(l=>l.target),x.legacyExact]),[
  ['how2play','start!',['MOD-playtutorial'],true],
  ['how2mod','modをつくる',['MOD-HOW2'],true],
  ['binarybullethell_hard','abnormal',['MOD-STG'],false],
 ]);
});
