// Bounded AST interpreter for the validated Mod TypeScript subset. It executes
// our own AST nodes; it never calls eval, new Function or host constructors.
// Every statement/expression charges a step so infinite or heavy scripts end
// with an explicit ModBudgetError instead of freezing the page.
import {ModUnsupportedError, ModSandboxError, ModBudgetError} from './mod-errors.mjs';

export const MOD_INTERPRETER_LIMITS = Object.freeze({
  maxStepsPerCall: 20_000, maxCallDepth: 48, maxLoopIterations: 2_000,
  maxArrayLength: 4_000, maxObjectKeys: 256, maxStringLength: 20_000, maxArgs: 32,
});

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'call', 'apply', 'bind', 'caller', 'callee']);
const ARRAY_METHODS = new Set(['push', 'pop', 'join', 'indexOf', 'includes', 'slice']);

export function nativeFunction(name, call, construct = null) {
  return Object.freeze({__modKind: 'native', name, call, construct});
}

export function hostObject(name, {get, set} = {}) {
  return Object.freeze({__modKind: 'host', name, get: get ?? (() => undefined), set: set ?? null});
}

// Bounded Math namespace for both Mod TypeScript flavours. Only pure numeric
// functions are exposed; nothing reaches host prototypes or constructors.
export function createMathObject() {
  const unary = name => nativeFunction('Math.' + name, args => {
    if (args.length !== 1) throw new ModSandboxError(`Math.${name} は1引数です。`);
    return Math[name](toNumber(args[0]));
  });
  const binary = name => nativeFunction('Math.' + name, args => {
    if (args.length !== 2) throw new ModSandboxError(`Math.${name} は2引数です。`);
    return Math[name](toNumber(args[0]), toNumber(args[1]));
  });
  const variadic = name => nativeFunction('Math.' + name, args => {
    if (!args.length || args.length > 8) throw new ModSandboxError(`Math.${name} の引数が不正です。`);
    return Math[name](...args.map(toNumber));
  });
  const members = {
    PI: Math.PI, floor: unary('floor'), ceil: unary('ceil'), round: unary('round'), abs: unary('abs'),
    sqrt: unary('sqrt'), sin: unary('sin'), cos: unary('cos'), pow: binary('pow'), min: variadic('min'), max: variadic('max'),
  };
  return hostObject('Math', {
    get(key) {
      if (!Object.hasOwn(members, key)) throw new ModUnsupportedError(`未対応のMath APIです: Math.${String(key)}`);
      return members[key];
    },
  });
}

export function isModValueObject(value) {
  return Boolean(value && typeof value === 'object' && (value.__modKind === 'native' || value.__modKind === 'host' || value.__modKind === 'function'));
}

export function toNumber(value) {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string') return value.trim() === '' ? 0 : Number(value);
  if (value === null) return 0;
  if (value === undefined) return NaN;
  throw new ModSandboxError('数値に変換できない値です。');
}

export function toStringValue(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return Object.is(value, -0) ? '0' : String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  throw new ModSandboxError('文字列に変換できない値です。');
}

export function toBoolean(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0 && !Number.isNaN(value);
  if (typeof value === 'string') return value.length > 0;
  return value !== null && value !== undefined;
}

class Scope {
  constructor(parent = null) {
    this.parent = parent;
    this.values = new Map();
    this.constants = new Set();
  }
  declare(name, value, constant = false) {
    this.values.set(name, value);
    if (constant) this.constants.add(name);
  }
  owner(name) {
    for (let scope = this; scope; scope = scope.parent) if (scope.values.has(name)) return scope;
    return null;
  }
  get(name) {
    const scope = this.owner(name);
    if (!scope) throw new ModUnsupportedError(`未定義の識別子です: ${name}`);
    return scope.values.get(name);
  }
  set(name, value) {
    const scope = this.owner(name);
    if (!scope) throw new ModUnsupportedError(`未定義の識別子です: ${name}`);
    if (scope.constants.has(name)) throw new ModSandboxError(`定数 ${name} は変更できません。`);
    scope.values.set(name, value);
  }
}

class ReturnSignal { constructor(value) { this.value = value; } }
class BreakSignal {}
class ContinueSignal {}

export function createInterpreter({limits = {}, builtins = {}} = {}) {
  const cfg = {...MOD_INTERPRETER_LIMITS};
  for (const [key, value] of Object.entries(limits)) if (value !== undefined) cfg[key] = value;
  const builtinEntries = Object.entries(builtins);

  function makeContext({maxSteps = cfg.maxStepsPerCall, deadline = null} = {}) {
    return {steps: 0, budget: maxSteps, deadline, depth: 0, interpreter: api};
  }
  function charge(ctx, amount = 1) {
    ctx.steps += amount;
    if (ctx.steps > ctx.budget) throw new ModBudgetError('Modの実行ステップ上限を超えました。');
    if (ctx.deadline !== null && ctx.deadline !== undefined && ctx.steps % 256 === 0 && performance.now() > ctx.deadline)
      throw new ModBudgetError('Modの実行時間上限を超えました。');
  }

  function makeFunction(node, closure) {
    return Object.freeze({
      __modKind: 'function', name: node.name ?? '<arrow>', params: node.params,
      body: node.body, expression: node.type === 'ArrowFunctionExpression' && node.expression !== false, closure,
    });
  }

  function invoke(fn, args, ctx) {
    charge(ctx);
    if (!fn || typeof fn !== 'object') throw new ModUnsupportedError('関数ではない値を呼び出せません。');
    if (fn.__modKind === 'native') {
      if (args.length > cfg.maxArgs) throw new ModBudgetError('引数が多すぎます。');
      return fn.call(args, ctx);
    }
    if (fn.__modKind !== 'function') throw new ModUnsupportedError('関数ではない値を呼び出せません。');
    if (args.length > cfg.maxArgs) throw new ModBudgetError('引数が多すぎます。');
    if (ctx.depth >= cfg.maxCallDepth) throw new ModBudgetError('関数呼び出しの深さ上限を超えました。');
    const scope = new Scope(fn.closure);
    fn.params.forEach((param, index) => scope.declare(param, args[index], false));
    ctx.depth++;
    try {
      if (fn.expression) return evaluate(fn.body, scope, ctx);
      prepareBlock(fn.body.body, scope);
      for (const statement of fn.body.body) {
        if (statement.type === 'FunctionDeclaration') continue;
        try { execute(statement, scope, ctx); }
        catch (signal) { if (signal instanceof ReturnSignal) return signal.value; throw signal; }
      }
      return undefined;
    } finally {
      ctx.depth--;
    }
  }

  function prepareBlock(statements, scope) {
    for (const statement of statements) if (statement.type === 'FunctionDeclaration') scope.declare(statement.name, makeFunction(statement, scope));
  }

  function execute(node, scope, ctx) {
    charge(ctx);
    switch (node.type) {
      case 'EmptyStatement': return;
      case 'BlockStatement': {
        const inner = new Scope(scope);
        prepareBlock(node.body, inner);
        for (const statement of node.body) { if (statement.type === 'FunctionDeclaration') continue; execute(statement, inner, ctx); }
        return;
      }
      case 'ExpressionStatement': evaluate(node.expression, scope, ctx); return;
      case 'ImportDeclaration': return; // bound by run() before execution
      case 'ExportDefault': return; // handled in run()
      case 'VariableDeclaration': {
        for (const decl of node.declarations) {
          const value = evaluate(decl.init, scope, ctx);
          if (scope.values.has(decl.name)) throw new ModSandboxError(`変数 ${decl.name} が重複しています。`);
          scope.declare(decl.name, value, node.kind === 'const');
        }
        return;
      }
      case 'FunctionDeclaration': return; // hoisted by prepareBlock
      case 'IfStatement':
        if (toBoolean(evaluate(node.test, scope, ctx))) execute(node.consequent, scope, ctx);
        else if (node.alternate) execute(node.alternate, scope, ctx);
        return;
      case 'WhileStatement': {
        let iterations = 0;
        while (toBoolean(evaluate(node.test, scope, ctx))) {
          charge(ctx);
          if (++iterations > cfg.maxLoopIterations) throw new ModBudgetError('ループ回数の上限を超えました。');
          try { execute(node.body, scope, ctx); }
          catch (signal) {
            if (signal instanceof BreakSignal) break;
            if (signal instanceof ContinueSignal) continue;
            throw signal;
          }
        }
        return;
      }
      case 'ForStatement': {
        if (node.init) {
          if (node.init.type === 'VariableDeclaration') execute(node.init, scope, ctx);
          else evaluate(node.init, scope, ctx);
        }
        let iterations = 0;
        for (;;) {
          if (node.test && !toBoolean(evaluate(node.test, scope, ctx))) break;
          charge(ctx);
          if (++iterations > cfg.maxLoopIterations) throw new ModBudgetError('ループ回数の上限を超えました。');
          try { execute(node.body, scope, ctx); }
          catch (signal) {
            if (signal instanceof BreakSignal) break;
            if (signal instanceof ContinueSignal) { /* fall through to update */ }
            else throw signal;
          }
          if (node.update) evaluate(node.update, scope, ctx);
        }
        return;
      }
      case 'BreakStatement': throw new BreakSignal();
      case 'ContinueStatement': throw new ContinueSignal();
      case 'ReturnStatement': throw new ReturnSignal(node.argument ? evaluate(node.argument, scope, ctx) : undefined);
      default:
        throw new ModUnsupportedError(`未対応の文です: ${node.type}`);
    }
  }

  function arrayMethod(array, name) {
    if (name === 'push') return nativeFunction('Array.push', args => {
      for (const item of args) {
        if (array.length >= cfg.maxArrayLength) throw new ModBudgetError('配列の長さが上限を超えました。');
        array.push(item);
      }
      return array.length;
    });
    if (name === 'pop') return nativeFunction('Array.pop', () => array.pop());
    if (name === 'join') return nativeFunction('Array.join', args => {
      if (array.length > cfg.maxStringLength) throw new ModBudgetError('文字列の長さが上限を超えました。');
      const separator = args[0] === undefined ? ',' : toStringValue(args[0]);
      const text = array.map(item => toStringValue(item)).join(separator);
      if (text.length > cfg.maxStringLength) throw new ModBudgetError('文字列の長さが上限を超えました。');
      return text;
    });
    if (name === 'indexOf') return nativeFunction('Array.indexOf', args => array.indexOf(args[0]));
    if (name === 'includes') return nativeFunction('Array.includes', args => array.includes(args[0]));
    if (name === 'slice') return nativeFunction('Array.slice', args => {
      const len = array.length;
      let start = args[0] === undefined ? 0 : Math.trunc(toNumber(args[0]));
      let end = args[1] === undefined ? len : Math.trunc(toNumber(args[1]));
      if (start < 0) start = Math.max(0, len + start);
      if (end < 0) end = Math.max(0, len + end);
      start = Math.min(len, start); end = Math.min(len, end);
      return array.slice(start, Math.max(start, end));
    });
    return null;
  }

  function getMember(object, key, ctx) {
    charge(ctx);
    if (typeof key === 'string' && FORBIDDEN_KEYS.has(key)) throw new ModSandboxError(`安全上の理由で拒否しました: プロパティ "${key}" は使用できません。`);
    if (object === null || object === undefined) throw new ModSandboxError('null や undefined のプロパティは読めません。');
    if (typeof object === 'object' && object.__modKind === 'host') return object.get(key, ctx);
    if (Array.isArray(object)) {
      if (key === 'length') return object.length;
      if (typeof key === 'string' && ARRAY_METHODS.has(key)) return arrayMethod(object, key);
      const index = typeof key === 'number' ? key : (/^(?:0|[1-9][0-9]*)$/.test(key) ? Number(key) : NaN);
      return Number.isInteger(index) && index >= 0 && index < object.length ? object[index] : undefined;
    }
    if (typeof object === 'string') return key === 'length' ? object.length : undefined;
    if (typeof object === 'object' && Object.getPrototypeOf(object) === null) {
      return Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined;
    }
    return undefined;
  }

  function setMember(object, key, value, ctx) {
    charge(ctx);
    if (typeof key === 'string' && FORBIDDEN_KEYS.has(key)) throw new ModSandboxError(`安全上の理由で拒否しました: プロパティ "${key}" は使用できません。`);
    if (typeof object === 'object' && object && object.__modKind === 'host') {
      if (!object.set) throw new ModSandboxError(`${object.name} のプロパティは変更できません。`);
      object.set(key, value, ctx); return;
    }
    if (Array.isArray(object)) {
      if (key === 'length') throw new ModSandboxError('配列の length は変更できません。');
      const index = typeof key === 'number' ? key : (/^(?:0|[1-9][0-9]*)$/.test(key) ? Number(key) : NaN);
      if (!Number.isInteger(index) || index < 0) throw new ModSandboxError('配列の添字が不正です。');
      if (index >= cfg.maxArrayLength) throw new ModBudgetError('配列の長さが上限を超えました。');
      object[index] = value; return;
    }
    if (typeof object === 'object' && object && Object.getPrototypeOf(object) === null) {
      if (!Object.prototype.hasOwnProperty.call(object, key) && Object.keys(object).length >= cfg.maxObjectKeys)
        throw new ModBudgetError('オブジェクトのプロパティ数が上限を超えました。');
      object[key] = value; return;
    }
    throw new ModSandboxError('プロパティに代入できません。');
  }

  function assignTarget(node, value, scope, ctx) {
    if (node.type === 'Identifier') { scope.set(node.name, value); return value; }
    if (node.type === 'MemberExpression') {
      const object = evaluate(node.object, scope, ctx);
      const key = node.computed ? evaluate(node.property, scope, ctx) : node.property;
      setMember(object, key, value, ctx);
      return value;
    }
    throw new ModUnsupportedError('代入先が不正です。');
  }

  function evaluate(node, scope, ctx) {
    charge(ctx);
    switch (node.type) {
      case 'Literal': return node.value;
      case 'Identifier': return scope.get(node.name);
      case 'TemplateLiteral': {
        let text = node.quasis[0];
        for (let i = 0; i < node.expressions.length; i++) {
          text += toStringValue(evaluate(node.expressions[i], scope, ctx)) + node.quasis[i + 1];
          if (text.length > cfg.maxStringLength) throw new ModBudgetError('文字列の長さが上限を超えました。');
        }
        return text;
      }
      case 'ArrayExpression': {
        const array = [];
        for (const element of node.elements) {
          if (array.length >= cfg.maxArrayLength) throw new ModBudgetError('配列の長さが上限を超えました。');
          array.push(evaluate(element, scope, ctx));
        }
        return array;
      }
      case 'ObjectExpression': {
        const object = Object.create(null);
        for (const property of node.properties) {
          if (FORBIDDEN_KEYS.has(property.key)) throw new ModSandboxError(`安全上の理由で拒否しました: プロパティ "${property.key}" は使用できません。`);
          if (Object.keys(object).length >= cfg.maxObjectKeys) throw new ModBudgetError('オブジェクトのプロパティ数が上限を超えました。');
          object[property.key] = evaluate(property.value, scope, ctx);
        }
        return object;
      }
      case 'ArrowFunctionExpression': return makeFunction(node, scope);
      case 'UnaryExpression': {
        const value = evaluate(node.argument, scope, ctx);
        if (node.operator === '!') return !toBoolean(value);
        if (node.operator === '-') return -toNumber(value);
        if (node.operator === '+') return toNumber(value);
        throw new ModUnsupportedError(`未対応の単項演算子です: ${node.operator}`);
      }
      case 'UpdateExpression': {
        const old = node.argument.type === 'Identifier' ? scope.get(node.argument.name)
          : getMember(evaluate(node.argument.object, scope, ctx), node.argument.computed ? evaluate(node.argument.property, scope, ctx) : node.argument.property, ctx);
        const next = (node.operator === '++' ? toNumber(old) + 1 : toNumber(old) - 1);
        assignTarget(node.argument, next, scope, ctx);
        return node.prefix ? next : toNumber(old);
      }
      case 'BinaryExpression': {
        const left = evaluate(node.left, scope, ctx), right = evaluate(node.right, scope, ctx);
        return binary(node.operator, left, right);
      }
      case 'LogicalExpression': {
        const left = evaluate(node.left, scope, ctx);
        if (node.operator === '&&') return toBoolean(left) ? evaluate(node.right, scope, ctx) : left;
        return toBoolean(left) ? left : evaluate(node.right, scope, ctx);
      }
      case 'ConditionalExpression':
        return toBoolean(evaluate(node.test, scope, ctx)) ? evaluate(node.consequent, scope, ctx) : evaluate(node.alternate, scope, ctx);
      case 'AssignmentExpression': {
        if (node.left.type === 'Identifier') {
          let value;
          if (node.operator === '=') value = evaluate(node.right, scope, ctx);
          else {
            const current = scope.get(node.left.name);
            value = binary(node.operator[0], current, evaluate(node.right, scope, ctx));
          }
          return assignTarget(node.left, value, scope, ctx);
        }
        const object = evaluate(node.left.object, scope, ctx);
        const key = node.left.computed ? evaluate(node.left.property, scope, ctx) : node.left.property;
        let value;
        if (node.operator === '=') value = evaluate(node.right, scope, ctx);
        else {
          const current = getMember(object, key, ctx);
          value = binary(node.operator[0], current, evaluate(node.right, scope, ctx));
        }
        setMember(object, key, value, ctx);
        return value;
      }
      case 'MemberExpression': {
        const object = evaluate(node.object, scope, ctx);
        const key = node.computed ? evaluate(node.property, scope, ctx) : node.property;
        return getMember(object, key, ctx);
      }
      case 'CallExpression': {
        const callee = evaluate(node.callee, scope, ctx);
        const args = [];
        for (const argument of node.arguments) args.push(evaluate(argument, scope, ctx));
        return invoke(callee, args, ctx);
      }
      case 'NewExpression': {
        const callee = evaluate(node.callee, scope, ctx);
        if (callee?.__modKind !== 'native' || typeof callee.construct !== 'function')
          throw new ModUnsupportedError('未対応の new です。');
        const args = [];
        for (const argument of node.arguments) args.push(evaluate(argument, scope, ctx));
        return callee.construct(args, ctx);
      }
      default:
        throw new ModUnsupportedError(`未対応の式です: ${node.type}`);
    }
  }

  function binary(operator, left, right) {
    switch (operator) {
      case '+': {
        if (typeof left === 'string' || typeof right === 'string') {
          const text = toStringValue(left) + toStringValue(right);
          if (text.length > cfg.maxStringLength) throw new ModBudgetError('文字列の長さが上限を超えました。');
          return text;
        }
        return toNumber(left) + toNumber(right);
      }
      case '-': return toNumber(left) - toNumber(right);
      case '*': return toNumber(left) * toNumber(right);
      case '/': return toNumber(left) / toNumber(right);
      case '%': return toNumber(left) % toNumber(right);
      case '**': return toNumber(left) ** toNumber(right);
      case '<': return toNumber(left) < toNumber(right);
      case '<=': return toNumber(left) <= toNumber(right);
      case '>': return toNumber(left) > toNumber(right);
      case '>=': return toNumber(left) >= toNumber(right);
      case '===': return left === right;
      case '!==': return left !== right;
      case '==': return looseEquals(left, right);
      case '!=': return !looseEquals(left, right);
      default: throw new ModUnsupportedError(`未対応の演算子です: ${operator}`);
    }
  }

  function looseEquals(left, right) {
    if (left === right) return true;
    if ((left === null || left === undefined) && (right === null || right === undefined)) return true;
    if (typeof left === 'object' && left !== null || typeof right === 'object' && right !== null) return false;
    if (typeof left === 'boolean' || typeof right === 'boolean' || typeof left === 'number' || typeof right === 'number')
      return toNumber(left) === toNumber(right);
    return left === right;
  }

  // Run a validated program; returns exported default plus a runner for
  // callbacks registered during execution (dedicated API uses this).
  function run(program, bindings = {}, {maxSteps = cfg.maxStepsPerCall, deadline = null} = {}) {
    const scope = new Scope(null);
    for (const [name, value] of builtinEntries) scope.declare(name, value, true);
    for (const [name, value] of Object.entries(bindings)) scope.declare(name, value, true);
    prepareBlock(program.body, scope);
    const ctx = makeContext({maxSteps, deadline});
    let exported;
    for (const statement of program.body) {
      if (statement.type === 'ExportDefault') { exported = evaluate(statement.expression, scope, ctx); continue; }
      if (statement.type === 'FunctionDeclaration') continue;
      execute(statement, scope, ctx);
    }
    return {exports: {default: exported}, scope, ctx};
  }

  const api = {run, invoke, makeContext, getMember, setMember, cfg};
  return api;
}
