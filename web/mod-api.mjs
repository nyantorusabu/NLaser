// Bounded runtime for the dedicated Ne:Laser Mod API (`rustlaser-ts`).
// The validated AST runs only inside the Mod interpreter; callbacks receive a
// frozen host snapshot, write validated easyRenderer rows, and can never
// reach DOM, network, storage, timers or host JavaScript.
import {ModUnsupportedError, ModSandboxError, ModBudgetError} from './mod-errors.mjs';
import {createInterpreter, nativeFunction, hostObject, createMathObject, toNumber, toStringValue} from './mod-interpreter.mjs';
import {MOD_SANDBOX_PERMISSIONS, MOD_SANDBOX_LIMITS} from './mod-scratch-runtime.mjs';
import {decodeModDrawCommands} from './mod-renderer.mjs';

const ROW_CELLS = 20;
const hexColor = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const row20 = cells => [...cells, ...Array(ROW_CELLS - cells.length).fill('')];
const finiteNumber = (value, label) => {
  const n = toNumber(value);
  if (!Number.isFinite(n)) throw new ModSandboxError(`${label} は有限の数値で指定してください。`);
  return n;
};

export function createApiRuntime(parsed, {permissions = [], limits = {}, host = {}} = {}) {
  if (parsed.language !== 'rustlaser-ts') throw new ModUnsupportedError('専用APIのスクリプトではありません。');
  const cfg = {...MOD_SANDBOX_LIMITS, ...limits};
  const granted = new Set(permissions);
  for (const permission of granted) if (!MOD_SANDBOX_PERMISSIONS.includes(permission))
    throw new ModSandboxError(`不明な権限です: ${permission}`);
  const allowedSounds = new Set(host.allowedSounds ?? []);
  const frame = {
    timeMs: 0, keys: new Set(), mouseX: 0, mouseY: 0, mouseDown: false,
    beat: 0, camera: [0, 0, 0, 0, 0, 0], keysConfig: ['d', 'f', 'j', 'k'],
  };
  const handlers = {start: [], signal: new Map(), frame: []};
  const rows = Array(ROW_CELLS).fill('');
  let effects = {say: [], think: [], audio: [], pen: [], clones: 0, draws: 0};
  let stopped = false, failure = null, totalSteps = 0, started = false;

  function requirePermission(capability, what) {
    if (!granted.has(capability)) throw new ModSandboxError(`sandbox権限がありません: ${capability} (${what})`);
  }
  function checkCallback(value, label) {
    if (!value || value.__modKind !== 'function') throw new ModSandboxError(`${label} には関数が必要です。`);
    return value;
  }

  const draw = hostObject('draw', {
    get(key) {
      if (key === 'line') return nativeFunction('draw.line', args => {
        requirePermission('draw', 'draw.line');
        if (args.length < 6) throw new ModSandboxError('draw.line の引数が足りません。');
        const [x1, y1, x2, y2, width, color] = args;
        const layer = args[6] === undefined ? 0 : finiteNumber(args[6], 'layer');
        if (!hexColor(color)) throw new ModSandboxError('色は #rrggbb で指定してください。');
        appendRow([layer, 1, finiteNumber(x1, 'x1'), finiteNumber(y1, 'y1'), finiteNumber(width, 'width'),
          finiteNumber(x2, 'x2'), finiteNumber(y2, 'y2'), finiteNumber(width, 'width'), color, ...Array(11).fill('')]);
      });
      if (key === 'rect') return nativeFunction('draw.rect', args => {
        requirePermission('draw', 'draw.rect');
        if (args.length < 5) throw new ModSandboxError('draw.rect の引数が足りません。');
        const [x, y, width, height, color] = args;
        const layer = args[5] === undefined ? 0 : finiteNumber(args[5], 'layer');
        if (!hexColor(color)) throw new ModSandboxError('色は #rrggbb で指定してください。');
        appendRow([layer, 4, finiteNumber(x, 'x'), finiteNumber(y, 'y'), finiteNumber(width, 'width'),
          finiteNumber(height, 'height'), color, ...Array(13).fill('')]);
      });
      if (key === 'line3D') return nativeFunction('draw.line3D', args => {
        requirePermission('draw', 'draw.line3D');
        if (args.length < 8) throw new ModSandboxError('draw.line3D の引数が足りません。');
        const [x1, y1, z1, x2, y2, z2, weight, color] = args;
        const layer = args[8] === undefined ? 0 : finiteNumber(args[8], 'layer');
        if (!hexColor(color)) throw new ModSandboxError('色は #rrggbb で指定してください。');
        appendRow([layer, 0, finiteNumber(x1, 'x1'), finiteNumber(y1, 'y1'), finiteNumber(z1, 'z1'),
          finiteNumber(x2, 'x2'), finiteNumber(y2, 'y2'), finiteNumber(z2, 'z2'), finiteNumber(weight, 'weight'), color,
          ...Array(10).fill('')]);
      });
      if (key === 'text' || key === 'image') throw new ModUnsupportedError(`未対応のAPIです: draw.${key}`);
      throw new ModUnsupportedError(`未対応のAPIです: draw.${String(key)}`);
    },
  });

  const audio = hostObject('audio', {
    get(key) {
      if (key === 'play') return nativeFunction('audio.play', args => {
        requirePermission('audio', 'audio.play');
        const name = toStringValue(args[0] ?? '');
        if (!allowedSounds.has(name)) throw new ModSandboxError(`許可されていない音です: ${name}`);
        effects.audio.push({type: 'play', name, untilDone: false});
      });
      if (key === 'stopAll') return nativeFunction('audio.stopAll', () => {
        requirePermission('audio', 'audio.stopAll');
        effects.audio.push({type: 'stopAll'});
      });
      throw new ModUnsupportedError(`未対応のAPIです: audio.${String(key)}`);
    },
  });

  const input = hostObject('input', {
    get(key) {
      if (key === 'isDown') return nativeFunction('input.isDown', args => {
        requirePermission('input', 'input.isDown');
        return frame.keys.has(toStringValue(args[0] ?? '').toLowerCase());
      });
      if (key === 'mouseX') return nativeFunction('input.mouseX', () => { requirePermission('input', 'input.mouseX'); return frame.mouseX; });
      if (key === 'mouseY') return nativeFunction('input.mouseY', () => { requirePermission('input', 'input.mouseY'); return frame.mouseY; });
      if (key === 'mouseDown') return nativeFunction('input.mouseDown', () => { requirePermission('input', 'input.mouseDown'); return frame.mouseDown; });
      throw new ModUnsupportedError(`未対応のAPIです: input.${String(key)}`);
    },
  });

  const hostApi = hostObject('host', {
    get(key) {
      if (key === 'beat') return nativeFunction('host.beat', () => { requirePermission('host', 'host.beat'); return frame.beat; });
      if (key === 'camera') return nativeFunction('host.camera', args => {
        requirePermission('host', 'host.camera');
        const axis = toNumber(args[0]);
        if (!Number.isInteger(axis) || axis < 0 || axis > 5) throw new ModSandboxError('host.camera は 0..5 の軸で指定してください。');
        return frame.camera[axis] ?? 0;
      });
      if (key === 'keys') return nativeFunction('host.keys', () => {
        requirePermission('host', 'host.keys');
        return frame.keysConfig.slice(0, 4);
      });
      throw new ModUnsupportedError(`未対応のAPIです: host.${String(key)}`);
    },
  });

  function appendRow(cells) {
    if ((rows.length + ROW_CELLS) / ROW_CELLS - 1 > cfg.maxDrawRows) throw new ModBudgetError('描画コマンドが上限を超えました。');
    rows.push(...cells);
    effects.draws++;
  }

  const api = {
    onStart: nativeFunction('onStart', args => {
      if (handlers.start.length >= 16) throw new ModBudgetError('onStart の登録数が上限を超えました。');
      handlers.start.push(checkCallback(args[0], 'onStart'));
    }),
    onSignal: nativeFunction('onSignal', args => {
      const signal = toStringValue(args[0] ?? '');
      if (!signal || signal.length > 250) throw new ModSandboxError('onSignal のシグナル名が不正です。');
      const key = signal.toUpperCase();
      const list = handlers.signal.get(key) ?? [];
      if (list.length >= 16) throw new ModBudgetError('onSignal の登録数が上限を超えました。');
      list.push(checkCallback(args[1], 'onSignal'));
      handlers.signal.set(key, list);
    }),
    onFrame: nativeFunction('onFrame', args => {
      if (handlers.frame.length >= 8) throw new ModBudgetError('onFrame の登録数が上限を超えました。');
      handlers.frame.push(checkCallback(args[0], 'onFrame'));
    }),
    stop: nativeFunction('stop', () => { stopped = true; }),
  };

  const bindings = {...api, draw, audio, input, host: hostApi, Math: createMathObject()};
  const imports = {};
  for (const info of parsed.imports) {
    if (info.module !== 'rustlaser' || !Object.hasOwn(bindings, info.imported))
      throw new ModUnsupportedError(`許可されていないAPIです: ${info.module}.${info.imported}`);
    imports[info.local] = bindings[info.imported];
  }
  const interpreter = createInterpreter({limits: {
    maxStepsPerCall: cfg.maxTotalSteps, maxCallDepth: cfg.maxCallDepth, maxLoopIterations: cfg.maxLoopIterations,
    maxArrayLength: cfg.maxListLength, maxObjectKeys: cfg.maxObjectKeys, maxStringLength: cfg.maxStringLength,
  }});
  // Top-level module code runs once; its scope holds persistent let/const state.
  const {scope} = interpreter.run(parsed.program, imports, {maxSteps: Math.min(cfg.maxTotalSteps, 40_000)});

  function makeCallContext() {
    return interpreter.makeContext({maxSteps: cfg.stepsPerTick});
  }
  function guard(fn) {
    if (failure) throw failure;
    try { fn(); }
    catch (error) { failure = error; throw error; }
  }
  function runHandlers(list, argsFor = () => []) {
    for (const handler of list) {
      if (stopped) break;
      const ctx = makeCallContext();
      interpreter.invoke(handler, argsFor(handler), ctx);
      totalSteps += ctx.steps;
      if (totalSteps > cfg.maxTotalSteps) throw new ModBudgetError('Modの総実行ステップ上限を超えました（無限ループの可能性）。');
    }
  }

  function applyFrame(options) {
    if (options.timeMs !== undefined) {
      if (!Number.isFinite(options.timeMs)) throw new ModSandboxError('時刻が不正です。');
      frame.timeMs = options.timeMs;
    } else frame.timeMs += 16;
    if (options.keys !== undefined) {
      if (!Array.isArray(options.keys)) throw new ModSandboxError('キー入力は配列で指定してください。');
      frame.keys = new Set(options.keys.map(key => String(key).toLowerCase()));
    }
    if (options.mouseX !== undefined) frame.mouseX = Number(options.mouseX) || 0;
    if (options.mouseY !== undefined) frame.mouseY = Number(options.mouseY) || 0;
    if (options.mouseDown !== undefined) frame.mouseDown = Boolean(options.mouseDown);
    if (options.beat !== undefined) frame.beat = Number(options.beat) || 0;
    if (options.camera !== undefined) {
      if (!Array.isArray(options.camera) || options.camera.length !== 6) throw new ModSandboxError('camera は6軸の配列で指定してください。');
      frame.camera = options.camera.map(Number);
    }
    if (options.keysConfig !== undefined) {
      if (!Array.isArray(options.keysConfig) || options.keysConfig.length !== 4) throw new ModSandboxError('keysConfig は4キーの配列で指定してください。');
      frame.keysConfig = options.keysConfig.map(String);
    }
  }

  function start(initial = {}) {
    guard(() => {
      stopped = false; started = true; effects = {say: [], think: [], audio: [], pen: [], clones: 0, draws: 0};
      rows.length = ROW_CELLS; rows.fill('');
      applyFrame(initial);
      runHandlers(handlers.start);
    });
    return {threads: handlers.start.length};
  }
  function broadcast(signal) {
    guard(() => {
      if (typeof signal !== 'string' || !signal) throw new ModSandboxError('シグナル名が不正です。');
      runHandlers(handlers.signal.get(signal.toUpperCase()) ?? []);
    });
    return {threads: 1};
  }
  function tick(options = {}) {
    guard(() => {
      effects = {say: [], think: [], audio: [], pen: [], clones: 0, draws: 0};
      applyFrame(options);
      runHandlers(handlers.frame, () => [frame.timeMs]);
    });
    let drawRows;
    try { drawRows = rows.length === ROW_CELLS ? [] : decodeModDrawCommands(rows.slice()); }
    catch (error) { failure = error; throw error; }
    return Object.freeze({
      timeMs: frame.timeMs, steps: 0, activeThreads: 0, clones: 0,
      effects: Object.freeze({
        say: [], think: [], audio: effects.audio.slice(), pen: [], strokes: [], clones: 0, draws: effects.draws,
      }),
      drawRows: Object.freeze(drawRows), drawError: null, stopped,
    });
  }
  function state() {
    return {stopped, failure, activeThreads: 0, clones: 0, totalSteps, started,
      variables: scope.values.size, root: {x: 0, y: 0, direction: 90, size: 100, visible: true, costume: 0, volume: 100}};
  }
  function snapshot() {
    const variables = {};
    for (const [name, value] of scope.values) {
      if (value === null || ['number', 'string', 'boolean', 'undefined'].includes(typeof value)) variables[name] = value;
    }
    return {variables, lists: {}};
  }
  return {start, broadcast, tick, state, snapshot, stop: () => { stopped = true; }, limits: cfg, permissions: [...granted]};
}
