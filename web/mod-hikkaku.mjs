// Safe lowering of the supported Hikkaku TypeScript DSL subset to a
// Scratch-shaped single-sprite target. The source is executed only inside the
// bounded AST interpreter; block functions build inert block data. No eval,
// new Function, import or host capability is ever touched.
import {ModUnsupportedError, ModSandboxError} from './mod-errors.mjs';
import {createInterpreter, nativeFunction, hostObject, createMathObject} from './mod-interpreter.mjs';
import {parseModTypeScript} from './mod-ts.mjs';

export const HIKKAKU_SPRITE_NAME = 'MOD-hikkaku';
const MATH = createMathObject();

const reporter = (opcode, inputs = {}, fields = {}) => Object.freeze({__report: true, opcode, inputs, fields});
const isReporter = value => Boolean(value && typeof value === 'object' && value.__report === true);
const isHandle = (value, kind) => Boolean(value && typeof value === 'object' && value.__modKind === 'host' && value.handleKind === kind);

function makeHandle(kind, name, id, {get, set} = {}) {
  return Object.freeze({
    __modKind: 'host', handleKind: kind, name, id,
    get: get ?? (key => (key === 'name' ? name : key === 'id' ? id : undefined)),
    set: set ?? null,
  });
}
const variable = handle => {
  if (!isHandle(handle, 'variable')) throw new ModSandboxError('変数ハンドルが必要です。');
  return handle;
};
const list = handle => {
  if (!isHandle(handle, 'list')) throw new ModSandboxError('リストハンドルが必要です。');
  return handle;
};
const varField = handle => [handle.name, handle.id];
const listField = handle => [handle.name, handle.id];

export class HikkakuBuilder {
  constructor() {
    this.state = {target: null, stack: null, ids: 0};
    this.target = null;
  }
  nextId(prefix) { return prefix + (++this.state.ids); }
  emit(node) {
    if (!this.state.stack) throw new ModUnsupportedError('ブロックはイベントハンドラの中でのみ使えます。');
    this.state.stack.push(node);
  }
  // Convert a Hikkaku value argument (literal, reporter, variable handle) into
  // an input value of a normalized block node.
  valueInput(value) {
    if (isReporter(value)) return value;
    if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return value;
    if (isHandle(value, 'variable')) return reporter('data_variable', {}, {VARIABLE: varField(value)});
    if (isHandle(value, 'costume') || isHandle(value, 'sound')) return value.name;
    throw new ModSandboxError('この値をブロックの入力にできません。');
  }
  numberInput(value) { return this.valueInput(value); }
  stringInput(value) { return this.valueInput(value); }
  ref(value, kind) { return kind === 'variable' ? variable(value) : list(value); }
  substack(handler, ctx, label) {
    if (handler === undefined) return [];
    if (!handler || handler.__modKind !== 'function') throw new ModSandboxError(`${label} のコールバックが必要です。`);
    const previous = this.state.stack;
    const body = [];
    this.state.stack = body;
    try { ctx.interpreter.invoke(handler, [], ctx); }
    finally { this.state.stack = previous; }
    return body;
  }
  hat(opcode, fields, handler, ctx, label) {
    if (!this.state.target) throw new ModSandboxError('スプライトがありません。');
    if (handler !== undefined && handler.__modKind !== 'function') throw new ModSandboxError(`${label} のコールバックが必要です。`);
    const previous = this.state.stack;
    const body = [];
    this.state.stack = body;
    try { if (handler !== undefined) ctx.interpreter.invoke(handler, [], ctx); }
    finally { this.state.stack = previous; }
    this.state.target.scripts.push({opcode, fields, body});
  }
  statement(opcode, inputs = {}, fields = {}) {
    const node = {};
    for (const [key, value] of Object.entries(inputs)) node[key] = this.valueInput(value);
    this.emit({opcode, inputs: node, fields});
  }
  reporter(opcode, inputs = {}, fields = {}) {
    const node = {};
    for (const [key, value] of Object.entries(inputs)) node[key] = this.valueInput(value);
    return reporter(opcode, node, fields);
  }
  command(name, fn) {
    return nativeFunction('hikkaku.' + name, (args, ctx) => fn(args, ctx));
  }
}

function buildBindings(builder) {
  const hk = builder;
  const bind = (name, fn) => [name, hk.command(name, fn)];
  const entries = [
    // ---- events ----
    bind('whenFlagClicked', ([handler], ctx) => hk.hat('event_whenflagclicked', {}, handler, ctx, 'whenFlagClicked')),
    bind('whenKeyPressed', ([key, handler], ctx) => {
      if (typeof key !== 'string' || !key || key.length > 40) throw new ModSandboxError('whenKeyPressed のキーが不正です。');
      hk.hat('event_whenkeypressed', {KEY_OPTION: [key, null]}, handler, ctx, 'whenKeyPressed');
    }),
    bind('whenBroadcastReceived', ([signal, handler], ctx) => {
      if (typeof signal !== 'string' || !signal || signal.length > 250) throw new ModSandboxError('whenBroadcastReceived のシグナル名が不正です。');
      hk.hat('event_whenbroadcastreceived', {BROADCAST_OPTION: [signal, hk.nextId('msg')]}, handler, ctx, 'whenBroadcastReceived');
    }),
    bind('broadcast', ([message]) => hk.statement('event_broadcast', {BROADCAST_INPUT: message})),
    bind('broadcastAndWait', ([message]) => hk.statement('event_broadcastandwait', {BROADCAST_INPUT: message})),
    // ---- control ----
    bind('forever', ([handler], ctx) => {
      hk.emit({opcode: 'control_forever', inputs: {SUBSTACK: hk.substack(handler, ctx, 'forever')}, fields: {}});
    }),
    bind('repeat', ([times, handler], ctx) => {
      hk.emit({opcode: 'control_repeat', inputs: {TIMES: hk.numberInput(times), SUBSTACK: hk.substack(handler, ctx, 'repeat')}, fields: {}});
    }),
    bind('repeatUntil', ([condition, handler], ctx) => {
      hk.emit({opcode: 'control_repeat_until', inputs: {CONDITION: hk.valueInput(condition), SUBSTACK: hk.substack(handler, ctx, 'repeatUntil')}, fields: {}});
    }),
    bind('wait', ([seconds]) => hk.statement('control_wait', {DURATION: seconds})),
    bind('waitUntil', ([condition]) => hk.statement('control_wait_until', {CONDITION: condition})),
    bind('ifThen', ([condition, handler], ctx) => {
      hk.emit({opcode: 'control_if', inputs: {CONDITION: hk.valueInput(condition), SUBSTACK: hk.substack(handler, ctx, 'ifThen')}, fields: {}});
    }),
    bind('ifElse', ([condition, thenHandler, elseHandler], ctx) => {
      hk.emit({opcode: 'control_if_else', inputs: {CONDITION: hk.valueInput(condition), SUBSTACK: hk.substack(thenHandler, ctx, 'ifElse'), SUBSTACK2: hk.substack(elseHandler, ctx, 'ifElse')}, fields: {}});
    }),
    bind('stop', ([option]) => {
      if (!['all', 'this script', 'other scripts in sprite'].includes(option)) throw new ModSandboxError('stop の指定が不正です。');
      hk.emit({opcode: 'control_stop', inputs: {}, fields: {STOP_OPTION: [option, null]}});
    }),
    bind('createClone', ([target]) => {
      const value = isHandle(target, 'target') ? target.name : hk.valueInput(target);
      hk.emit({opcode: 'control_create_clone_of', inputs: {CLONE_OPTION: value}, fields: {}});
    }),
    bind('deleteThisClone', () => hk.emit({opcode: 'control_delete_this_clone', inputs: {}, fields: {}})),
    bind('controlStartAsClone', ([handler], ctx) => hk.hat('control_start_as_clone', {}, handler, ctx, 'controlStartAsClone')),
    // ---- data ----
    bind('getVariable', ([handle]) => reporter('data_variable', {}, {VARIABLE: varField(variable(handle))})),
    bind('setVariableTo', ([handle, value]) => {
      const v = variable(handle);
      hk.emit({opcode: 'data_setvariableto', inputs: {VALUE: hk.valueInput(value)}, fields: {VARIABLE: varField(v)}});
    }),
    bind('changeVariableBy', ([handle, value]) => {
      const v = variable(handle);
      hk.emit({opcode: 'data_changevariableby', inputs: {VALUE: hk.valueInput(value)}, fields: {VARIABLE: varField(v)}});
    }),
    bind('showVariable', ([handle]) => hk.emit({opcode: 'data_showvariable', inputs: {}, fields: {VARIABLE: varField(variable(handle))}})),
    bind('hideVariable', ([handle]) => hk.emit({opcode: 'data_hidevariable', inputs: {}, fields: {VARIABLE: varField(variable(handle))}})),
    bind('addToList', ([handle, item]) => {
      hk.emit({opcode: 'data_addtolist', inputs: {ITEM: hk.valueInput(item)}, fields: {LIST: listField(list(handle))}});
    }),
    bind('deleteOfList', ([handle, index]) => {
      hk.emit({opcode: 'data_deleteoflist', inputs: {INDEX: hk.numberInput(index)}, fields: {LIST: listField(list(handle))}});
    }),
    bind('deleteAllOfList', ([handle]) => hk.emit({opcode: 'data_deletealloflist', inputs: {}, fields: {LIST: listField(list(handle))}})),
    bind('insertAtList', ([handle, index, item]) => {
      hk.emit({opcode: 'data_insertatlist', inputs: {INDEX: hk.numberInput(index), ITEM: hk.valueInput(item)}, fields: {LIST: listField(list(handle))}});
    }),
    bind('replaceItemOfList', ([handle, index, item]) => {
      hk.emit({opcode: 'data_replaceitemoflist', inputs: {INDEX: hk.numberInput(index), ITEM: hk.valueInput(item)}, fields: {LIST: listField(list(handle))}});
    }),
    bind('getItemOfList', ([handle, index]) => hk.reporter('data_itemoflist', {INDEX: index}, {LIST: listField(list(handle))})),
    bind('getItemNumOfList', ([handle, item]) => hk.reporter('data_itemnumoflist', {ITEM: item}, {LIST: listField(list(handle))})),
    bind('lengthOfList', ([handle]) => hk.reporter('data_lengthoflist', {}, {LIST: listField(list(handle))})),
    bind('listContainsItem', ([handle, item]) => hk.reporter('data_listcontainsitem', {ITEM: item}, {LIST: listField(list(handle))})),
    bind('showList', ([handle]) => hk.emit({opcode: 'data_showlist', inputs: {}, fields: {LIST: listField(list(handle))}})),
    bind('hideList', ([handle]) => hk.emit({opcode: 'data_hidelist', inputs: {}, fields: {LIST: listField(list(handle))}})),
    // ---- operators ----
    bind('add', ([a, b]) => hk.reporter('operator_add', {NUM1: a, NUM2: b})),
    bind('subtract', ([a, b]) => hk.reporter('operator_subtract', {NUM1: a, NUM2: b})),
    bind('multiply', ([a, b]) => hk.reporter('operator_multiply', {NUM1: a, NUM2: b})),
    bind('divide', ([a, b]) => hk.reporter('operator_divide', {NUM1: a, NUM2: b})),
    bind('lt', ([a, b]) => hk.reporter('operator_lt', {OPERAND1: a, OPERAND2: b})),
    bind('equals', ([a, b]) => hk.reporter('operator_equals', {OPERAND1: a, OPERAND2: b})),
    bind('gt', ([a, b]) => hk.reporter('operator_gt', {OPERAND1: a, OPERAND2: b})),
    bind('and', ([a, b]) => hk.reporter('operator_and', {OPERAND1: a, OPERAND2: b})),
    bind('or', ([a, b]) => hk.reporter('operator_or', {OPERAND1: a, OPERAND2: b})),
    bind('not', ([a]) => hk.reporter('operator_not', {OPERAND: a})),
    bind('random', ([from, to]) => hk.reporter('operator_random', {FROM: from, TO: to})),
    bind('join', ([a, b]) => hk.reporter('operator_join', {STRING1: a, STRING2: b})),
    bind('letterOf', ([letter, text]) => hk.reporter('operator_letter_of', {LETTER: letter, STRING: text})),
    bind('length', ([text]) => hk.reporter('operator_length', {STRING: text})),
    bind('contains', ([text, substring]) => hk.reporter('operator_contains', {STRING1: text, STRING2: substring})),
    bind('mod', ([a, b]) => hk.reporter('operator_mod', {NUM1: a, NUM2: b})),
    bind('round', ([value]) => hk.reporter('operator_round', {NUM: value})),
    bind('mathop', ([operator, value]) => {
      if (!['abs', 'floor', 'ceiling', 'sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'e ^', '10 ^'].includes(operator))
        throw new ModSandboxError('mathop の演算子が不正です。');
      return hk.reporter('operator_mathop', {NUM: value}, {OPERATOR: [operator, null]});
    }),
    // ---- motion ----
    bind('moveSteps', ([steps]) => hk.statement('motion_movesteps', {STEPS: steps})),
    bind('gotoXY', ([x, y]) => hk.statement('motion_gotoxy', {X: x, Y: y})),
    bind('changeXBy', ([dx]) => hk.statement('motion_changexby', {DX: dx})),
    bind('changeYBy', ([dy]) => hk.statement('motion_changeyby', {DY: dy})),
    bind('setX', ([x]) => hk.statement('motion_setx', {X: x})),
    bind('setY', ([y]) => hk.statement('motion_sety', {Y: y})),
    bind('goTo', ([target]) => hk.statement('motion_goto', {TO: target})),
    bind('turnRight', ([degrees]) => hk.statement('motion_turnright', {DEGREES: degrees})),
    bind('turnLeft', ([degrees]) => hk.statement('motion_turnleft', {DEGREES: degrees})),
    bind('pointInDirection', ([direction]) => hk.statement('motion_pointindirection', {DIRECTION: direction})),
    // ---- looks ----
    bind('say', ([message]) => hk.statement('looks_say', {MESSAGE: message})),
    bind('sayForSecs', ([message, secs]) => hk.statement('looks_sayforsecs', {MESSAGE: message, SECS: secs})),
    bind('think', ([message]) => hk.statement('looks_think', {MESSAGE: message})),
    bind('thinkForSecs', ([message, secs]) => hk.statement('looks_thinkforsecs', {MESSAGE: message, SECS: secs})),
    bind('show', () => hk.emit({opcode: 'looks_show', inputs: {}, fields: {}})),
    bind('hide', () => hk.emit({opcode: 'looks_hide', inputs: {}, fields: {}})),
    bind('switchCostumeTo', ([costume]) => hk.statement('looks_switchcostumeto', {COSTUME: costume})),
    bind('nextCostume', () => hk.emit({opcode: 'looks_nextcostume', inputs: {}, fields: {}})),
    bind('changeSizeBy', ([value]) => hk.statement('looks_changesizeby', {CHANGE: value})),
    bind('setSizeTo', ([value]) => hk.statement('looks_setsizeto', {SIZE: value})),
    bind('getSize', () => reporter('looks_size')),
    // ---- sensing ----
    bind('getMouseX', () => reporter('sensing_mousex')),
    bind('getMouseY', () => reporter('sensing_mousey')),
    bind('getTimer', () => reporter('sensing_timer')),
    bind('resetTimer', () => hk.emit({opcode: 'sensing_resettimer', inputs: {}, fields: {}})),
    bind('getMouseDown', () => reporter('sensing_mousedown')),
    bind('getKeyPressed', ([key]) => hk.reporter('sensing_keypressed', {KEY_OPTION: key})),
    // ---- sound ----
    bind('playSound', ([sound]) => hk.statement('sound_play', {SOUND_MENU: sound})),
    bind('playSoundUntilDone', ([sound]) => hk.statement('sound_playuntildone', {SOUND_MENU: sound})),
    bind('stopAllSounds', () => hk.emit({opcode: 'sound_stopallsounds', inputs: {}, fields: {}})),
    bind('setVolumeTo', ([value]) => hk.statement('sound_setvolumeto', {VOLUME: value})),
    bind('changeVolumeBy', ([value]) => hk.statement('sound_changevolumeby', {VOLUME: value})),
    // ---- pen ----
    bind('eraseAll', () => hk.emit({opcode: 'pen_clear', inputs: {}, fields: {}})),
    bind('stamp', () => hk.emit({opcode: 'pen_stamp', inputs: {}, fields: {}})),
    bind('penDown', () => hk.emit({opcode: 'pen_penDown', inputs: {}, fields: {}})),
    bind('penUp', () => hk.emit({opcode: 'pen_penUp', inputs: {}, fields: {}})),
    bind('setPenColorTo', ([color]) => hk.statement('pen_setPenColorToColor', {COLOR: color})),
    bind('changePenSizeBy', ([size]) => hk.statement('pen_changePenSizeBy', {SIZE: size})),
    bind('setPenSizeTo', ([size]) => hk.statement('pen_setPenSizeTo', {SIZE: size})),
    ['CREATE_CLONE_MYSELF', '_myself_'],
  ];
  return Object.fromEntries(entries);
}

function createTargetHandle(builder, ctx, target) {
  return makeHandle('target', target.name, target.name, {
    get(key) {
      if (key === 'name') return target.name;
      if (key === 'createVariable') return nativeFunction('target.createVariable', ([name, initial = 0]) => {
        if (typeof name !== 'string' || !name.trim() || name.length > 100) throw new ModSandboxError('変数名が不正です。');
        if (Object.values(target.variables).some(row => row[0] === name)) throw new ModSandboxError(`変数 ${name} は既にあります。`);
        const id = builder.nextId('v');
        target.variables[id] = [name, initial];
        return createVariableHandle(builder, name, id);
      });
      if (key === 'createList') return nativeFunction('target.createList', ([name, items = []]) => {
        if (typeof name !== 'string' || !name.trim() || name.length > 100) throw new ModSandboxError('リスト名が不正です。');
        if (!Array.isArray(items)) throw new ModSandboxError('リストの初期値は配列で指定してください。');
        if (Object.values(target.lists).some(row => row[0] === name)) throw new ModSandboxError(`リスト ${name} は既にあります。`);
        const id = builder.nextId('l');
        target.lists[id] = [name, items.slice(0, 4000)];
        return makeHandle('list', name, id);
      });
      if (key === 'addCostume') return nativeFunction('target.addCostume', ([costume]) => {
        if (!costume || typeof costume !== 'object') throw new ModSandboxError('コスチューム情報が必要です。');
        const name = typeof costume.name === 'string' && costume.name ? costume.name.slice(0, 100) : 'costume' + (target.costumes.length + 1);
        const row = {name};
        for (const field of ['md5ext', 'assetId', 'dataFormat', 'rotationCenterX', 'rotationCenterY']) {
          if (typeof costume[field] === 'string' || typeof costume[field] === 'number') row[field] = costume[field];
        }
        target.costumes.push(row);
        return makeHandle('costume', name, row.md5ext ?? name);
      });
      if (key === 'addSound') return nativeFunction('target.addSound', ([sound]) => {
        if (!sound || typeof sound !== 'object') throw new ModSandboxError('音の情報が必要です。');
        const name = typeof sound.name === 'string' && sound.name ? sound.name.slice(0, 100) : 'sound' + (target.sounds.length + 1);
        const row = {name};
        for (const field of ['md5ext', 'assetId', 'dataFormat']) if (typeof sound[field] === 'string') row[field] = sound[field];
        target.sounds.push(row);
        return makeHandle('sound', name, row.md5ext ?? name);
      });
      if (key === 'run') return nativeFunction('target.run', ([handler]) => {
        if (!handler || handler.__modKind !== 'function') throw new ModSandboxError('run には関数が必要です。');
        const previousTarget = builder.state.target, previousStack = builder.state.stack;
        builder.state.target = target; builder.state.stack = null;
        try { builder.interpreter.invoke(handler, [], ctx); }
        finally { builder.state.target = previousTarget; builder.state.stack = previousStack; }
      });
      throw new ModUnsupportedError(`未対応のスプライト操作です: ${key}`);
    },
    set() { throw new ModSandboxError('スプライトのプロパティは変更できません。'); },
  });
}

function createVariableHandle(builder, name, id) {
  return makeHandle('variable', name, id, {
    get(key) {
      if (key === 'name') return name;
      if (key === 'id') return id;
      if (key === 'set') return nativeFunction('variable.set', ([value]) => {
        builder.emit({opcode: 'data_setvariableto', inputs: {VALUE: builder.valueInput(value)}, fields: {VARIABLE: [name, id]}});
      });
      if (key === 'get') return nativeFunction('variable.get', () => reporter('data_variable', {}, {VARIABLE: [name, id]}));
      throw new ModUnsupportedError(`未対応の変数操作です: ${key}`);
    },
    set() { throw new ModSandboxError('変数ハンドルは変更できません。'); },
  });
}

function createProjectHandle(builder, ctx) {
  const sprites = [];
  return makeHandle('project', 'Project', 'project', {
    get(key) {
      if (key === 'createSprite') return nativeFunction('project.createSprite', ([name]) => {
        if (typeof name !== 'string' || !name.trim() || name.length > 100) throw new ModSandboxError('スプライト名が不正です。');
        if (sprites.length >= 1) throw new ModUnsupportedError('複数スプライトは未対応です。');
        const target = {name, variables: {}, lists: {}, scripts: [], costumes: [], sounds: []};
        sprites.push(target);
        builder.targets = sprites;
        return createTargetHandle(builder, ctx, target);
      });
      throw new ModUnsupportedError(`未対応のProject操作です: ${key}`);
    },
    set() { throw new ModSandboxError('Projectのプロパティは変更できません。'); },
  });
}

/**
 * Compile parsed `hikkaku-ts` into a Scratch-shaped single-sprite target.
 * @param {ReturnType<typeof parseModTypeScript>} parsed
 */
export function buildHikkakuSprite(parsed, {maxSteps = 40_000} = {}) {
  if (parsed.language !== 'hikkaku-ts') throw new ModUnsupportedError('Hikkakuソースではありません。');
  const builder = new HikkakuBuilder();
  builder.targets = [];
  const interpreter = createInterpreter({limits: {maxStepsPerCall: maxSteps}});
  builder.interpreter = interpreter;
  const bindings = {...buildBindings(builder), Math: MATH};
  const imports = {};
  for (const info of parsed.imports) {
    if (info.module === 'hikkaku' && info.imported === 'Project') {
      imports[info.local] = nativeFunction('Project', () => {
        throw new ModUnsupportedError('Project は new Project() として作成してください。');
      }, (args, ctx) => createProjectHandle(builder, ctx));
    } else if (info.module === 'hikkaku/blocks') {
      if (!(info.imported in bindings)) throw new ModUnsupportedError(`未対応のHikkaku APIです: ${info.imported}`);
      imports[info.local] = bindings[info.imported];
    } else {
      throw new ModUnsupportedError(`未対応のモジュールです: ${info.module}`);
    }
  }
  const {exports} = interpreter.run(parsed.program, imports, {maxSteps});
  if (exports.default === undefined) throw new ModUnsupportedError('Hikkakuスクリプトに export default project がありません。');
  if (!builder.targets.length) throw new ModUnsupportedError('Hikkakuスクリプトにスプライトがありません。');
  return serializeHikkakuSprite(builder.targets[0]);
}

const BOOLEAN_INPUTS = new Set(['CONDITION', 'OPERAND', 'OPERAND1', 'OPERAND2']);
const BOOLEAN_PARENTS = new Set(['operator_and', 'operator_or', 'operator_not', 'control_if', 'control_if_else',
  'control_wait_until', 'control_repeat_until']);

function fieldClone(fields) {
  const out = {};
  for (const [key, value] of Object.entries(fields ?? {})) out[key] = Array.isArray(value) ? value.slice() : [value, null];
  return out;
}

// Serialize normalized builder nodes into a Scratch-shaped sprite target so the
// runtime and the export validation consume the same validated block data.
export function serializeHikkakuSprite(target) {
  const blocks = {};
  let counter = 0;
  const newId = () => 'hk' + (++counter);
  const addBlock = (opcode, fields, parent, topLevel = false) => {
    const id = newId();
    blocks[id] = {opcode, next: null, parent, inputs: {}, fields: fieldClone(fields ?? {}), topLevel, shadow: false};
    return id;
  };
  function serializeReporter(node, parent) {
    if (!isReporter(node)) throw new ModSandboxError('レポーターが必要です。');
    const id = addBlock(node.opcode, node.fields, parent);
    const booleanParent = BOOLEAN_PARENTS.has(node.opcode);
    for (const [name, value] of Object.entries(node.inputs ?? {})) {
      if (Array.isArray(value)) throw new ModSandboxError('レポーターにサブスタックは使えません。');
      blocks[id].inputs[name] = serializeInput(value, id, booleanParent && BOOLEAN_INPUTS.has(name));
    }
    return id;
  }
  function serializeInput(value, parent, booleanSlot) {
    if (isReporter(value)) {
      const id = serializeReporter(value, parent);
      return booleanSlot ? [2, id] : [3, id, [4, '']];
    }
    if (typeof value === 'boolean') {
      // Scratch boolean slots only accept reporter blocks; synthesize a
      // constant comparison so the lowered project stays valid SB3.
      const id = serializeReporter(reporter('operator_equals', {NUM1: value ? 1 : 0, NUM2: 1}), parent);
      return [2, id];
    }
    if (typeof value === 'number') return [1, [4, String(value)]];
    if (typeof value === 'string') return [1, [10, value]];
    throw new ModSandboxError('Scratchへ変換できない入力値です。');
  }
  function serializeStatement(node, parent) {
    const id = addBlock(node.opcode, node.fields, parent);
    for (const [name, value] of Object.entries(node.inputs ?? {})) {
      if (name === 'SUBSTACK' || name === 'SUBSTACK2') {
        if (!Array.isArray(value)) throw new ModSandboxError('サブスタックが不正です。');
        if (value.length) blocks[id].inputs[name] = [2, serializeStack(value, id)];
        continue;
      }
      blocks[id].inputs[name] = serializeInput(value, id, BOOLEAN_PARENTS.has(node.opcode) && BOOLEAN_INPUTS.has(name));
    }
    return id;
  }
  function serializeStack(stack, parent) {
    let first = null, previous = null;
    for (const node of stack) {
      if (node.__report) throw new ModSandboxError('レポーターが文として置かれています。');
      const id = serializeStatement(node, previous ?? parent);
      if (previous) blocks[previous].next = id; else first = id;
      previous = id;
    }
    return first;
  }
  for (const script of target.scripts) {
    const hatId = addBlock(script.opcode, script.fields, null, true);
    if (script.body.length) blocks[hatId].next = serializeStack(script.body, hatId);
  }
  return {
    isStage: false, name: target.name,
    variables: Object.fromEntries(Object.entries(target.variables).map(([id, row]) => [id, row.slice()])),
    lists: Object.fromEntries(Object.entries(target.lists).map(([id, row]) => [id, [row[0], row[1].slice()]])),
    blocks,
    costumes: target.costumes.map(row => ({...row})),
    sounds: target.sounds.map(row => ({...row})),
    currentCostume: 0, layerOrder: 1,
  };
}
