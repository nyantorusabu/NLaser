import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePluginSource, extractPluginManifest} from '../web/plugin-parser.mjs';
import {ModSyntaxError, ModUnsupportedError, ModSecurityError} from '../web/mod-errors.mjs';

const parse = source => parsePluginSource(source);
const fails = (source, ErrorClass) => assert.throws(() => parse(source), ErrorClass);

test('parses the supported JS subset: declarations, functions, arrows, control flow, template literals', () => {
  const {program, exports} = parse(`
    export const manifest = { id: "x", name: "X", permissions: [], events: [] };
    let count = 0;
    const double = x => x * 2;
    function bump(n) { return double(n) + 1; }
    export function onTick(event) {
      const {frame, chartMs} = event;
      let total = 0;
      for (const item of [1, 2, 3]) { total += item; }
      for (let i = 0; i < 3; i++) { if (i === 1) continue; total += i; }
      let j = 0;
      while (j < 2) { j++; }
      do { j--; } while (j > 2);
      switch (frame % 2) {
        case 0: total += 10; break;
        default: total += 1;
      }
      try { throw "boom"; } catch (error) { total += error.message.length; } finally { total += 0; }
      const label = \`frame \${frame} ms \${chartMs ?? 0}\`;
      const merged = {...event, extra: [1, ...[2, 3]]};
      const [first, , third = 9] = merged.extra;
      count = bump(total) + (first ?? 0) + third;
      return label.length + count;
    }
  `);
  assert.equal(program.type, 'Program');
  assert.ok(exports.includes('manifest'));
  assert.ok(exports.includes('onTick'));
  assert.ok(exports.includes('count') === false, 'non-exported names are not exported');
});

test('parses operators, optional chaining, assignment forms and member access', () => {
  const {program} = parse(`
    const a = {x: 1, y: null};
    let v = a?.x ?? 5;
    v += 2; v **= 2; v <<= 1; v &&= true; v ||= false; v ??= 3;
    const ok = v === 8 && !(v < 0) && typeof v === "number" && "x" in a;
    const bit = (v | 1) ^ (v & 2) >> 1;
    const s = "a" + "b";
    const t = a.y?.missing?.deep;
    const u = -v + +v + ~v;
    delete a.x;
    void 0;
  `);
  assert.equal(program.body.length, 15);
});

test('rejects forbidden identifiers with a security error', () => {
  for (const name of ['eval', 'window', 'document', 'fetch', 'localStorage', 'console',
    'JSON', 'Object', 'Array', 'Promise', 'globalThis', 'process', 'require', 'Date',
    'setTimeout', 'navigator', 'location', 'Function', 'Symbol', 'arguments']) {
    fails(`const x = ${name};`, ModSecurityError);
  }
  fails('const x = foo.constructor;', ModSecurityError);
  fails('const x = foo.__proto__;', ModSecurityError);
  fails('const x = foo.prototype;', ModSecurityError);
});

test('rejects unsupported syntax explicitly instead of ignoring it', () => {
  fails('class Foo {}', ModUnsupportedError);
  fails('async function f() {}', ModUnsupportedError);
  fails('const f = async () => {};', ModUnsupportedError);
  fails('var x = 1;', ModUnsupportedError);
  fails('const x = new Foo();', ModUnsupportedError);
  fails('const x = this;', ModUnsupportedError);
  fails('import foo from "bar";', ModUnsupportedError);
  fails('const x = await foo();', ModUnsupportedError);
  fails('function* gen() {}', ModUnsupportedError);
  fails('label: for (;;) {}', ModUnsupportedError);
  fails('for (const k in obj) {}', ModUnsupportedError);
  fails('const x = a instanceof B;', ModUnsupportedError);
  fails('with (obj) {}', ModUnsupportedError);
});

test('rejects unknown API names and dynamic api access', () => {
  fails('api.host.secret();', ModUnsupportedError);
  fails('api.play.hackScore(999);', ModUnsupportedError);
  fails('api.draw.circle({});', ModUnsupportedError);
  fails('api["play"]["score"]();', ModUnsupportedError);
  fails('const ns = "play"; api[ns].score();', ModUnsupportedError);
  fails('api.Math.floor(1);', ModUnsupportedError);
  fails('api.ui.addButton = 1;', ModUnsupportedError);
  fails('api.ui.addButton++;', ModUnsupportedError);
});

test('rejects undeclared identifiers and unknown Math members', () => {
  fails('const x = missingName;', ModUnsupportedError);
  fails('missingFn();', ModUnsupportedError);
  fails('const x = Math.random();', ModUnsupportedError);
  fails('const x = Math.log(2);', ModUnsupportedError);
});

test('reports syntax errors with line and column', () => {
  assert.throws(() => parse('const a = 1;\nconst b = ;'), error => {
    assert.ok(error instanceof ModSyntaxError);
    assert.equal(error.line, 2);
    return true;
  });
  fails('const a = "unterminated;', ModSyntaxError);
  fails('const a = 1 const b = 2;', ModSyntaxError);
  fails('if (true) {', ModSyntaxError);
});

test('enforces the size limit', () => {
  assert.throws(() => parse('x'.repeat(600 * 1024)), ModSyntaxError);
});

test('extractPluginManifest reads a literal manifest without running code', () => {
  const {program} = parse(`
    export const manifest = {
      id: "sample-plugin", name: "Sample Plugin",
      permissions: ["ui.addButton", "draw.override"],
      events: ["onPhase"],
      accountReason: "Why.",
    };
    export function onPhase(event) { api.ui.addButton({}); }
  `);
  const manifest = extractPluginManifest(program);
  assert.equal(manifest.id, 'sample-plugin');
  assert.deepEqual([...manifest.permissions], ['ui.addButton', 'draw.override']);
  assert.deepEqual([...manifest.events], ['onPhase']);
  assert.equal(manifest.accountReason, 'Why.');
  assert.equal(Object.getPrototypeOf(manifest), null);
});

test('extractPluginManifest returns null with no manifest and rejects a computed one', () => {
  const {program} = parse('export function onTick(event) { return 1; }');
  assert.equal(extractPluginManifest(program), null);
  const {program: computed} = parse('const id = "x"; export const manifest = { id };');
  assert.throws(() => extractPluginManifest(computed), ModUnsupportedError);
});
