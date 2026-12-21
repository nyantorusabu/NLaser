import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createInterpreter, nativeFunction, createMathObject} from '../web/mod-interpreter.mjs';
import {parseModTypeScript} from '../web/mod-ts.mjs';
import {buildHikkakuSprite, HIKKAKU_SPRITE_NAME} from '../web/mod-hikkaku.mjs';
import {compileScratchTarget, createScratchSandbox, RUNTIME_OPCODES} from '../web/mod-scratch-runtime.mjs';
import {createModSandbox} from '../web/mod-runtime.mjs';
import {ModUnsupportedError, ModSandboxError, ModBudgetError, ModSecurityError} from '../web/mod-errors.mjs';

const ALL_RUNTIME_OPS = new Set([...Object.values(RUNTIME_OPCODES).flatMap(set => [...set])]);

test('Hikkaku TypeScript lowers to a validated Scratch-shaped sprite and runs in the sandbox', () => {
  const text = `import { Project } from 'hikkaku';
import { whenFlagClicked, whenBroadcastReceived, whenKeyPressed, forever, repeat, ifThen, ifElse,
  gotoXY, getMouseX, getKeyPressed, say, join, changeVariableBy, changeSizeBy, gt, equals,
  addToList, getItemOfList, lengthOfList, deleteAllOfList } from 'hikkaku/blocks';
const project = new Project();
const sprite = project.createSprite('MOD-hikkaku-demo');
const score = sprite.createVariable('score', 0);
const items = sprite.createList('items', []);
sprite.run(() => {
  whenFlagClicked(() => {
    deleteAllOfList(items);
    score.set(0);
    repeat(2, () => {
      changeVariableBy(score, 1);
      ifThen(gt(score.get(), 0), () => {
        addToList(items, 'tick');
        gotoXY(getMouseX(), 0);
      });
    });
  });
  whenBroadcastReceived('PING', () => {
    ifElse(getKeyPressed('d'), () => { say('d-pressed'); }, () => { say(join('n=', lengthOfList(items))); });
  });
  whenKeyPressed('k', () => { say('k-hat'); });
});
export default project;
`;
  const parsed = parseModTypeScript('hikkaku-ts', text);
  const sprite = buildHikkakuSprite(parsed);
  assert.equal(sprite.name, 'MOD-hikkaku-demo');
  assert.deepEqual(Object.values(sprite.variables).map(row => row[0]), ['score']);
  assert.deepEqual(Object.values(sprite.lists).map(row => row[0]), ['items']);
  const entries = Object.values(sprite.blocks);
  assert.ok(entries.every(block => ALL_RUNTIME_OPS.has(block.opcode)), 'lowered opcodes must stay inside the runtime whitelist');
  assert.equal(entries.filter(block => block.topLevel).length, 3);
  assert.deepEqual(entries.filter(block => block.topLevel).map(block => block.opcode),
    ['event_whenflagclicked', 'event_whenbroadcastreceived', 'event_whenkeypressed']);

  const program = compileScratchTarget(sprite);
  assert.ok(program.opcodes.has('control_repeat') && program.opcodes.has('operator_gt') && program.opcodes.has('data_addtolist'));
  const sandbox = createScratchSandbox(program, {permissions: ['looks', 'motion', 'input'], limits: {stepsPerTick: 200}});
  sandbox.start({timeMs: 0});
  sandbox.broadcast('ping'); // case-insensitive match against 'PING'
  const first = sandbox.tick({timeMs: 16, keys: ['d']});
  assert.deepEqual(first.effects.say, ['d-pressed']);
  sandbox.tick({timeMs: 32, keys: ['d']});
  assert.equal(sandbox.snapshot().variables.score, 2);
  assert.equal(sandbox.snapshot().lists.items.length, 2);
  assert.equal(sandbox.state().root.x, 0);

  sandbox.broadcast('ping');
  const says = sandbox.tick({timeMs: 48, keys: []}).effects.say;
  assert.deepEqual(says, ['n=2']);
  assert.deepEqual(sandbox.tick({timeMs: 64, keys: ['k']}).effects.say, ['k-hat']);
  assert.deepEqual(sandbox.tick({timeMs: 80, keys: ['k']}).effects.say, []); // key hat fires once
  // Permission gating applies to lowered Hikkaku as well.
  const denied = createScratchSandbox(program, {permissions: []});
  denied.start({timeMs: 0});
  assert.throws(() => denied.tick({timeMs: 16}), /sandbox権限がありません: motion/);
});

test('Hikkaku rejects missing project/sprite, multiple sprites and unbounded build-time loops explicitly', () => {
  const build = text => buildHikkakuSprite(parseModTypeScript('hikkaku-ts', text));
  assert.throws(() => build(`import { Project } from 'hikkaku';
import { whenFlagClicked } from 'hikkaku/blocks';
const p = new Project();
export default p;`), error => error instanceof ModUnsupportedError && /スプライトがありません/.test(error.message));
  assert.throws(() => build(`import { Project } from 'hikkaku';
const p = new Project(); const a = p.createSprite('A'); const b = p.createSprite('B');
export default p;`), /複数スプライトは未対応/);
  assert.throws(() => build(`import { Project } from 'hikkaku';
const p = new Project(); const a = p.createSprite('A');
a.run(() => { let i = 0; while (true) { i = i + 1; } });
export default p;`), error => error instanceof ModBudgetError && /ループ回数|ステップ/.test(error.message));
  // Arbitrary function definitions called directly still run in the bounded interpreter only.
  assert.throws(() => build(`import { Project } from 'hikkaku';
const p = new Project(); const a = p.createSprite('A');
function boom(n: number): number { return boom(n + 1); }
a.createVariable('x', boom(0));
export default p;`), error => error instanceof ModBudgetError && /深さ上限|ステップ/.test(error.message));
});

test('dedicated rustlaser API runs callbacks in order with host snapshot, drawing, audio and input', () => {
  const text = `import { onStart, onSignal, onFrame, draw, audio, input, host, stop } from 'rustlaser';
let frames = 0;
const sizes: number[] = [];
function clamp(v: number, lo: number, hi: number) { return v < lo ? lo : (v > hi ? hi : v); }
onStart(() => {
  frames = 0;
  sizes.push(1);
  draw.rect(0, 0, 8, 4, '#6969ff', 10);
});
onFrame((timeMs: number) => {
  frames += 1;
  const beat = host.beat();
  if (input.isDown('d') && beat >= 4) {
    const cam = [host.camera(0), host.camera(1), host.camera(2)];
    draw.line(clamp(frames, 0, 10), 0, 100, 50, 2, '#ff00ff', 3);
    draw.line3D(cam[0], cam[1], cam[2], 10, 20, 30, 3, '#ffffff', 1);
    audio.play('hit');
  }
  if (frames >= 3) { audio.stopAll(); stop(); }
});
onSignal('RESET', () => { frames = 0; });
`;
  const options = {
    permissions: ['draw', 'audio', 'input', 'host'], host: {allowedSounds: ['hit']}, limits: {stepsPerTick: 2000},
  };
  const sandbox = createModSandbox('rustlaser-ts', {text}, options);
  sandbox.start({timeMs: 0, beat: 4, camera: [7, 8, 9, 0, 0, 0], keysConfig: ['d', 'f', 'j', 'k']});
  let r = sandbox.tick({timeMs: 16, beat: 4, keys: ['d'], mouseX: 12, mouseY: 34});
  assert.equal(r.drawRows.length, 3);
  assert.deepEqual(r.drawRows.map(command => command.type), [4, 1, 0]);
  assert.equal(r.drawRows[1].layer, 3);
  assert.deepEqual(r.drawRows[2].from, [7, 8, 9]);
  assert.deepEqual(r.effects.audio, [{type: 'play', name: 'hit', untilDone: false}]);
  assert.equal(sandbox.snapshot().variables.frames, 1);
  r = sandbox.tick({timeMs: 32, beat: 2, keys: ['d']});
  assert.equal(r.effects.audio.length, 0); // host.beat() changed -> condition false
  r = sandbox.tick({timeMs: 48, beat: 4, keys: ['d']});
  assert.deepEqual(r.effects.audio.map(event => event.type), ['play', 'stopAll']);
  assert.equal(r.stopped, true);
  r = sandbox.tick({timeMs: 64});
  assert.equal(r.effects.draws, 0); // stop() halted further callbacks

  // onSignal runs registered handlers; host snapshot is not shared between frames.
  const signalSandbox = createModSandbox('rustlaser-ts', {text}, options);
  signalSandbox.start({timeMs: 0});
  signalSandbox.broadcast('reset');
  assert.equal(signalSandbox.snapshot().variables.frames, 0);
});

test('dedicated API enforces permissions, sound allowlist, arg validation and budget explicitly', () => {
  const text = `import { onFrame, draw, audio, input, host } from 'rustlaser';
onFrame(() => {
  draw.line(0, 0, 1, 1, 1, '#ffffff');
  audio.play('hit');
  if (input.isDown('d')) host.beat();
});`;
  for (const [permissions, pattern] of [
    [[], /sandbox権限がありません: draw/],
    [['draw'], /sandbox権限がありません: audio/],
    [['draw', 'audio'], /sandbox権限がありません: input/],
    [['draw', 'audio', 'input'], /sandbox権限がありません: host/],
  ]) {
    const sandbox = createModSandbox('rustlaser-ts', {text}, {permissions, host: {allowedSounds: ['hit']}});
    sandbox.start({timeMs: 0});
    assert.throws(() => sandbox.tick({timeMs: 16, keys: ['d']}), error => error instanceof ModSandboxError && pattern.test(error.message));
  }
  const disallowed = createModSandbox('rustlaser-ts', {text}, {permissions: ['draw', 'audio', 'input', 'host'], host: {allowedSounds: ['other']}});
  disallowed.start({timeMs: 0});
  assert.throws(() => disallowed.tick({timeMs: 16}), /許可されていない音です: hit/);

  const badColor = createModSandbox('rustlaser-ts', {
    text: `import { onFrame, draw } from 'rustlaser'; onFrame(() => { draw.line(0, 0, 1, 1, 1, 'red'); });`,
  }, {permissions: ['draw']});
  badColor.start({timeMs: 0});
  assert.throws(() => badColor.tick({timeMs: 16}), /色は #rrggbb/);

  const badCamera = createModSandbox('rustlaser-ts', {
    text: `import { onFrame, host } from 'rustlaser'; onFrame(() => { host.camera(6); });`,
  }, {permissions: ['host']});
  badCamera.start({timeMs: 0});
  assert.throws(() => badCamera.tick({timeMs: 16}), /host\.camera は 0\.\.5/);

  const loop = createModSandbox('rustlaser-ts', {
    text: `import { onFrame } from 'rustlaser'; onFrame(() => { let i = 0; while (true) { i = i + 1; } });`,
  }, {limits: {stepsPerTick: 1000}});
  loop.start({timeMs: 0});
  assert.throws(() => loop.tick({timeMs: 16}), error => error instanceof ModBudgetError && /ステップ上限/.test(error.message));

  const arrayCap = createModSandbox('rustlaser-ts', {
    text: `import { onFrame } from 'rustlaser'; const a: number[] = []; onFrame(() => { for (let i = 0; i < 10; i++) a.push(i); });`,
  }, {limits: {maxListLength: 5}});
  arrayCap.start({timeMs: 0});
  assert.throws(() => arrayCap.tick({timeMs: 16}), error => error instanceof ModBudgetError && /配列の長さ/.test(error.message));

  const loopIterations = createModSandbox('rustlaser-ts', {
    text: `import { onFrame } from 'rustlaser'; onFrame(() => { let s = 0; for (let i = 0; i < 100000; i++) { s = s + 1; } });`,
  }, {limits: {stepsPerTick: 1_000_000, maxLoopIterations: 10}});
  loopIterations.start({timeMs: 0});
  assert.throws(() => loopIterations.tick({timeMs: 16}), error => error instanceof ModBudgetError && /ループ回数/.test(error.message));
});

test('interpreter sandboxes values: own properties only, bounded arrays, const and call depth', () => {
  let captured = null;
  const interp = createInterpreter({});
  const wrapped = parseModTypeScript('rustlaser-ts', `import { onStart } from 'rustlaser';
  function run() {
    const arr: number[] = [1, 2];
    arr.push(3); arr.pop();
    const obj = { a: 1, b: 'x' }; obj.a = 4;
    const text = \`v=\${arr.join('-')}:\${obj.a < 5}\`;
    onStart(text, Math.floor(2.9), obj.missing);
  }
  run();`).program;
  const bindings = {onStart: nativeFunction('onStart', args => { captured = args; }), Math: createMathObject()};
  interp.run(wrapped, bindings);
  assert.deepEqual(captured, ['v=1-2:true', 2, undefined]);

  const constAssign = parseModTypeScript('rustlaser-ts', `const a = 1; a = 2;`);
  assert.throws(() => interp.run(constAssign.program, {}), error => error instanceof ModSandboxError && /定数/.test(error.message));
  const protoKey = parseModTypeScript('rustlaser-ts', `const k = 'constructor'; const o = { a: 1 }; o[k];`);
  assert.throws(() => interp.run(protoKey.program, {}), error => error instanceof ModSandboxError && /constructor/.test(error.message));
  const template = parseModTypeScript('rustlaser-ts', `let out = ''; for (let i = 0; i < 3; i++) { out += \`n\${i}e\`; }`);
  const result = interp.run(template.program, {});
  assert.equal(result.scope.values.get('out'), 'n0en1en2e');
  const deep = parseModTypeScript('rustlaser-ts', `function f(n: number): number { return n <= 0 ? 0 : f(n - 1); } f(100);`);
  assert.throws(() => interp.run(deep.program, {}), error => error instanceof ModBudgetError && /深さ上限/.test(error.message));
});
