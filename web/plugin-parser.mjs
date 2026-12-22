// Hand-written JavaScript parser + static validator for Ne:Laser Plugins
// (WS8, decided (b) 2026-12-23 02:54 JST: a NEW JS parser + bounded
// interpreter for direct Plugin execution inside the box, no conversion).
// Nothing here evaluates source text: no eval, new Function, dynamic import
// or host JavaScript. The parser produces ESTree-shaped AST nodes that the
// shared bounded interpreter in web/mod-interpreter.mjs executes; the
// validator rejects forbidden identifiers/members and undeclared names
// before any code can run. See docs/plugin-system.md §7.3 for the
// supported-feature list this parser implements (staged, explicit).
import {ModSyntaxError, ModUnsupportedError, ModSecurityError} from './mod-errors.mjs';
import {PLUGIN_API_SURFACE} from './plugin-permissions.mjs';

export const PLUGIN_PARSER_LIMITS = Object.freeze({
  maxSourceChars: 512 * 1024, maxTokens: 120_000, maxNodes: 80_000, maxDepth: 64, maxParams: 8,
});

const FORBIDDEN_IDENTIFIERS = new Set(('eval Function globalThis window document self top parent ' +
  'fetch XMLHttpRequest WebSocket EventSource importScripts require process module exports ' +
  'setTimeout setInterval clearTimeout clearInterval requestAnimationFrame queueMicrotask ' +
  'Promise Proxy Reflect Symbol constructor prototype __proto__ localStorage sessionStorage indexedDB ' +
  'navigator location history postMessage Worker SharedWorker Audio Image Blob File FileReader URL ' +
  'crypto Atomics SharedArrayBuffer WebAssembly Date JSON Object Array String Number Boolean Map Set ' +
  'WeakMap WeakSet BigInt RegExp Error TypeError RangeError SyntaxError console arguments NaN Infinity'
).split(' '));

const FORBIDDEN_MEMBERS = new Set(['constructor', 'prototype', '__proto__', 'call', 'apply', 'bind', 'caller', 'callee']);
const ALLOWED_GLOBALS = new Set(['Math', 'api', 'undefined', 'true', 'false', 'null']);
const MATH_MEMBERS = new Set(['floor', 'ceil', 'round', 'abs', 'min', 'max', 'sqrt', 'sin', 'cos', 'pow', 'PI']);
const UNSUPPORTED_KEYWORDS = new Set(['class', 'interface', 'type', 'enum', 'extends', 'implements', 'async',
  'await', 'var', 'this', 'super', 'yield', 'static', 'public', 'private', 'protected', 'readonly',
  'declare', 'namespace', 'with', 'debugger', 'instanceof', 'new']);

const ID_START = /[A-Za-z_$]/, ID_PART = /[A-Za-z0-9_$]/;
const MULTI_SYMBOLS = ['>>>=', '===', '!==', '>>>', '...', '**=', '<<=', '>>=', '&&=', '||=', '??=',
  '=>', '==', '!=', '<=', '>=', '&&', '||', '??', '?.', '**', '++', '--', '+=', '-=', '*=', '/=',
  '%=', '<<', '>>', '&=', '|=', '^='];
const SINGLE_SYMBOLS = '{}()[];:,.?+-*/%!<>=|&^~';
const ASSIGN_OPS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '<<=', '>>=', '>>>=', '&=', '|=', '^=', '&&=', '||=', '??=']);
// A token that can continue an expression across a line break: ASI does not
// insert a semicolon before the next token when the previous token is one of
// these (or when the next token is one of the postfix continuations).
const CONTINUATION_AFTER = new Set(['(', '[', ',', '.', '?.', '?', ':', '=>', '=', '==', '!=', '===', '!==',
  '<', '<=', '>', '>=', '+', '-', '*', '/', '%', '**', '&&', '||', '??', '&', '|', '^', '<<', '>>', '>>>',
  '+=', '-=', '*=', '/=', '%=', '**=', '<<=', '>>=', '>>>=', '&=', '|=', '^=', '&&=', '||=', '??=']);

const fail = (message, token) => {
  throw new ModSyntaxError(message, token?.line, token?.column);
};
const unsupported = (message, token) => {
  throw new ModUnsupportedError(token?.line ? `${message} (${token.line}:${token.column})` : message);
};

function readEscape(text, start, token, {template = false} = {}) {
  const next = text[start + 1];
  if (next === undefined) fail('文字列リテラルが閉じられていません。', token);
  if (next === 'n') return ['\n', start + 2];
  if (next === 'r') return ['\r', start + 2];
  if (next === 't') return ['\t', start + 2];
  if (next === '0') return ['\0', start + 2];
  if (next === 'b') return ['\b', start + 2];
  if (next === 'f') return ['\f', start + 2];
  if (next === 'v') return ['\v', start + 2];
  if (next === '\\' || next === '\'' || next === '"' || next === '`' || next === '$') return [next, start + 2];
  if (next === 'x') {
    const hex = text.slice(start + 2, start + 4);
    if (!/^[0-9a-fA-F]{2}$/.test(hex)) fail('未対応の16進エスケープです。', token);
    return [String.fromCharCode(parseInt(hex, 16)), start + 4];
  }
  if (next === 'u') {
    if (text[start + 2] === '{') {
      const close = text.indexOf('}', start + 3);
      if (close === -1) fail('未対応のUnicodeエスケープです。', token);
      const code = parseInt(text.slice(start + 3, close), 16);
      if (!Number.isFinite(code) || code > 0x10FFFF) fail('未対応のUnicodeエスケープです。', token);
      return [String.fromCodePoint(code), close + 1];
    }
    const hex = text.slice(start + 2, start + 6);
    if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('未対応のUnicodeエスケープです。', token);
    return [String.fromCharCode(parseInt(hex, 16)), start + 6];
  }
  if (next === '\n' && template) return ['', start + 2];
  unsupported('未対応のエスケープシーケンスです。', token);
}

// Scan a template literal starting at `start` (the backtick). Returns
// [token, nextIndex] where the token carries quasis and ${} sources.
function scanTemplate(text, start, line, column) {
  const token = {type: 'template', line, column, quasis: [], expressions: []};
  const startToken = {line, column};
  let raw = '', i = start + 1, curLine = line, curColumn = column + 1;
  const bump = ch => { if (ch === '\n') { curLine++; curColumn = 1; } else curColumn++; };
  let closed = false;
  while (i < text.length) {
    const c = text[i];
    if (c === '`') { token.quasis.push(raw); i++; closed = true; break; }
    if (c === '\\') {
      const [decoded, next] = readEscape(text, i, {line: curLine, column: curColumn}, {template: true});
      raw += decoded; curColumn += next - i; i = next; continue;
    }
    if (c === '$' && text[i + 1] === '{') {
      token.quasis.push(raw); raw = '';
      i += 2; curColumn += 2;
      const exprLine = curLine, exprColumn = curColumn;
      const [source, next, endLine, endColumn] = scanInterpolation(text, i, curLine, curColumn, startToken);
      if (!source.trim()) fail('テンプレートの ${...} が空です。', startToken);
      token.expressions.push({source, line: exprLine, column: exprColumn});
      i = next; curLine = endLine; curColumn = endColumn;
      continue;
    }
    if (raw.length > 100_000) fail('テンプレート文字列が長すぎます。', startToken);
    if (c === '\n') { bump(c); raw += c; i++; continue; }
    raw += c; i++; curColumn++;
  }
  if (!closed) fail('テンプレート文字列が閉じられていません。', startToken);
  return [token, i, curLine, curColumn];
}

// Scan the inside of a ${...} starting just after '${'. Handles nested
// strings, nested templates and brace depth. Returns [source, nextIndex,
// endLine, endColumn] where nextIndex is just past the closing '}'.
function scanInterpolation(text, start, line, column, startToken) {
  let depth = 1, i = start, curLine = line, curColumn = column;
  const bump = ch => { if (ch === '\n') { curLine++; curColumn = 1; } else curColumn++; };
  while (i < text.length && depth > 0) {
    const e = text[i];
    if (e === '"' || e === '\'') {
      const quote = e; i++; curColumn++;
      while (i < text.length && text[i] !== quote) {
        if (text[i] === '\\') { i += 2; curColumn += 2; continue; }
        if (text[i] === '\n') fail('テンプレート内の文字列が閉じられていません。', startToken);
        bump(text[i]); i++;
      }
      if (i >= text.length) fail('テンプレート内の文字列が閉じられていません。', startToken);
      i++; curColumn++; continue;
    }
    if (e === '`') {
      const [, next, endLine, endColumn] = scanTemplate(text, i, curLine, curColumn);
      i = next; curLine = endLine; curColumn = endColumn;
      continue;
    }
    if (e === '{') depth++;
    else if (e === '}') { depth--; if (depth === 0) break; }
    bump(e); i++;
  }
  if (depth !== 0) fail('テンプレートの ${...} が閉じられていません。', startToken);
  return [text.slice(start, i), i + 1, curLine, curColumn + 1];
}

function tokenize(text) {
  const tokens = [];
  let i = 0, line = 1, column = 1, sawNewline = false;
  const bump = ch => { if (ch === '\n') { line++; column = 1; sawNewline = true; } else column++; };
  const push = token => {
    if (tokens.length >= PLUGIN_PARSER_LIMITS.maxTokens) throw new ModSyntaxError('プラグインが大きすぎます（トークン上限）。');
    token.newlineBefore = sawNewline;
    sawNewline = false;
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
      const [token, next, endLine, endColumn] = scanTemplate(text, i, line, column);
      push(token);
      i = next; line = endLine; column = endColumn;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(text[i + 1] ?? ''))) {
      const startLine = line, startColumn = column, start = i;
      if (ch === '0' && (text[i + 1] === 'x' || text[i + 1] === 'X' || text[i + 1] === 'b' || text[i + 1] === 'B' || text[i + 1] === 'o' || text[i + 1] === 'O')) {
        const kind = text[i + 1].toLowerCase();
        const digit = kind === 'x' ? /[0-9a-fA-F]/ : kind === 'b' ? /[01]/ : /[0-7]/;
        i += 2; column += 2;
        while (i < text.length && digit.test(text[i])) { i++; column++; }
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
    let matched = null;
    for (const symbol of MULTI_SYMBOLS) {
      if (!text.startsWith(symbol, i)) continue;
      // `?.` is only the optional-chain token when not followed by a digit
      // (`a?.5:3` is a conditional, not a chain).
      if (symbol === '?.' && /[0-9]/.test(text[i + 2] ?? '')) continue;
      matched = symbol;
      break;
    }
    if (matched) { push({type: 'punct', value: matched, line, column}); i += matched.length; column += matched.length; continue; }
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
    this.eof = {type: 'eof', value: '', line: 0, column: 0, newlineBefore: false};
    this.exports = [];
    this.noConditional = false;
    this.lastToken = null;
  }
  peek(offset = 0) { return this.tokens[this.pos + offset] ?? this.eof; }
  at(value, offset = 0) { const t = this.peek(offset); return t.type !== 'eof' && t.value === value; }
  isIdent(offset = 0) { return this.peek(offset).type === 'ident'; }
  take() { const t = this.tokens[this.pos++] ?? this.eof; this.lastToken = t; return t; }
  eat(value) { return this.at(value) ? (this.pos++, this.lastToken = this.tokens[this.pos - 1], true) : false; }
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
    if (++this.nodes > PLUGIN_PARSER_LIMITS.maxNodes) throw new ModSyntaxError('プラグインが大きすぎます（構文要素の上限）。');
    return node;
  }
  enter(token) {
    if (++this.depth > PLUGIN_PARSER_LIMITS.maxDepth) unsupported('入れ子が深すぎます。', token ?? this.peek());
  }
  leave() { this.depth--; }

  // ASI-lite: a statement ends at ';', at '}'/EOF, or at a line break when
  // the previous token cannot continue the expression. Anything else is a
  // missing-semicolon error (same as the Mod parser, but a line break alone
  // ends the statement where JavaScript would).
  endStatement() {
    if (this.eat(';')) return;
    const next = this.peek();
    if (next.type === 'eof' || this.at('}')) return;
    if (next.newlineBefore && this.lastToken && !CONTINUATION_AFTER.has(this.lastToken.value)) return;
    fail('";" が必要です。', next);
  }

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
      // A label (`name:`) is not supported.
      if (this.peek(1).value === ':') unsupported('ラベルは未対応です。', token);
      switch (token.value) {
        case 'import': unsupported('import は未対応です。プラグインは1ファイルで書いてください。', token); break;
        case 'export': return this.parseExport();
        case 'const': case 'let': return this.parseVariableDeclaration(true);
        case 'function': return this.parseFunctionDeclaration();
        case 'return': return this.parseReturn();
        case 'throw': return this.parseThrow();
        case 'if': return this.parseIf();
        case 'while': return this.parseWhile();
        case 'do': return this.parseDoWhile();
        case 'for': return this.parseFor();
        case 'switch': return this.parseSwitch();
        case 'try': return this.parseTry();
        case 'break': this.take(); this.endStatement(); return this.node({type: 'BreakStatement'});
        case 'continue': this.take(); this.endStatement(); return this.node({type: 'ContinueStatement'});
        default:
          if (UNSUPPORTED_KEYWORDS.has(token.value)) unsupported(`未対応の構文です: ${token.value}`, token);
      }
    }
    const expression = this.parseExpression();
    this.endStatement();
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

  parseExport() {
    const start = this.expect('export');
    if (this.at('default')) {
      this.take();
      const expression = this.parseExpression();
      this.endStatement();
      return this.node({type: 'ExportDefault', expression, line: start.line, column: start.column});
    }
    if (this.at('const') || this.at('let')) {
      const declaration = this.parseVariableDeclaration(true);
      for (const decl of declaration.declarations) {
        if (decl.name) this.exports.push(decl.name);
        else for (const name of patternNames(decl.pattern)) this.exports.push(name);
      }
      return declaration;
    }
    if (this.at('function')) {
      const declaration = this.parseFunctionDeclaration();
      this.exports.push(declaration.name);
      return declaration;
    }
    unsupported('未対応の export です。export default または宣言にのみ対応します。', this.peek());
  }

  parseVariableDeclaration(consumeSemicolon) {
    const kindToken = this.take();
    const declarations = [];
    do {
      const nameToken = this.peek();
      let decl;
      if (this.at('{') || this.at('[')) {
        const pattern = this.parsePattern();
        decl = {pattern, line: nameToken.line, column: nameToken.column};
      } else {
        const name = this.expectIdent('変数名が必要です。');
        decl = {name, line: nameToken.line, column: nameToken.column};
      }
      if (this.eat('=')) decl.init = this.parseAssignment();
      else decl.init = this.node({type: 'Literal', value: undefined, line: nameToken.line, column: nameToken.column});
      declarations.push(decl);
      if (!this.eat(',')) break;
    } while (true);
    if (consumeSemicolon) this.endStatement();
    return this.node({type: 'VariableDeclaration', kind: kindToken.value, declarations});
  }

  // Destructuring pattern: {a, b: {c}, d = 1, ...rest} / [x, , y = 2, ...rest]
  parsePattern() {
    if (this.at('{')) {
      const open = this.take();
      this.enter(open);
      const properties = [];
      while (!this.at('}')) {
        if (this.at('...')) {
          this.take();
          const name = this.expectIdent('残余プロパティ名が必要です。');
          properties.push({rest: true, argument: this.node({type: 'Identifier', name})});
        } else {
          const keyToken = this.peek();
          let key;
          if (keyToken.type === 'ident' || keyToken.type === 'string') { key = keyToken.value; this.take(); }
          else if (keyToken.type === 'number') { key = String(keyToken.value); this.take(); }
          else unsupported('未対応のプロパティ構文です。', keyToken);
          if (key === '__proto__' || key === 'constructor' || key === 'prototype') unsupported(`未対応のプロパティ名です: ${key}`, keyToken);
          let value;
          if (this.eat(':')) value = this.parsePattern();
          else value = this.node({type: 'Identifier', name: key, line: keyToken.line, column: keyToken.column});
          let def = null;
          if (this.eat('=')) def = this.parseAssignment();
          properties.push({key, value, default: def});
        }
        if (!this.eat(',')) break;
        if (this.at('}')) break;
      }
      this.leave();
      this.expect('}');
      return this.node({type: 'ObjectPattern', properties, line: open.line, column: open.column});
    }
    if (this.at('[')) {
      const open = this.take();
      this.enter(open);
      const elements = [];
      while (!this.at(']')) {
        if (this.at(',')) { elements.push(null); this.take(); continue; }
        if (this.at('...')) {
          this.take();
          const argument = this.parsePattern();
          elements.push({rest: true, argument});
          if (!this.at(']')) fail('残余要素は配列パターンの最後に置いてください。', this.peek());
          break;
        }
        const value = this.parsePattern();
        let def = null;
        if (this.eat('=')) def = this.parseAssignment();
        elements.push({value, default: def});
        if (!this.eat(',')) break;
      }
      this.leave();
      this.expect(']');
      return this.node({type: 'ArrayPattern', elements, line: open.line, column: open.column});
    }
    const token = this.peek();
    const name = this.expectIdent('変数名が必要です。');
    return this.node({type: 'Identifier', name, line: token.line, column: token.column});
  }

  parseFunctionDeclaration() {
    const start = this.expect('function');
    if (this.at('*')) unsupported('ジェネレーター関数は未対応です。', this.peek());
    const name = this.expectIdent('関数名が必要です。');
    this.expect('(');
    const params = this.parseParams();
    this.expect(')');
    const body = this.parseBlock();
    return this.node({type: 'FunctionDeclaration', name, params, body, line: start.line, column: start.column});
  }

  parseFunctionExpression() {
    const start = this.expect('function');
    if (this.at('*')) unsupported('ジェネレーター関数は未対応です。', this.peek());
    let name = null;
    if (this.isIdent()) name = this.take().value;
    this.expect('(');
    const params = this.parseParams();
    this.expect(')');
    const body = this.parseBlock();
    return this.node({type: 'FunctionExpression', name, params, body, line: start.line, column: start.column});
  }

  parseParams() {
    const params = [];
    if (this.at(')')) return params;
    do {
      if (this.at('...')) unsupported('残余引数(...)は未対応です。', this.peek());
      const token = this.peek();
      const name = this.expectIdent('引数名が必要です。');
      if (params.includes(name)) fail(`引数 ${name} が重複しています。`, token);
      if (this.at('=')) unsupported('引数の既定値は未対応です。', this.peek());
      params.push(name);
      if (params.length > PLUGIN_PARSER_LIMITS.maxParams) unsupported('引数が多すぎます。', token);
      if (!this.eat(',')) break;
    } while (!this.at(')'));
    return params;
  }

  parseReturn() {
    const start = this.expect('return');
    let argument = null;
    // Restricted production: a line break after `return` means no value.
    if (!this.at(';') && !this.at('}') && this.peek().type !== 'eof' && !this.peek().newlineBefore)
      argument = this.parseExpression();
    this.endStatement();
    return this.node({type: 'ReturnStatement', argument, line: start.line, column: start.column});
  }

  parseThrow() {
    const start = this.expect('throw');
    if (this.peek().newlineBefore) fail('throw の後に式が必要です（同じ行に書いてください）。', this.peek());
    const argument = this.parseExpression();
    this.endStatement();
    return this.node({type: 'ThrowStatement', argument, line: start.line, column: start.column});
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

  parseDoWhile() {
    const start = this.expect('do');
    this.enter(start);
    const body = this.parseStatement();
    this.leave();
    if (!(this.peek().type === 'ident' && this.peek().value === 'while')) fail('do の後に while が必要です。', this.peek());
    this.take();
    this.expect('(');
    const test = this.parseExpression();
    this.expect(')');
    this.endStatement();
    return this.node({type: 'DoWhileStatement', test, body});
  }

  parseFor() {
    const start = this.expect('for');
    this.expect('(');
    let init = null, left = null;
    if (this.at('const') || this.at('let')) {
      const kindToken = this.take();
      if (this.at('{') || this.at('[')) {
        const pattern = this.parsePattern();
        left = {...pattern, kind: kindToken.value};
      } else {
        const name = this.expectIdent('変数名が必要です。');
        left = {type: 'Identifier', name, kind: kindToken.value};
      }
      if (this.isIdent() && this.peek().value === 'of') {
        this.take();
        const right = this.parseExpression();
        this.expect(')');
        this.enter(start);
        const body = this.parseStatement();
        this.leave();
        return this.node({type: 'ForOfStatement', left, right, body});
      }
      if (this.isIdent() && this.peek().value === 'in') unsupported('for...in は未対応です。', this.peek());
      // Ordinary for with a declaration init.
      let declInit = this.node({type: 'Literal', value: undefined});
      if (this.eat('=')) declInit = this.parseAssignment();
      init = this.node({type: 'VariableDeclaration', kind: kindToken.value,
        declarations: [left.type === 'Identifier' ? {name: left.name, init: declInit} : {pattern: left, init: declInit}]});
    } else if (!this.at(';')) {
      const target = this.parseExpression();
      if (this.isIdent() && this.peek().value === 'of') {
        if (target.type !== 'Identifier' && target.type !== 'MemberExpression')
          unsupported('for...of の対象が不正です。', this.peek());
        this.take();
        const right = this.parseExpression();
        this.expect(')');
        this.enter(start);
        const body = this.parseStatement();
        this.leave();
        return this.node({type: 'ForOfStatement', left: target, right, body});
      }
      if (this.isIdent() && this.peek().value === 'in') unsupported('for...in は未対応です。', this.peek());
      init = target;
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

  parseSwitch() {
    const start = this.expect('switch');
    this.expect('(');
    const discriminant = this.parseExpression();
    this.expect(')');
    this.expect('{');
    this.enter(start);
    const cases = [];
    let seenDefault = false;
    while (!this.at('}')) {
      if (this.peek().type === 'eof') fail('switch が閉じられていません。', start);
      let test = null;
      if (this.peek().type === 'ident' && this.peek().value === 'case') {
        this.take();
        // No top-level conditional inside a case label: `case a ? b : c:`
        // would swallow the label's colon.
        this.noConditional = true;
        test = this.parseExpression();
        this.noConditional = false;
      } else if (this.peek().type === 'ident' && this.peek().value === 'default') {
        if (seenDefault) fail('default が重複しています。', this.peek());
        seenDefault = true;
        this.take();
        test = null;
      } else fail('case または default が必要です。', this.peek());
      this.expect(':');
      const consequent = [];
      while (!this.at('}') && !(this.peek().type === 'ident' && (this.peek().value === 'case' || this.peek().value === 'default')))
        consequent.push(this.parseStatement());
      cases.push({test, consequent});
    }
    this.leave();
    this.expect('}');
    return this.node({type: 'SwitchStatement', discriminant, cases});
  }

  parseTry() {
    const start = this.expect('try');
    const block = this.parseBlock();
    let handler = null, finalizer = null;
    if (this.peek().type === 'ident' && this.peek().value === 'catch') {
      this.take();
      let param = null;
      if (this.at('(')) {
        this.take();
        param = this.expectIdent('catch の引数名が必要です。');
        this.expect(')');
      }
      const body = this.parseBlock();
      handler = {param, body};
    }
    if (this.peek().type === 'ident' && this.peek().value === 'finally') {
      this.take();
      finalizer = this.parseBlock();
    }
    if (!handler && !finalizer) fail('try には catch か finally が必要です。', start);
    return this.node({type: 'TryStatement', block, handler, finalizer});
  }

  parseExpression() { return this.parseAssignment(); }

  parseAssignment() {
    const left = this.parseConditional();
    const token = this.peek();
    if (token.type === 'punct' && ASSIGN_OPS.has(token.value)) {
      if (left.type !== 'Identifier' && left.type !== 'MemberExpression')
        unsupported('代入先が不正です。', token);
      if ((left.type === 'MemberExpression' || left.type === 'CallExpression') && left.optionalChain)
        unsupported('オプショナルチェーンへの代入はできません。', token);
      this.take();
      this.enter(token);
      const right = this.parseAssignment();
      this.leave();
      return this.node({type: 'AssignmentExpression', operator: token.value, left, right});
    }
    return left;
  }

  parseConditional() {
    if (this.noConditional) return this.parseAs();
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

  parseAs() { return this.parseLogicalOr(); }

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

  // `??` must not mix with `&&`/`||` at the same unparenthesised level.
  parseLogicalOr() {
    let left = this.parseLogicalAnd();
    let sawOr = false, sawNullish = false;
    for (;;) {
      const token = this.peek();
      if (token.type === 'punct' && token.value === '||') {
        if (sawNullish) fail('?? と || を括弧なしで混ぜることはできません。', token);
        sawOr = true;
        this.take(); this.enter(token); const right = this.parseLogicalAnd(); this.leave();
        left = this.node({type: 'LogicalExpression', operator: '||', left, right, line: token.line, column: token.column});
      } else if (token.type === 'punct' && token.value === '??') {
        if (sawOr) fail('?? と || を括弧なしで混ぜることはできません。', token);
        sawNullish = true;
        this.take(); this.enter(token); const right = this.parseLogicalAnd(); this.leave();
        left = this.node({type: 'LogicalExpression', operator: '??', left, right, line: token.line, column: token.column});
      } else return left;
    }
  }

  parseLogicalAnd() {
    return this.parseBinaryRest(this.parseBitwiseOr, ['&&'], 'LogicalExpression');
  }
  parseBitwiseOr() {
    return this.parseBinaryRest(this.parseBitwiseXor, ['|'], 'BinaryExpression');
  }
  parseBitwiseXor() {
    return this.parseBinaryRest(this.parseBitwiseAnd, ['^'], 'BinaryExpression');
  }
  parseBitwiseAnd() {
    return this.parseBinaryRest(this.parseEquality, ['&'], 'BinaryExpression');
  }

  parseEquality() {
    return this.parseBinaryRest(this.parseRelational, ['==', '!=', '===', '!=='], 'BinaryExpression');
  }

  parseRelational() {
    let left = this.parseShift();
    for (;;) {
      const token = this.peek();
      if (token.type === 'punct' && ['<', '<=', '>', '>='].includes(token.value)) {
        this.take(); this.enter(token); const right = this.parseShift(); this.leave();
        left = this.node({type: 'BinaryExpression', operator: token.value, left, right, line: token.line, column: token.column});
      } else if (token.type === 'ident' && token.value === 'in') {
        this.take(); this.enter(token); const right = this.parseShift(); this.leave();
        left = this.node({type: 'BinaryExpression', operator: 'in', left, right, line: token.line, column: token.column});
      } else if (token.type === 'ident' && token.value === 'instanceof') {
        unsupported('instanceof は未対応です。', token);
      } else return left;
    }
  }

  parseShift() {
    return this.parseBinaryRest(this.parseAdditive, ['<<', '>>', '>>>'], 'BinaryExpression');
  }
  parseAdditive() {
    return this.parseBinaryRest(this.parseMultiplicative, ['+', '-'], 'BinaryExpression');
  }
  parseMultiplicative() {
    return this.parseBinaryRest(this.parseExponent, ['*', '/', '%'], 'BinaryExpression');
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
    if (token.type === 'punct' && ['!', '-', '+', '~'].includes(token.value)) {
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
    if (token.type === 'ident' && token.value === 'typeof') {
      this.take(); this.enter(token);
      const argument = this.parseUnary();
      this.leave();
      return this.node({type: 'UnaryExpression', operator: 'typeof', argument, line: token.line, column: token.column});
    }
    if (token.type === 'ident' && token.value === 'void') {
      this.take(); this.enter(token);
      const argument = this.parseUnary();
      this.leave();
      return this.node({type: 'UnaryExpression', operator: 'void', argument, line: token.line, column: token.column});
    }
    if (token.type === 'ident' && token.value === 'delete') {
      this.take(); this.enter(token);
      const argument = this.parseUnary();
      this.leave();
      return this.node({type: 'DeleteExpression', argument, line: token.line, column: token.column});
    }
    if (token.type === 'ident' && UNSUPPORTED_KEYWORDS.has(token.value))
      unsupported(`未対応の構文です: ${token.value}`, token);
    return this.parsePostfix();
  }

  parsePostfix() {
    let expression = this.parseCallMember();
    for (;;) {
      const token = this.peek();
      if (token.type === 'punct' && ['++', '--'].includes(token.value)) {
        if (token.newlineBefore) return expression; // ASI: no postfix across a line break
        if (expression.type !== 'Identifier' && expression.type !== 'MemberExpression') unsupported('++/-- の対象が不正です。', token);
        this.take();
        expression = this.node({type: 'UpdateExpression', operator: token.value, prefix: false, argument: expression, line: token.line, column: token.column});
      } else return expression;
    }
  }

  parseCallMember() {
    let expression = this.parsePrimary();
    const chain = [expression];
    let sawOptional = false;
    for (;;) {
      const token = this.peek();
      if (this.at('(')) {
        this.take(); this.enter(token);
        const args = [];
        if (!this.at(')')) {
          do {
            if (this.at('...')) { this.take(); args.push(this.node({type: 'SpreadElement', argument: this.parseAssignment()})); }
            else args.push(this.parseAssignment());
            if (args.length > 64) unsupported('引数が多すぎます。', token);
          } while (this.eat(',') && !this.at(')'));
        }
        this.expect(')');
        this.leave();
        expression = this.node({type: 'CallExpression', callee: expression, arguments: args, line: token.line, column: token.column});
        chain.push(expression);
      } else if (this.at('.')) {
        this.take();
        const property = this.peek();
        if (property.type !== 'ident') fail('"." の後にプロパティ名が必要です。', property);
        this.take();
        expression = this.node({type: 'MemberExpression', object: expression, property: property.value, computed: false, line: property.line, column: property.column});
        chain.push(expression);
      } else if (this.at('[')) {
        const open = this.take();
        if (this.at(']')) fail('[] の中に式が必要です。', open);
        this.enter(open);
        const property = this.parseExpression();
        this.leave();
        this.expect(']');
        expression = this.node({type: 'MemberExpression', object: expression, property, computed: true, line: open.line, column: open.column});
        chain.push(expression);
      } else if (this.at('?.')) {
        sawOptional = true;
        this.take();
        const property = this.peek();
        if (this.at('(')) {
          this.take(); this.enter(token);
          const args = [];
          if (!this.at(')')) {
            do {
              if (this.at('...')) { this.take(); args.push(this.node({type: 'SpreadElement', argument: this.parseAssignment()})); }
              else args.push(this.parseAssignment());
              if (args.length > 64) unsupported('引数が多すぎます。', token);
            } while (this.eat(',') && !this.at(')'));
          }
          this.expect(')');
          this.leave();
          expression = this.node({type: 'CallExpression', callee: expression, arguments: args, optional: true, line: token.line, column: token.column});
          chain.push(expression);
        } else if (this.at('[')) {
          const open = this.take();
          if (this.at(']')) fail('[] の中に式が必要です。', open);
          this.enter(open);
          const property = this.parseExpression();
          this.leave();
          this.expect(']');
          expression = this.node({type: 'MemberExpression', object: expression, property, computed: true, optional: true, line: open.line, column: open.column});
          chain.push(expression);
        } else {
          if (property.type !== 'ident') fail('"?" の後にプロパティ名が必要です。', property);
          this.take();
          expression = this.node({type: 'MemberExpression', object: expression, property: property.value, computed: false, optional: true, line: property.line, column: property.column});
          chain.push(expression);
        }
      } else break;
    }
    // One `?.` anywhere in the chain short-circuits the whole chain: mark
    // every link so `a?.b.c()` returns undefined instead of throwing on the
    // non-optional link after the short-circuited one.
    if (sawOptional) for (const link of chain) link.optionalChain = true;
    return expression;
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
        case 'function': return this.parseFunctionExpression();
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
      const expressions = [this.parseExpression()];
      while (this.eat(',')) expressions.push(this.parseAssignment());
      this.leave();
      this.expect(')');
      return expressions.length === 1 ? expressions[0]
        : this.node({type: 'SequenceExpression', expressions, line: open.line, column: open.column});
    }
    if (this.at('[')) {
      const open = this.take();
      this.enter(open);
      const elements = [];
      while (!this.at(']')) {
        if (this.at(',')) unsupported('配列の空要素は未対応です。', this.peek());
        if (this.at('...')) { this.take(); elements.push(this.node({type: 'SpreadElement', argument: this.parseAssignment()})); }
        else elements.push(this.parseAssignment());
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
        if (this.at('...')) {
          this.take();
          properties.push({spread: true, value: this.parseAssignment()});
        } else {
          const keyToken = this.peek();
          let key;
          if (keyToken.type === 'ident' || keyToken.type === 'string') { key = keyToken.value; this.take(); }
          else if (keyToken.type === 'number') unsupported('数値のプロパティ名は未対応です。', keyToken);
          else unsupported('未対応のプロパティ構文です。', keyToken);
          if (key === '__proto__' || key === 'constructor' || key === 'prototype') unsupported(`未対応のプロパティ名です: ${key}`, keyToken);
          if (this.at(':')) { this.take(); properties.push({key, value: this.parseAssignment()}); }
          else if (this.at('(')) {
            // Method shorthand: { draw(ctx) { ... } }
            this.expect('(');
            const params = this.parseParams();
            this.expect(')');
            const body = this.parseBlock();
            properties.push({key, value: this.node({type: 'FunctionExpression', name: key, params, body, line: keyToken.line, column: keyToken.column})});
          }
          else if (keyToken.type === 'ident') properties.push({key, value: this.node({type: 'Identifier', name: key, line: keyToken.line, column: keyToken.column})});
          else fail('プロパティ値が必要です。', this.peek());
        }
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
      if (!this.at('=>')) { this.restore(save, saveNodes, saveDepth); return null; }
      this.take();
      const body = this.at('{') ? this.parseBlock() : this.parseAssignment();
      this.leave();
      return this.node({type: 'ArrowFunctionExpression', params, body, expression: body.type !== 'BlockStatement', line: open.line, column: open.column});
    } catch {
      this.restore(save, saveNodes, saveDepth);
      return null;
    }
  }
  restore(pos, nodes, depth) { this.pos = pos; this.nodes = nodes; this.depth = depth; }
}

function patternNames(pattern, out = []) {
  if (!pattern) return out;
  if (pattern.type === 'Identifier') { out.push(pattern.name); return out; }
  if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      if (property.rest) patternNames(property.argument, out);
      else patternNames(property.value, out);
    }
    return out;
  }
  if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) {
      if (!element) continue;
      if (element.rest) patternNames(element.argument, out);
      else patternNames(element.value, out);
    }
    return out;
  }
  return out;
}

function validateProgram(program) {
  const declared = new Set();
  const addDeclared = (name, token) => {
    if (FORBIDDEN_IDENTIFIERS.has(name)) throw new ModSecurityError(`安全上の理由で拒否しました: 識別子 "${name}" は使用できません${token?.line ? ` (${token.line}:${token.column})` : ''}`);
    if (FORBIDDEN_MEMBERS.has(name)) throw new ModSecurityError(`安全上の理由で拒否しました: 名前 "${name}" は使用できません`);
    declared.add(name);
  };
  function collect(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const item of node) collect(item); return; }
    switch (node.type) {
      case 'VariableDeclaration':
        for (const decl of node.declarations) {
          if (decl.name) addDeclared(decl.name, decl);
          else for (const name of patternNames(decl.pattern)) addDeclared(name, decl);
          collect(decl.init);
        }
        return;
      case 'FunctionDeclaration':
        addDeclared(node.name, node);
        for (const param of node.params) addDeclared(param, node);
        collect(node.body);
        return;
      case 'FunctionExpression':
        if (node.name) addDeclared(node.name, node);
        for (const param of node.params) addDeclared(param, node);
        collect(node.body);
        return;
      case 'ArrowFunctionExpression':
        for (const param of node.params) addDeclared(param, node);
        collect(node.body);
        return;
      case 'TryStatement':
        if (node.handler?.param) addDeclared(node.handler.param, node.handler);
        collect(node.block); collect(node.handler?.body); collect(node.finalizer);
        return;
      case 'ForOfStatement':
        for (const name of patternNames(node.left)) addDeclared(name, node.left);
        collect(node.right); collect(node.body);
        return;
      default:
        for (const key of Object.keys(node)) if (key !== 'type') collect(node[key]);
    }
  }
  collect(program);

  function apiRoot(node) {
    // The root identifier of a member chain, e.g. `api` for api.ui.addButton.
    let current = node;
    while (current?.type === 'MemberExpression') current = current.object;
    return current?.type === 'Identifier' ? current.name : null;
  }

  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const item of node) walk(item); return; }
    switch (node.type) {
      case 'Identifier': {
        if (FORBIDDEN_IDENTIFIERS.has(node.name))
          throw new ModSecurityError(`安全上の理由で拒否しました: 識別子 "${node.name}" は使用できません${node.line ? ` (${node.line}:${node.column})` : ''}`);
        if (declared.has(node.name) || ALLOWED_GLOBALS.has(node.name)) return;
        throw new ModUnsupportedError(`未定義の識別子です: ${node.name}${node.line ? ` (${node.line}:${node.column})` : ''}`);
      }
      case 'MemberExpression': {
        const property = node.computed ? null : node.property;
        if (property && FORBIDDEN_MEMBERS.has(property))
          throw new ModSecurityError(`安全上の理由で拒否しました: プロパティ "${property}" は使用できません${node.line ? ` (${node.line}:${node.column})` : ''}`);
        if (node.object.type === 'Identifier' && node.object.name === 'api') {
          if (node.computed) throw new ModUnsupportedError('api への動的アクセス(api[...])はできません。');
          const namespace = PLUGIN_API_SURFACE[property];
          if (!namespace) throw new ModUnsupportedError(`未対応のAPI名前空間です: api.${property}`);
          return; // the namespace itself is not a variable reference
        }
        if (node.object.type === 'MemberExpression' && apiRoot(node) === 'api') {
          // api.<namespace>.<member>: validate the member against the surface.
          const chain = [];
          let current = node;
          while (current?.type === 'MemberExpression') { chain.unshift(current.computed ? null : current.property); current = current.object; }
          if (chain.includes(null)) throw new ModUnsupportedError('api への動的アクセス(api[...])はできません。');
          const [namespace, member] = chain;
          if (!Object.hasOwn(PLUGIN_API_SURFACE, namespace) || !PLUGIN_API_SURFACE[namespace].has(member))
            throw new ModUnsupportedError(`未対応のAPIです: api.${namespace}.${member}`);
          return;
        }
        if (node.object.type === 'Identifier' && node.object.name === 'Math') {
          if (!MATH_MEMBERS.has(property)) throw new ModUnsupportedError(`未対応のMath APIです: Math.${property}`);
          return;
        }
        walk(node.object);
        if (node.computed) walk(node.property);
        return;
      }
      case 'CallExpression': {
        if (node.callee.type === 'MemberExpression' && apiRoot(node.callee) === 'api') {
          walk(node.callee); // validates namespace/member
        } else walk(node.callee);
        for (const arg of node.arguments) walk(arg);
        return;
      }
      case 'AssignmentExpression': {
        if (node.left.type === 'MemberExpression' && (apiRoot(node.left) === 'api' || apiRoot(node.left) === 'Math'))
          throw new ModUnsupportedError('api / Math のプロパティには代入できません。');
        walk(node.left); walk(node.right);
        return;
      }
      case 'UpdateExpression': {
        if (node.argument.type === 'MemberExpression' && (apiRoot(node.argument) === 'api' || apiRoot(node.argument) === 'Math'))
          throw new ModUnsupportedError('api / Math のプロパティは変更できません。');
        walk(node.argument);
        return;
      }
      case 'ObjectExpression':
        for (const prop of node.properties) walk(prop.value);
        return;
      case 'VariableDeclaration':
        for (const decl of node.declarations) { walk(decl.init); if (decl.pattern) walkPatternDefaults(decl.pattern); }
        return;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression':
        walk(node.body);
        return;
      case 'TemplateLiteral':
        for (const expression of node.expressions) walk(expression);
        return;
      case 'NewExpression':
        throw new ModUnsupportedError('new は未対応です。');
      default:
        for (const key of Object.keys(node)) if (key !== 'type') walk(node[key]);
    }
  }
  function walkPatternDefaults(pattern) {
    if (!pattern || typeof pattern !== 'object') return;
    if (pattern.type === 'ObjectPattern') {
      for (const property of pattern.properties) {
        if (property.default) walk(property.default);
        walkPatternDefaults(property.value);
      }
    } else if (pattern.type === 'ArrayPattern') {
      for (const element of pattern.elements) {
        if (!element) continue;
        if (element.default) walk(element.default);
        walkPatternDefaults(element.value);
      }
    }
  }
  walk(program);
}

/**
 * Parse and statically validate a Plugin JavaScript source.
 * @param {string} source UTF-8 plugin source text
 * @returns {{program: object, exports: string[]}} validated AST + exported names
 */
export function parsePluginSource(source) {
  if (typeof source !== 'string') throw new ModSyntaxError('プラグインの本文が必要です。');
  if (source.length > PLUGIN_PARSER_LIMITS.maxSourceChars) throw new ModSyntaxError('プラグインが大きすぎます。');
  const tokens = tokenize(source);
  const parser = new Parser([...tokens, {type: 'eof', value: '', line: 0, column: 0, newlineBefore: false}]);
  const program = parser.parseProgram();
  validateProgram(program);
  return {program, exports: parser.exports};
}

// Read a plugin's manifest out of its AST without running any code, so
// install time can validate the declared permissions/events before the
// module scope ever executes. Only a literal `const manifest = {...}`
// (strings, numbers, booleans, arrays, plain objects) is accepted; a
// computed manifest is rejected — the loader must see exactly what the
// plugin declares. Returns null when the source declares no manifest.
export function extractPluginManifest(program) {
  function literalValue(node) {
    if (node.type === 'Literal') return node.value;
    if (node.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'Literal'
        && typeof node.argument.value === 'number') return -node.argument.value;
    if (node.type === 'ArrayExpression') return node.elements.map(literalValue);
    if (node.type === 'ObjectExpression') {
      const object = Object.create(null);
      for (const property of node.properties) {
        if (property.spread) throw new ModUnsupportedError('マニフェストにスプレッドは使えません。');
        object[property.key] = literalValue(property.value);
      }
      return object;
    }
    throw new ModUnsupportedError('マニフェストはリテラルで書いてください。');
  }
  for (const statement of program.body ?? []) {
    if (statement.type !== 'VariableDeclaration') continue;
    for (const decl of statement.declarations) {
      if (decl.name === 'manifest' && decl.init?.type !== 'Literal')
        return literalValue(decl.init);
    }
  }
  return null;
}
