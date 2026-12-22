import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validatePluginManifest, PLUGIN_PERMISSIONS, PLUGIN_LIMITS} from '../web/plugin-permissions.mjs';
import {MOD_SANDBOX_LIMITS} from '../web/mod-scratch-runtime.mjs';
import {ModSandboxError, ModUnsupportedError} from '../web/mod-errors.mjs';

const manifest = (overrides = {}) => ({
  id: 'sample-plugin', name: 'Sample Plugin',
  permissions: ['ui.addButton', 'ui.customScreen', 'draw.override'],
  events: ['onPhase', 'onDraw'],
  ...overrides,
});

test('validates a well-formed manifest and freezes the normalized copy', () => {
  const checked = validatePluginManifest(manifest());
  assert.equal(checked.id, 'sample-plugin');
  assert.deepEqual([...checked.permissions], ['ui.addButton', 'ui.customScreen', 'draw.override']);
  assert.deepEqual([...checked.events], ['onPhase', 'onDraw']);
  assert.equal(checked.accountApproved, false);
  assert.equal(checked.cloudApproved, false);
  assert.ok(Object.isFrozen(checked));
  assert.ok(Object.isFrozen(checked.permissions));
});

test('rejects unknown permission and event names', () => {
  assert.throws(() => validatePluginManifest(manifest({permissions: ['play.hack']})), ModUnsupportedError);
  assert.throws(() => validatePluginManifest(manifest({permissions: ['draw']})), ModUnsupportedError);
  assert.throws(() => validatePluginManifest(manifest({events: ['onLoad']})), ModUnsupportedError);
  assert.throws(() => validatePluginManifest(manifest({events: ['onScore']})), ModUnsupportedError);
});

test('network is refused outright: DENY, not grantable', () => {
  assert.throws(() => validatePluginManifest(manifest({permissions: ['network']})), ModUnsupportedError);
  assert.ok(PLUGIN_PERMISSIONS.includes('network'), 'network stays in the table so the refusal is explicit');
});

test('rejects a bad id or name', () => {
  assert.throws(() => validatePluginManifest(manifest({id: 'Sample Plugin'})), ModSandboxError);
  assert.throws(() => validatePluginManifest(manifest({id: ''})), ModSandboxError);
  assert.throws(() => validatePluginManifest(manifest({id: '../escape'})), ModSandboxError);
  assert.throws(() => validatePluginManifest(manifest({name: ''})), ModSandboxError);
  assert.throws(() => validatePluginManifest(null), ModSandboxError);
  assert.throws(() => validatePluginManifest([]), ModSandboxError);
});

test('account/cloud are approved only through the separate approval, never by declaration alone', () => {
  const withAccount = manifest({permissions: ['nyaitter.account'], accountReason: 'Show the profile name.'});
  assert.equal(validatePluginManifest(withAccount).accountApproved, false);
  assert.equal(validatePluginManifest(withAccount, {separateApproval: {account: true}}).accountApproved, true);
  assert.equal(validatePluginManifest(withAccount, {separateApproval: {cloud: true}}).accountApproved, false);
  const withCloud = manifest({permissions: ['cloud.*'], cloudReason: 'Read my records.'});
  assert.equal(validatePluginManifest(withCloud, {separateApproval: {cloud: true}}).cloudApproved, true);
  // Separate approval for a permission the plugin never declared grants nothing.
  assert.equal(validatePluginManifest(manifest(), {separateApproval: {account: true}}).accountApproved, false);
});

test('duplicate permissions are de-duplicated', () => {
  const checked = validatePluginManifest(manifest({permissions: ['draw.override', 'draw.override']}));
  assert.deepEqual([...checked.permissions], ['draw.override']);
});

test('plugin budgets start from the Mod sandbox numbers, with plugin-specific caps', () => {
  assert.equal(PLUGIN_LIMITS.stepsPerTick, MOD_SANDBOX_LIMITS.stepsPerTick);
  assert.equal(PLUGIN_LIMITS.maxTotalSteps, MOD_SANDBOX_LIMITS.maxTotalSteps);
  assert.equal(PLUGIN_LIMITS.maxDrawRows, MOD_SANDBOX_LIMITS.maxDrawRows);
  assert.equal(PLUGIN_LIMITS.maxStringLength, MOD_SANDBOX_LIMITS.maxStringLength);
  assert.equal(PLUGIN_LIMITS.maxObjectKeys, MOD_SANDBOX_LIMITS.maxObjectKeys);
  assert.equal(PLUGIN_LIMITS.maxArrayLength, MOD_SANDBOX_LIMITS.maxListLength);
  assert.equal(PLUGIN_LIMITS.loadMaxSteps, 40_000);
  assert.equal(PLUGIN_LIMITS.storageMaxBytes, 65_536);
  assert.equal(PLUGIN_LIMITS.storageMaxEntries, 128);
  assert.equal(PLUGIN_LIMITS.maxButtons, 64);
  assert.equal(PLUGIN_LIMITS.maxScreens, 16);
});
