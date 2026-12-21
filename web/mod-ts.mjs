// Static, bounded parser and whitelist validator for chart-local TypeScript
// Mod sources. Nothing here evaluates source text: no eval, new Function,
// dynamic import or host JavaScript. Unsupported syntax and dangerous
// operations fail with explicit errors before any code could run.
import {ModSyntaxError, ModUnsupportedError, ModSecurityError} from './mod-errors.mjs';

export const MOD_TS_LIMITS = Object.freeze({
  maxSourceChars: 512 * 1024, maxTokens: 120_000, maxNodes: 80_000, maxDepth: 64, maxParams: 8,
});

// Hikkaku (https://github.com/pnsk-lab/hikkaku) blocks this runtime can lower
// to Scratch-shaped blocks. Everything else imported from 'hikkaku/blocks' is
// rejected explicitly instead of being silently ignored.
export const HIKKAKU_BLOCKS = Object.freeze(new Set([
  // events
  'whenFlagClicked', 'whenKeyPressed', 'whenBroadcastReceived', 'broadcast', 'broadcastAndWait',
  // control
  'repeat', 'repeatUntil', 'forever', 'wait', 'waitUntil', 'ifThen', 'ifElse', 'stop',
  'createClone', 'CREATE_CLONE_MYSELF', 'deleteThisClone', 'controlStartAsClone',
  // data
  'getVariable', 'setVariableTo', 'changeVariableBy', 'showVariable', 'hideVariable',
  'addToList', 'deleteOfList', 'deleteAllOfList', 'insertAtList', 'replaceItemOfList',
  'getItemOfList', 'getItemNumOfList', 'lengthOfList', 'listContainsItem', 'showList', 'hideList',
  // operators
  'add', 'subtract', 'multiply', 'divide', 'lt', 'equals', 'gt', 'and', 'or', 'not',
  'random', 'join', 'letterOf', 'length', 'contains', 'mod', 'round', 'mathop',
  // motion
  'moveSteps', 'gotoXY', 'changeXBy', 'changeYBy', 'setX', 'setY', 'goTo', 'turnRight',
  'turnLeft', 'pointInDirection',
  // looks
  'say', 'sayForSecs', 'think', 'thinkForSecs', 'show', 'hide', 'switchCostumeTo',
  'nextCostume', 'changeSizeBy', 'setSizeTo', 'getSize',
  // sensing
  'getMouseX', 'getMouseY', 'getTimer', 'resetTimer', 'getMouseDown', 'getKeyPressed',
  // sound
  'playSound', 'playSoundUntilDone', 'stopAllSounds', 'setVolumeTo', 'changeVolumeBy',
  // pen
  'eraseAll', 'stamp', 'penDown', 'penUp', 'setPenColorTo', 'changePenSizeBy', 'setPenSizeTo',
]));

// Dedicated Ne:Laser Mod API namespaces/functions in 'rustlaser'. Only these
// member names exist; a Mod can never reach DOM, network, storage or host JS.
export const RUSTLASER_API = Object.freeze({
  functions: Object.freeze(new Set(['onStart', 'onSignal', 'onFrame', 'stop'])),
  namespaces: Object.freeze({
    draw: Object.freeze(new Set(['line', 'rect', 'line3D'])),
    audio: Object.freeze(new Set(['play', 'stopAll'])),
    input: Object.freeze(new Set(['isDown', 'mouseX', 'mouseY', 'mouseDown'])),
    host: Object.freeze(new Set(['beat', 'camera', 'keys'])),
  }),
});

const ALLOWED_MODULES = Object.freeze({
  'hikkaku-ts': Object.freeze({hikkaku: Object.freeze(new Set(['Project'])), 'hikkaku/blocks': HIKKAKU_BLOCKS}),
  'rustlaser-ts': Object.freeze({rustlaser: null}), // null = dedicated API table above
});

const FORBIDDEN_IDENTIFIERS = new Set(('eval Function globalThis window document self top parent frames ' +
  'fetch XMLHttpRequest WebSocket EventSource importScripts require process module exports ' +
  'setTimeout setInterval clearTimeout clearInterval requestAnimationFrame queueMicrotask ' +
  'Promise Proxy Reflect Symbol constructor prototype __proto__ localStorage sessionStorage indexedDB ' +
  'navigator location history postMessage Worker SharedWorker Audio Image Blob File FileReader URL ' +
  'crypto Atomics SharedArrayBuffer WebAssembly Date JSON Object Array String Number Boolean Map Set ' +
  'WeakMap WeakSet BigInt RegExp Error TypeError RangeError SyntaxError console arguments NaN Infinity'
).split(' '));

// Prototype-chain or function-meta members are refused even on host objects.
const FORBIDDEN_MEMBERS = new Set(['constructor', 'prototype', '__proto__', 'call', 'apply', 'bind', 'caller', 'callee']);
const ALLOWED_GLOBALS = new Set(['Math', 'undefined', 'true', 'false', 'null']);
const MATH_MEMBERS = new Set(['floor', 'ceil', 'round', 'abs', 'min', 'max', 'sqrt', 'sin', 'cos', 'pow', 'PI']);
const UNSUPPORTED_KEYWORDS = new Set(['class', 'interface', 'type', 'enum', 'extends', 'implements', 'async',
  'await', 'try', 'catch', 'finally', 'throw', 'switch', 'case', 'default', 'delete', 'typeof', 'in', 'of',
  'instanceof', 'void', 'this', 'super', 'yield', 'static', 'public', 'private', 'protected', 'readonly',
  'declare', 'namespace', 'do', 'function', 'var']);

const ID_START = /[A-Za-z_$]/, ID_PART = /[A-Za-z0-9_$]/;
const MULTI_SYMBOLS = ['===', '!==', '...', '**=', '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.',
  '**', '++', '--', '+=', '-=', '*=', '/=', '%=', '<<', '>>', '&=', '|=', '^='];
const SINGLE_SYMBOLS = '{}()[];:,.?+-*/%!<>=|&^~';
const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=']);

const fail = (message, token) => {
  throw new ModSyntaxError(message, token?.line, token?.column);
};
const unsupported = (message, token) => {
  throw new ModUnsupportedError(token?.line ? `${message} (${token.line}:${token.column})` : message);
};

function readEscape(text, start, token, {template = false} = {}) {
  // start points at the backslash. Returns [decoded, nextIndex].
  const next = text[start + 1];
  if (next === undefined) fail('文字列リテラルが閉じられていません。', token);
  if (next === 'n') return ['\n', start + 2];
  if (next === 'r') return ['\r', start + 2];
  if (next === 't') return ['\t', start + 2];
  if (next === '0') return ['\0', start + 2];
  if (next === '\\' || next === '\'' || next === '"' || next === '`' || next === '$') return [next, start + 2];
  if (next === 'u') {
    const hex = text.slice(start + 2, start + 6);
    if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('未対応のUnicodeエスケープです。', token);
    return [String.fromCharCode(parseInt(hex, 16)), start + 6];
  }
  if (next === '\n' && template) return ['', start + 2];
  unsupported('未対応のエスケープシーケンスです。', token);
}

function tokenize(text) {
  const tokens = [];
  let i = 0, line = 1, column = 1;
  const bump = (ch) => { if (ch === '\n') { line++; column = 1; } else column++; };
  const push = (token) => {
    if (tokens.length >= MOD_TS_LIMITS.maxTokens) throw new ModSyntaxError('Modスクリプトが大きすぎます（トークン上限）。');
    tokens.push(token);
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === ' ' || ch === '\t' || ch === '\r') { i++; column++; continue; }
    if (ch === '\n') { i++; bump(ch); continue; }
    if (ch === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (ch === '/' && text[i + 1] === '*') {
      const startLine = line, startColumn = column;
      i += 2; column += 2;
      let closed = false;
      while (i < text.length) {
        if (text[i] === '*' && text[i + 1] === '/') { i += 2; column += 2; closed = true; break; }
        bump(text[i]); i++;
      }
      if (!closed) throw new ModSyntaxError('ブロックコメントが閉じられていません。', startLine, startColumn);
      continue;
    }
    if (ch === '"' || ch === '\'') {
      const token = {type: 'string', line, column}, startLine = line, startColumn = column;
      const quote = ch; let value = ''; i++; column++;
      let closed = false;
      while (i < text.length) {
        const c = text[i];
        if (c === quote) { i++; column++; closed = true; break; }
        if (c === '\n' || c === '\r') fail('文字列リテラルが閉じられていません。', {line: startLine, column: startColumn});
        if (c === '\\') {
          const [decoded, next] = readEscape(text, i, {line: startLine, column: startColumn});
          value += decoded; column += next - i; i = next; continue;
        }
        if (value.length > 100_000) fail('文字列リテラルが長すぎます。', {line: startLine, column: startColumn});
        value += c; i++; column++;
      }
      if (!closed) fail('文字列リテラルが閉じられていません。', {line: startLine, column: startColumn});
      push({...token, value});
      continue;
    }
    if (ch === '`') {
      const token = {type: 'template', line, column, quasis: [], expressions: []};
      const startToken = {line, column};
      let raw = ''; i++; column++;
      let closed = false;
      while (i < text.length) {
        const c = text[i];
        if (c === '`') { token.quasis.push(raw); i++; column++; closed = true; break; }
        if (c === '\\') {
          const [decoded, next] = readEscape(text, i, {line, column}, {template: true});
          raw += decoded; column += next - i; i = next; continue;
        }
        if (c === '$' && text[i + 1] === '{') {
          token.quasis.push(raw); raw = '';
          i += 2; column += 2;
          const exprLine = line, exprColumn = column;
          let depth = 1, start = i;
          while (i < text.length && depth > 0) {
            const e = text[i];
            if (e === '"' || e === '\'' || e === '`') {
              const quote = e; i++; column++;
              while (i < text.length && text[i] !== quote) {
                if (text[i] === '\\') { i += 2; column += 2; continue; }
                if (text[i] === '\n' && quote !== '`') fail('テンプレート内の文字列が閉じられていません。', startToken);
                bump(text[i]); i++;
              }
              if (i >= text.length) fail('テンプレート内の文字列が閉じられていません。', startToken);
              i++; column++; continue;
            }
            if (e === '{') depth++;
            else if (e === '}') { depth--; if (depth === 0) break; }
            bump(e); i++;
          }
          if (depth !== 0) fail('テンプレートの ${...} が閉じられていません。', startToken);
          const source = text.slice(start, i);
          if (!source.trim()) fail('テンプレートの ${...} が空です。', startToken);
          token.expressions.push({source, line: exprLine, column: exprColumn});
          i++; column++; // closing }
          continue;
        }
        if (raw.length > 100_000) fail('テンプレート文字列が長すぎます。', startToken);
        if (c === '\n') { bump(c); raw += c; i++; continue; }
        raw += c; i++; column++;
      }
      if (!closed) fail('テンプレート文字列が閉じられていません。', startToken);
      push(token);
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(text[i + 1] ?? ''))) {
      const startLine = line, startColumn = column, start = i;
      if (ch === '0' && (text[i + 1] === 'x' || text[i + 1] === 'X')) {
        i += 2; column += 2;
        while (i < text.length && /[0-9a-fA-F]/.test(text[i])) { i++; column++; }
        if (i === start + 2) fail('数値リテラルが不正です。', {line: startLine, column: startColumn});
      } else {
        while (i < text.length && /[0-9]/.test(text[i])) { i++; column++; }
        if (text[i] === '.') { i++; column++; while (i < text.length && /[0-9]/.test(text[i])) { i++; column++; } }
        if (text[i] === 'e' || text[i] === 'E') {
          let j = i + 1; if (text[j] === '+' || text[j] === '-') j++;
          if (/[0-9]/.test(text[j] ?? '')) { i = j; while (i < text.length && /[0-9]/.test(text[i])) { i++; column++; } }
        }
      }
      if (text[i] === '_') unsupported('数値の桁区切り(_)は未対応です。', {line: startLine, column: startColumn});
      if (text[i] === 'n') unsupported('BigIntリテラルは未対応です。', {line: startLine, column: startColumn});
      if (i < text.length && ID_PART.test(text[i])) fail('数値リテラルの直後に識別子が続いています。', {line: startLine, column: startColumn});
      const raw = text.slice(start, i), value = Number(raw);
      if (!Number.isFinite(value)) fail('数値リテラルが範囲外です。', {line: startLine, column: startColumn});
      push({type: 'number', value, raw, line: startLine, column: startColumn});
      continue;
    }
    if (ID_START.test(ch)) {
      const startLine = line, startColumn = column, start = i;
      i++; column++;
      while (i < text.length && ID_PART.test(text[i])) { i++; column++; }
      if (i < text.length && text.charCodeAt(i) > 127) unsupported('Unicode識別子は未対応です。', {line: startLine, column: startColumn});
      push({type: 'ident', value: text.slice(start, i), line: startLine, column: startColumn});
      continue;
    }
    if (ch.charCodeAt(0) > 127) unsupported(`未対応の文字です: ${JSON.stringify(ch)}`, {line, column});
    const multi = MULTI_SYMBOLS.find(symbol => text.startsWith(symbol, i));
    if (multi) { push({type: 'punct', value: multi, line, column}); i += multi.length; column += multi.length; continue; }
    if (SINGLE_SYMBOLS.includes(ch)) { push({type: 'punct', value: ch, line, column}); i++; column++; continue; }
    fail(`解析できない文字です: ${JSON.stringify(ch)}`, {line, column});
  }
  return tokens;
}

class Parser {
  constructor(tokens, {lineOffset = 0, columnOffset = 0} = {}) {
    this.tokens = tokens;
    this.pos = 0;
    this.nodes = 0;
    this.depth = 0;
    this.lineOffset = lineOffset;
    this.columnOffset = columnOffset;
    this.eof = {type: 'eof', value: '', line: 0, column: 0};
  }
  peek(offset = 0) { return this.tokens[this.pos + offset] ?? this.eof; }
  at(value, offset = 0) { const t = this.peek(offset); return t.type !== 'eof' && t.value === value; }
  isIdent(offset = 0) { return this.peek(offset).type === 'ident'; }
  take() { return this.tokens[this.pos++] ?? this.eof; }
  eat(value) { return this.at(value) ? (this.pos++, true) : false; }
  expect(value, message = `"${value}" が必要です。`) {
    if (!this.at(value)) fail(message, this.peek());
    return this.take();
  }
  expectIdent(message = '識別子が必要です。') {
    const t = this.peek();
    if (t.type !== 'ident') fail(message, t);
    this.take();
    return t.value;
  }
  node(node) {
    if (++this.nodes > MOD_TS_LIMITS.maxNodes) throw new ModSyntaxError('Modスクリプトが大きすぎます（構文要素の上限）。');
    return node;
  }
  enter(token) {
    if (++this.depth > MOD_TS_LIMITS.maxDepth) unsupported('入れ子が深すぎます。', token ?? this.peek());
  }
  leave() { this.depth--; }

  parseProgram() {
    const body = [];
    while (this.peek().type !== 'eof') body.push(this.parseStatement());
    return this.node({type: 'Program', body});
  }

  parseStatement() {
    const token = this.peek();
    if (this.eat(';')) return this.node({type: 'EmptyStatement'});
    if (this.at('{')) return this.parseBlock();
    if (token.type === 'ident') {
      switch (token.value) {
        case 'import': return this.parseImport();
        case 'export': return this.parseExport();
        case 'const': case 'let': return this.parseVariableDeclaration(true);
        case 'var': unsupported('var 宣言は未対応です。const か let を使ってください。', token); break;
        case 'function': return this.parseFunctionDeclaration();
        case 'return': return this.parseReturn();
        case 'if': return this.parseIf();
        case 'while': return this.parseWhile();
        case 'for': return this.parseFor();
        case 'break': this.take(); this.eat(';'); return this.node({type: 'BreakStatement'});
        case 'continue': this.take(); this.eat(';'); return this.node({type: 'ContinueStatement'});
        default:
          if (UNSUPPORTED_KEYWORDS.has(token.value)) unsupported(`未対応の構文です: ${token.value}`, token);
      }
    }
    const expression = this.parseExpression();
    if (!this.eat(';') && !this.at('}') && this.peek().type !== 'eof') fail('";" が必要です。', this.peek());
    return this.node({type: 'ExpressionStatement', expression});
  }

  parseBlock() {
    const open = this.expect('{');
    this.enter(open);
    const body = [];
    while (!this.at('}')) {
      if (this.peek().type === 'eof') fail('ブロックが閉じられていません。', open);
      body.push(this.parseStatement());
    }
    this.leave();
    this.expect('}');
    return this.node({type: 'BlockStatement', body});
  }

  parseImport() {
    const start = this.expect('import');
    if (!this.at('{')) unsupported('import は import { 名前 } from \'モジュール名\'; の形のみ対応します。', this.peek());
    this.take();
    const specifiers = [];
    while (!this.at('}')) {
      const imported = this.expectIdent('import する名前が必要です。');
      let local = imported;
      if (this.at('as')) { this.take(); local = this.expectIdent('別名が必要です。'); }
      specifiers.push({imported, local});
      if (!this.eat(',')) break;
      if (this.at('}')) break;
    }
    this.expect('}');
    const from = this.peek();
    if (!(from.type === 'ident' && from.value === 'from')) unsupported('import には from \'モジュール名\' が必要です。', from);
    this.take();
    const source = this.take();
    if (source.type !== 'string') fail('モジュール名は文字列で指定してください。', source);
    this.eat(';');
    if (!specifiers.length) fail('import する名前がありません。', start);
    return this.node({type: 'ImportDeclaration', specifiers, source: source.value, line: start.line, column: start.column});
  }

  parseExport() {
    const start = this.expect('export');
    if (this.at('default')) {
      this.take();
      const expression = this.parseExpression();
      if (!this.eat(';') && !this.at('}') && this.peek().type !== 'eof') fail('";" が必要です。', this.peek());
      return this.node({type: 'ExportDefault', expression, line: start.line, column: start.column});
    }
    if (this.at('const') || this.at('let') || this.at('function')) return this.parseStatement();
    unsupported('未対応の export です。export default または宣言にのみ対応します。', this.peek());
  }

  parseVariableDeclaration(consumeSemicolon) {
    const kindToken = this.take();
    const declarations = [];
    do {
      if (this.at('{') || this.at('[')) unsupported('分割代入は未対応です。', this.peek());
      const nameToken = this.peek();
      const name = this.expectIdent('変数名が必要です。');
      if (this.at(':')) { this.take(); this.skipType(new Set(['=', ',', ';', ')'])); }
      if (!this.eat('=')) {
        if (!consumeSemicolon && this.isIdent() && (this.at('of') || this.at('in')))
          unsupported('for...of / for...in は未対応です。', this.peek());
        unsupported(`変数 ${name} の初期化式が必要です。`, this.peek());
      }
      const init = this.parseAssignment();
      declarations.push({name, init, line: nameToken.line, column: nameToken.column});
      if (!this.eat(',')) break;
    } while (true);
    if (consumeSemicolon && !this.eat(';') && !this.at('}') && this.peek().type !== 'eof') fail('";" が必要です。', this.peek());
    return this.node({type: 'VariableDeclaration', kind: kindToken.value, declarations});
  }

  parseFunctionDeclaration() {
    const start = this.expect('function');
    if (this.at('*')) unsupported('ジェネレーター関数は未対応です。', this.peek());
    const name = this.expectIdent('関数名が必要です。');
    this.expect('(');
    const params = this.parseParams();
    this.expect(')');
    if (this.at(':')) { this.take(); this.skipType(new Set(['{'])); }
    const body = this.parseBlock();
    return this.node({type: 'FunctionDeclaration', name, params, body, line: start.line, column: start.column});
  }

  parseParams() {
    const params = [];
    if (this.at(')')) return params;
    do {
      if (this.at('...')) unsupported('残余引数(...)は未対応です。', this.peek());
      const token = this.peek();
      const name = this.expectIdent('引数名が必要です。');
      if (params.includes(name)) fail(`引数 ${name} が重複しています。`, token);
      if (this.at(':')) { this.take(); this.skipType(new Set([',', ')', '='])); }
      if (this.at('=')) unsupported('引数の既定値は未対応です。', this.peek());
      params.push(name);
      if (params.length > MOD_TS_LIMITS.maxParams) unsupported('引数が多すぎます。', token);
      if (!this.eat(',')) break;
    } while (!this.at(')'));
    return params;
  }

  // Type annotations are erased statically; this only skips their tokens.
  skipType(stops) {
    let depth = 0;
    const start = this.peek();
    while (this.peek().type !== 'eof') {
      const t = this.peek(), v = t.value;
      if (depth === 0 && stops.has(v)) return;
      if (t.type === 'punct') {
        if (v === '=>' && depth === 0) return;
        if (v === '(' || v === '[' || v === '{' || v === '<') depth++;
        else if (v === ')' || v === ']' || v === '}' || v === '>') { if (depth === 0) return; depth--; }
      }
      this.take();
    }
    fail('型注釈を解析できませんでした。', start);
  }

  parseReturn() {
    const start = this.expect('return');
    let argument = null;
    if (!this.at(';') && !this.at('}') && this.peek().type !== 'eof') argument = this.parseExpression();
    this.eat(';');
    return this.node({type: 'ReturnStatement', argument, line: start.line, column: start.column});
  }

  parseIf() {
    const start = this.expect('if');
    this.expect('(');
    const test = this.parseExpression();
    this.expect(')');
    this.enter(start);
    const consequent = this.parseStatement();
    let alternate = null;
    if (this.at('else')) { this.take(); alternate = this.parseStatement(); }
    this.leave();
    return this.node({type: 'IfStatement', test, consequent, alternate});
  }

  parseWhile() {
    const start = this.expect('while');
    this.expect('(');
    const test = this.parseExpression();
    this.expect(')');
    this.enter(start);
    const body = this.parseStatement();
    this.leave();
    return this.node({type: 'WhileStatement', test, body});
  }

  parseFor() {
    const start = this.expect('for');
    if (this.at('await')) unsupported('for await は未対応です。', this.peek());
    this.expect('(');
    if (this.at('const') || this.at('let') || this.at('var')) {
      if (this.at('var')) unsupported('var 宣言は未対応です。', this.peek());
      var init = this.parseVariableDeclaration(false);
      if (this.isIdent() && (this.peek().value === 'of' || this.peek().value === 'in'))
        unsupported('for...of / for...in は未対応です。', this.peek());
    } else if (!this.at(';')) {
      var init = this.parseExpression();
    } else {
      var init = null;
    }
    this.expect(';');
    const test = this.at(';') ? null : this.parseExpression();
    this.expect(';');
    const update = this.at(')') ? null : this.parseExpression();
    this.expect(')');
    this.enter(start);
    const body = this.parseStatement();
    this.leave();
    return this.node({type: 'ForStatement', init, test, update, body});
  }

  parseExpression() { return this.parseAssignment(); }

  parseAssignment() {
    const left = this.parseConditional();
    const token = this.peek();
    if (token.type === 'punct' && ASSIGN_OPS.has(token.value)) {
      if (left.type !== 'Identifier' && left.type !== 'MemberExpression')
        unsupported('代入先が不正です。', token);
      this.take();
      this.enter(token);
      const right = this.parseAssignment();
      this.leave();
      return this.node({type: 'AssignmentExpression', operator: token.value, left, right});
    }
    if (token.type === 'punct' && ['&&=', '||=', '??=', '**=', '<<=', '>>=', '&=', '|=', '^='].includes(token.value))
      unsupported(`未対応の代入演算子です: ${token.value}`, token);
    return left;
  }

  parseConditional() {
    const test = this.parseAs();
    if (!this.at('?')) return test;
    const token = this.take();
    this.enter(token);
    const consequent = this.parseAssignment();
    this.expect(':');
    const alternate = this.parseAssignment();
    this.leave();
    return this.node({type: 'ConditionalExpression', test, consequent, alternate});
  }

  parseBinaryRest(nextMethod, operators, type) {
    let left = nextMethod.call(this);
    for (;;) {
      const token = this.peek();
      if (token.type !== 'punct' || !operators.includes(token.value)) return left;
      this.take();
      this.enter(token);
      const right = nextMethod.call(this);
      this.leave();
      left = this.node({type, operator: token.value, left, right, line: token.line, column: token.column});
    }
  }

  // TypeScript `expr as Type` is erased statically; only simple type names
  // (qualified names, generics, arrays, unions) are accepted.
  parseAs() {
    let expression = this.parseLogicalOr();
    while (this.at('as')) {
      const token = this.take();
      if (!this.isIdent()) fail('as の後に型名が必要です。', this.peek());
      let depth = 0;
      for (;;) {
        const t = this.peek(), v = t.value;
        if (t.type === 'ident') { this.take(); continue; }
        if (t.type === 'punct' && depth === 0 && (v === '.' || v === '|')) { this.take(); continue; }
        if (t.type === 'punct' && v === '<') { depth++; this.take(); continue; }
        if (t.type === 'punct' && v === '>' && depth > 0) { depth--; this.take(); continue; }
        if (t.type === 'punct' && v === '[' && this.peek(1).value === ']') { this.take(); this.take(); continue; }
        break;
      }
      if (depth !== 0) fail('as の型指定が閉じられていません。', token);
    }
    return expression;
  }

  parseLogicalOr() {
    let left = this.parseLogicalAnd();
    for (;;) {
      const token = this.peek();
      if (token.type === 'punct' && token.value === '||') {
        this.take(); this.enter(token); const right = this.parseLogicalAnd(); this.leave();
        left = this.node({type: 'LogicalExpression', operator: '||', left, right, line: token.line, column: token.column});
      } else if (token.type === 'punct' && token.value === '??') {
        unsupported('未対応の演算子です: ??', token);
      } else return left;
    }
  }

  parseLogicalAnd() {
    let left = this.parseEquality();
    for (;;) {
      const token = this.peek();
      if (token.type !== 'punct' || token.value !== '&&') return left;
      this.take(); this.enter(token); const right = this.parseEquality(); this.leave();
      left = this.node({type: 'LogicalExpression', operator: '&&', left, right, line: token.line, column: token.column});
    }
  }

  parseEquality() {
    let left = this.parseRelational();
    for (;;) {
      const token = this.peek();
      if (token.type !== 'punct' || !['==', '!=', '===', '!=='].includes(token.value)) return left;
      this.take(); this.enter(token); const right = this.parseRelational(); this.leave();
      left = this.node({type: 'BinaryExpression', operator: token.value, left, right, line: token.line, column: token.column});
    }
  }

  parseRelational() {
    let left = this.parseAdditive();
    for (;;) {
      const token = this.peek();
      if (token.type !== 'punct') return left;
      if (['<', '<=', '>', '>='].includes(token.value)) {
        this.take(); this.enter(token); const right = this.parseAdditive(); this.leave();
        left = this.node({type: 'BinaryExpression', operator: token.value, left, right, line: token.line, column: token.column});
      } else if (['<<', '>>', '&', '|', '^'].includes(token.value)) {
        unsupported(`未対応の演算子です: ${token.value}`, token);
      } else return left;
    }
  }

  parseAdditive() {
    let left = this.parseMultiplicative();
    for (;;) {
      const token = this.peek();
      if (token.type !== 'punct' || !['+', '-'].includes(token.value)) return left;
      this.take(); this.enter(token); const right = this.parseMultiplicative(); this.leave();
      left = this.node({type: 'BinaryExpression', operator: token.value, left, right, line: token.line, column: token.column});
    }
  }

  parseMultiplicative() {
    let left = this.parseExponent();
    for (;;) {
      const token = this.peek();
      if (token.type !== 'punct' || !['*', '/', '%'].includes(token.value)) return left;
      this.take(); this.enter(token); const right = this.parseExponent(); this.leave();
      left = this.node({type: 'BinaryExpression', operator: token.value, left, right, line: token.line, column: token.column});
    }
  }

  parseExponent() {
    const left = this.parseUnary();
    if (!this.at('**')) return left;
    const token = this.take();
    this.enter(token);
    const right = this.parseExponent();
    this.leave();
    return this.node({type: 'BinaryExpression', operator: '**', left, right, line: token.line, column: token.column});
  }

  parseUnary() {
    const token = this.peek();
    if (token.type === 'punct' && ['!', '-', '+'].includes(token.value)) {
      this.take(); this.enter(token);
      const argument = this.parseUnary();
      this.leave();
      return this.node({type: 'UnaryExpression', operator: token.value, argument, line: token.line, column: token.column});
    }
    if (token.type === 'punct' && ['++', '--'].includes(token.value)) {
      this.take(); this.enter(token);
      const argument = this.parseUnary();
      this.leave();
      if (argument.type !== 'Identifier' && argument.type !== 'MemberExpression') unsupported('++/-- の対象が不正です。', token);
      return this.node({type: 'UpdateExpression', operator: token.value, prefix: true, argument, line: token.line, column: token.column});
    }
    if (token.type === 'punct' && token.value === '~') unsupported('未対応の演算子です: ~', token);
    if (token.type === 'ident' && ['typeof', 'void', 'delete', 'await'].includes(token.value))
      unsupported(`未対応の構文です: ${token.value}`, token);
    return this.parsePostfix();
  }

  parsePostfix() {
    let expression = this.parseCallMember();
    for (;;) {
      const token = this.peek();
      if (token.type === 'punct' && ['++', '--'].includes(token.value)) {
        if (expression.type !== 'Identifier' && expression.type !== 'MemberExpression') unsupported('++/-- の対象が不正です。', token);
        this.take();
        expression = this.node({type: 'UpdateExpression', operator: token.value, prefix: false, argument: expression, line: token.line, column: token.column});
      } else return expression;
    }
  }

  parseCallMember() {
    let expression = this.parsePrimary();
    for (;;) {
      const token = this.peek();
      if (this.at('(')) {
        this.take(); this.enter(token);
        const args = [];
        if (!this.at(')')) {
          do {
            if (this.at('...')) unsupported('スプレッド構文(...)は未対応です。', this.peek());
            args.push(this.parseAssignment());
            if (args.length > 64) unsupported('引数が多すぎます。', token);
          } while (this.eat(',') && !this.at(')'));
        }
        this.expect(')');
        this.leave();
        expression = this.node({type: 'CallExpression', callee: expression, arguments: args, line: token.line, column: token.column});
      } else if (this.at('.')) {
        this.take();
        const property = this.peek();
        if (property.type !== 'ident') fail('"." の後にプロパティ名が必要です。', property);
        this.take();
        expression = this.node({type: 'MemberExpression', object: expression, property: property.value, computed: false, line: property.line, column: property.column});
      } else if (this.at('[')) {
        const open = this.take();
        if (this.at(']')) fail('[] の中に式が必要です。', open);
        this.enter(open);
        const property = this.parseExpression();
        this.leave();
        this.expect(']');
        expression = this.node({type: 'MemberExpression', object: expression, property, computed: true, line: open.line, column: open.column});
      } else if (this.at('?.')) {
        unsupported('オプショナルチェーン(?.)は未対応です。', token);
      } else if (this.at('!')) {
        unsupported('TypeScriptの非nullアサーション(!)は未対応です。', token);
      } else return expression;
    }
  }

  parsePrimary() {
    const token = this.peek();
    if (token.type === 'number' || token.type === 'string') { this.take(); return this.node({type: 'Literal', value: token.value, line: token.line, column: token.column}); }
    if (token.type === 'template') {
      this.take();
      const expressions = token.expressions.map(({source, line, column}) => {
        const inner = new Parser([...tokenize(source), this.eof], {lineOffset: line - 1, columnOffset: column - 1});
        const expression = inner.parseExpression();
        if (inner.peek().type !== 'eof') fail('テンプレートの ${...} を解析できませんでした。', inner.peek());
        return expression;
      });
      return this.node({type: 'TemplateLiteral', quasis: token.quasis.slice(), expressions, line: token.line, column: token.column});
    }
    if (token.type === 'ident') {
      switch (token.value) {
        case 'true': this.take(); return this.node({type: 'Literal', value: true, line: token.line, column: token.column});
        case 'false': this.take(); return this.node({type: 'Literal', value: false, line: token.line, column: token.column});
        case 'null': this.take(); return this.node({type: 'Literal', value: null, line: token.line, column: token.column});
        case 'undefined': this.take(); return this.node({type: 'Literal', value: undefined, line: token.line, column: token.column});
        case 'new': return this.parseNew();
        case 'function': unsupported('関数式(function)は未対応です。function 宣言かアロー関数を使ってください。', token); break;
        default:
          if (UNSUPPORTED_KEYWORDS.has(token.value)) unsupported(`未対応の構文です: ${token.value}`, token);
      }
      if (this.at('=>', 1)) {
        this.take();
        this.take();
        this.enter(token);
        const body = this.at('{') ? this.parseBlock() : this.parseAssignment();
        this.leave();
        return this.node({type: 'ArrowFunctionExpression', params: [token.value], body, expression: body.type !== 'BlockStatement', line: token.line, column: token.column});
      }
      this.take();
      return this.node({type: 'Identifier', name: token.value, line: token.line, column: token.column});
    }
    if (this.at('(')) {
      const arrow = this.tryArrow();
      if (arrow) return arrow;
      const open = this.take();
      this.enter(open);
      const expression = this.parseExpression();
      this.leave();
      this.expect(')');
      return expression;
    }
    if (this.at('[')) {
      const open = this.take();
      this.enter(open);
      const elements = [];
      while (!this.at(']')) {
        if (this.at(',')) unsupported('配列の空要素は未対応です。', this.peek());
        if (this.at('...')) unsupported('スプレッド構文(...)は未対応です。', this.peek());
        elements.push(this.parseAssignment());
        if (elements.length > 1000) unsupported('配列リテラルが大きすぎます。', open);
        if (!this.eat(',')) break;
      }
      this.leave();
      this.expect(']');
      return this.node({type: 'ArrayExpression', elements, line: open.line, column: open.column});
    }
    if (this.at('{')) {
      const open = this.take();
      this.enter(open);
      const properties = [];
      while (!this.at('}')) {
        const keyToken = this.peek();
        let key;
        if (keyToken.type === 'ident' || keyToken.type === 'string') { key = keyToken.value; this.take(); }
        else if (keyToken.type === 'number') unsupported('数値のプロパティ名は未対応です。', keyToken);
        else unsupported('未対応のプロパティ構文です。', keyToken);
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') unsupported(`未対応のプロパティ名です: ${key}`, keyToken);
        if (this.at(':')) { this.take(); properties.push({key, value: this.parseAssignment()}); }
        else if (keyToken.type === 'ident') properties.push({key, value: this.node({type: 'Identifier', name: key, line: keyToken.line, column: keyToken.column})});
        else fail('プロパティ値が必要です。', this.peek());
        if (properties.length > 128) unsupported('オブジェクトのプロパティが多すぎます。', open);
        if (!this.eat(',')) break;
      }
      this.leave();
      this.expect('}');
      return this.node({type: 'ObjectExpression', properties, line: open.line, column: open.column});
    }
    fail('式が必要です。', token);
  }

  tryArrow() {
    const save = this.pos, saveNodes = this.nodes, saveDepth = this.depth;
    const open = this.peek();
    try {
      this.take(); // (
      this.enter(open);
      const params = this.parseParams();
      this.expect(')');
      if (this.at(':')) { this.take(); this.skipType(new Set(['=>'])); }
      if (!this.at('=>')) { this.restore(save, saveNodes, saveDepth); return null; }
      this.take();
      const body = this.at('{') ? this.parseBlock() : this.parseAssignment();
      this.leave();
      return this.node({type: 'ArrowFunctionExpression', params, body, expression: body.type !== 'BlockStatement', line: open.line, column: open.column});
    } catch {
      // Not an arrow header: restore and let parenthesized-expression parsing
      // report any real syntax error at the actual token.
      this.restore(save, saveNodes, saveDepth);
      return null;
    }
  }
  restore(pos, nodes, depth) { this.pos = pos; this.nodes = nodes; this.depth = depth; }

  parseNew() {
    const start = this.expect('new');
    let callee = this.parsePrimary();
    while (this.at('.')) {
      this.take();
      const property = this.peek();
      if (property.type !== 'ident') fail('プロパティ名が必要です。', property);
      this.take();
      callee = this.node({type: 'MemberExpression', object: callee, property: property.value, computed: false, line: property.line, column: property.column});
    }
    this.expect('(');
    const args = [];
    if (!this.at(')')) {
      do { args.push(this.parseAssignment()); } while (this.eat(',') && !this.at(')'));
    }
    this.expect(')');
    return this.node({type: 'NewExpression', callee, arguments: args, line: start.line, column: start.column});
  }
}

function importTable(language, token) {
  const allowed = ALLOWED_MODULES[language];
  if (!allowed) unsupported(`未対応のMod言語です: ${language}`, token);
  return allowed;
}

function validateProgram(program, language) {
  const table = importTable(language, {line: program.body[0]?.line, column: program.body[0]?.column});
  const declared = new Set(), imports = new Map(), namespaces = new Map();
  const addDeclared = (name, token) => {
    if (FORBIDDEN_IDENTIFIERS.has(name)) throw new ModSecurityError(`安全上の理由で拒否しました: 識別子 "${name}" は使用できません${token?.line ? ` (${token.line}:${token.column})` : ''}`);
    if (FORBIDDEN_MEMBERS.has(name)) throw new ModSecurityError(`安全上の理由で拒否しました: 名前 "${name}" は使用できません`);
    declared.add(name);
  };
  function collect(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const item of node) collect(item); return; }
    switch (node.type) {
      case 'ImportDeclaration':
        for (const {imported, local} of node.specifiers) addDeclared(local, node);
        break;
      case 'VariableDeclaration':
        for (const decl of node.declarations) addDeclared(decl.name, decl);
        break;
      case 'FunctionDeclaration':
        addDeclared(node.name, node);
        for (const param of node.params) addDeclared(param, node);
        collect(node.body);
        break;
      case 'ArrowFunctionExpression':
        for (const param of node.params) addDeclared(param, node);
        collect(node.body);
        break;
      case 'BlockStatement': collect(node.body); break;
      case 'IfStatement': collect(node.consequent); collect(node.alternate); break;
      case 'WhileStatement': collect(node.body); break;
      case 'ForStatement': collect(node.init); collect(node.body); break;
      default:
        for (const key of Object.keys(node)) if (key !== 'type') collect(node[key]);
    }
  }
  collect(program);

  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const item of node) walk(item); return; }
    switch (node.type) {
      case 'ImportDeclaration': {
        const source = node.source;
        if (!Object.hasOwn(table, source))
          throw new ModUnsupportedError(language === 'hikkaku-ts' && source === 'hikkaku/assets'
            ? '未対応です: Hikkakuの素材参照(IMAGES)は安全ランタイムで未対応です。'
            : `許可されていないモジュールです: "${source}"`);
        for (const {imported, local} of node.specifiers) {
          if (imports.has(local)) throw new ModUnsupportedError(`import 名が重複しています: ${local}`);
          if (language === 'rustlaser-ts') {
            if (RUSTLASER_API.functions.has(imported)) imports.set(local, {module: source, imported, namespace: null});
            else if (Object.hasOwn(RUSTLASER_API.namespaces, imported)) {
              imports.set(local, {module: source, imported, namespace: imported});
              namespaces.set(local, imported);
            } else throw new ModUnsupportedError(`許可されていないAPIです: rustlaser.${imported}`);
          } else {
            const allowedNames = table[source];
            if (!allowedNames.has(imported)) throw new ModUnsupportedError(`未対応のHikkaku APIです: ${imported}`);
            imports.set(local, {module: source, imported, namespace: null});
          }
        }
        return;
      }
      case 'NewExpression': {
        if (language === 'hikkaku-ts' && node.callee.type === 'Identifier' && node.callee.name === 'Project' &&
            imports.get(node.callee.name)?.imported === 'Project') return walkArgs(node.arguments);
        throw new ModUnsupportedError('未対応の new です: Project(...) のみ許可されています。', node.line);
      }
      case 'Identifier': {
        if (FORBIDDEN_IDENTIFIERS.has(node.name))
          throw new ModSecurityError(`安全上の理由で拒否しました: 識別子 "${node.name}" は使用できません${node.line ? ` (${node.line}:${node.column})` : ''}`);
        if (declared.has(node.name) || imports.has(node.name) || ALLOWED_GLOBALS.has(node.name)) return;
        throw new ModUnsupportedError(`未定義の識別子です: ${node.name}${node.line ? ` (${node.line}:${node.column})` : ''}`);
      }
      case 'MemberExpression': {
        if (node.computed) {
          if (node.object.type === 'Identifier' && namespaces.has(node.object.name))
            throw new ModUnsupportedError(`未対応のAPI参照です: ${node.object.name}[...] の動的アクセスはできません。`);
          walk(node.object); walk(node.property); return;
        }
        const property = node.property;
        if (FORBIDDEN_MEMBERS.has(property))
          throw new ModSecurityError(`安全上の理由で拒否しました: プロパティ "${property}" は使用できません${node.line ? ` (${node.line}:${node.column})` : ''}`);
        if (node.object.type === 'Identifier' && namespaces.has(node.object.name)) {
          const ns = namespaces.get(node.object.name);
          if (!RUSTLASER_API.namespaces[ns].has(property))
            throw new ModUnsupportedError(`未対応のAPIです: ${ns}.${property}`);
          return; // namespace itself is not a variable reference
        }
        if (node.object.type === 'Identifier' && node.object.name === 'Math') {
          if (!MATH_MEMBERS.has(property)) throw new ModUnsupportedError(`未対応のMath APIです: Math.${property}`);
          return;
        }
        if (node.object.type === 'Identifier' && imports.has(node.object.name))
          throw new ModUnsupportedError(`未対応のプロパティ参照です: ${node.object.name}.${property}`);
        walk(node.object);
        return;
      }
      case 'CallExpression': {
        if (node.callee.type === 'Identifier' && namespaces.has(node.callee.name))
          throw new ModUnsupportedError(`名前空間 ${node.callee.name} は関数として呼べません。`);
        walk(node.callee);
        for (const arg of node.arguments) walk(arg);
        return;
      }
      case 'ObjectExpression':
        for (const prop of node.properties) walk(prop.value);
        return;
      case 'VariableDeclaration':
        for (const decl of node.declarations) walk(decl.init);
        return;
      case 'FunctionDeclaration':
        walk(node.body);
        return;
      case 'ArrowFunctionExpression':
        walk(node.body);
        return;
      case 'TemplateLiteral':
        for (const expression of node.expressions) walk(expression);
        return;
      case 'AssignmentExpression':
        walk(node.left); walk(node.right); return;
      case 'UpdateExpression':
        walk(node.argument); return;
      case 'UnaryExpression':
        walk(node.argument); return;
      default:
        for (const key of Object.keys(node)) if (key !== 'type') walk(node[key]);
    }
  }
  function walkArgs(args) { for (const arg of args) walk(arg); }
  walk(program);
  return {imports, namespaces};
}

/**
 * Parse and statically validate chart-local TypeScript.
 * @param {'hikkaku-ts'|'rustlaser-ts'} language
 * @param {string} source UTF-8 text already size-checked by mod-sources
 * @returns {{language:string, program:object, imports:Array<{local:string,module:string,imported:string,namespace:string|null}>}}
 */
export function parseModTypeScript(language, source) {
  if (language !== 'hikkaku-ts' && language !== 'rustlaser-ts')
    throw new ModUnsupportedError(`未対応のMod言語です: ${language}`);
  if (typeof source !== 'string') throw new ModSyntaxError('Modスクリプトの本文が必要です。');
  if (source.length > MOD_TS_LIMITS.maxSourceChars) throw new ModSyntaxError('Modスクリプトが大きすぎます。');
  const tokens = tokenize(source);
  const parser = new Parser([...tokens, parserEof()]);
  const program = parser.parseProgram();
  const {imports} = validateProgram(program, language);
  return {
    language, program,
    imports: [...imports.entries()].map(([local, info]) => ({local, ...info})),
  };
}

function parserEof() { return {type: 'eof', value: '', line: 0, column: 0}; }
