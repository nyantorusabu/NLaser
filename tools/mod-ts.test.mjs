import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseModTypeScript, MOD_TS_LIMITS, TSMOD_BLOCKS, RUSTLASER_API} from '../web/mod-ts.mjs';
import {ModSyntaxError, ModUnsupportedError, ModSecurityError} from '../web/mod-errors.mjs';

test('parses the documented TSMod subset including types, arrows, loops and export', () => {
  const source = `import { Project } from 'tsmod';
import { whenFlagClicked, forever, repeat, ifThen, gotoXY, getMouseX, say, addToList, getItemOfList, lengthOfList, createClone, deleteThisClone } from 'tsmod/blocks';

const project: Project = new Project();
const sprite = project.createSprite('MOD-tsmod');
const items = sprite.createList('items', [] as string[]);

sprite.run(() => {
  whenFlagClicked(() => {
    let n: number = 0;
    forever(() => {
      n += 1;
      if (n % 60 === 0) {
        addToList(items, 'tick ' + n);
        say(\`tick \${n} len \${lengthOfList(items)}\`);
      }
      gotoXY(getMouseX(), 0);
    });
  });
});

export default project;
`;
  const parsed = parseModTypeScript('tsmod', source);
  assert.equal(parsed.language, 'tsmod');
  assert.deepEqual(parsed.imports.map(x => [x.local, x.module, x.imported, x.namespace]), [
    ['Project', 'tsmod', 'Project', null],
    ['whenFlagClicked', 'tsmod/blocks', 'whenFlagClicked', null],
    ['forever', 'tsmod/blocks', 'forever', null],
    ['repeat', 'tsmod/blocks', 'repeat', null],
    ['ifThen', 'tsmod/blocks', 'ifThen', null],
    ['gotoXY', 'tsmod/blocks', 'gotoXY', null],
    ['getMouseX', 'tsmod/blocks', 'getMouseX', null],
    ['say', 'tsmod/blocks', 'say', null],
    ['addToList', 'tsmod/blocks', 'addToList', null],
    ['getItemOfList', 'tsmod/blocks', 'getItemOfList', null],
    ['lengthOfList', 'tsmod/blocks', 'lengthOfList', null],
    ['createClone', 'tsmod/blocks', 'createClone', null],
    ['deleteThisClone', 'tsmod/blocks', 'deleteThisClone', null],
  ]);
  const kinds = new Set();
  JSON.stringify(parsed.program, (key, value) => { if (value && typeof value === 'object' && value.type) kinds.add(value.type); return value; });
  for (const kind of ['ForStatement', 'WhileStatement', 'ConditionalExpression'])
    assert.equal(kinds.has(kind), false, 'unused syntax should not appear: ' + kind);
  assert.ok(kinds.has('ArrowFunctionExpression') && kinds.has('TemplateLiteral') && kinds.has('NewExpression'));
});

test('parses the dedicated rustlaser API and records namespaces', () => {
  const source = `import { onStart, onSignal, onFrame, stop, draw, audio, input, host } from 'rustlaser';

let ticks = 0;
const trail: number[] = [];
function clamp(v: number, lo: number, hi: number) {
  return v < lo ? lo : (v > hi ? hi : v);
}

onStart(() => {
  ticks = 0;
  trail.push(1);
});

onFrame((timeMs) => {
  ticks = ticks + 1;
  const beat = host.beat();
  const camera = [host.camera(0), host.camera(1)];
  for (let i = 0; i < 3; i++) {
    draw.line(clamp(i, 0, 2), 0, 100, 50, 2, '#ff00ff', i);
    draw.rect(0, 0, camera[0], camera[1], '#00ff00', 1);
    draw.line3D(0, 0, 1, 10, 20, 30, 3, '#ffffff', 0);
  }
  if (input.isDown('d') && !input.mouseDown()) audio.play('hit');
  if (beat > 4) audio.stopAll();
  if (timeMs > 100000) stop();
});

onSignal('MOD', () => { ticks = 0; });
`;
  const parsed = parseModTypeScript('rustlaser-ts', source);
  assert.deepEqual(parsed.imports.filter(x => x.namespace).map(x => x.local).sort(), ['audio', 'draw', 'host', 'input']);
  assert.deepEqual([...RUSTLASER_API.functions], ['onStart', 'onSignal', 'onFrame', 'stop']);
});

test('rejects arbitrary-code and host capabilities as security errors with positions', () => {
  const cases = [
    ['rustlaser-ts', 'const x = eval("1");', /eval/],
    ['rustlaser-ts', 'const x = new Function("return 1");', /Function|new/],
    ['tsmod', "import { Project } from 'tsmod';\nconst p = new Project();\nglobalThis.p = p;", /globalThis/],
    ['rustlaser-ts', 'const f = fetch("https://example.com");', /fetch/],
    ['rustlaser-ts', 'const d = document.body;', /document/],
    ['rustlaser-ts', 'const w = window;', /window/],
    ['rustlaser-ts', 'let s = "x"; s.constructor.constructor("return 1")();', /constructor/],
    ['rustlaser-ts', 'const p = process.env;', /process/],
    ['rustlaser-ts', 'const t = setTimeout(() => {}, 10);', /setTimeout/],
    ['rustlaser-ts', 'const o = {}; o.__proto__ = null;', /__proto__/],
    ['rustlaser-ts', 'const a = {__proto__: 1};', /__proto__/],
    ['rustlaser-ts', 'import { readFile } from "fs";', /モジュール/],
  ];
  for (const [language, source, pattern] of cases) {
    assert.throws(() => parseModTypeScript(language, source), error => {
      assert.ok(error instanceof ModSecurityError || error instanceof ModUnsupportedError, error.name + ': ' + error.message);
      assert.match(error.message, pattern);
      return true;
    }, source);
  }
});

test('rejects unsupported syntax and API explicitly instead of ignoring it', () => {
  const unsupported = [
    ['rustlaser-ts', 'import { draw } from "rustlaser";\ndraw.text("hi", 0, 0);', /未対応のAPIです: draw\.text/],
    ['rustlaser-ts', 'import { draw } from "rustlaser";\ndraw.image("arrow", 0, 0);', /未対応のAPIです: draw\.image/],
    ['rustlaser-ts', 'import { draw } from "rustlaser";\nconst k = "line"; draw[k](1, 2);', /動的アクセス/],
    ['rustlaser-ts', 'draw.line(0, 0, 1, 1, 1, "#ffffff");', /未定義の識別子/],
    ['tsmod', 'import { IMAGES } from "tsmod/assets";', /素材参照/],
    ['tsmod', 'import { whenFlagClicked } from "tsmod/blocks";\nwhenFlagClicked(() => {});\nconst project = new Object();', /new/],
    ['tsmod', 'import { defineProcedure } from "tsmod/blocks";', /未対応のTSMod API/],
    ['rustlaser-ts', 'class A {}', /class/],
    ['rustlaser-ts', 'async function f() {}', /async/],
    ['rustlaser-ts', 'try { } catch (e) {}', /try/],
    ['rustlaser-ts', 'const a = 1 ?? 2;', /\?\?/],
    ['rustlaser-ts', 'const a = 1 & 2;', /&/],
    ['rustlaser-ts', 'const a = [1, ...[2]];', /スプレッド/],
    ['rustlaser-ts', 'const o = {a: 1, ...{b: 2}};', /スプレッド|プロパティ/],
    ['rustlaser-ts', 'const r = /abc/;', /式が必要です|未対応/],
    ['rustlaser-ts', 'function f(a = 1) {}', /既定値/],
    ['rustlaser-ts', 'const f = (a: number) => a + 1; f?.call(null);', /オプショナル|call/],
    ['rustlaser-ts', 'for (const x of [1, 2]) {}', /for\.\.\.of|未対応/],
    ['rustlaser-ts', 'const a = 1_000;', /桁区切り/],
    ['rustlaser-ts', 'const n = 10n;', /BigInt/],
  ];
  for (const [language, source, pattern] of unsupported) {
    assert.throws(() => parseModTypeScript(language, source), error => {
      assert.ok(error instanceof ModUnsupportedError || error instanceof ModSyntaxError || error instanceof ModSecurityError, error.name + ': ' + error.message);
      assert.match(error.message, pattern);
      return true;
    }, source);
  }
});

test('reports syntax errors with line and column and enforces size, depth and token limits', () => {
  assert.throws(() => parseModTypeScript('rustlaser-ts', 'const a = ;'), error => {
    assert.ok(error instanceof ModSyntaxError);
    assert.equal(error.line, 1);
    assert.ok(error.column >= 10);
    return true;
  });
  assert.throws(() => parseModTypeScript('rustlaser-ts', 'const a = 1;\n/* unclosed'), /ブロックコメント/);
  assert.throws(() => parseModTypeScript('rustlaser-ts', 'const s = "unclosed'), /文字列リテラル/);
  assert.doesNotThrow(() => parseModTypeScript('rustlaser-ts', "import { onStart } from 'rustlaser';\nconst a = 1;\nfunction f() { return 1; }"));
  assert.throws(() => parseModTypeScript('rustlaser-ts', 'x'.repeat(MOD_TS_LIMITS.maxSourceChars + 1)), /大きすぎます/);
  const deep = 'const a = ' + '('.repeat(MOD_TS_LIMITS.maxDepth + 5) + '1' + ')'.repeat(MOD_TS_LIMITS.maxDepth + 5) + ';';
  assert.throws(() => parseModTypeScript('rustlaser-ts', deep), /入れ子が深すぎます/);
  const many = Array.from({length: 200}, (_, i) => `const v${i} = ${i};`).join('\n');
  assert.doesNotThrow(() => parseModTypeScript('rustlaser-ts', many));
  assert.ok(TSMOD_BLOCKS.has('whenFlagClicked') && TSMOD_BLOCKS.has('addToList'));
});
