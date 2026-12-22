import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createHow2ModSession, createTutorialModSession, HOW2_MOD_PERMISSIONS, HOW2_MOD_MAX_SUBTICKS} from '../web/mod-play.mjs';
import {MOD_HOW2_TARGET, MOD_HOW2_SOURCE} from '../web/mod-how2-target.mjs';
import {MOD_STG_COMPATIBILITY} from '../web/mod-variable-api.mjs';
import {createModSandbox} from '../web/mod-runtime.mjs';
import {captureHow2State} from '../web/mod-host-state.mjs';

const CHART = {modReferences: ['how2mod']};
const KEY_CODES = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
const PALETTE = {background: '#fef9ec', lane: '#dfdfdf', lanePressed: '#b2aea5', notes: '#6666ff'};
const fakeWasm = (counts = {just: 10, far: 2, miss: 1, combo: 5, chartCombo: 12, points: 123456}) => ({
  chart_beat: ms => ms / 100,
  camera_event_axis: i => [0, 250, 80, 0, -90, 0][i],
  stat: k => [counts.just, counts.far, counts.miss, counts.combo][k],
  chart_combo: () => counts.chartCombo,
  score_points: () => counts.points,
});

async function startSession(wasm = fakeWasm()) {
  const session = await createHow2ModSession({chart: CHART, wasm, keyCodes: KEY_CODES, enabled: true});
  assert.ok(session);
  assert.equal(session.start(), true);
  return session;
}

function tick(session, chartMs, heldLanes = [], remainingNoteIds = [1, 2, 3]) {
  return session.tick({chartMs, heldLanes, palette: PALETTE, remainingNoteIds});
}

test('HOW2 session stays off unless enabled, the chart references how2mod, and the score readers exist', async () => {
  assert.equal(await createHow2ModSession({chart: CHART, wasm: fakeWasm(), keyCodes: KEY_CODES}), null);
  assert.equal(await createHow2ModSession({chart: {modReferences: []}, wasm: fakeWasm(), keyCodes: KEY_CODES, enabled: true}), null);
  assert.equal(await createHow2ModSession({chart: {modReferences: ['how2play']}, wasm: fakeWasm(), keyCodes: KEY_CODES, enabled: true}), null);
  assert.equal(await createHow2ModSession({chart: CHART, wasm: {chart_beat: () => 0, camera_event_axis: () => 0}, keyCodes: KEY_CODES, enabled: true}), null);
  const session = await createHow2ModSession({chart: CHART, wasm: fakeWasm(), keyCodes: KEY_CODES, enabled: true});
  assert.deepEqual(session.sandbox.permissions, [...HOW2_MOD_PERMISSIONS]);
  // The tutorial session is untouched by the HOW2 wiring.
  assert.equal(await createTutorialModSession({chart: CHART, wasm: fakeWasm(), keyCodes: KEY_CODES, enabled: true}), null);
});

test('HOW2 ticks complete frames and its monitors show the fed host state', async () => {
  const session = await startSession();
  const first = tick(session, 0);
  assert.ok(first);
  assert.equal(first.framesCompleted, 1);
  // HOW2's draw shows each monitor group only inside its own haku window
  // (like the tutorial's frame ranges), so sweep forward through the demo:
  // colours around haku 130, beat around 150, score and keys around 170.
  const colours = tick(session, 13000, [0, 2]);
  assert.ok(colours);
  assert.deepEqual(session.monitors, {variables: [
    {name: 'PLAYER.color.backGround', value: '#fef9ec'},
    {name: 'PLAYER.color.lane', value: '#dfdfdf'},
    {name: 'PLAYER.color.lanePressed', value: '#b2aea5'},
    {name: 'PLAYER.color.notes', value: '#6666ff'},
  ], lists: []});
  const beat = tick(session, 15000, [0, 2]);
  assert.ok(beat);
  assert.deepEqual(session.monitors.variables, [
    {name: 'CHART.haku', value: 150},
    {name: 'CHART.hakuΔ', value: 20},
  ]);
  // Second tick at haku 50: the beat delta is 50, keys now/before follow
  // the held lanes, and the score channels carry the host counts.
  const scored = tick(session, 17000, [1]);
  assert.ok(scored);
  const snap = session.sandbox.snapshot();
  assert.equal(snap.variables['CHART.hakuΔ'], 20);
  assert.deepEqual(snap.lists['PLAYER.keys.now'], ['false', 'true', 'false', 'false']);
  assert.deepEqual(snap.lists['PLAYER.keys.before'], ['true', 'false', 'true', 'false']);
  assert.equal(snap.variables['PLAYER.score'], '123456');
  assert.equal(snap.variables['PLAYER.score.combo'], 5);
  assert.equal(snap.variables['PLAYER.score.just'], 10);
  assert.equal(snap.variables['PLAYER.color.lane'], '#dfdfdf');
  assert.equal(snap.lists['notes.ID'].length, 3);
  // Every monitor the Mod shows carries a value the host fed this tick:
  // compare against an independent capture at the same frame. The score
  // window is non-empty here, so this loop is not vacuous.
  assert.ok(session.monitors.variables.length > 0 && session.monitors.lists.length > 0);
  const fed = captureHow2State(fakeWasm(), {chartMs: 17000, keyCodes: KEY_CODES, palette: PALETTE,
    heldLanes: [1], prevHeldLanes: [0, 2], prevBeat: 150, remainingNoteIds: [1, 2, 3]});
  for (const {name, value} of session.monitors.variables ?? []) {
    assert.deepEqual(String(value), String(fed[name]), `monitor ${name}`);
  }
  for (const {name, items} of session.monitors.lists ?? []) {
    assert.deepEqual(items.map(String), [...fed[name]].map(String), `monitor ${name}`);
  }
  // HOW2 draws through the same renderer as the tutorial; a tick with no
  // rows yet is fine, but the session must not be disabled.
  assert.equal(session.state().disabled, false);
  assert.equal(session.stop(), true);
});

test('a host error disables the HOW2 Mod for the chart and never throws out', async () => {
  let fail = false;
  const wasm = fakeWasm();
  const throwing = {...wasm, stat: k => { if (fail) throw Error('wasm down'); return wasm.stat(k); }};
  const session = await startSession(throwing);
  tick(session, 0);
  fail = true;
  assert.equal(tick(session, 5000), null);
  assert.equal(session.state().disabled, true);
  assert.equal(session.state().error?.message, 'wasm down');
  assert.equal(tick(session, 6000), null);
  assert.equal(session.start(), false);
  assert.equal(session.stop(), false);
});

test('bundled HOW2 target is the pinned original sprite, verbatim', {skip: !process.env.RELASER_REFERENCE}, () => {
  const data = readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(data).digest('hex'), MOD_HOW2_SOURCE.sha256);
  const project = JSON.parse(data);
  assert.deepEqual(MOD_HOW2_TARGET, project.targets.find(t => t.name === 'MOD-HOW2'));
  assert.equal(Object.keys(MOD_HOW2_TARGET.blocks).length, MOD_HOW2_SOURCE.blocks);
  assert.equal(MOD_HOW2_TARGET.name, 'MOD-HOW2');
  assert.equal(project.targets.findIndex(t => t.name === 'MOD-HOW2'), 7);
});

test('STG still cannot compile: sensing_of has no variable-API equivalent', {skip: !process.env.RELASER_REFERENCE}, () => {
  const project = JSON.parse(readFileSync(process.env.RELASER_REFERENCE));
  const stg = project.targets.find(t => t.name === 'MOD-STG');
  assert.throws(() => createModSandbox('sprite3', {target: stg}, {permissions: ['draw']}),
    err => err.name === 'ModUnsupportedError' && /sensing_of/.test(err.message));
  // The compatibility record names the same blocker, and its feedable list
  // is exactly the STG read feed — no score write, no shared-list write.
  assert.ok(MOD_STG_COMPATIBILITY.blocked.some(b => b.name === 'sensing_of'));
  assert.ok(MOD_STG_COMPATIBILITY.blocked.some(b => b.name === 'PLAYER.score.combo'));
  assert.ok(MOD_STG_COMPATIBILITY.blocked.some(b => b.name === 'PLAYER.log.notesHit'));
  assert.ok(MOD_STG_COMPATIBILITY.blocked.some(b => b.name === 'stack'));
  assert.ok(!MOD_STG_COMPATIBILITY.feedable.some(name => name.startsWith('PLAYER.score')));
  assert.ok(!MOD_STG_COMPATIBILITY.feedable.includes('stack'));
  assert.equal(HOW2_MOD_MAX_SUBTICKS, 32);
});
