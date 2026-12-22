import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {originalOracle} from './mod-scratch-trace.mjs';
import {decodeModDrawCommands} from '../web/mod-renderer.mjs';
import {createTutorialModSession, drawModMonitors, TUTORIAL_MOD_PERMISSIONS, TUTORIAL_MOD_MAX_SUBTICKS} from '../web/mod-play.mjs';

const CHART = {modReferences: ['how2play']};
const KEY_CODES = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
const CAMERA_AXES = [0, 250, 80, 0, -90, 0];
const fakeWasm = (beat = ms => ms / 100, axes = [...CAMERA_AXES]) => ({
  chart_beat: beat,
  camera_event_axis: i => axes[i],
});

async function startSession(wasm = fakeWasm()) {
  const session = await createTutorialModSession({chart: CHART, wasm, keyCodes: KEY_CODES, enabled: true});
  assert.ok(session);
  assert.equal(session.start(), true);
  return session;
}

test('session stays off unless enabled and the chart references how2play', async () => {
  assert.equal(await createTutorialModSession({chart: CHART, wasm: fakeWasm(), keyCodes: KEY_CODES}), null);
  assert.equal(await createTutorialModSession({chart: {modReferences: []}, wasm: fakeWasm(), keyCodes: KEY_CODES, enabled: true}), null);
  assert.equal(await createTutorialModSession({chart: {modReferences: ['how2mod']}, wasm: fakeWasm(), keyCodes: KEY_CODES, enabled: true}), null);
  assert.equal(await createTutorialModSession({chart: CHART, wasm: {}, keyCodes: KEY_CODES, enabled: true}), null);
  const session = await createTutorialModSession({chart: CHART, wasm: fakeWasm(), keyCodes: KEY_CODES, enabled: true});
  assert.deepEqual(session.sandbox.permissions, [...TUTORIAL_MOD_PERMISSIONS]);
});

test('two ticks run setup then draw, matching the oracle rows and lens', {skip: !process.env.RELASER_REFERENCE}, async () => {
  const bytes = readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const oracle = originalOracle(JSON.parse(bytes));
  const session = await startSession();
  const first = session.tick({chartMs: 0});
  assert.equal(first.framesCompleted, 1);
  assert.deepEqual(first.drawRows, []);
  for (const haku of [50, 183.09]) {
    const {rows, camera} = oracle.traceTutorial(haku, ['d', 'f', 'j', 'k']);
    const result = session.tick({chartMs: haku * 100});
    assert.deepEqual(result.drawRows, decodeModDrawCommands(rows), `haku=${haku} rows`);
    // The oracle keeps Scratch text; the session lens is the same values
    // coerced to numbers for cameraProjection. The host axes the loader
    // pushes are numbers (wasm returns numbers); the Mod-written lens items
    // stay Scratch text. Compare values, not representations.
    assert.deepEqual(session.lens, camera.slice(6, 9).map(Number), `haku=${haku} lens`);
    assert.deepEqual(session.sandbox.snapshot().lists['3D.camera'].map(String), camera.map(String), `haku=${haku} camera list`);
  }
  // At haku 400 no frame range is active, so draw() writes no lens: in
  // continuous play the lens persists from the last frame that wrote it
  // (the oracle resets the camera per call, so its 0/0/1 there is the reset
  // value, not a Mod write). The rows still match the oracle.
  const {rows} = oracle.traceTutorial(400, ['d', 'f', 'j', 'k']);
  const last = session.tick({chartMs: 400 * 100});
  assert.deepEqual(last.drawRows, decodeModDrawCommands(rows), 'haku=400 rows');
  assert.deepEqual(session.lens, [-50, 37.5, 0.7917], 'haku=400 lens persists');
  assert.deepEqual(session.sandbox.snapshot().lists['3D.camera'].map(String),
    ['0', '250', '80', '0', '-90', '0', '-50', '37.5', '0.7917'], 'haku=400 camera list');
  assert.equal(session.state().framesCompleted, 4);
  // The tutorial shows no monitors; HOW2's appear only when it is wired.
  assert.deepEqual(session.monitors, {variables: [], lists: []});
});

test('host camera axes refresh each tick while the Mod lens survives the push', async () => {
  const axes = [...CAMERA_AXES];
  const session = await startSession(fakeWasm(undefined, axes));
  session.tick({chartMs: 0});
  const drawn = session.tick({chartMs: 5000});
  assert.ok(drawn.drawRows.length > 0);
  const lensAfterDraw = session.lens.slice();
  assert.notDeepEqual(lensAfterDraw, [0, 0, 1]);
  axes[1] = 100; axes[4] = -45;
  session.tick({chartMs: 6000});
  const camera = session.sandbox.snapshot().lists['3D.camera'];
  assert.deepEqual(camera.slice(0, 6), axes);
  // At haku 60 no frame range is active, so the Mod itself resets the lens
  // to 0/0/1 (as Scratch text); the session lens is the numeric form.
  assert.deepEqual(camera.slice(6, 9).map(Number), session.lens);
});

test('draw paints the tick rows through the glyph stage; no rows means no paint', async () => {
  const session = await startSession();
  const calls = [];
  const ctx = new Proxy({}, {get: (_, name) => (...args) => calls.push([name, ...args]),
    set: (_, name, value) => (calls.push([name, value]), true)});
  session.draw(ctx, 960, 720);
  assert.deepEqual(calls, []);
  session.tick({chartMs: 0});
  session.tick({chartMs: 5000});
  session.draw(ctx, 960, 720);
  const fills = calls.filter(x => x[0] === 'fillText').map(x => x[1]);
  assert.ok(fills.includes('d') && fills.includes('k'));
  // drawStageText issues one fillText per letter; the tutorial text is
  // readable only in the joined call order.
  assert.ok(fills.join('').includes('いくわよ'));
});

test('a host error disables the Mod for the chart and never throws out', async () => {
  let fail = false;
  const session = await startSession(fakeWasm(ms => { if (fail) throw Error('wasm down'); return ms / 100; }));
  session.tick({chartMs: 0});
  fail = true;
  assert.equal(session.tick({chartMs: 5000}), null);
  assert.equal(session.state().disabled, true);
  assert.equal(session.state().error?.message, 'wasm down');
  assert.equal(session.tick({chartMs: 6000}), null);
  session.draw(new Proxy({}, {get: () => () => { throw Error('must not paint'); }}), 960, 720);
  assert.equal(session.start(), false);
  assert.equal(session.stop(), false);
});

test('monitors draw at their original positions with live values', () => {
  const calls = [];
  const ctx = new Proxy({}, {get: (_, name) => (...args) => calls.push([name, ...args]),
    set: (_, name, value) => (calls.push([name, value]), true)});
  drawModMonitors(ctx, {
    variables: [{name: 'CHART.haku', value: 50}, {name: 'PLAYER.score.combo', value: 12}, {name: 'UNKNOWN', value: 1}],
    lists: [{name: 'PLAYER.keys.now', items: ['d', 'f', 'j', 'k']},
      {name: 'PLAYER.keys.config', items: ['d', 'f', 'j', 'k', 'x', 'x', 'x', 'x', 'x', 'x']}],
  }, 960, 720);
  const translates = calls.filter(x => x[0] === 'translate').map(x => [x[1], x[2]]);
  assert.deepEqual(translates, [
    [516, 360], [466, 474],
    [708, 64], [708, 92], [708, 120], [708, 148], [708, 176],
    [754, 126], [754, 154], [754, 182], [754, 210], [754, 238], [754, 266], [754, 294], [754, 322], [754, 350]]);
  const text = calls.filter(x => x[0] === 'fillText').map(x => x[1]).join('');
  // Spaces advance without a fillText call in the fallback path.
  assert.ok(text.includes('CHART.haku') && text.includes('50'));
  assert.ok(text.includes('PLAYER.score.combo') && text.includes('12'));
  assert.ok(text.includes('PLAYER.keys.now'));
  assert.ok(!text.includes('UNKNOWN'));
  // List items cap at 8: the 10-item config list draws name + 8 items.
  assert.equal(translates.filter(([x]) => x === 754).length, 9);
});

test('play loop enables the tutorial Mod and keeps HOW2 off', async () => {
  // The user flipped the tutorial on 2026-12-23 after the frame-equality
  // gate passed; HOW2 stays off until its own gate passes. The flags live
  // in app.mjs (not importable in Node), so this pins their source text,
  // and the session tests above prove what each flag selects.
  const app = readFileSync(new URL('../web/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /const MOD_PLAY_ENABLED=true;/);
  assert.match(app, /const MOD_HOW2_ENABLED=false;/);
  assert.match(app, /await startTutorialMod\(\);\n\s*await startHow2Mod\(\);/);
  assert.match(app, /stopTutorialMod\(\);stopHow2Mod\(\);/);
  assert.match(app, /how2Session\?\.draw\(ctx,w,h,screenProjection\);/);
});

test('stop broadcasts stopPlayer and ends the session', async () => {
  const session = await startSession();
  session.tick({chartMs: 0});
  assert.equal(session.stop(), true);
  assert.equal(session.state().started, false);
  assert.equal(session.tick({chartMs: 5000}), null);
  assert.equal(TUTORIAL_MOD_MAX_SUBTICKS, 32);
});
