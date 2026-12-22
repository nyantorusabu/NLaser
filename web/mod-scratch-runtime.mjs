// Bounded, permissioned Scratch-block runtime for chart-local Mods (Sprite3
// and TSMod TypeScript lowered to the same Scratch-shaped target). No
// Scratch VM, no eval/new Function, no DOM, network or storage access.
// Unsupported opcodes are rejected at compile time; running scripts are
// driven by generators with per-tick and total step budgets.
import {ModUnsupportedError, ModSandboxError, ModBudgetError} from './mod-errors.mjs';
import {decodeModDrawCommands} from './mod-renderer.mjs';

export const MOD_SANDBOX_LIMITS = Object.freeze({
  stepsPerTick: 5_000, maxTotalSteps: 2_000_000, maxThreads: 64, maxClones: 32,
  maxListLength: 4_000, maxStringLength: 20_000, maxCallDepth: 32, maxBlocks: 4_000,
  maxDrawRows: 512, maxWaitMs: 3_600_000, maxLoopIterations: 2_000, maxObjectKeys: 256,
});

export const MOD_SANDBOX_PERMISSIONS = Object.freeze(['draw', 'audio', 'input', 'clone', 'motion', 'looks', 'host']);

const ROW_CELLS = 20;
const hexColor = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const row20 = cells => [...cells, ...Array(ROW_CELLS - cells.length).fill('')];

export const RUNTIME_OPCODES = Object.freeze({
  core: Object.freeze(new Set([
    'event_whenflagclicked', 'event_whenbroadcastreceived', 'event_whenkeypressed', 'event_broadcast', 'event_broadcastandwait',
    'control_wait', 'control_repeat', 'control_forever', 'control_if', 'control_if_else', 'control_wait_until',
    'control_repeat_until', 'control_stop', 'control_start_as_clone', 'control_create_clone_of', 'control_delete_this_clone',
    'data_setvariableto', 'data_changevariableby', 'data_showvariable', 'data_hidevariable',
    'data_addtolist', 'data_deleteoflist', 'data_deletealloflist', 'data_insertatlist', 'data_replaceitemoflist',
    'data_itemoflist', 'data_itemnumoflist', 'data_lengthoflist', 'data_listcontainsitem', 'data_showlist', 'data_hidelist',
    'data_variable',
    'operator_add', 'operator_subtract', 'operator_multiply', 'operator_divide', 'operator_random', 'operator_gt',
    'operator_lt', 'operator_equals', 'operator_and', 'operator_or', 'operator_not', 'operator_join', 'operator_letter_of',
    'operator_length', 'operator_contains', 'operator_mod', 'operator_round', 'operator_mathop',
    'procedures_definition', 'procedures_prototype', 'procedures_call', 'argument_reporter_string_number', 'argument_reporter_boolean',
  ])),
  motion: Object.freeze(new Set([
    'motion_movesteps', 'motion_turnright', 'motion_turnleft', 'motion_gotoxy', 'motion_goto', 'motion_pointindirection',
    'motion_changexby', 'motion_setx', 'motion_changeyby', 'motion_sety', 'motion_ifonedgebounce', 'motion_setrotationstyle',
    'motion_xposition', 'motion_yposition', 'motion_direction',
  ])),
  looks: Object.freeze(new Set([
    'looks_say', 'looks_sayforsecs', 'looks_think', 'looks_thinkforsecs', 'looks_show', 'looks_hide',
    'looks_switchcostumeto', 'looks_nextcostume', 'looks_changesizeby', 'looks_setsizeto', 'looks_size', 'looks_costumenumbername',
  ])),
  input: Object.freeze(new Set([
    'sensing_keypressed', 'sensing_mousedown', 'sensing_mousex', 'sensing_mousey', 'sensing_timer', 'sensing_resettimer',
  ])),
  audio: Object.freeze(new Set([
    'sound_play', 'sound_playuntildone', 'sound_stopallsounds', 'sound_setvolumeto', 'sound_changevolumeby', 'sound_volume',
  ])),
  draw: Object.freeze(new Set([
    'pen_clear', 'pen_stamp', 'pen_penDown', 'pen_penUp', 'pen_setPenColorToColor', 'pen_changePenSizeBy', 'pen_setPenSizeTo',
  ])),
  clone: Object.freeze(new Set(['control_create_clone_of', 'control_start_as_clone', 'control_delete_this_clone'])),
  shadows: Object.freeze(new Set(['motion_goto_menu', 'control_create_clone_of_menu', 'event_broadcast_menu', 'sound_sounds_menu', 'sensing_keyoptions', 'looks_costume'])),
});

const CAPABILITY_OF = new Map();
for (const [capability, ops] of Object.entries(RUNTIME_OPCODES)) {
  if (capability === 'core' || capability === 'shadows') continue;
  for (const opcode of ops) {
    if (opcode === 'control_create_clone_of' || opcode === 'control_start_as_clone' || opcode === 'control_delete_this_clone') continue; // clone checked separately
    CAPABILITY_OF.set(opcode, capability);
  }
}
const CLONE_OPS = new Set(['control_create_clone_of', 'control_start_as_clone', 'control_delete_this_clone']);
const ALL_OPCODES = new Set([...Object.values(RUNTIME_OPCODES).flatMap(set => [...set])]);
const HAT_OPCODES = new Set(['event_whenflagclicked', 'event_whenbroadcastreceived', 'event_whenkeypressed', 'control_start_as_clone']);
const SUBSTACK_INPUTS = new Set(['SUBSTACK', 'SUBSTACK2']);
const BOOLEAN_INPUTS = new Set(['CONDITION', 'OPERAND', 'OPERAND1', 'OPERAND2']);

export function scratchNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return 0;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}
export function scratchString(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Object.is(value, -0) ? '0' : String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return value === undefined || value === null ? '' : String(value);
}
export function scratchBool(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value);
  if (typeof value === 'string') return value !== '' && value !== '0' && value.toLowerCase() !== 'false';
  return Boolean(value);
}

function fieldValue(block, name) {
  const field = block?.fields?.[name];
  return Array.isArray(field) ? field[0] : field;
}

function primitiveValue(raw) {
  const code = raw[0];
  if (code >= 4 && code <= 8) return Number(raw[1]);
  if (code === 10 || code === 11) return String(raw[1] ?? '');
  if (code === 12) return Object.freeze({__report: true, opcode: '__variable', name: String(raw[1] ?? ''), id: String(raw[2] ?? ''), inputs: {}, fields: {}});
  if (code === 13) return Object.freeze({__report: true, opcode: '__list', name: String(raw[1] ?? ''), id: String(raw[2] ?? ''), inputs: {}, fields: {}});
  throw new ModUnsupportedError(`未対応の値です: ${JSON.stringify(raw)}`);
}

/**
 * Compile a Scratch-shaped sprite target into normalized, validated block IR.
 * Throws ModUnsupportedError for any opcode outside the runtime subset.
 */
export function compileScratchTarget(target, {limits = {}} = {}) {
  const cfg = {...MOD_SANDBOX_LIMITS, ...limits};
  if (!target || typeof target !== 'object' || Array.isArray(target) || target.isStage === true ||
      typeof target.name !== 'string' || !target.blocks || typeof target.blocks !== 'object' || Array.isArray(target.blocks))
    throw new ModUnsupportedError('Sprite3のスプライトデータが不正です。');
  const blocks = target.blocks;
  const entries = Object.keys(blocks).length;
  if (entries > cfg.maxBlocks) throw new ModBudgetError('Sprite3のブロック数が実行上限を超えています。');
  const opcodes = new Set();

  function compileReporter(id, seen) {
    const block = blocks[id];
    if (!block || typeof block !== 'object') throw new ModUnsupportedError(`ブロックが見つかりません: ${id}`);
    if (seen.has(id)) throw new ModUnsupportedError('ブロックの循環参照があります。');
    const opcode = block.opcode;
    if (typeof opcode !== 'string' || !ALL_OPCODES.has(opcode)) throw new ModUnsupportedError(`未対応のブロックです: ${opcode}`);
    if (RUNTIME_OPCODES.shadows.has(opcode)) return shadowValue(block);
    if (HAT_OPCODES.has(opcode) || opcode === 'procedures_definition') throw new ModUnsupportedError(`ここに置けないブロックです: ${opcode}`);
    opcodes.add(opcode);
    const compiled = compileBlock(id, seen, true);
    compiled.__report = true;
    return compiled;
  }

  function shadowValue(block) {
    switch (block.opcode) {
      case 'sensing_keyoptions': return fieldValue(block, 'KEY_OPTION') ?? '';
      case 'sound_sounds_menu': return fieldValue(block, 'SOUND_MENU') ?? '';
      case 'motion_goto_menu': return fieldValue(block, 'TO') ?? '';
      case 'control_create_clone_of_menu': return fieldValue(block, 'CLONE_OPTION') ?? '';
      case 'event_broadcast_menu': return fieldValue(block, 'BROADCAST_OPTION') ?? '';
      case 'looks_costume': return {__report: true, opcode: '__costume', name: fieldValue(block, 'COSTUME') ?? '', inputs: {}, fields: {}};
      default: throw new ModUnsupportedError(`未対応のメニューです: ${block.opcode}`);
    }
  }

  function compileInput(input, seen, subtype) {
    if (!Array.isArray(input)) throw new ModUnsupportedError('ブロックの入力形式が不正です。');
    const shape = input[0];
    if (shape === 1) {
      const value = input[1];
      if (Array.isArray(value)) return primitiveValue(value);
      if (typeof value === 'string') return compileReporter(value, seen);
      throw new ModUnsupportedError('ブロックの入力値が不正です。');
    }
    if (shape === 2) {
      const value = input[1];
      if (subtype === 'substack') {
        if (typeof value !== 'string') throw new ModUnsupportedError('ブロックの入力参照が不正です。');
        return compileStack(value, seen);
      }
      if (Array.isArray(value)) return primitiveValue(value);
      if (typeof value !== 'string') throw new ModUnsupportedError('ブロックの入力参照が不正です。');
      return compileReporter(value, seen);
    }
    if (shape === 3) {
      const value = input[1];
      if (Array.isArray(value)) return primitiveValue(value);
      if (typeof value !== 'string') throw new ModUnsupportedError('ブロックの入力参照が不正です。');
      return compileReporter(value, seen);
    }
    throw new ModUnsupportedError(`未対応の入力形式です: ${shape}`);
  }

  function compileBlock(id, seen, reporterOnly = false) {
    const block = blocks[id];
    if (!block || typeof block !== 'object' || Array.isArray(block)) throw new ModUnsupportedError(`ブロックが見つかりません: ${id}`);
    if (seen.has(id)) throw new ModUnsupportedError('ブロックの循環参照があります。');
    const opcode = block.opcode;
    if (typeof opcode !== 'string' || !ALL_OPCODES.has(opcode)) throw new ModUnsupportedError(`未対応のブロックです: ${opcode}`);
    if (HAT_OPCODES.has(opcode) || opcode === 'procedures_definition') throw new ModUnsupportedError(`ここに置けないブロックです: ${opcode}`);
    opcodes.add(opcode);
    seen.add(id);
    try {
      const inputs = {};
      for (const [name, input] of Object.entries(block.inputs ?? {})) {
        inputs[name] = compileInput(input, seen, SUBSTACK_INPUTS.has(name) ? 'substack' : undefined);
      }
      const node = {opcode, fields: block.fields ?? {}, inputs};
      if (block.mutation && typeof block.mutation === 'object') node.mutation = block.mutation;
      if (!reporterOnly) node.next = block.next ? compileBlock(block.next, seen) : null;
      return node;
    } finally {
      seen.delete(id);
    }
  }

  function compileStack(firstId, seen) {
    const head = compileBlock(firstId, seen);
    return head;
  }

  // Procedure definitions (custom blocks).
  const procedures = new Map();
  for (const [id, block] of Object.entries(blocks)) {
    if (block?.opcode !== 'procedures_definition') continue;
    const protoId = block.inputs?.custom_block?.[1];
    const proto = typeof protoId === 'string' ? blocks[protoId] : null;
    if (!proto || proto.opcode !== 'procedures_prototype' || !proto.mutation) throw new ModUnsupportedError('プロシージャ定義が不正です。');
    const proccode = proto.mutation.proccode;
    if (typeof proccode !== 'string' || !proccode) throw new ModUnsupportedError('プロシージャ名が不正です。');
    if (procedures.has(proccode)) throw new ModUnsupportedError(`プロシージャ名が重複しています: ${proccode}`);
    let argumentIds = [], argumentNames = [];
    try {
      argumentIds = JSON.parse(proto.mutation.argumentids ?? '[]');
      argumentNames = JSON.parse(proto.mutation.argumentnames ?? '[]');
    } catch { throw new ModUnsupportedError('プロシージャの引数定義が不正です。'); }
    if (!Array.isArray(argumentIds) || !Array.isArray(argumentNames) || argumentIds.length !== argumentNames.length)
      throw new ModUnsupportedError('プロシージャの引数定義が不正です。');
    const seen = new Set([id, protoId]);
    const body = block.next ? compileBlock(block.next, seen) : null;
    procedures.set(proccode, {argumentIds, argumentNames, body, warp: proto.mutation.warp === 'true'});
  }

  const scripts = [];
  for (const [id, block] of Object.entries(blocks)) {
    if (!block || block.topLevel !== true || !HAT_OPCODES.has(block.opcode)) continue;
    const seen = new Set([id]);
    const body = block.next ? compileBlock(block.next, seen) : null;
    scripts.push({opcode: block.opcode, fields: block.fields ?? {}, body});
  }

  // Reject any opcode the runtime cannot execute even if unreachable.
  for (const [id, block] of Object.entries(blocks)) {
    if (Array.isArray(block) || block?.shadow === true) continue;
    if (typeof block?.opcode !== 'string' || !ALL_OPCODES.has(block.opcode))
      throw new ModUnsupportedError(`未対応のブロックです: ${block?.opcode}`);
  }

  // Every reachable procedure call must resolve to a local definition or one of
  // the explicitly supported easyRenderer primitives (text/image/add stay off).
  const checked = new Set();
  function validateCalls(node) {
    if (!node || typeof node !== 'object' || checked.has(node)) return;
    checked.add(node);
    if (node.opcode === 'procedures_call') {
      const proccode = node.mutation?.proccode;
      if (typeof proccode !== 'string' || !proccode) throw new ModUnsupportedError('プロシージャ呼び出しが不正です。');
      // A call whose proccode is the original authors' `//` comment marker and
      // is not defined in this sprite is a no-op: real Scratch treats a call
      // to a procedure not defined in the sprite as a no-op at runtime, and
      // such definitions, where present, are always empty-bodied. Any other
      // unresolved procedure still rejects explicitly below.
      if (!procedures.has(proccode) && !/^easyRenderer\.(?:line|rect|line3D)$/.test(proccode) && !proccode.trimStart().startsWith('//'))
        throw new ModUnsupportedError(proccode.startsWith('easyRenderer.')
          ? `未対応の拡張APIです: ${proccode}` : `未対応のプロシージャです: ${proccode}`);
    }
    for (const value of Object.values(node.inputs ?? {})) {
      if (value && typeof value === 'object') validateCalls(value);
    }
    if (node.next) validateCalls(node.next);
  }
  for (const script of scripts) validateCalls(script.body);
  for (const procedure of procedures.values()) validateCalls(procedure.body);

  return {
    name: target.name,
    scripts, procedures, opcodes,
    variables: target.variables ?? {}, lists: target.lists ?? {},
    costumes: Array.isArray(target.costumes) ? target.costumes : [],
    sounds: Array.isArray(target.sounds) ? target.sounds : [],
  };
}

function normalizeGlobals(globals = {}) {
  const variables = new Map(), lists = new Map();
  for (const [id, row] of Object.entries(globals.variables ?? {})) {
    if (!Array.isArray(row)) continue;
    variables.set(id, {name: String(row[0]), value: row[1]});
  }
  for (const [id, row] of Object.entries(globals.lists ?? {})) {
    if (!Array.isArray(row) || !Array.isArray(row[1])) continue;
    lists.set(id, {name: String(row[0]), items: row[1].slice()});
  }
  if (![...lists.values()].some(row => row.name === 'easyRenderer')) {
    lists.set('easyRenderer', {name: 'easyRenderer', items: Array(ROW_CELLS).fill('')});
  }
  for (const row of lists.values()) row.items = row.items; // kept mutable
  return {variables, lists};
}

function emptyEffects() {
  return {say: [], think: [], audio: [], pen: [], clones: 0, draws: 0};
}

export function createScratchSandbox(target, {permissions = [], limits = {}, globals = {}, host = {}} = {}) {
  const program = target?.scripts ? target : compileScratchTarget(target, {limits});
  const cfg = {...MOD_SANDBOX_LIMITS, ...limits};
  const granted = new Set(permissions);
  for (const permission of granted) {
    if (!MOD_SANDBOX_PERMISSIONS.includes(permission))
      throw new ModSandboxError(`不明な権限です: ${permission}`);
  }
  const shared = normalizeGlobals(globals);
  const allowedSounds = new Set(host.allowedSounds ?? []);
  const rng = typeof host.rng === 'function' ? host.rng : Math.random;
  const frame = {timeMs: 0, keys: new Set(), previousKeys: new Set(), mouseX: 0, mouseY: 0, mouseDown: false};
  let timerOrigin = 0;
  let stopped = false, failure = null, totalSteps = 0, nextThreadId = 0, nextInstanceId = 0, framesCompleted = 0;
  let effects = emptyEffects();
  const threads = [];
  const pen = {down: false, color: '#000000', size: 1, strokes: []};
  // Monitor visibility (HOW2): names shown by data_showvariable/data_showlist.
  const monitors = {variables: new Set(), lists: new Set()};

  const variablesOf = target.variables && typeof target.variables === 'object' ? target.variables : {};
  const listsOf = target.lists && typeof target.lists === 'object' ? target.lists : {};
  const root = {
    id: 0, isClone: false, deleted: false, name: program.name,
    variables: new Map(Object.entries(variablesOf).map(([id, row]) => [id, {name: String(row[0]), value: row[1]}])),
    lists: new Map(Object.entries(listsOf).map(([id, row]) => [id, {name: String(row[0]), items: Array.isArray(row[1]) ? row[1].slice() : []}])),
    x: 0, y: 0, direction: 90, size: 100, visible: true, costume: 0, volume: 100, rotationStyle: 'all around',
  };
  const instances = [root];
  let currentInstance = root;

  function requirePermission(capability, what) {
    if (!granted.has(capability)) throw new ModSandboxError(`sandbox権限がありません: ${capability} (${what})`);
  }

  // ---- variable / list helpers ----
  function findVariable(instance, field) {
    if (!Array.isArray(field)) throw new ModSandboxError('変数フィールドが不正です。');
    const [name, id] = field;
    const local = instance.variables.get(id ?? '');
    if (local) return local;
    for (const row of instance.variables.values()) if (row.name === name) return row;
    if (shared.variables.has(id)) return shared.variables.get(id);
    for (const row of shared.variables.values()) if (row.name === name) return row;
    throw new ModSandboxError(`未定義の変数です: ${name}`);
  }
  function findList(instance, field) {
    if (!Array.isArray(field)) throw new ModSandboxError('リストフィールドが不正です。');
    const [name, id] = field;
    const local = instance.lists.get(id ?? '');
    if (local) return local;
    for (const row of instance.lists.values()) if (row.name === name) return row;
    if (shared.lists.has(id)) return shared.lists.get(id);
    for (const row of shared.lists.values()) if (row.name === name) return row;
    throw new ModSandboxError(`未定義のリストです: ${field?.[0]}`);
  }
  // Original easyRenderer list may be addressed by its Scratch id 'e' or name.
  function findOutputList() {
    for (const row of shared.lists.values()) if (row.name === 'easyRenderer') return row;
    throw new ModSandboxError('easyRenderer リストがありません。');
  }
  function checkListWrite(instance, field) {
    const list = findList(instance, field);
    if (list.name === 'easyRenderer') requirePermission('draw', 'easyRenderer');
    return list;
  }
  function capList(list, length) {
    if (length > cfg.maxListLength) throw new ModBudgetError('リストの長さが上限を超えました。');
    if (list.name === 'easyRenderer' && length > ROW_CELLS * (1 + cfg.maxDrawRows))
      throw new ModBudgetError('描画コマンドが上限を超えました。');
  }

  // ---- reporter evaluation ----
  function evalInput(thread, node, name) {
    const value = node.inputs[name];
    if (value === undefined) return '';
    return reporterValue(thread, value);
  }
  function reporterValue(thread, value) {
    if (value === null || typeof value !== 'object') return value;
    if (value.__report) {
      if (value.opcode === '__variable') return findVariable(thread.instance, [value.name, value.id]).value;
      if (value.opcode === '__list') return findList(thread.instance, [value.name, value.id]).items.map(scratchString).join('');
      if (value.opcode === '__costume') return value.name;
      return reporter(thread, value);
    }
    return value;
  }

  function reporter(thread, node) {
    chargeThread(thread);
    const op = node.opcode;
    if (op === 'data_variable') return findVariable(thread.instance, node.fields.VARIABLE).value;
    if (op === 'data_itemoflist') {
      const list = findList(thread.instance, node.fields.LIST);
      const index = Math.floor(scratchNumber(evalInput(thread, node, 'INDEX')));
      return index >= 1 && index <= list.items.length ? list.items[index - 1] : '';
    }
    if (op === 'data_itemnumoflist') {
      const list = findList(thread.instance, node.fields.LIST);
      const target = scratchString(evalInput(thread, node, 'ITEM'));
      const index = list.items.findIndex(item => scratchString(item) === target);
      return index + 1;
    }
    if (op === 'data_lengthoflist') return findList(thread.instance, node.fields.LIST).items.length;
    if (op === 'data_listcontainsitem') {
      const list = findList(thread.instance, node.fields.LIST);
      const target = scratchString(evalInput(thread, node, 'ITEM'));
      return list.items.some(item => scratchString(item) === target);
    }
    if (op === 'operator_add') return scratchNumber(evalInput(thread, node, 'NUM1')) + scratchNumber(evalInput(thread, node, 'NUM2'));
    if (op === 'operator_subtract') return scratchNumber(evalInput(thread, node, 'NUM1')) - scratchNumber(evalInput(thread, node, 'NUM2'));
    if (op === 'operator_multiply') return scratchNumber(evalInput(thread, node, 'NUM1')) * scratchNumber(evalInput(thread, node, 'NUM2'));
    if (op === 'operator_divide') return scratchNumber(evalInput(thread, node, 'NUM1')) / scratchNumber(evalInput(thread, node, 'NUM2'));
    if (op === 'operator_mod') {
      const a = scratchNumber(evalInput(thread, node, 'NUM1')), b = scratchNumber(evalInput(thread, node, 'NUM2'));
      return b === 0 ? 0 : ((a % b) + b) % b;
    }
    if (op === 'operator_round') return Math.round(scratchNumber(evalInput(thread, node, 'NUM')));
    if (op === 'operator_mathop') {
      const operator = fieldValue(node, 'OPERATOR');
      const n = scratchNumber(evalInput(thread, node, 'NUM'));
      const rad = n * Math.PI / 180;
      switch (operator) {
        case 'abs': return Math.abs(n); case 'floor': return Math.floor(n); case 'ceiling': return Math.ceil(n);
        case 'sqrt': return Math.sqrt(n); case 'sin': return Math.sin(rad); case 'cos': return Math.cos(rad);
        case 'tan': return Math.tan(rad); case 'asin': return Math.asin(n) * 180 / Math.PI;
        case 'acos': return Math.acos(n) * 180 / Math.PI; case 'atan': return Math.atan(n) * 180 / Math.PI;
        case 'ln': return Math.log(n); case 'log': return Math.log10(n);
        case 'e ^': return Math.exp(n); case '10 ^': return Math.pow(10, n);
        default: throw new ModUnsupportedError(`未対応のmathopです: ${operator}`);
      }
    }
    if (op === 'operator_random') {
      const from = scratchNumber(evalInput(thread, node, 'FROM')), to = scratchNumber(evalInput(thread, node, 'TO'));
      const low = Math.min(from, to), high = Math.max(from, to);
      if (Number.isInteger(from) && Number.isInteger(to)) return low + Math.floor(rng() * (high - low + 1));
      return low + rng() * (high - low);
    }
    if (op === 'operator_gt') return compareScratch(evalInput(thread, node, 'OPERAND1'), evalInput(thread, node, 'OPERAND2')) > 0;
    if (op === 'operator_lt') return compareScratch(evalInput(thread, node, 'OPERAND1'), evalInput(thread, node, 'OPERAND2')) < 0;
    if (op === 'operator_equals') return compareScratch(evalInput(thread, node, 'OPERAND1'), evalInput(thread, node, 'OPERAND2')) === 0;
    if (op === 'operator_and') return scratchBool(evalInput(thread, node, 'OPERAND1')) && scratchBool(evalInput(thread, node, 'OPERAND2'));
    if (op === 'operator_or') return scratchBool(evalInput(thread, node, 'OPERAND1')) || scratchBool(evalInput(thread, node, 'OPERAND2'));
    if (op === 'operator_not') return !scratchBool(evalInput(thread, node, 'OPERAND'));
    if (op === 'operator_join') {
      const text = scratchString(evalInput(thread, node, 'STRING1')) + scratchString(evalInput(thread, node, 'STRING2'));
      if (text.length > cfg.maxStringLength) throw new ModBudgetError('文字列の長さが上限を超えました。');
      return text;
    }
    if (op === 'operator_letter_of') {
      const text = scratchString(evalInput(thread, node, 'STRING'));
      const index = Math.floor(scratchNumber(evalInput(thread, node, 'LETTER')));
      return index >= 1 && index <= text.length ? text[index - 1] : '';
    }
    if (op === 'operator_length') return scratchString(evalInput(thread, node, 'STRING')).length;
    if (op === 'operator_contains') return scratchString(evalInput(thread, node, 'STRING1')).toLowerCase().includes(scratchString(evalInput(thread, node, 'STRING2')).toLowerCase());
    if (op === 'argument_reporter_string_number') {
      const frame = thread.frames.at(-1);
      const name = fieldValue(node, 'VALUE');
      return frame && frame.has(name) ? frame.get(name) : '';
    }
    if (op === 'argument_reporter_boolean') {
      const frame = thread.frames.at(-1);
      const name = fieldValue(node, 'VALUE');
      return frame && frame.has(name) ? scratchBool(frame.get(name)) : false;
    }
    if (op === 'motion_xposition') { requirePermission('motion', op); return thread.instance.x; }
    if (op === 'motion_yposition') { requirePermission('motion', op); return thread.instance.y; }
    if (op === 'motion_direction') { requirePermission('motion', op); return thread.instance.direction; }
    if (op === 'looks_size') { requirePermission('looks', op); return thread.instance.size; }
    if (op === 'looks_costumenumbername') {
      requirePermission('looks', op);
      const which = fieldValue(node, 'NUMBER_NAME') === 'name' ? 'name' : 'number';
      const costume = program.costumes[thread.instance.costume];
      return which === 'name' ? (costume?.name ?? '') : thread.instance.costume + 1;
    }
    if (op === 'sound_volume') { requirePermission('audio', op); return thread.instance.volume; }
    if (op === 'sensing_keypressed') {
      requirePermission('input', op);
      const key = scratchString(evalInput(thread, node, 'KEY_OPTION')).toLowerCase();
      return frame.keys.has(key);
    }
    if (op === 'sensing_mousedown') { requirePermission('input', op); return frame.mouseDown; }
    if (op === 'sensing_mousex') { requirePermission('input', op); return frame.mouseX; }
    if (op === 'sensing_mousey') { requirePermission('input', op); return frame.mouseY; }
    if (op === 'sensing_timer') { requirePermission('input', op); return Math.max(0, (frame.timeMs - timerOrigin) / 1000); }
    throw new ModUnsupportedError(`未対応のレポーターです: ${op}`);
  }

  function compareScratch(a, b) {
    const as = scratchString(a), bs = scratchString(b);
    const an = as.trim() === '' ? NaN : Number(as), bn = bs.trim() === '' ? NaN : Number(bs);
    if (as.trim() !== '' && bs.trim() !== '' && !Number.isNaN(an) && !Number.isNaN(bn)) return an < bn ? -1 : (an > bn ? 1 : 0);
    const al = as.toLowerCase(), bl = bs.toLowerCase();
    return al < bl ? -1 : (al > bl ? 1 : 0);
  }

  // ---- statements ----
  function chargeThread(thread) {
    thread.sliceSteps++;
    thread.totalSteps++;
    totalSteps++;
    if (thread.totalSteps > cfg.maxTotalSteps)
      throw new ModBudgetError('Modの総実行ステップ上限を超えました（無限ループの可能性）。');
  }

  function requireCapability(op) {
    if (CLONE_OPS.has(op)) { requirePermission('clone', op); return; }
    const capability = CAPABILITY_OF.get(op);
    if (capability) requirePermission(capability, op);
  }

  function procedureCall(thread, node, callArgs) {
    const proccode = node.mutation?.proccode;
    if (typeof proccode !== 'string') throw new ModUnsupportedError('プロシージャ呼び出しが不正です。');
    // A local definition wins over the extension of the same name: the
    // tutorial defines easyRenderer.text/image/add locally as wrappers
    // around the local easyRenderer.add, and those must run, not reject.
    const procedure = program.procedures.get(proccode);
    if (procedure) {
      if (thread.frames.length >= cfg.maxCallDepth) throw new ModBudgetError('プロシージャ呼び出しの深さ上限を超えました。');
      let ids = [];
      try { ids = JSON.parse(node.mutation.argumentids ?? '[]'); } catch { throw new ModUnsupportedError('プロシージャ引数が不正です。'); }
      const bindings = new Map();
      procedure.argumentNames.forEach((name, index) => {
        const id = ids[index], raw = id ? node.inputs[id] : undefined;
        bindings.set(name, raw === undefined ? '' : reporterValue(thread, raw));
      });
      thread.frames.push(bindings);
      if (procedure.warp) thread.warpDepth++;
      // An empty-bodied local procedure still returns its (null) body here:
      // the caller must pop the frame and unwind the warp depth for it, so
      // the return is never confused with an extension or `//` no-op.
      return {body: procedure.body, warp: procedure.warp};
    }
    if (proccode.startsWith('easyRenderer.')) return extensionCall(thread, proccode, node);
    if (proccode.trimStart().startsWith('//')) return null; // comment call: no-op
    throw new ModUnsupportedError(`未対応のプロシージャです: ${proccode}`);
  }

  function extensionCall(thread, proccode, node) {
    requirePermission('draw', proccode);
    let ids = [];
    try { ids = JSON.parse(node.mutation.argumentids ?? '[]'); } catch { throw new ModUnsupportedError('拡張API引数が不正です。'); }
    const args = ids.map(id => node.inputs[id] === undefined ? '' : scratchStringOrNumber(reporterValue(thread, node.inputs[id])));
    const out = findOutputList();
    const appendRow = cells => {
      capList(out, out.items.length + ROW_CELLS);
      out.items.push(...row20(cells));
      effects.draws++;
    };
    const method = proccode.slice('easyRenderer.'.length);
    const color = value => {
      if (!hexColor(value)) throw new ModSandboxError(`色は #rrggbb で指定してください: ${value}`);
      return value;
    };
    if (method === 'add') throw new ModUnsupportedError('未対応の拡張APIです: easyRenderer.add');
    if (method === 'text' || method === 'image') throw new ModUnsupportedError(`未対応の拡張APIです: easyRenderer.${method}`);
    if (method === 'line') {
      if (args.length < 6) throw new ModSandboxError('easyRenderer.line の引数が足りません。');
      const [x1, y1, x2, y2, width, c] = args.map(scratchNumber);
      appendRow([0, 1, x1, y1, width, x2, y2, width, color(args[5]), ...Array(11).fill('')]);
      return null;
    }
    if (method === 'rect') {
      if (args.length < 5) throw new ModSandboxError('easyRenderer.rect の引数が足りません。');
      const [x, y, w, h] = args.map(scratchNumber);
      appendRow([0, 4, x, y, w, h, color(args[4]), ...Array(13).fill('')]);
      return null;
    }
    if (method === 'line3D') {
      if (args.length < 8) throw new ModSandboxError('easyRenderer.line3D の引数が足りません。');
      const [x1, y1, z1, x2, y2, z2, weight] = args.map(scratchNumber);
      appendRow([0, 0, x1, y1, z1, x2, y2, z2, weight, color(args[7]), ...Array(10).fill('')]);
      return null;
    }
    throw new ModUnsupportedError(`未対応の拡張APIです: easyRenderer.${method}`);
  }
  function scratchStringOrNumber(v) { return typeof v === 'number' ? v : scratchString(v); }

  function* runStack(thread, node) {
    for (let current = node; current; current = current.next) {
      const flow = yield* runStatement(thread, current);
      if (flow === 'stop') return 'stop';
    }
    return null;
  }

  function* runStatement(thread, node) {
    chargeThread(thread);
    const op = node.opcode;
    if (op === 'control_repeat') {
      const times = Math.max(0, Math.floor(scratchNumber(evalInput(thread, node, 'TIMES'))));
      for (let i = 0; i < times; i++) {
        const flow = yield* runStack(thread, node.inputs.SUBSTACK);
        if (flow === 'stop') return 'stop';
        // Inside a warp procedure loop iterations do not yield (Scratch warp
        // runs the whole procedure in one frame). The per-tick step cap still
        // yields as an escape hatch so a long warp cannot hang the page.
        if (thread.warpDepth === 0 || thread.sliceSteps >= cfg.stepsPerTick) yield {kind: 'yield'};
        if (thread.instance.deleted) return 'stop';
      }
      return null;
    }
    if (op === 'control_forever') {
      for (;;) {
        const flow = yield* runStack(thread, node.inputs.SUBSTACK);
        if (flow === 'stop') return 'stop';
        framesCompleted++;
        if (thread.warpDepth === 0 || thread.sliceSteps >= cfg.stepsPerTick) yield {kind: 'yield'};
        if (thread.instance.deleted) return 'stop';
      }
    }
    if (op === 'control_if') {
      if (scratchBool(evalInput(thread, node, 'CONDITION'))) return yield* runStack(thread, node.inputs.SUBSTACK);
      return null;
    }
    if (op === 'control_if_else') {
      return yield* runStack(thread, scratchBool(evalInput(thread, node, 'CONDITION')) ? node.inputs.SUBSTACK : node.inputs.SUBSTACK2);
    }
    if (op === 'control_repeat_until') {
      while (!scratchBool(evalInput(thread, node, 'CONDITION'))) {
        const flow = yield* runStack(thread, node.inputs.SUBSTACK);
        if (flow === 'stop') return 'stop';
        if (thread.warpDepth === 0 || thread.sliceSteps >= cfg.stepsPerTick) yield {kind: 'yield'};
        if (thread.instance.deleted) return 'stop';
      }
      return null;
    }
    if (op === 'control_wait_until') {
      while (!scratchBool(evalInput(thread, node, 'CONDITION'))) {
        yield {kind: 'yield'};
        if (thread.instance.deleted) return 'stop';
      }
      return null;
    }
    if (op === 'control_wait') {
      const seconds = scratchNumber(evalInput(thread, node, 'DURATION'));
      const ms = Math.min(cfg.maxWaitMs, Math.max(0, seconds * 1000));
      yield {kind: 'wait', ms};
      return null;
    }
    if (op === 'control_stop') {
      const option = fieldValue(node, 'STOP_OPTION');
      if (option === 'all') { stopAll(); return 'stop'; }
      if (option === 'this script') { thread.done = true; return 'stop'; }
      if (option === 'other scripts in sprite') {
        for (const other of threads) if (other !== thread && other.instance === thread.instance) other.done = true;
        return null;
      }
      throw new ModUnsupportedError(`未対応の停止指定です: ${option}`);
    }
    if (op === 'event_broadcast' || op === 'event_broadcastandwait') {
      const signal = scratchString(evalInput(thread, node, 'BROADCAST_INPUT'));
      const started = queueBroadcast(signal);
      if (op === 'event_broadcastandwait' && started.length) {
        yield {kind: 'waitThreads', threads: started};
      }
      return null;
    }
    if (op === 'control_create_clone_of') {
      requirePermission('clone', op);
      const option = scratchString(evalInput(thread, node, 'CLONE_OPTION'));
      const source = option === '_myself_' ? thread.instance : instances.find(inst => !inst.deleted && inst.name === option);
      if (!source) throw new ModSandboxError(`クローンの対象が見つかりません: ${option}`);
      if (instances.filter(inst => !inst.deleted).length > cfg.maxClones)
        throw new ModBudgetError('クローンの上限を超えました。');
      const clone = cloneInstance(source);
      clone.id = ++nextInstanceId;
      instances.push(clone);
      effects.clones++;
      for (const script of program.scripts) {
        if (script.opcode === 'control_start_as_clone') queueThread(script, clone);
      }
      return null;
    }
    if (op === 'control_delete_this_clone') {
      requirePermission('clone', op);
      if (thread.instance.isClone) {
        thread.instance.deleted = true;
        for (const other of threads) if (other.instance === thread.instance) other.done = true;
        return 'stop';
      }
      return null;
    }
    if (op === 'data_setvariableto') {
      findVariable(thread.instance, node.fields.VARIABLE).value = evalInput(thread, node, 'VALUE');
      return null;
    }
    if (op === 'data_changevariableby') {
      const row = findVariable(thread.instance, node.fields.VARIABLE);
      row.value = scratchNumber(row.value) + scratchNumber(evalInput(thread, node, 'VALUE'));
      return null;
    }
    if (op === 'data_showvariable' || op === 'data_hidevariable' || op === 'data_showlist' || op === 'data_hidelist') {
      // Monitor visibility is host UI state; validate references exist.
      if (op.endsWith('variable')) {
        const row = findVariable(thread.instance, node.fields.VARIABLE);
        if (op === 'data_showvariable') monitors.variables.add(row.name);
        else monitors.variables.delete(row.name);
      } else {
        const row = findList(thread.instance, node.fields.LIST);
        if (op === 'data_showlist') monitors.lists.add(row.name);
        else monitors.lists.delete(row.name);
      }
      return null;
    }
    if (op === 'data_addtolist') {
      const list = checkListWrite(thread.instance, node.fields.LIST);
      capList(list, list.items.length + 1);
      list.items.push(evalInput(thread, node, 'ITEM'));
      return null;
    }
    if (op === 'data_deleteoflist') {
      const list = checkListWrite(thread.instance, node.fields.LIST);
      const index = Math.floor(scratchNumber(evalInput(thread, node, 'INDEX')));
      if (index >= 1 && index <= list.items.length) list.items.splice(index - 1, 1);
      return null;
    }
    if (op === 'data_deletealloflist') {
      const list = checkListWrite(thread.instance, node.fields.LIST);
      list.items.length = list.name === 'easyRenderer' ? ROW_CELLS : 0;
      if (list.name === 'easyRenderer') list.items.fill('');
      return null;
    }
    if (op === 'data_insertatlist') {
      const list = checkListWrite(thread.instance, node.fields.LIST);
      const index = Math.floor(scratchNumber(evalInput(thread, node, 'INDEX')));
      capList(list, list.items.length + 1);
      const at = Math.min(Math.max(index - 1, 0), list.items.length);
      list.items.splice(at, 0, evalInput(thread, node, 'ITEM'));
      return null;
    }
    if (op === 'data_replaceitemoflist') {
      const list = checkListWrite(thread.instance, node.fields.LIST);
      const index = Math.floor(scratchNumber(evalInput(thread, node, 'INDEX')));
      if (index < 1) return null;
      capList(list, Math.max(list.items.length, index));
      while (list.items.length < index) list.items.push('');
      list.items[index - 1] = evalInput(thread, node, 'ITEM');
      return null;
    }
    if (op === 'procedures_call') {
      const call = procedureCall(thread, node);
      if (call === null) return null; // extension call executed directly, or a `//` comment call
      try {
        return yield* runStack(thread, call.body);
      } finally {
        thread.frames.pop();
        if (call.warp) thread.warpDepth--;
      }
    }
    requireCapability(op);
    if (op === 'motion_movesteps') { moveSteps(thread.instance, scratchNumber(evalInput(thread, node, 'STEPS'))); return null; }
    if (op === 'motion_turnright') { thread.instance.direction = wrapDirection(thread.instance.direction + scratchNumber(evalInput(thread, node, 'DEGREES'))); return null; }
    if (op === 'motion_turnleft') { thread.instance.direction = wrapDirection(thread.instance.direction - scratchNumber(evalInput(thread, node, 'DEGREES'))); return null; }
    if (op === 'motion_gotoxy') { thread.instance.x = clampStage(scratchNumber(evalInput(thread, node, 'X'))); thread.instance.y = clampStage(scratchNumber(evalInput(thread, node, 'Y'))); return null; }
    if (op === 'motion_goto') {
      const target = scratchString(evalInput(thread, node, 'TO'));
      if (target === '_mouse_') { thread.instance.x = clampStage(frame.mouseX - 240); thread.instance.y = clampStage(180 - frame.mouseY); }
      else if (target === '_random_') { thread.instance.x = Math.round(rng() * 480 - 240); thread.instance.y = Math.round(rng() * 360 - 180); }
      else throw new ModUnsupportedError(`未対応の goto 対象です: ${target}`);
      return null;
    }
    if (op === 'motion_changexby') { thread.instance.x = clampStage(thread.instance.x + scratchNumber(evalInput(thread, node, 'DX'))); return null; }
    if (op === 'motion_changeyby') { thread.instance.y = clampStage(thread.instance.y + scratchNumber(evalInput(thread, node, 'DY'))); return null; }
    if (op === 'motion_setx') { thread.instance.x = clampStage(scratchNumber(evalInput(thread, node, 'X'))); return null; }
    if (op === 'motion_sety') { thread.instance.y = clampStage(scratchNumber(evalInput(thread, node, 'Y'))); return null; }
    if (op === 'motion_pointindirection') { thread.instance.direction = wrapDirection(scratchNumber(evalInput(thread, node, 'DIRECTION'))); return null; }
    if (op === 'motion_ifonedgebounce') {
      const inst = thread.instance;
      if (inst.x > 240 || inst.x < -240) { inst.x = clampStage(inst.x); inst.direction = wrapDirection(180 - inst.direction); }
      if (inst.y > 180 || inst.y < -180) { inst.y = clampStage(inst.y); inst.direction = wrapDirection(-inst.direction); }
      return null;
    }
    if (op === 'motion_setrotationstyle') {
      const style = fieldValue(node, 'STYLE');
      if (!['left-right', "don't rotate", 'all around'].includes(style)) throw new ModUnsupportedError(`未対応の回転スタイルです: ${style}`);
      thread.instance.rotationStyle = style;
      return null;
    }
    if (op === 'looks_say' || op === 'looks_think') {
      const text = scratchString(evalInput(thread, node, 'MESSAGE'));
      (op === 'looks_say' ? effects.say : effects.think).push(text);
      return null;
    }
    if (op === 'looks_sayforsecs' || op === 'looks_thinkforsecs') {
      const text = scratchString(evalInput(thread, node, 'MESSAGE'));
      (op === 'looks_sayforsecs' ? effects.say : effects.think).push(text);
      yield {kind: 'wait', ms: Math.min(cfg.maxWaitMs, Math.max(0, scratchNumber(evalInput(thread, node, 'SECS')) * 1000))};
      return null;
    }
    if (op === 'looks_show') { thread.instance.visible = true; return null; }
    if (op === 'looks_hide') { thread.instance.visible = false; return null; }
    if (op === 'looks_switchcostumeto') {
      const wanted = scratchString(evalInput(thread, node, 'COSTUME'));
      const index = program.costumes.findIndex(costume => costume.name === wanted);
      const number = Math.floor(Number(wanted));
      if (index >= 0) thread.instance.costume = index;
      else if (Number.isInteger(number) && number >= 1 && number <= program.costumes.length) thread.instance.costume = number - 1;
      else throw new ModSandboxError(`コスチュームが見つかりません: ${wanted}`);
      return null;
    }
    if (op === 'looks_nextcostume') {
      if (program.costumes.length) thread.instance.costume = (thread.instance.costume + 1) % program.costumes.length;
      return null;
    }
    if (op === 'looks_changesizeby') { thread.instance.size = clampSize(thread.instance.size + scratchNumber(evalInput(thread, node, 'CHANGE'))); return null; }
    if (op === 'looks_setsizeto') { thread.instance.size = clampSize(scratchNumber(evalInput(thread, node, 'SIZE'))); return null; }
    if (op === 'sensing_resettimer') { timerOrigin = frame.timeMs; return null; }
    if (op === 'sound_play' || op === 'sound_playuntildone') {
      const name = scratchString(evalInput(thread, node, 'SOUND_MENU'));
      if (!allowedSounds.has(name)) throw new ModSandboxError(`許可されていない音です: ${name}`);
      const untilDone = op === 'sound_playuntildone';
      effects.audio.push({type: 'play', name, untilDone});
      if (untilDone) {
        const duration = typeof host.soundDurationMs === 'function' ? host.soundDurationMs(name) : 0;
        yield {kind: 'wait', ms: Math.min(cfg.maxWaitMs, Math.max(0, Number(duration) || 0))};
      }
      return null;
    }
    if (op === 'sound_stopallsounds') { effects.audio.push({type: 'stopAll'}); return null; }
    if (op === 'sound_setvolumeto') { thread.instance.volume = clampVolume(scratchNumber(evalInput(thread, node, 'VOLUME'))); return null; }
    if (op === 'sound_changevolumeby') { thread.instance.volume = clampVolume(thread.instance.volume + scratchNumber(evalInput(thread, node, 'VOLUME'))); return null; }
    if (op === 'pen_clear') { pen.strokes.length = 0; effects.pen.push({type: 'clear'}); return null; }
    if (op === 'pen_penDown') { pen.down = true; effects.pen.push({type: 'down'}); return null; }
    if (op === 'pen_penUp') { pen.down = false; effects.pen.push({type: 'up'}); return null; }
    if (op === 'pen_stamp') { effects.pen.push({type: 'stamp', x: thread.instance.x, y: thread.instance.y, costume: thread.instance.costume}); return null; }
    if (op === 'pen_setPenColorToColor') {
      const color = scratchString(evalInput(thread, node, 'COLOR'));
      if (!hexColor(color)) throw new ModSandboxError(`色は #rrggbb で指定してください: ${color}`);
      pen.color = color; effects.pen.push({type: 'color', color});
      return null;
    }
    if (op === 'pen_changePenSizeBy') { pen.size = Math.max(0.1, pen.size + scratchNumber(evalInput(thread, node, 'SIZE'))); return null; }
    if (op === 'pen_setPenSizeTo') { pen.size = Math.max(0.1, scratchNumber(evalInput(thread, node, 'SIZE'))); return null; }
    throw new ModUnsupportedError(`未対応のブロックです: ${op}`);
  }

  // ---- threading ----
  function moveSteps(instance, steps) {
    const before = [instance.x, instance.y];
    const radians = (90 - instance.direction) * Math.PI / 180;
    instance.x = clampStage(instance.x + Math.cos(radians) * steps);
    instance.y = clampStage(instance.y + Math.sin(radians) * steps);
    if (pen.down) pen.strokes.push({from: before, to: [instance.x, instance.y], color: pen.color, size: pen.size});
  }
  const clampStage = n => Math.max(-4000, Math.min(4000, n));
  const wrapDirection = n => { let d = ((n % 360) + 360) % 360; if (d > 180) d -= 360; return d; };
  const clampSize = n => Math.max(0, Math.min(1000, n));
  const clampVolume = n => Math.max(0, Math.min(100, n));

  function queueThread(script, instance) {
    if (threads.filter(thread => !thread.done).length >= cfg.maxThreads)
      throw new ModBudgetError('同時に動くスクリプトが上限を超えました。');
    const thread = {
      id: ++nextThreadId, script, instance, done: false, sliceSteps: 0, totalSteps: 0,
      waitUntilMs: null, waitFor: null, frames: [], warpDepth: 0,
    };
    thread.gen = runStack(thread, script.body);
    threads.push(thread);
    return thread;
  }
  function queueBroadcast(signal) {
    const upper = signal.toUpperCase();
    const started = [];
    for (const instance of [...instances]) {
      if (instance.deleted) continue;
      for (const script of program.scripts) {
        if (script.opcode !== 'event_whenbroadcastreceived') continue;
        if (scratchString(fieldValue(script, 'BROADCAST_OPTION')).toUpperCase() === upper) {
          started.push(queueThread(script, instance));
        }
      }
    }
    return started;
  }
  function cloneInstance(source) {
    const clone = {
      id: 0, isClone: true, deleted: false, name: source.name,
      variables: new Map([...source.variables].map(([id, row]) => [id, {name: row.name, value: row.value}])),
      lists: new Map([...source.lists].map(([id, row]) => [id, {name: row.name, items: row.items.slice()}])),
      x: source.x, y: source.y, direction: source.direction, size: source.size,
      visible: source.visible, costume: source.costume, volume: source.volume, rotationStyle: source.rotationStyle,
    };
    return clone;
  }
  function stopAll() {
    for (const thread of threads) thread.done = true;
    threads.length = 0;
    stopped = true;
  }
  function fail(error) {
    failure = error;
    for (const thread of threads) thread.done = true;
    threads.length = 0;
  }

  function resetForStart() {
    if (failure) throw failure;
    stopped = false;
    framesCompleted = 0;
    monitors.variables.clear(); monitors.lists.clear();
    threads.length = 0;
    instances.length = 0; instances.push(root);
    root.deleted = false;
    root.variables = new Map(Object.entries(variablesOf).map(([id, row]) => [id, {name: String(row[0]), value: row[1]}]));
    root.lists = new Map(Object.entries(listsOf).map(([id, row]) => [id, {name: String(row[0]), items: Array.isArray(row[1]) ? row[1].slice() : []}]));
    for (const row of shared.lists.values()) if (row.name === 'easyRenderer') { row.items.length = ROW_CELLS; row.items.fill(''); }
    pen.strokes.length = 0; pen.down = false;
    timerOrigin = frame.timeMs;
    frame.previousKeys = new Set();
    effects = emptyEffects();
    for (const script of program.scripts) {
      if (script.opcode === 'event_whenflagclicked') queueThread(script, root);
    }
  }

  function start(initial = {}) {
    if (initial.timeMs !== undefined) frame.timeMs = initial.timeMs;
    resetForStart();
    return {threads: threads.length};
  }

  function broadcast(signal) {
    if (failure) throw failure;
    if (typeof signal !== 'string' || !signal) throw new ModSandboxError('シグナル名が不正です。');
    return {threads: queueBroadcast(signal).length};
  }

  // Host state feed (variable API, B5): the host owns the chart clock, the
  // 3D camera list and the lane keys, and pushes their current values by
  // name. Every row with that name is updated, shared and sprite-local, so
  // the value the sprite reads is the value the host just pushed. The
  // easyRenderer output list is never a host input.
  function updateHostState(state = {}) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new ModSandboxError('ホスト状態が不正です。');
    for (const [name, value] of Object.entries(state.variables ?? {})) {
      if (typeof name !== 'string' || !name) continue;
      for (const map of [shared.variables, root.variables]) {
        const row = [...map.values()].find(row => row.name === name);
        if (row) row.value = value;
      }
      if (![...shared.variables.values()].some(row => row.name === name) &&
          ![...root.variables.values()].some(row => row.name === name)) {
        shared.variables.set(name, {name, value});
      }
    }
    for (const [name, items] of Object.entries(state.lists ?? {})) {
      if (typeof name !== 'string' || !name || name === 'easyRenderer') continue;
      if (!Array.isArray(items)) throw new ModSandboxError(`ホストリストが不正です: ${name}`);
      if (items.length > cfg.maxListLength) throw new ModBudgetError('リストの長さが上限を超えました。');
      let found = false;
      for (const map of [shared.lists, root.lists]) {
        const row = [...map.values()].find(row => row.name === name);
        if (row) { row.items.length = 0; row.items.push(...items); found = true; }
      }
      if (!found) shared.lists.set(name, {name, items: items.slice()});
    }
  }

  // Clear the easyRenderer output list to its 20-cell header. The loader
  // calls this once per animation frame, before the frame's sub-ticks, so a
  // Mod's draw rows never accumulate across frames.
  function resetDrawRows() {
    const out = findOutputList();
    out.items.length = ROW_CELLS;
    out.items.fill('');
  }

  function tick(options = {}) {
    if (failure) throw failure;
    effects = emptyEffects();
    if (options.hostState !== undefined) updateHostState(options.hostState);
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

    // Key hats fire once when a key becomes newly pressed.
    if (granted.has('input')) {
      for (const key of frame.keys) {
        if (frame.previousKeys.has(key)) continue;
        for (const script of program.scripts) {
          if (script.opcode !== 'event_whenkeypressed') continue;
          if (scratchString(fieldValue(script, 'KEY_OPTION')).toLowerCase() === key) queueThread(script, root);
        }
      }
    }
    frame.previousKeys = new Set(frame.keys);

    let stepsThisTick = 0;
    const snapshot = [...threads];
    try {
      for (const thread of snapshot) {
        if (thread.done) continue;
        if (stepsThisTick >= cfg.stepsPerTick) break;
        if (thread.waitUntilMs !== null) {
          if (frame.timeMs < thread.waitUntilMs) continue;
          thread.waitUntilMs = null;
        }
        if (thread.waitFor && thread.waitFor.some(other => other && !other.done)) continue;
        thread.waitFor = null;
        thread.sliceSteps = 0;
        const result = thread.gen.next();
        stepsThisTick += thread.sliceSteps;
        thread.sliceSteps = 0;
        if (result.done) { thread.done = true; continue; }
        const signal = result.value;
        if (signal?.kind === 'wait') thread.waitUntilMs = frame.timeMs + Math.max(1, signal.ms);
        else if (signal?.kind === 'waitThreads') thread.waitFor = signal.threads;
      }
    } catch (error) {
      fail(error);
      throw error;
    }
    // Drop completed/deleted threads and clones.
    for (let i = threads.length - 1; i >= 0; i--) if (threads[i].done) threads.splice(i, 1);
    for (let i = instances.length - 2; i >= 0; i--) if (instances[i].deleted) instances.splice(i, 1);

    let drawRows = [], drawError = null;
    try {
      const rows = findOutputList().items;
      if (rows.length === ROW_CELLS) drawRows = [];
      else drawRows = decodeModDrawCommands(rows.slice());
    } catch (error) {
      drawError = error;
      fail(error);
      throw error;
    }
    const monitorVariables = [], monitorLists = [];
    for (const name of monitors.variables) {
      try { monitorVariables.push(Object.freeze({name, value: findVariable(root, [name, '']).value})); } catch { /* monitor dropped */ }
    }
    for (const name of monitors.lists) {
      try { monitorLists.push(Object.freeze({name, items: Object.freeze(findList(root, [name, '']).items.slice())})); } catch { /* monitor dropped */ }
    }
    return Object.freeze({
      timeMs: frame.timeMs, steps: stepsThisTick, activeThreads: threads.length, clones: instances.length - 1,
      framesCompleted,
      monitors: Object.freeze({variables: Object.freeze(monitorVariables), lists: Object.freeze(monitorLists)}),
      effects: Object.freeze({
        say: effects.say.slice(), think: effects.think.slice(), audio: effects.audio.slice(), pen: effects.pen.slice(),
        strokes: pen.strokes.slice(), clones: effects.clones, draws: effects.draws,
      }),
      drawRows: Object.freeze(drawRows), drawError,
      stopped: stopped && threads.length === 0 && !failure,
    });
  }

  function state() {
    return {
      stopped, failure, activeThreads: threads.filter(thread => !thread.done).length,
      framesCompleted,
      clones: instances.filter(inst => inst.isClone && !inst.deleted).length, totalSteps,
      root: {x: root.x, y: root.y, direction: root.direction, size: root.size, visible: root.visible, costume: root.costume, volume: root.volume},
    };
  }

  // Host-side inspection copy (tests/debug). Values are plain copies.
  function snapshot() {
    const variables = {}, lists = {};
    for (const row of shared.variables.values()) variables[row.name] = row.value;
    for (const row of root.variables.values()) variables[row.name] = row.value;
    for (const row of shared.lists.values()) lists[row.name] = row.items.slice();
    for (const row of root.lists.values()) lists[row.name] = row.items.slice();
    return {variables, lists};
  }

  return {start, broadcast, tick, state, snapshot, stop: stopAll, updateHostState, resetDrawRows, program, limits: cfg, permissions: [...granted]};
}
