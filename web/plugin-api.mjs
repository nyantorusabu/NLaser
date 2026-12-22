// Permission-gated Plugin API (WS8, docs/plugin-system.md §4). Every call
// checks its permission at call time; return values are frozen snapshots,
// never live host objects. The host is an adapter object (see the `host`
// contract below) — the real app supplies it, tests supply a fake one.
// Nothing here touches the DOM, network, storage, timers or host JS
// directly; plugin code only ever sees this `api` object.
import {ModUnsupportedError, ModSandboxError, ModBudgetError} from './mod-errors.mjs';
import {createMathObject, nativeFunction, hostObject, toNumber, toStringValue} from './mod-interpreter.mjs';
import {decodeModDrawCommands} from './mod-renderer.mjs';
import {PLUGIN_API_PERMISSIONS, PLUGIN_LIMITS} from './plugin-permissions.mjs';

const ROW_CELLS = 20;
const hexColor = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const row20 = cells => [...cells, ...Array(ROW_CELLS - cells.length).fill('')];
const finiteNumber = (value, label) => {
  const n = toNumber(value);
  if (!Number.isFinite(n)) throw new ModSandboxError(`${label} は有限の数値で指定してください。`);
  return n;
};
const BUTTON_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

// Deep-freeze plain data into null-prototype objects/arrays, so the bounded
// interpreter can read them and plugin code cannot mutate host state through
// them. Anything that is not plain data (functions, host objects, symbols)
// is rejected.
export function freezeSnapshot(value, label = '値') {
  if (value === null || value === undefined || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new ModSandboxError(`${label} に有限でない数値は使えません。`);
    return value;
  }
  if (typeof value === 'string') {
    if (value.length > PLUGIN_LIMITS.maxStringLength) throw new ModBudgetError('文字列の長さが上限を超えました。');
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > PLUGIN_LIMITS.maxArrayLength) throw new ModBudgetError('配列の長さが上限を超えました。');
    return Object.freeze(value.map(item => freezeSnapshot(item, label)));
  }
  if (typeof value === 'object' && (Object.getPrototypeOf(value) === null || Object.getPrototypeOf(value) === Object.prototype)) {
    const keys = Object.keys(value);
    if (keys.length > PLUGIN_LIMITS.maxObjectKeys) throw new ModBudgetError('オブジェクトのプロパティ数が上限を超えました。');
    const out = Object.create(null);
    for (const key of keys) out[key] = freezeSnapshot(value[key], label);
    return Object.freeze(out);
  }
  throw new ModSandboxError(`${label} はプラグインに渡せない値です。`);
}

function deepCopyPlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(deepCopyPlain);
  const out = Object.create(null);
  for (const key of Object.keys(value)) out[key] = deepCopyPlain(value[key]);
  return out;
}

function plainSize(value) {
  if (value === null || value === undefined) return 4;
  if (typeof value === 'boolean') return 5;
  if (typeof value === 'number') return 8;
  if (typeof value === 'string') return value.length;
  if (Array.isArray(value)) return value.reduce((n, item) => n + plainSize(item), 2);
  if (typeof value === 'object') return Object.keys(value).reduce((n, key) => n + key.length + plainSize(value[key]), 2);
  return 0;
}

function isPlainData(value) {
  if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'string') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.length <= PLUGIN_LIMITS.maxArrayLength && value.every(isPlainData);
  if (typeof value === 'object' && (Object.getPrototypeOf(value) === null || Object.getPrototypeOf(value) === Object.prototype))
    return Object.keys(value).length <= PLUGIN_LIMITS.maxObjectKeys && Object.values(value).every(isPlainData);
  return false;
}

/**
 * Host adapter contract. The host owns all real state; the API only calls
 * these functions, and each one may refuse (ranked-run guard, editor
 * closed, key out of scope) by throwing ModSandboxError. Every method is
 * optional: a missing method makes the API that needs it fail with a named
 * error instead of reaching host code that does not exist.
 *
 * {
 *   phase: () => string,
 *   ranked: () => boolean,
 *   playRead: () => {phase, score, progress, chart},
 *   playControl: (action, arg) => void,   // 'start'|'pause'|'retry'|'exit'|'seek'
 *   inputRead: () => {keys: string[], mouseX, mouseY, mouseDown},
 *   inputInject: (input) => void,          // host refuses during ranked runs
 *   audioRead: () => {musicLevel, sfxLevel, timeMs},
 *   settingsKeys: () => string[], settingsRead: (key) => value, settingsWrite: (key, value) => void,
 *   editorRead: () => snapshot | null, editorWrite: (edit) => void,
 *   uiAddButton: (button) => void, uiRemoveButton: (id) => void,
 *   uiRegisterScreen: (screen) => void, uiOpenScreen: (id) => void, uiCloseScreen: () => void,
 *   layout: () => {width, height},         // draw.read payload for onDraw
 *   broker: null | {account: (call, arg) => value, cloud: (call, arg) => value},
 * }
 */
export function createPluginApi({pluginId, granted = [], accountApproved = false, cloudApproved = false,
  host = {}, limits = {}, invoke = null, onPluginError = null, storage = null} = {}) {
  const cfg = {...PLUGIN_LIMITS, ...limits};
  const grantedSet = new Set(granted);
  const store = storage ?? new Map();
  const buttons = new Map();
  const screens = new Map();
  const rows = Array(ROW_CELLS).fill('');
  let draws = 0;
  let disposed = false;

  function requirePermission(member, what) {
    const permission = PLUGIN_API_PERMISSIONS[member];
    if (!grantedSet.has(permission))
      throw new ModSandboxError(`sandbox権限がありません: ${permission} (${what})`);
  }
  function requireHost(method, what) {
    if (typeof host[method] !== 'function') throw new ModSandboxError(`${what} はこの環境では利用できません。`);
    return host[method];
  }
  function recordError(error) {
    if (typeof onPluginError === 'function') onPluginError(error);
  }
  // Wrap a plugin callback so the host can call it like a normal function:
  // budget-enforced through the loader's invoke, errors recorded, never
  // thrown into host code.
  function wrapCallback(fn, label) {
    if (!fn || fn.__modKind !== 'function') throw new ModSandboxError(`${label} には関数が必要です。`);
    return (...args) => {
      if (disposed) return;
      try { invoke?.(fn, args); } catch (error) { recordError(error); }
    };
  }
  function checkObjectArg(args, label) {
    const value = args[0];
    if (!value || typeof value !== 'object' || value.__modKind)
      throw new ModSandboxError(`${label} はオブジェクトで指定してください。`);
    return value;
  }
  function appendRow(cells) {
    if ((rows.length / ROW_CELLS - 1) >= cfg.maxDrawRows) throw new ModBudgetError('描画コマンドが上限を超えました。');
    rows.push(...row20(cells));
    draws++;
  }
  function drawLayer(args, label) {
    const layer = args.layer === undefined ? 0 : finiteNumber(args.layer, 'layer');
    if (!Number.isInteger(layer) || layer < 0) throw new ModSandboxError('layer は0以上の整数で指定してください。');
    return layer;
  }

  const ui = hostObject('ui', {
    get(key) {
      if (key === 'addButton') return nativeFunction('ui.addButton', args => {
        requirePermission('ui.addButton', 'ui.addButton');
        const spec = checkObjectArg(args, 'ui.addButton');
        if (typeof spec.screen !== 'string' || !spec.screen) throw new ModSandboxError('screen が不正です。');
        if (typeof spec.id !== 'string' || !BUTTON_ID.test(spec.id)) throw new ModSandboxError('button id が不正です。');
        if (typeof spec.label !== 'string' || !spec.label || spec.label.length > cfg.maxButtonLabelLength)
          throw new ModSandboxError('label が不正です。');
        if (buttons.size >= cfg.maxButtons) throw new ModBudgetError('ボタンの登録数が上限を超えました。');
        const onPress = wrapCallback(spec.onPress, 'onPress');
        const button = {screen: spec.screen, id: spec.id, label: spec.label, onPress};
        buttons.set(spec.id, button);
        requireHost('uiAddButton', 'ボタンの追加')(button);
        return spec.id;
      });
      if (key === 'removeButton') return nativeFunction('ui.removeButton', args => {
        requirePermission('ui.addButton', 'ui.removeButton');
        const id = toStringValue(args[0] ?? '');
        if (!buttons.has(id)) return false;
        buttons.delete(id);
        try { requireHost('uiRemoveButton', 'ボタンの削除')(id); } catch { /* host already forgot it */ }
        return true;
      });
      if (key === 'customScreen') return nativeFunction('ui.customScreen', args => {
        requirePermission('ui.customScreen', 'ui.customScreen');
        const spec = checkObjectArg(args, 'ui.customScreen');
        if (typeof spec.id !== 'string' || !BUTTON_ID.test(spec.id) || spec.id.length > cfg.maxScreenIdLength)
          throw new ModSandboxError('screen id が不正です。');
        if (screens.size >= cfg.maxScreens) throw new ModBudgetError('カスタム画面の登録数が上限を超えました。');
        const screen = {
          id: spec.id,
          draw: spec.draw === undefined ? null : wrapCallback(spec.draw, 'draw'),
          onInput: spec.onInput === undefined ? null : wrapCallback(spec.onInput, 'onInput'),
        };
        screens.set(spec.id, screen);
        requireHost('uiRegisterScreen', 'カスタム画面の登録')(screen);
        return spec.id;
      });
      if (key === 'openScreen') return nativeFunction('ui.openScreen', args => {
        requirePermission('ui.customScreen', 'ui.openScreen');
        const id = toStringValue(args[0] ?? '');
        if (!screens.has(id)) throw new ModSandboxError(`カスタム画面が登録されていません: ${id}`);
        requireHost('uiOpenScreen', 'カスタム画面を開く')(id);
      });
      if (key === 'closeScreen') return nativeFunction('ui.closeScreen', () => {
        requirePermission('ui.customScreen', 'ui.closeScreen');
        requireHost('uiCloseScreen', 'カスタム画面を閉じる')();
      });
      throw new ModUnsupportedError(`未対応のAPIです: ui.${String(key)}`);
    },
  });

  const draw = hostObject('draw', {
    get(key) {
      if (key === 'rect') return nativeFunction('draw.rect', args => {
        requirePermission('draw.rect', 'draw.rect');
        const spec = checkObjectArg(args, 'draw.rect');
        const layer = drawLayer(spec, 'draw.rect');
        const [x, y, w, h] = ['x', 'y', 'w', 'h'].map(name => finiteNumber(spec[name], name));
        if (!hexColor(spec.color)) throw new ModSandboxError('色は #rrggbb で指定してください。');
        appendRow([layer, 4, x, y, w, h, spec.color]);
      });
      if (key === 'line') return nativeFunction('draw.line', args => {
        requirePermission('draw.line', 'draw.line');
        const spec = checkObjectArg(args, 'draw.line');
        const layer = drawLayer(spec, 'draw.line');
        const [x1, y1, x2, y2, width] = ['x1', 'y1', 'x2', 'y2', 'width'].map(name => finiteNumber(spec[name], name));
        if (!hexColor(spec.color)) throw new ModSandboxError('色は #rrggbb で指定してください。');
        appendRow([layer, 1, x1, y1, width, x2, y2, width, spec.color]);
      });
      if (key === 'line3D') return nativeFunction('draw.line3D', args => {
        requirePermission('draw.line3D', 'draw.line3D');
        const spec = checkObjectArg(args, 'draw.line3D');
        const layer = drawLayer(spec, 'draw.line3D');
        const [x1, y1, z1, x2, y2, z2, weight] = ['x1', 'y1', 'z1', 'x2', 'y2', 'z2', 'weight'].map(name => finiteNumber(spec[name], name));
        if (!hexColor(spec.color)) throw new ModSandboxError('色は #rrggbb で指定してください。');
        appendRow([layer, 0, x1, y1, z1, x2, y2, z2, weight, spec.color]);
      });
      throw new ModUnsupportedError(`未対応のAPIです: draw.${String(key)}`);
    },
  });

  const play = hostObject('play', {
    get(key) {
      if (key === 'phase') return nativeFunction('play.phase', () => {
        requirePermission('play.phase', 'play.phase');
        return requireHost('phase', 'フェーズの読み取り')();
      });
      if (key === 'score' || key === 'progress' || key === 'chart') return nativeFunction(`play.${key}`, () => {
        requirePermission(`play.${key}`, `play.${key}`);
        const read = requireHost('playRead', 'プレイ状態の読み取り')();
        if (!read || typeof read !== 'object') throw new ModSandboxError('プレイ状態が読めません。');
        return freezeSnapshot(read[key] ?? null, `play.${key}`);
      });
      if (['start', 'pause', 'retry', 'exit'].includes(key)) return nativeFunction(`play.${key}`, () => {
        requirePermission(`play.${key}`, `play.${key}`);
        requireHost('playControl', 'プレイ操作')(key);
      });
      if (key === 'seek') return nativeFunction('play.seek', args => {
        requirePermission('play.seek', 'play.seek');
        const ms = finiteNumber(args[0], 'seek');
        if (ms < 0) throw new ModSandboxError('seek は0以上のミリ秒で指定してください。');
        requireHost('playControl', 'プレイ操作')('seek', ms);
      });
      throw new ModUnsupportedError(`未対応のAPIです: play.${String(key)}`);
    },
  });

  const input = hostObject('input', {
    get(key) {
      if (key === 'isDown') return nativeFunction('input.isDown', args => {
        requirePermission('input.isDown', 'input.isDown');
        const read = requireHost('inputRead', '入力状態の読み取り')();
        const wanted = toStringValue(args[0] ?? '').toLowerCase();
        return Array.isArray(read.keys) && read.keys.map(k => String(k).toLowerCase()).includes(wanted);
      });
      if (key === 'mouseX' || key === 'mouseY' || key === 'mouseDown') return nativeFunction(`input.${key}`, () => {
        requirePermission(`input.${key}`, `input.${key}`);
        const read = requireHost('inputRead', '入力状態の読み取り')();
        return freezeSnapshot(read[key] ?? (key === 'mouseDown' ? false : 0), `input.${key}`);
      });
      if (key === 'inject') return nativeFunction('input.inject', args => {
        requirePermission('input.inject', 'input.inject');
        const spec = checkObjectArg(args, 'input.inject');
        if (typeof host.ranked === 'function' && host.ranked())
          throw new ModSandboxError('ランク対象のプレイ中は入力の注入はできません。');
        requireHost('inputInject', '入力の注入')(freezeSnapshot(spec, 'input.inject'));
      });
      throw new ModUnsupportedError(`未対応のAPIです: input.${String(key)}`);
    },
  });

  const audio = hostObject('audio', {
    get(key) {
      if (['musicLevel', 'sfxLevel', 'timeMs'].includes(key)) return nativeFunction(`audio.${key}`, () => {
        requirePermission(`audio.${key}`, `audio.${key}`);
        const read = requireHost('audioRead', '音声状態の読み取り')();
        return freezeSnapshot(read[key] ?? 0, `audio.${key}`);
      });
      throw new ModUnsupportedError(`未対応のAPIです: audio.${String(key)}`);
    },
  });

  const settings = hostObject('settings', {
    get(key) {
      if (key === 'get') return nativeFunction('settings.get', args => {
        requirePermission('settings.get', 'settings.get');
        const name = toStringValue(args[0] ?? '');
        const keys = requireHost('settingsKeys', '設定キー一覧の読み取り')();
        if (!Array.isArray(keys) || !keys.includes(name)) throw new ModSandboxError(`設定キーが範囲外です: ${name}`);
        return freezeSnapshot(requireHost('settingsRead', '設定の読み取り')(name), `settings.${name}`);
      });
      if (key === 'set') return nativeFunction('settings.set', args => {
        requirePermission('settings.set', 'settings.set');
        const name = toStringValue(args[0] ?? '');
        const keys = requireHost('settingsKeys', '設定キー一覧の読み取り')();
        if (!Array.isArray(keys) || !keys.includes(name)) throw new ModSandboxError(`設定キーが範囲外です: ${name}`);
        if (!isPlainData(args[1])) throw new ModSandboxError('設定値はプレーンな値で指定してください。');
        requireHost('settingsWrite', '設定の書き込み')(name, deepCopyPlain(args[1]));
      });
      throw new ModUnsupportedError(`未対応のAPIです: settings.${String(key)}`);
    },
  });

  const editor = hostObject('editor', {
    get(key) {
      if (key === 'read') return nativeFunction('editor.read', () => {
        requirePermission('editor.read', 'editor.read');
        const snapshot = requireHost('editorRead', 'エディタの読み取り')();
        if (snapshot === null || snapshot === undefined) throw new ModSandboxError('エディタが開いていません。');
        return freezeSnapshot(snapshot, 'editor.read');
      });
      if (key === 'write') return nativeFunction('editor.write', args => {
        requirePermission('editor.write', 'editor.write');
        const edit = checkObjectArg(args, 'editor.write');
        if (!isPlainData(edit)) throw new ModSandboxError('編集内容はプレーンな値で指定してください。');
        requireHost('editorWrite', 'エディタの書き込み')(deepCopyPlain(edit));
      });
      throw new ModUnsupportedError(`未対応のAPIです: editor.${String(key)}`);
    },
  });

  const storageApi = hostObject('storage', {
    get(key) {
      if (key === 'get') return nativeFunction('storage.get', args => {
        requirePermission('storage.get', 'storage.get');
        const name = toStringValue(args[0] ?? '');
        if (!store.has(name)) return undefined;
        return deepCopyPlain(store.get(name));
      });
      if (key === 'set') return nativeFunction('storage.set', args => {
        requirePermission('storage.set', 'storage.set');
        const name = toStringValue(args[0] ?? '');
        if (!name || name.length > 128) throw new ModSandboxError('ストレージのキーが不正です。');
        if (!isPlainData(args[1])) throw new ModSandboxError('ストレージの値はプレーンな値で指定してください。');
        const value = deepCopyPlain(args[1]);
        const bytes = [...store.entries()].reduce((n, [k, v]) => n + k.length + plainSize(v), 0)
          - (store.has(name) ? name.length + plainSize(store.get(name)) : 0) + name.length + plainSize(value);
        if (bytes > cfg.storageMaxBytes) throw new ModBudgetError('プラグインのストレージ容量上限を超えました。');
        if (!store.has(name) && store.size >= cfg.storageMaxEntries) throw new ModBudgetError('プラグインのストレージ件数上限を超えました。');
        store.set(name, value);
      });
      if (key === 'remove') return nativeFunction('storage.remove', args => {
        requirePermission('storage.remove', 'storage.remove');
        return store.delete(toStringValue(args[0] ?? ''));
      });
      if (key === 'clear') return nativeFunction('storage.clear', () => {
        requirePermission('storage.clear', 'storage.clear');
        store.clear();
      });
      throw new ModUnsupportedError(`未対応のAPIです: storage.${String(key)}`);
    },
  });

  // Account / cloud are brokered and separately approved (contract §6).
  // There is no direct access: the host performs the call and the plugin
  // only receives the result. Without the separate approval, or without a
  // host broker, every call fails with a named permission error.
  const account = hostObject('account', {
    get(key) {
      if (key === 'profile') return nativeFunction('account.profile', () => {
        requirePermission('account.profile', 'account.profile');
        if (!accountApproved) throw new ModSandboxError('nyaitter.account 権限が承認されていません。');
        if (!host.broker || typeof host.broker.account !== 'function')
          throw new ModSandboxError('アカウント連携はこの環境では利用できません。');
        return freezeSnapshot(host.broker.account('profile'), 'account.profile');
      });
      throw new ModUnsupportedError(`未対応のAPIです: account.${String(key)}`);
    },
  });

  const cloud = hostObject('cloud', {
    get(key) {
      if (key === 'records') return nativeFunction('cloud.records', args => {
        requirePermission('cloud.records', 'cloud.records');
        if (!cloudApproved) throw new ModSandboxError('cloud.* 権限が承認されていません。');
        if (!host.broker || typeof host.broker.cloud !== 'function')
          throw new ModSandboxError('クラウド連携はこの環境では利用できません。');
        const scope = toStringValue(args[0] ?? '');
        if (!scope) throw new ModSandboxError('cloud.records の対象が必要です。');
        return freezeSnapshot(host.broker.cloud('records', scope), 'cloud.records');
      });
      throw new ModUnsupportedError(`未対応のAPIです: cloud.${String(key)}`);
    },
  });

  const namespaces = {ui, draw, play, input, audio, settings, editor, storage: storageApi, account, cloud};
  const api = hostObject('api', {
    get(key) {
      if (Object.hasOwn(namespaces, key)) return namespaces[key];
      throw new ModUnsupportedError(`未対応のAPI名前空間です: api.${String(key)}`);
    },
  });

  function takeDrawRows() {
    let commands = [];
    if (rows.length > ROW_CELLS) {
      try { commands = decodeModDrawCommands(rows.slice()); }
      catch (error) { recordError(error); commands = []; }
    }
    rows.length = ROW_CELLS; rows.fill('');
    const taken = draws;
    draws = 0;
    return Object.freeze({commands: Object.freeze(commands), draws: taken});
  }

  function dispose() {
    disposed = true;
    for (const id of [...buttons.keys()]) {
      buttons.delete(id);
      try { host.uiRemoveButton?.(id); } catch { /* already gone */ }
    }
    screens.clear();
    rows.length = ROW_CELLS; rows.fill('');
    draws = 0;
  }

  return {
    api, Math: createMathObject(),
    buttons, screens, storage: store,
    takeDrawRows, drawRowCount: () => draws, dispose,
    granted: [...grantedSet],
    // Revocation / approval changes take effect on the next API call
    // (docs/plugin-system.md §5): the gate reads this set every time.
    // Only the host (via the plugin runtime) calls this; plugin code
    // cannot reach it — it is not part of the `api` object.
    updateGrants({granted: nextGranted, accountApproved: nextAccount, cloudApproved: nextCloud} = {}) {
      if (Array.isArray(nextGranted)) { grantedSet.clear(); for (const permission of nextGranted) grantedSet.add(permission); }
      if (nextAccount !== undefined) accountApproved = nextAccount;
      if (nextCloud !== undefined) cloudApproved = nextCloud;
    },
  };
}
