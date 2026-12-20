import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readModSource,inspectModSource,buildScratchModCandidate,validateModSourceSet} from '../web/mod-sources.mjs';
import {openChartEdit} from '../web/editor-model.mjs';
import {spriteFile,imageKey,imageData} from './mod-source-fixture.mjs';

test('exact TypeScript bytes survive both formats and no uploaded code ever executes',async()=>{
 const bytes=Buffer.from('\uFEFF// source retained\r\nglobalThis.__rustLaserModExecuted = true;\r\n');
 for(const language of ['hikkaku-ts','rustlaser-ts']){
  const source=await readModSource(language,new File([bytes],'fixture.ts'),'test');
  assert.deepEqual(Buffer.from(source.bytes),bytes);
  assert.deepEqual(await inspectModSource(source),{runtime:'not-enabled',scratchExport:'compiler-required'});
  assert.deepEqual(await buildScratchModCandidate(source),{status:'compiler-required'});
 }
 assert.equal(globalThis.__rustLaserModExecuted,undefined);
 await assert.rejects(readModSource('hikkaku-ts',new File([Uint8Array.of(0xff,0x81)],'invalid.ts'),'invalid'),/UTF-8/);
 await assert.rejects(readModSource('sprite3',new File(['{}'],'fixture.ts'),'test'),/形式/);
 await assert.rejects(readModSource('unknown',new File(['x'],'fixture.ts'),'test'),/形式/);
});

test('Scratch candidate needs exact recognized opcodes and all local sprite members',async()=>{
 const read=opts=>readModSource('sprite3',new File([spriteFile(opts)],'fixture.sprite3'),'sprite');
 const source=await read();
 assert.deepEqual(Buffer.from(source.bytes),spriteFile());
 const checked=await inspectModSource(source);
 assert.equal(checked.runtime,'not-enabled');
 assert.equal(checked.scratchExport,'check-assets');
 assert.deepEqual(checked.opcodes,['event_whenflagclicked','looks_show']);
 const candidate=await buildScratchModCandidate(source);
 assert.equal(candidate.status,'candidate');
 assert.equal(candidate.target.name,'MOD-fixture');
 assert.deepEqual(candidate.extensions,[]);
 assert.equal(candidate.assets[0].name,imageKey);
 assert.deepEqual(Buffer.from(candidate.assets[0].bytes),imageData);
 const pen=await buildScratchModCandidate(await read({opcode:'pen_penDown'}));assert.deepEqual(pen.extensions,['pen']);
 const custom=await buildScratchModCandidate(await read({opcode:'looks_unrecognized'}));
 assert.deepEqual(custom,{status:'unsupported-blocks',blocks:['looks_unrecognized']});
 assert.deepEqual(await buildScratchModCandidate(await read({asset:false})),{status:'missing-asset',name:imageKey});
});

test('Mod is embedded in one chart only and a draft can remove it without touching the source',async()=>{
 const source=await readModSource('hikkaku-ts',new File(['export const fixture=1;'],'fixture.ts'),'source');
 const chart={title:'Same song',difficulty:'EASY',notes:[{id:1,beat:1,lane:1,width:1,height:0,links:[]}],edges:[]};
 const sibling={...chart,difficulty:'HARD'};
 const draft=openChartEdit(chart);
 draft.addMod(source);
 assert.throws(()=>validateModSourceSet([source,source]),/不正/);
 assert.throws(()=>draft.addMod(source),/不正/);
 assert.deepEqual(draft.mods,[{id:'source',name:'fixture.ts',language:'hikkaku-ts'}]);
 const saved=draft.value();
 assert.deepEqual(saved.modSources,[source]);assert.notEqual(saved.modSources[0].bytes,source.bytes);
 assert.equal(chart.modSources,undefined);assert.equal(sibling.modSources,undefined);
 assert.equal(openChartEdit(sibling).mods.length,0);
 assert.equal(openChartEdit(saved).removeMod('not-present'),false);
 const disposable=openChartEdit(saved);assert.equal(disposable.removeMod('source'),true);
 assert.equal(disposable.dirty,true);assert.equal(disposable.value().modSources,undefined);
 assert.equal(saved.modSources.length,1);
});
