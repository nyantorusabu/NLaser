// Plugin loader + event bus (WS8, docs/plugin-system.md §2/§3/§5, step (2)).
// One sandbox per plugin: the module scope is created at enable time and
// discarded at disable time. No plugin ships enabled by default — the
// manager starts empty and only runs what the host explicitly installs
// and enables. A plugin never runs arbitrary host code: it only receives
// frozen event payloads and calls the permission-gated API
// (web/plugin-api.mjs). No eval, no new Function, no dynamic import
// anywhere: plugin source is parsed by the hand-written parser
// (web/plugin-parser.mjs) and executed by the shared bounded interpreter
// (web/mod-interpreter.mjs), the same machinery the Mod sandbox uses.
//
// Budgets (docs/plugin-system.md §5): every handler / callback call gets
// its own per-tick step budget (stepsPerTick); steps accumulate over the
// plugin's lifetime against maxTotalSteps. A budget breach stops the
// plugin — a one-shot JS handler cannot be resumed, so the per-tick cap
// stops instead of deferring the way resumable Mod threads do; either way
// the page never freezes. Any other handler error only rejects that
// call: the error is recorded and surfaced, and the plugin keeps running.
// That is what lets a revoked permission fail one call (contract §9)
// without taking the plugin's button and custom screen down with it.
// Permissions are checked on every API call, and revocation takes effect
// on the next call through the API's updateGrants.
import {ModBudgetError, ModSandboxError, ModUnsupportedError} from './mod-errors.mjs';
import {createInterpreter} from './mod-interpreter.mjs';
import {parsePluginSource, extractPluginManifest} from './plugin-parser.mjs';
import {createPluginApi, freezeSnapshot} from './plugin-api.mjs';
import {PLUGIN_EVENTS, PLUGIN_LIMITS, validatePluginManifest} from './plugin-permissions.mjs';

const MAX_RECORDED_ERRORS = 10;

function interpreterLimits(cfg) {
  return {
    maxStepsPerCall: cfg.stepsPerTick,
    maxCallDepth: cfg.maxCallDepth,
    maxLoopIterations: cfg.maxLoopIterations,
    maxArrayLength: cfg.maxArrayLength,
    maxObjectKeys: cfg.maxObjectKeys,
    maxStringLength: cfg.maxStringLength,
  };
}

function scopeLookup(scope, name) {
  try { return scope.get(name); } catch { return undefined; }
}

export function createPluginManager({host = {}, onPluginError = null, limits = {}} = {}) {
  const cfg = {...PLUGIN_LIMITS, ...limits};
  const installed = new Map(); // id -> record, in install order
  const errors = [];

  function recordError(plugin, error) {
    const entry = Object.freeze({pluginId: plugin?.id ?? null, name: error?.name ?? 'Error', message: error?.message ?? String(error)});
    if (plugin) {
      plugin.errors.push(entry);
      if (plugin.errors.length > MAX_RECORDED_ERRORS) plugin.errors.shift();
      plugin.error = entry;
    }
    errors.push(entry);
    if (errors.length > MAX_RECORDED_ERRORS * 4) errors.shift();
    if (typeof onPluginError === 'function') {
      try { onPluginError(entry); } catch { /* error reporting must never break the host */ }
    }
    return entry;
  }

  // Call one plugin function inside its step budget. Accounts the steps
  // against the plugin's lifetime total; a budget breach stops the plugin.
  // Re-throws so the caller (dispatch, or the API's callback wrapper)
  // records the failure exactly once.
  function callInto(plugin, fn, args, maxSteps) {
    if (!plugin.instance) throw new ModSandboxError('プラグインが有効になっていません。');
    const ctx = plugin.interpreter.makeContext({maxSteps});
    try {
      return plugin.interpreter.invoke(fn, args, ctx);
    } catch (error) {
      // A budget breach stops the plugin; the caller records the failure
      // exactly once (dispatch, or the API's callback wrapper).
      if (error instanceof ModBudgetError) stopPlugin(plugin);
      throw error;
    } finally {
      plugin.totalSteps += ctx.steps;
      if (plugin.totalSteps > cfg.maxTotalSteps && plugin.instance) {
        stopPlugin(plugin);
        recordError(plugin, new ModBudgetError('プラグインの総実行ステップ上限を超えました。'));
      }
    }
  }

  function stopPlugin(plugin) {
    if (!plugin.instance) return;
    try { plugin.instance.apiHandle.dispose(); } catch { /* teardown: the plugin is going away */ }
    plugin.instance = null;
    plugin.enabled = false;
  }

  function pluginInfo(record) {
    return Object.freeze({
      id: record.id, name: record.manifest?.name ?? record.id,
      enabled: record.enabled, granted: Object.freeze([...record.granted]),
      permissions: Object.freeze([...(record.manifest?.permissions ?? [])]),
      events: Object.freeze([...(record.manifest?.events ?? [])]),
      error: record.error, totalSteps: record.totalSteps,
    });
  }

  const manager = {
    // Parse + validate, run nothing yet. The manifest may come from the
    // host (plugin package) or, when omitted, from the plugin source's
    // own literal `export const manifest` — read out of the AST without
    // running any code. Either way the host manifest wins: a plugin
    // cannot escalate itself in source. Throws on a bad manifest or
    // unparsable source; nothing is installed.
    install({source, manifest = null, approved = [], separateApproval = {}} = {}) {
      if (typeof source !== 'string' || !source) throw new ModSandboxError('プラグインの本文が必要です。');
      const parsed = parsePluginSource(source);
      const declared = manifest ?? extractPluginManifest(parsed.program);
      if (declared === null || declared === undefined) throw new ModSandboxError('プラグインのマニフェストが必要です。');
      const normalized = validatePluginManifest(declared, {separateApproval});
      if (installed.has(normalized.id)) throw new ModSandboxError(`プラグイン ${normalized.id} は既にインストールされています。`);
      const record = {
        id: normalized.id, source, program: parsed.program, sourceExports: parsed.exports,
        manifest: normalized, approved: [...approved], separateApproval,
        granted: normalized.permissions.filter(permission => approved.includes(permission)),
        enabled: false, instance: null, interpreter: null, totalSteps: 0, error: null, errors: [],
        storage: new Map(),
      };
      installed.set(record.id, record);
      return pluginInfo(record);
    },

    // Create the module scope and register the declared event handlers.
    // Throws on a load failure (bad source manifest, module-scope error,
    // load budget); the plugin stays installed but disabled.
    enable(id, {host: enableHost = host} = {}) {
      const record = installed.get(id);
      if (!record) throw new ModSandboxError(`プラグインがインストールされていません: ${id}`);
      if (record.enabled) return false;
      const interpreter = createInterpreter({limits: interpreterLimits(cfg)});
      const plugin = record;
      const apiHandle = createPluginApi({
        pluginId: record.id, granted: record.granted,
        accountApproved: record.manifest.accountApproved,
        cloudApproved: record.manifest.cloudApproved,
        host: enableHost, limits: cfg, storage: record.storage,
        invoke: (fn, args) => callInto(plugin, fn, args, cfg.stepsPerTick),
        onPluginError: error => recordError(plugin, error),
      });
      plugin.interpreter = interpreter;
      plugin.instance = {apiHandle};
      try {
        const {scope} = interpreter.run(plugin.program, {api: apiHandle.api, Math: apiHandle.Math}, {maxSteps: cfg.loadMaxSteps});
        const handlers = new Map();
        for (const event of plugin.manifest.events) {
          const fn = scopeLookup(scope, event);
          if (fn && fn.__modKind === 'function') handlers.set(event, fn);
        }
        plugin.instance.handlers = handlers;
        plugin.instance.scope = scope;
        plugin.enabled = true;
        plugin.error = null;
        return true;
      } catch (error) {
        plugin.instance = null;
        plugin.interpreter = null;
        try { apiHandle.dispose(); } catch { /* teardown */ }
        recordError(plugin, error);
        throw error;
      }
    },

    disable(id) {
      const record = installed.get(id);
      if (!record || !record.enabled) return false;
      stopPlugin(record);
      return true;
    },

    uninstall(id) {
      const record = installed.get(id);
      if (!record) return false;
      if (record.enabled) stopPlugin(record);
      installed.delete(id);
      return true;
    },

    // Revocation takes effect on the next API call (contract §5).
    revoke(id, permission) {
      const record = installed.get(id);
      if (!record) throw new ModSandboxError(`プラグインがインストールされていません: ${id}`);
      record.granted = record.granted.filter(item => item !== permission);
      record.instance?.apiHandle.updateGrants({granted: record.granted});
      return [...record.granted];
    },

    // A permission never declared is never granted by any other route.
    grant(id, permission) {
      const record = installed.get(id);
      if (!record) throw new ModSandboxError(`プラグインがインストールされていません: ${id}`);
      if (!record.manifest) throw new ModSandboxError('マニフェストが未確定のプラグインには権限を付与できません。');
      if (!record.manifest.permissions.includes(permission))
        throw new ModUnsupportedError(`宣言されていない権限は付与できません: ${permission}`);
      if (!record.granted.includes(permission)) record.granted.push(permission);
      record.instance?.apiHandle.updateGrants({granted: record.granted});
      return [...record.granted];
    },

    // Re-approve (install/enable flow): recomputes the granted set from
    // the declaration + approval, including the separate account/cloud
    // approvals. Declining account/cloud keeps the plugin running with
    // those calls denied (contract §6).
    setApproved(id, approved = [], separateApproval = {}) {
      const record = installed.get(id);
      if (!record) throw new ModSandboxError(`プラグインがインストールされていません: ${id}`);
      if (!record.manifest) throw new ModSandboxError('マニフェストが未確定のプラグインには承認を設定できません。');
      record.approved = [...approved];
      record.separateApproval = separateApproval;
      record.manifest = validatePluginManifest(
        {id: record.manifest.id, name: record.manifest.name, permissions: record.manifest.permissions,
          events: record.manifest.events, accountReason: record.manifest.accountReason,
          cloudReason: record.manifest.cloudReason}, {separateApproval});
      record.granted = record.manifest.permissions.filter(permission => approved.includes(permission));
      record.instance?.apiHandle.updateGrants({granted: record.granted,
        accountApproved: record.manifest.accountApproved, cloudApproved: record.manifest.cloudApproved});
      return [...record.granted];
    },

    // Deliver one event to every enabled plugin that registered for it,
    // in install order. The payload is frozen once and shared: a plugin
    // cannot mutate host state through it. One plugin's failure never
    // stops the others or the host.
    dispatch(event, payload = {}) {
      if (!PLUGIN_EVENTS.includes(event)) throw new ModUnsupportedError(`不明なイベントです: ${event}`);
      const frozen = freezeSnapshot(payload, event);
      for (const record of [...installed.values()]) {
        if (!record.enabled || !record.instance) continue;
        const fn = record.instance.handlers.get(event);
        if (!fn) continue;
        try { callInto(record, fn, [frozen], cfg.stepsPerTick); }
        catch (error) { recordError(record, error); }
      }
    },

    // Draw rows accumulated by onDraw handlers since the last call,
    // merged in install order. The host paints them after its own
    // drawing (contract §4.1). Call once per onDraw dispatch.
    collectDrawRows() {
      const commands = [];
      let draws = 0;
      for (const record of [...installed.values()]) {
        if (!record.enabled || !record.instance) continue;
        const taken = record.instance.apiHandle.takeDrawRows();
        commands.push(...taken.commands);
        draws += taken.draws;
      }
      return Object.freeze({commands: Object.freeze(commands), draws});
    },

    list() { return [...installed.values()].map(pluginInfo); },
    get(id) { const record = installed.get(id); return record ? pluginInfo(record) : null; },
    hasEnabled() { return [...installed.values()].some(record => record.enabled); },
    errors() { return [...errors]; },
  };
  return manager;
}
