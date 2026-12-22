// Plugin permission model (WS8, docs/plugin-system.md §4). All permissions
// default to DENY. A plugin gets only what it explicitly declares in its
// manifest and the user approves at install/enable time. `network` is DENY
// and not grantable; `nyaitter.account` / `cloud.*` need a separate,
// per-plugin approval and are brokered by the host — never direct access.
import {ModSandboxError, ModUnsupportedError} from './mod-errors.mjs';
import {MOD_SANDBOX_LIMITS} from './mod-scratch-runtime.mjs';

export const PLUGIN_PERMISSIONS = Object.freeze([
  'ui.addButton', 'ui.customScreen',
  'draw.override', 'draw.read',
  'play.read', 'play.control',
  'input.read', 'input.inject',
  'audio.read',
  'settings.read', 'settings.write',
  'editor.read', 'editor.write',
  'storage.local',
  'network',
  'nyaitter.account', 'cloud.*',
]);

export const PLUGIN_EVENTS = Object.freeze([
  'onPhase', 'onTick', 'onInput', 'onJudgment', 'onSongStart', 'onSongEnd', 'onDraw',
]);

// The plugin-visible API surface: namespace -> member names. The parser
// validates `api.<namespace>.<member>` against this table; the API runtime
// rejects anything else at call time.
export const PLUGIN_API_SURFACE = Object.freeze({
  ui: Object.freeze(new Set(['addButton', 'removeButton', 'customScreen', 'openScreen', 'closeScreen'])),
  draw: Object.freeze(new Set(['rect', 'line', 'line3D'])),
  play: Object.freeze(new Set(['phase', 'score', 'progress', 'chart', 'start', 'pause', 'retry', 'exit', 'seek'])),
  input: Object.freeze(new Set(['isDown', 'mouseX', 'mouseY', 'mouseDown', 'inject'])),
  audio: Object.freeze(new Set(['musicLevel', 'sfxLevel', 'timeMs'])),
  settings: Object.freeze(new Set(['get', 'set'])),
  editor: Object.freeze(new Set(['read', 'write'])),
  storage: Object.freeze(new Set(['get', 'set', 'remove', 'clear'])),
  account: Object.freeze(new Set(['profile'])),
  cloud: Object.freeze(new Set(['records'])),
});

// Which permission gates each `api.<namespace>.<member>` call. Checked on
// every call, not just at load.
export const PLUGIN_API_PERMISSIONS = Object.freeze({
  'ui.addButton': 'ui.addButton', 'ui.removeButton': 'ui.addButton',
  'ui.customScreen': 'ui.customScreen', 'ui.openScreen': 'ui.customScreen', 'ui.closeScreen': 'ui.customScreen',
  'draw.rect': 'draw.override', 'draw.line': 'draw.override', 'draw.line3D': 'draw.override',
  'play.phase': 'play.read', 'play.score': 'play.read', 'play.progress': 'play.read', 'play.chart': 'play.read',
  'play.start': 'play.control', 'play.pause': 'play.control', 'play.retry': 'play.control',
  'play.exit': 'play.control', 'play.seek': 'play.control',
  'input.isDown': 'input.read', 'input.mouseX': 'input.read', 'input.mouseY': 'input.read',
  'input.mouseDown': 'input.read', 'input.inject': 'input.inject',
  'audio.musicLevel': 'audio.read', 'audio.sfxLevel': 'audio.read', 'audio.timeMs': 'audio.read',
  'settings.get': 'settings.read', 'settings.set': 'settings.write',
  'editor.read': 'editor.read', 'editor.write': 'editor.write',
  'storage.get': 'storage.local', 'storage.set': 'storage.local',
  'storage.remove': 'storage.local', 'storage.clear': 'storage.local',
  'account.profile': 'nyaitter.account', 'cloud.records': 'cloud.*',
});

// Budget numbers for plugins, confirmed for step (2) (docs/plugin-system.md
// §5): the Mod sandbox's starting values, plus plugin-specific caps for
// storage, buttons/screens and handler registrations.
export const PLUGIN_LIMITS = Object.freeze({
  ...MOD_SANDBOX_LIMITS,
  // The Mod sandbox calls the array cap maxListLength; the Plugin API and
  // the interpreter call it maxArrayLength. Same number, both names.
  maxArrayLength: MOD_SANDBOX_LIMITS.maxListLength,
  loadMaxSteps: 40_000,
  storageMaxBytes: 65_536, storageMaxEntries: 128,
  maxButtons: 64, maxScreens: 16, maxHandlersPerEvent: 8,
  maxButtonLabelLength: 64, maxScreenIdLength: 64,
});

const PLUGIN_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * Validate a plugin manifest. Unknown permission/event names are rejected;
 * `network` is refused outright (not grantable). Account/cloud permissions
 * are recorded as approved only when `separateApproval` carries that
 * approval — otherwise the plugin still loads, with those calls denied.
 * @returns {object} frozen normalized manifest
 */
export function validatePluginManifest(manifest, {separateApproval = {}} = {}) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
    throw new ModSandboxError('プラグインのマニフェストが不正です。');
  if (typeof manifest.id !== 'string' || !PLUGIN_ID.test(manifest.id))
    throw new ModSandboxError('プラグインの id が不正です。');
  if (typeof manifest.name !== 'string' || !manifest.name || manifest.name.length > 120)
    throw new ModSandboxError('プラグインの名前が不正です。');
  const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
  for (const permission of permissions) {
    if (typeof permission !== 'string' || !PLUGIN_PERMISSIONS.includes(permission))
      throw new ModUnsupportedError(`不明な権限です: ${permission}`);
    if (permission === 'network')
      throw new ModUnsupportedError('network 権限は付与できません。プラグインからネットワークは使えません。');
  }
  const events = Array.isArray(manifest.events) ? manifest.events : [];
  for (const event of events) {
    if (typeof event !== 'string' || !PLUGIN_EVENTS.includes(event))
      throw new ModUnsupportedError(`不明なイベントです: ${event}`);
  }
  const reason = value => {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string' || value.length > 500) throw new ModSandboxError('権限の理由が不正です。');
    return value;
  };
  return Object.freeze({
    id: manifest.id, name: manifest.name,
    permissions: Object.freeze([...new Set(permissions)]),
    events: Object.freeze([...new Set(events)]),
    accountReason: reason(manifest.accountReason),
    cloudReason: reason(manifest.cloudReason),
    accountApproved: separateApproval.account === true && permissions.includes('nyaitter.account'),
    cloudApproved: separateApproval.cloud === true && permissions.includes('cloud.*'),
  });
}
