import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInterpreter} from '../web/mod-interpreter.mjs';
import {parsePluginSource} from '../web/plugin-parser.mjs';
import {createPluginApi} from '../web/plugin-api.mjs';
import {ModSandboxError, ModUnsupportedError, ModBudgetError} from '../web/mod-errors.mjs';
import {createFakePluginHost} from './plugin-test-host.mjs';

// Run a snippet against a fresh interpreter + API; returns the module
// scope so tests can read exported bindings back.
function runSnippet(source, {granted = [], host = createFakePluginHost(), accountApproved = false, cloudApproved = false} = {}) {
  const interpreter = createInterpreter({});
  const apiHandle = createPluginApi({
    pluginId: 'test-plugin', granted, accountApproved, cloudApproved, host,
    invoke: (fn, args) => interpreter.invoke(fn, args, interpreter.makeContext({maxSteps: 20_000})),
  });
  const {program} = parsePluginSource(source);
  const {scope} = interpreter.run(program, {api: apiHandle.api, Math: apiHandle.Math}, {maxSteps: 40_000});
  return {apiHandle, scope, interpreter, host};
}

function scopeValue(scope, name) {
  try { return scope.get(name); } catch { return undefined; }
}

const ALL_GRANTED = ['ui.addButton', 'ui.customScreen', 'draw.override', 'draw.read', 'play.read',
  'play.control', 'input.read', 'input.inject', 'audio.read', 'settings.read', 'settings.write',
  'editor.read', 'editor.write', 'storage.local'];

test('every API call is denied by default, naming its permission', () => {
  const {scope} = runSnippet(`
    const errors = {};
    function attempt(name, fn) { try { fn(); errors[name] = "ok"; } catch (e) { errors[name] = e.message; } }
    attempt("ui.addButton", () => api.ui.addButton({screen: "title", id: "b", label: "B"}));
    attempt("ui.customScreen", () => api.ui.customScreen({id: "s"}));
    attempt("draw.rect", () => api.draw.rect({x: 0, y: 0, w: 1, h: 1, color: "#ffffff"}));
    attempt("play.score", () => api.play.score());
    attempt("play.pause", () => api.play.pause());
    attempt("input.isDown", () => api.input.isDown("a"));
    attempt("input.inject", () => api.input.inject({key: "a"}));
    attempt("audio.musicLevel", () => api.audio.musicLevel());
    attempt("settings.get", () => api.settings.get("volume"));
    attempt("settings.set", () => api.settings.set("volume", 1));
    attempt("editor.read", () => api.editor.read());
    attempt("editor.write", () => api.editor.write({}));
    attempt("storage.get", () => api.storage.get("k"));
    attempt("account.profile", () => api.account.profile());
    attempt("cloud.records", () => api.cloud.records("mine"));
    export const result = errors;
  `);
  const result = scopeValue(scope, 'result');
  for (const name of ['ui.addButton', 'ui.customScreen', 'draw.rect', 'play.score', 'play.pause',
    'input.isDown', 'input.inject', 'audio.musicLevel', 'settings.get', 'settings.set',
    'editor.read', 'editor.write', 'storage.get', 'account.profile', 'cloud.records']) {
    assert.match(result[name], /sandbox権限がありません/, `${name} must be denied by default`);
    assert.notEqual(result[name], 'ok', `${name} must not succeed ungranted`);
  }
});

test('granted calls work and return frozen snapshots, never live host state', () => {
  const {scope, host} = runSnippet(`
    export const score = api.play.score();
    export const keys = api.input.isDown("a");
    export const mouseX = api.input.mouseX();
    export const level = api.audio.musicLevel();
    export const volume = api.settings.get("volume");
    export const chart = api.editor.read();
  `, {granted: ALL_GRANTED});
  assert.equal(scopeValue(scope, 'score').score, 123);
  assert.equal(scopeValue(scope, 'score').combo, 4);
  assert.equal(scopeValue(scope, 'keys'), true);
  assert.equal(scopeValue(scope, 'mouseX'), 10);
  assert.equal(scopeValue(scope, 'level'), 0.5);
  assert.equal(scopeValue(scope, 'volume'), 8);
  assert.equal(scopeValue(scope, 'chart').notes, 3);
  assert.ok(Object.isFrozen(scopeValue(scope, 'score')), 'snapshots are frozen');
  assert.equal(Object.getPrototypeOf(scopeValue(scope, 'score')), null);
  assert.equal(host.calls.length, 0, 'reads do not call host write paths');
});

test('unknown API names are rejected at the API boundary too', () => {
  const {apiHandle} = runSnippet('export const x = 1;', {granted: ALL_GRANTED});
  assert.throws(() => apiHandle.api.get('nope'), ModUnsupportedError);
  assert.throws(() => apiHandle.api.get('ui').get('nope'), ModUnsupportedError);
  assert.throws(() => apiHandle.api.get('play').get('hackScore'), ModUnsupportedError);
});

test('ui.addButton validates its spec and registers with the host', () => {
  const {apiHandle, host} = runSnippet('export const x = 1;', {granted: ALL_GRANTED});
  const addButton = apiHandle.api.get('ui').get('addButton');
  const onPress = {__modKind: 'function'}; // a plugin function, for the direct-call form
  assert.equal(addButton.call([{screen: 'title', id: 'b1', label: 'B', onPress}]), 'b1');
  assert.deepEqual(host.calls, [['uiAddButton', 'b1']]);
  assert.throws(() => addButton.call([{screen: 'title', id: 'Bad Id', label: 'B', onPress}]), ModSandboxError);
  assert.throws(() => addButton.call([{screen: 'title', id: 'b2', label: 'x'.repeat(65), onPress}]), ModSandboxError);
  assert.throws(() => addButton.call([{screen: 'title', id: 'b3', onPress}]), ModSandboxError);
  assert.throws(() => addButton.call([{screen: 'title', id: 'b4', label: 'B'}]), ModSandboxError,
    'a button without an action is dead UI, so onPress is required');
  const removeButton = apiHandle.api.get('ui').get('removeButton');
  assert.equal(removeButton.call(['b1']), true);
  assert.equal(removeButton.call(['missing']), false);
});

test('button registration is capped', () => {
  const {apiHandle} = runSnippet('export const x = 1;', {granted: ALL_GRANTED});
  const addButton = apiHandle.api.get('ui').get('addButton');
  const onPress = {__modKind: 'function'};
  for (let i = 0; i < 64; i++) addButton.call([{screen: 'title', id: `b${i}`, label: 'B', onPress}]);
  assert.throws(() => addButton.call([{screen: 'title', id: 'b64', label: 'B', onPress}]), ModBudgetError);
});

test('draw rows are capped at the row budget and decode to rect commands', () => {
  const {apiHandle} = runSnippet('export const x = 1;', {granted: ALL_GRANTED});
  const rect = apiHandle.api.get('draw').get('rect');
  const spec = {x: 8, y: 8, w: 24, h: 24, color: '#88ddff'};
  for (let i = 0; i < 512; i++) rect.call([spec]);
  assert.throws(() => rect.call([spec]), ModBudgetError);
  assert.equal(apiHandle.drawRowCount(), 512);
  const taken = apiHandle.takeDrawRows();
  assert.equal(taken.commands.length, 512);
  assert.equal(taken.commands[0].type, 4);
  assert.equal(taken.commands[0].x, 8);
  assert.equal(taken.commands[0].color, '#88ddff');
  assert.equal(apiHandle.drawRowCount(), 0, 'takeDrawRows drains the rows');
  assert.throws(() => rect.call([{x: 0, y: 0, w: 1, h: 1, color: 'red'}]), ModSandboxError);
});

test('input.inject is refused during a ranked run, allowed otherwise', () => {
  const rankedHost = createFakePluginHost({ranked: true});
  const {apiHandle: rankedApi} = runSnippet('export const x = 1;', {granted: ALL_GRANTED, host: rankedHost});
  assert.throws(() => rankedApi.api.get('input').get('inject').call([{key: 'a'}]), ModSandboxError);
  const {apiHandle, host} = runSnippet('export const x = 1;', {granted: ALL_GRANTED});
  apiHandle.api.get('input').get('inject').call([{key: 'a'}]);
  assert.deepEqual(host.calls, [['inputInject', {key: 'a'}]]);
});

test('settings are scoped keys only; out-of-scope keys are rejected like ungranted permissions', () => {
  const {apiHandle, host} = runSnippet('export const x = 1;', {granted: ALL_GRANTED});
  const get = apiHandle.api.get('settings').get('get');
  const set = apiHandle.api.get('settings').get('set');
  assert.equal(get.call(['volume']), 8);
  assert.throws(() => get.call(['token']), ModSandboxError);
  assert.throws(() => get.call(['account.password']), ModSandboxError);
  set.call(['volume', 5]);
  assert.equal(host.settings.get('volume'), 5);
  assert.throws(() => set.call(['token', 'x']), ModSandboxError);
});

test('storage is plugin-scoped and size/entry capped', () => {
  const {apiHandle} = runSnippet('export const x = 1;', {granted: ALL_GRANTED});
  const storage = apiHandle.api.get('storage');
  const set = storage.get('set'), get = storage.get('get');
  set.call(['k', {a: [1, 2]}]);
  assert.deepEqual(JSON.parse(JSON.stringify(get.call(['k']))), {a: [1, 2]});
  assert.equal(get.call(['missing']), undefined);
  assert.throws(() => set.call(['big', 'x'.repeat(70_000)]), ModBudgetError);
  assert.throws(() => set.call(['bad', () => 1]), ModSandboxError);
  for (let i = 0; i < 127; i++) set.call([`k${i}`, 1]); // 'k' + 127 = 128 entries
  assert.throws(() => set.call(['one-more', 1]), ModBudgetError);
});

test('account/cloud are brokered and fail without the separate approval', () => {
  const denied = runSnippet('export const x = 1;', {granted: ['nyaitter.account', 'cloud.*']});
  assert.throws(() => denied.apiHandle.api.get('account').get('profile').call([]), ModSandboxError);
  assert.throws(() => denied.apiHandle.api.get('cloud').get('records').call(['mine']), ModSandboxError);
  const approved = runSnippet('export const x = 1;', {
    granted: ['nyaitter.account', 'cloud.*'], accountApproved: true, cloudApproved: true});
  assert.equal(approved.apiHandle.api.get('account').get('profile').call([]).name, 'tester');
  assert.equal(approved.apiHandle.api.get('cloud').get('records').call(['mine']).scope, 'mine');
  assert.deepEqual(approved.host.calls, [['broker.account', 'profile', undefined], ['broker.cloud', 'records', 'mine']]);
  // No broker in the host: approved but unavailable still fails, never reaches host code.
  const noBroker = runSnippet('export const x = 1;', {
    granted: ['nyaitter.account'], accountApproved: true, host: {...createFakePluginHost(), broker: null}});
  assert.throws(() => noBroker.apiHandle.api.get('account').get('profile').call([]), ModSandboxError);
});

test('updateGrants makes revocation take effect on the next call', () => {
  const {apiHandle} = runSnippet('export const x = 1;', {granted: ['draw.override']});
  const rect = apiHandle.api.get('draw').get('rect');
  rect.call([{x: 0, y: 0, w: 1, h: 1, color: '#ffffff'}]);
  apiHandle.updateGrants({granted: []});
  assert.throws(() => rect.call([{x: 0, y: 0, w: 1, h: 1, color: '#ffffff'}]), ModSandboxError);
  apiHandle.updateGrants({granted: ['draw.override']});
  rect.call([{x: 0, y: 0, w: 1, h: 1, color: '#ffffff'}]);
});

test('play.control goes through the host play API and never writes a score', () => {
  const {apiHandle, host} = runSnippet('export const x = 1;', {granted: ALL_GRANTED});
  apiHandle.api.get('play').get('pause').call([]);
  apiHandle.api.get('play').get('seek').call([1500]);
  assert.throws(() => apiHandle.api.get('play').get('seek').call([-1]), ModSandboxError);
  assert.deepEqual(host.calls, [['playControl', 'pause', undefined], ['playControl', 'seek', 1500]]);
});
