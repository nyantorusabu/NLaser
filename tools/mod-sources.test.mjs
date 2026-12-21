import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readModSource,inspectModSource,buildScratchModCandidate,validateModSourceSet,compileModSource} from '../web/mod-sources.mjs';
import {openChartEdit} from '../web/editor-model.mjs';
import {spriteFile,imageKey,imageData} from './mod-source-fixture.mjs';
import {parseRows,readRustLaserMap,readNativeModMember} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {exportScratchChart} from '../web/beatmap-export.mjs';

const hikkakuSource = `import { Project } from 'hikkaku';
import { whenFlagClicked, forever, say } from 'hikkaku/blocks';
const project = new Project();
const sprite = project.createSprite('MOD-hikkaku-demo');
sprite.run(() => { whenFlagClicked(() => { forever(() => { say('hi'); }); }); });
export default project;
`;

const apiSource = `import { onFrame, draw, host } from 'rustlaser';
let ticks = 0;
onFrame(() => { ticks += 1; if (host.beat() > 4) draw.line(0, 0, 10, 10, 1, '#ffffff'); });
`;

test('valid TypeScript bytes survive inspection and are compiled statically without executing them', async () => {
  for (const [language, body] of [['hikkaku-ts', hikkakuSource], ['rustlaser-ts', apiSource]]) {
    const bytes = Buffer.from('\uFEFF' + body.replace(/\n/g, '\r\n'));
    const source = await readModSource(language, new File([bytes], 'fixture.ts'), 'test');
    assert.deepEqual(Buffer.from(source.bytes), bytes);
    const inspected = await inspectModSource(source);
    assert.equal(inspected.runtime, 'limited-sandbox');
    assert.equal(inspected.scratchExport, language === 'hikkaku-ts' ? 'compiled-blocks' : 'unsupported-language');
    assert.ok(inspected.imports.length > 0);
    const compiled = await compileModSource(source);
    assert.equal(compiled.kind, language === 'hikkaku-ts' ? 'blocks' : 'api');
    if (language === 'hikkaku-ts') {
      assert.equal(compiled.sprite.name, 'MOD-hikkaku-demo');
      assert.ok(compiled.program.opcodes.has('looks_say') && compiled.program.opcodes.has('control_forever'));
      const candidate = await buildScratchModCandidate(source);
      assert.equal(candidate.status, 'compiled');
      assert.deepEqual(candidate.extensions, []);
      assert.ok(candidate.opcodes.includes('looks_say') && candidate.opcodes.includes('control_forever'));
    } else {
      assert.deepEqual(await buildScratchModCandidate(source), {status: 'unsupported-language'});
    }
  }
});

test('dangerous or unsupported TypeScript is rejected explicitly and never runs', async () => {
  const hostile = Buffer.from('globalThis.__rustLaserModExecuted = true;\r\n');
  await assert.rejects(readModSource('rustlaser-ts', new File([hostile], 'hostile.ts'), 'bad'),
    error => /globalThis/.test(error.message));
  assert.equal(globalThis.__rustLaserModExecuted, undefined);

  // Lenient stored-archive reads preserve bytes but still report rejection.
  const lenient = await readModSource('rustlaser-ts', new File([hostile], 'hostile.ts'), 'bad', {rejectUnsupported: false});
  assert.deepEqual(Buffer.from(lenient.bytes), hostile);
  assert.equal(lenient.inspection.runtime, 'rejected');
  assert.match(lenient.inspection.error, /globalThis/);

  const unsupportedHikkaku = Buffer.from("import { IMAGES } from 'hikkaku/assets';\nexport default IMAGES;\n");
  const read = await readModSource('hikkaku-ts', new File([unsupportedHikkaku], 'assets.ts'), 'assets', {rejectUnsupported: false});
  assert.equal(read.inspection.runtime, 'rejected');
  assert.match(read.inspection.error, /素材参照/);

  const syntax = await readModSource('hikkaku-ts', new File(['const a = ;'], 'broken.ts'), 'broken', {rejectUnsupported: false});
  assert.equal(syntax.inspection.runtime, 'rejected');
  assert.equal((await buildScratchModCandidate(syntax)).status, 'rejected');

  await assert.rejects(readModSource('hikkaku-ts', new File([Uint8Array.of(0xff, 0x81)], 'invalid.ts'), 'invalid'), /UTF-8/);
  await assert.rejects(readModSource('sprite3', new File(['{}'], 'fixture.ts'), 'test'), /形式/);
  await assert.rejects(readModSource('unknown', new File(['x'], 'fixture.ts'), 'test'), /形式/);
});

test('Scratch candidate needs exact recognized opcodes and all local sprite members', async () => {
  const read = opts => readModSource('sprite3', new File([spriteFile(opts)],'fixture.sprite3'),'sprite');
  const source = await read();
  assert.deepEqual(Buffer.from(source.bytes), spriteFile());
  const checked = await inspectModSource(source);
  assert.equal(checked.runtime, 'limited-sandbox');
  assert.equal(checked.runtimeError, null);
  assert.equal(checked.scratchExport, 'check-assets');
  assert.deepEqual(checked.opcodes, ['event_whenflagclicked', 'looks_show']);
  const candidate = await buildScratchModCandidate(source);
  assert.equal(candidate.status, 'candidate');
  assert.equal(candidate.target.name, 'MOD-fixture');
  assert.deepEqual(candidate.extensions, []);
  assert.equal(candidate.assets[0].name, imageKey);
  assert.deepEqual(Buffer.from(candidate.assets[0].bytes), imageData);
  const pen = await buildScratchModCandidate(await read({opcode: 'pen_penDown'}));assert.deepEqual(pen.extensions, ['pen']);
  const custom = await buildScratchModCandidate(await read({opcode: 'looks_unrecognized'}));
  assert.deepEqual(custom, {status: 'unsupported-blocks', blocks: ['looks_unrecognized']});
  const inspectedCustom = await inspectModSource(await read({opcode: 'looks_unrecognized'}));
  assert.equal(inspectedCustom.runtime, 'unsupported-blocks');
  assert.match(inspectedCustom.runtimeError, /未対応のブロックです: looks_unrecognized/);
  assert.deepEqual(await buildScratchModCandidate(await read({asset: false})), {status: 'missing-asset', name: imageKey});
});

test('native .rlmap round-trip keeps valid TypeScript sources inspectable and Scratch export rejects Mods', async () => {
  const [chart] = parseRows(['#Mod track/120/0', '*EASY/1', '1/1/0/1/null']);
  const sourceIds = [
    {id: 'hkk', name: 'hikkaku.ts', language: 'hikkaku-ts', bytes: new TextEncoder().encode(hikkakuSource).buffer},
    {id: 'api', name: 'api.ts', language: 'rustlaser-ts', bytes: new TextEncoder().encode(apiSource).buffer},
  ];
  const zip = await writeNativeMap({title: 'Mod export', charts: [chart], modSources: sourceIds});
  const file = new File([zip], 'mod.rlmap');
  const parsed = await readRustLaserMap(file);
  assert.deepEqual(parsed.nativeMods.map(row => [row.id, row.language]), [['hkk', 'hikkaku-ts'], ['api', 'rustlaser-ts']]);
  for (const entry of parsed.nativeMods) {
    const member = await readNativeModMember(file, entry.entry);
    const source = await readModSource(entry.language, new File([await member.arrayBuffer()], entry.name), entry.id);
    assert.equal((await inspectModSource(source)).runtime, 'limited-sandbox');
  }
  await assert.rejects(exportScratchChart({chart, modSources: sourceIds}), /Scratch版に書き出せません/);
});

test('Mod is embedded in one chart only and a draft can remove it without touching the source', async () => {
  const source = await readModSource('hikkaku-ts', new File([hikkakuSource], 'fixture.ts'), 'source');
  const chart = {title: 'Same song', difficulty: 'EASY', notes: [{id: 1, beat: 1, lane: 1, width: 1, height: 0, links: []}], edges: []};
  const sibling = {...chart, difficulty: 'HARD'};
  const draft = openChartEdit(chart);
  draft.addMod(source);
  assert.throws(() => validateModSourceSet([source, source]), /不正/);
  assert.throws(() => draft.addMod(source), /不正/);
  assert.deepEqual(draft.mods, [{id: 'source', name: 'fixture.ts', language: 'hikkaku-ts'}]);
  const saved = draft.value();
  assert.deepEqual(saved.modSources, [source]);assert.notEqual(saved.modSources[0].bytes, source.bytes);
  assert.equal(chart.modSources, undefined);assert.equal(sibling.modSources, undefined);
  assert.equal(openChartEdit(sibling).mods.length, 0);
  assert.equal(openChartEdit(saved).removeMod('not-present'), false);
  const disposable = openChartEdit(saved);assert.equal(disposable.removeMod('source'), true);
  assert.equal(disposable.dirty, true);assert.equal(disposable.value().modSources, undefined);
  assert.equal(saved.modSources.length, 1);
});
