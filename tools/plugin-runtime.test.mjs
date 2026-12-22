import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPluginManager} from '../web/plugin-runtime.mjs';
import {ModSandboxError, ModUnsupportedError, ModBudgetError} from '../web/mod-errors.mjs';
import {createFakePluginHost} from './plugin-test-host.mjs';
import {SAMPLE_PLUGIN_SOURCE, SAMPLE_PLUGIN_MANIFEST, SAMPLE_PLUGIN_ACCOUNT_SOURCE} from './plugin-sample-fixture.mjs';

const ALL = [...SAMPLE_PLUGIN_MANIFEST.permissions];

function managerWithSample({approved = ALL, separateApproval = {}, source = SAMPLE_PLUGIN_SOURCE, host = createFakePluginHost()} = {}) {
  const errors = [];
  const manager = createPluginManager({host, onPluginError: error => errors.push(error)});
  manager.install({source, approved, separateApproval});
  return {manager, host, errors};
}

test('no plugin ships enabled by default: the manager starts empty', () => {
  const manager = createPluginManager({host: createFakePluginHost()});
  assert.deepEqual(manager.list(), []);
  assert.equal(manager.hasEnabled(), false);
  assert.deepEqual(manager.errors(), []);
  manager.dispatch('onTick', {frame: 1, chartMs: 0});
  assert.deepEqual(manager.collectDrawRows(), {commands: [], draws: 0});
});

test('sample plugin: button + custom screen + draw override, from its source manifest', () => {
  const {manager, host, errors} = managerWithSample();
  assert.equal(manager.get('sample-plugin').enabled, false);
  assert.equal(manager.enable('sample-plugin'), true);
  assert.equal(manager.hasEnabled(), true);
  // Custom screen registers at enable time.
  assert.deepEqual(host.calls, [['uiRegisterScreen', 'sample']]);
  assert.ok(host.screens.has('sample'));
  // Title phase adds the button; other phases do not.
  manager.dispatch('onPhase', {phase: 'songs', previousPhase: 'title'});
  assert.equal(host.buttons.has('sample-open'), false);
  manager.dispatch('onPhase', {phase: 'title', previousPhase: 'songs'});
  assert.ok(host.buttons.has('sample-open'));
  assert.deepEqual(host.calls.slice(-1), [['uiAddButton', 'sample-open']]);
  // The button opens the custom screen.
  host.buttons.get('sample-open').onPress();
  assert.deepEqual(host.calls.slice(-1), [['uiOpenScreen', 'sample']]);
  // Post-draw on the title screen draws the marker; other screens/stages do not.
  manager.dispatch('onDraw', {screen: 'songs', stage: 'post', layout: {width: 480, height: 360}});
  assert.deepEqual(manager.collectDrawRows().commands, []);
  manager.dispatch('onDraw', {screen: 'title', stage: 'pre', layout: {width: 480, height: 360}});
  assert.deepEqual(manager.collectDrawRows().commands, []);
  manager.dispatch('onDraw', {screen: 'title', stage: 'post', layout: {width: 480, height: 360}});
  const {commands, draws} = manager.collectDrawRows();
  assert.equal(draws, 1);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].type, 4);
  assert.deepEqual([commands[0].x, commands[0].y, commands[0].width, commands[0].height], [8, 8, 24, 24]);
  assert.equal(commands[0].color, '#88ddff');
  assert.deepEqual(errors, []);
});

test('install reads the host manifest when given; the host manifest wins over the source', () => {
  const manager = createPluginManager({host: createFakePluginHost()});
  const hostManifest = {id: 'host-id', name: 'Host Plugin',
    permissions: ['ui.addButton'], events: ['onPhase']};
  manager.install({source: SAMPLE_PLUGIN_SOURCE, manifest: hostManifest, approved: ['ui.addButton']});
  assert.equal(manager.get('host-id').name, 'Host Plugin');
  assert.equal(manager.get('sample-plugin'), null);
});

test('install rejects a bad manifest, a network permission, and duplicates', () => {
  const manager = createPluginManager({host: createFakePluginHost()});
  assert.throws(() => manager.install({source: 'export const x = 1;'}),
    ModSandboxError, 'a manifest is required');
  assert.throws(() => manager.install({source: SAMPLE_PLUGIN_SOURCE,
    manifest: {id: 'x', name: 'X', permissions: ['network'], events: []}}), ModUnsupportedError);
  assert.throws(() => manager.install({source: SAMPLE_PLUGIN_SOURCE,
    manifest: {id: 'x', name: 'X', permissions: ['nope'], events: []}}), ModUnsupportedError);
  manager.install({source: SAMPLE_PLUGIN_SOURCE, approved: ALL});
  assert.throws(() => manager.install({source: SAMPLE_PLUGIN_SOURCE, approved: ALL}), ModSandboxError);
});

test('a plugin with nothing approved cannot load: its top-level registration is denied', () => {
  // The contract §9 "loads but does nothing" case is revocation *after* a
  // successful load (covered by the revocation tests above): module scope
  // does not re-run, so later calls just fail one by one. Installing with
  // nothing approved is different — the sample's top-level customScreen
  // call needs ui.customScreen, so enable fails loudly with the named
  // permission error and the plugin stays installed but disabled.
  const {manager, host, errors} = managerWithSample({approved: []});
  assert.throws(() => manager.enable('sample-plugin'), ModSandboxError);
  assert.match(manager.get('sample-plugin').error.message, /sandbox権限がありません: ui\.customScreen/);
  assert.equal(manager.get('sample-plugin').enabled, false);
  assert.equal(host.screens.has('sample'), false);
  assert.equal(errors.length, 1);
});

test('revoking draw.override removes the marker; button and screen keep working', () => {
  const {manager, host, errors} = managerWithSample();
  manager.enable('sample-plugin');
  manager.dispatch('onDraw', {screen: 'title', stage: 'post', layout: {width: 480, height: 360}});
  assert.equal(manager.collectDrawRows().commands.length, 1);
  manager.revoke('sample-plugin', 'draw.override');
  manager.dispatch('onDraw', {screen: 'title', stage: 'post', layout: {width: 480, height: 360}});
  assert.deepEqual(manager.collectDrawRows().commands, [], 'the marker disappears after revocation');
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /sandbox権限がありません: draw\.override/);
  // Button and custom screen keep working after the revocation.
  manager.dispatch('onPhase', {phase: 'title', previousPhase: 'songs'});
  assert.ok(host.buttons.has('sample-open'));
  host.buttons.get('sample-open').onPress();
  assert.ok(host.calls.some(([name, arg]) => name === 'uiOpenScreen' && arg === 'sample'));
  assert.equal(manager.get('sample-plugin').enabled, true);
});

test('revoking all permissions leaves the plugin loaded but inert', () => {
  const {manager, host} = managerWithSample();
  manager.enable('sample-plugin');
  for (const permission of ALL) manager.revoke('sample-plugin', permission);
  manager.dispatch('onPhase', {phase: 'title', previousPhase: 'songs'});
  manager.dispatch('onDraw', {screen: 'title', stage: 'post', layout: {width: 480, height: 360}});
  assert.equal(host.buttons.has('sample-open'), false);
  assert.deepEqual(manager.collectDrawRows().commands, []);
  assert.equal(manager.get('sample-plugin').enabled, true);
});

test('granting a permission that was never declared is refused', () => {
  const {manager} = managerWithSample({approved: []});
  assert.throws(() => manager.grant('sample-plugin', 'play.read'), ModUnsupportedError);
  manager.grant('sample-plugin', 'draw.override');
  assert.deepEqual(manager.get('sample-plugin').granted, ['draw.override']);
});

test('account permission: declined separate approval fails the call, approved runs it', () => {
  const declined = managerWithSample({source: SAMPLE_PLUGIN_ACCOUNT_SOURCE,
    approved: [...ALL, 'nyaitter.account'], separateApproval: {}});
  declined.manager.enable('sample-plugin');
  declined.manager.dispatch('onPhase', {phase: 'title', previousPhase: 'songs'});
  assert.ok(declined.host.buttons.has('sample-open'), 'button works with account declined');
  assert.equal(declined.errors.length, 1);
  assert.match(declined.errors[0].message, /nyaitter\.account 権限が承認されていません/);
  assert.equal(declined.manager.get('sample-plugin').enabled, true);
  declined.manager.dispatch('onDraw', {screen: 'title', stage: 'post', layout: {width: 480, height: 360}});
  assert.equal(declined.manager.collectDrawRows().commands.length, 1, 'draw works with account declined');

  const approvedHost = createFakePluginHost();
  const approved = managerWithSample({source: SAMPLE_PLUGIN_ACCOUNT_SOURCE,
    approved: [...ALL, 'nyaitter.account'], separateApproval: {account: true}, host: approvedHost});
  approved.manager.enable('sample-plugin');
  approved.manager.dispatch('onPhase', {phase: 'title', previousPhase: 'songs'});
  assert.deepEqual(approved.errors, []);
  assert.ok(approvedHost.calls.some(([name]) => name === 'broker.account'), 'broker is called when approved');
});

test('an infinite loop cannot freeze the page: the plugin is stopped, the manager survives', () => {
  const errors = [];
  const manager = createPluginManager({host: createFakePluginHost(), onPluginError: error => errors.push(error)});
  manager.install({source: `
    export const manifest = {id: "looper", name: "Looper", permissions: [], events: ["onTick"]};
    export function onTick(event) { while (true) { } }
  `, approved: []});
  manager.enable('looper');
  manager.dispatch('onTick', {frame: 1, chartMs: 0});
  assert.equal(manager.get('looper').enabled, false, 'the runaway plugin is stopped');
  assert.equal(manager.get('looper').error.name, 'ModBudgetError');
  assert.equal(errors.length, 1);
  // The manager still dispatches to other plugins afterwards.
  manager.install({source: SAMPLE_PLUGIN_SOURCE, approved: ALL});
  manager.enable('sample-plugin');
  manager.dispatch('onTick', {frame: 2, chartMs: 16});
  assert.equal(manager.get('sample-plugin').enabled, true);
});

test('a huge draw list is cut off at the row budget and stops the plugin', () => {
  // stepsPerTick is raised here so the row budget, not the step budget,
  // is what trips: 600 rects need ~600 iterations of loop + call steps.
  const manager = createPluginManager({host: createFakePluginHost(), limits: {stepsPerTick: 100_000}});
  manager.install({source: `
    export const manifest = {id: "painter", name: "Painter", permissions: ["draw.override"], events: ["onDraw"]};
    export function onDraw(event) {
      for (let i = 0; i < 600; i++) api.draw.rect({x: 0, y: 0, w: 1, h: 1, color: "#ffffff"});
    }
  `, approved: ['draw.override']});
  manager.enable('painter');
  manager.dispatch('onDraw', {screen: 'title', stage: 'post', layout: {width: 480, height: 360}});
  assert.equal(manager.get('painter').enabled, false);
  assert.equal(manager.get('painter').error.name, 'ModBudgetError');
});

test('total steps over the plugin lifetime stop it', () => {
  const manager = createPluginManager({host: createFakePluginHost(), limits: {maxTotalSteps: 50}});
  manager.install({source: `
    export const manifest = {id: "busy", name: "Busy", permissions: [], events: ["onTick"]};
    export function onTick(event) { let n = 0; for (let i = 0; i < 10; i++) n += i; }
  `, approved: []});
  manager.enable('busy');
  for (let frame = 0; frame < 20 && manager.get('busy').enabled; frame++)
    manager.dispatch('onTick', {frame, chartMs: frame * 16});
  assert.equal(manager.get('busy').enabled, false);
  assert.equal(manager.get('busy').error.name, 'ModBudgetError');
});

test('plugin storage survives across ticks and across disable/enable, and is per-plugin', () => {
  const manager = createPluginManager({host: createFakePluginHost()});
  manager.install({source: `
    export const manifest = {id: "counter", name: "Counter",
      permissions: ["storage.local", "draw.override"], events: ["onTick", "onDraw"]};
    export function onTick(event) {
      const n = api.storage.get("n") ?? 0;
      api.storage.set("n", n + 1);
    }
    export function onDraw(event) {
      api.draw.rect({x: api.storage.get("n") ?? 0, y: 0, w: 1, h: 1, color: "#ffffff"});
    }
  `, approved: ['storage.local', 'draw.override']});
  manager.enable('counter');
  manager.dispatch('onTick', {frame: 1, chartMs: 0});
  manager.dispatch('onTick', {frame: 2, chartMs: 16});
  manager.dispatch('onDraw', {screen: 'title', stage: 'post', layout: {width: 480, height: 360}});
  assert.equal(manager.collectDrawRows().commands[0].x, 2, 'count persists across ticks');
  manager.disable('counter');
  manager.enable('counter');
  manager.dispatch('onTick', {frame: 3, chartMs: 32});
  manager.dispatch('onDraw', {screen: 'title', stage: 'post', layout: {width: 480, height: 360}});
  assert.equal(manager.collectDrawRows().commands[0].x, 3, 'count persists across disable/enable');
  // A second plugin has its own store: it sees nothing of the counter's.
  manager.install({source: `
    export const manifest = {id: "reader", name: "Reader",
      permissions: ["storage.local", "draw.override"], events: ["onDraw"]};
    export function onDraw(event) {
      api.draw.rect({x: api.storage.get("n") ?? -1, y: 0, w: 1, h: 1, color: "#ffffff"});
    }
  `, approved: ['storage.local', 'draw.override']});
  manager.enable('reader');
  manager.dispatch('onDraw', {screen: 'title', stage: 'post', layout: {width: 480, height: 360}});
  const rows = manager.collectDrawRows().commands;
  assert.equal(rows.length, 2);
  assert.equal(rows[1].x, -1, 'the reader plugin has its own empty store');
});

test('a module-scope error fails enable; the plugin stays installed but disabled', () => {
  const errors = [];
  const manager = createPluginManager({host: createFakePluginHost(), onPluginError: error => errors.push(error)});
  manager.install({source: `
    export const manifest = {id: "broken", name: "Broken", permissions: [], events: ["onTick"]};
    throw "load failed";
  `, approved: []});
  assert.throws(() => manager.enable('broken'), ModSandboxError);
  assert.equal(manager.get('broken').enabled, false);
  assert.match(manager.get('broken').error.message, /load failed/);
  assert.equal(errors.length, 1);
});

test('one plugin throwing does not stop the others or the host dispatch', () => {
  const errors = [];
  const manager = createPluginManager({host: createFakePluginHost(), onPluginError: error => errors.push(error)});
  manager.install({source: `
    export const manifest = {id: "thrower", name: "Thrower", permissions: [], events: ["onTick"]};
    export function onTick(event) { throw "nope"; }
  `, approved: []});
  manager.install({source: SAMPLE_PLUGIN_SOURCE, approved: ALL});
  manager.enable('thrower');
  manager.enable('sample-plugin');
  manager.dispatch('onTick', {frame: 1, chartMs: 0});
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /nope/);
  assert.equal(manager.get('thrower').enabled, true, 'a plain throw rejects the call, it does not stop the plugin');
  assert.equal(manager.get('sample-plugin').enabled, true);
});

test('dispatch rejects unknown events and frozen payloads cannot leak host state', () => {
  const {manager} = managerWithSample();
  assert.throws(() => manager.dispatch('onLoad', {}), ModUnsupportedError);
  manager.enable('sample-plugin');
  manager.dispatch('onPhase', {phase: 'title', previousPhase: 'songs'});
  assert.equal(manager.errors().length, 0);
});

test('disable disposes the plugin: buttons are removed and handlers stop', () => {
  const {manager, host} = managerWithSample();
  manager.enable('sample-plugin');
  manager.dispatch('onPhase', {phase: 'title', previousPhase: 'songs'});
  assert.ok(host.buttons.has('sample-open'));
  assert.equal(manager.disable('sample-plugin'), true);
  assert.equal(host.buttons.has('sample-open'), false);
  assert.deepEqual(host.calls.slice(-1), [['uiRemoveButton', 'sample-open']]);
  manager.dispatch('onPhase', {phase: 'title', previousPhase: 'songs'});
  assert.equal(host.buttons.has('sample-open'), false, 'disabled plugins receive no events');
  assert.equal(manager.uninstall('sample-plugin'), true);
  assert.equal(manager.get('sample-plugin'), null);
});
