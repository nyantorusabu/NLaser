import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {compileScratchTarget, createScratchSandbox} from '../web/mod-scratch-runtime.mjs';
import {decodeModDrawCommands} from '../web/mod-renderer.mjs';
import {ModUnsupportedError, ModSandboxError, ModBudgetError} from '../web/mod-errors.mjs';

const N = value => [1, [4, String(value)]];
const S = value => [1, [10, String(value)]];
const P = value => [1, [7, String(value)]];

function sprite({variables = {}, lists = {}, blocks = {}}) {
  return {isStage: false, name: 'MOD-fixture', variables, lists, blocks, costumes: [], sounds: []};
}

// Tiny builder for synthetic test fixtures (not real chart data).
function fixture({variables = {}, lists = {}} = {}) {
  const blocks = {};
  let seq = 0;
  const add = (opcode, {inputs = {}, fields = {}, mutation, shadow = false} = {}) => {
    const id = 'fx' + (++seq);
    blocks[id] = {opcode, next: null, parent: null, inputs, fields, topLevel: false, shadow, ...(mutation ? {mutation} : {})};
    return id;
  };
  const link = ids => { for (let i = 0; i < ids.length - 1; i++) blocks[ids[i]].next = ids[i + 1]; return ids[0] ?? null; };
  const sub = ids => (ids.length ? [2, link(ids)] : []);
  const script = (hat, hatFields, body) => {
    const hatId = add(hat, {fields: hatFields});
    blocks[hatId].topLevel = true;
    blocks[hatId].next = link(body);
    return hatId;
  };
  const call = (proccode, args, fields = {}) => {
    const ids = args.map((_, i) => 'arg' + i);
    const inputs = {};
    args.forEach((input, i) => { inputs[ids[i]] = Array.isArray(input) && input[0] === 1 ? input : [1, input]; });
    return add('procedures_call', {inputs, mutation: {proccode, argumentids: JSON.stringify(ids), argumentnames: JSON.stringify(args.map((_, i) => 'p' + i)), warp: 'false'}});
  };
  return {blocks, add, link, sub, script, call, sprite: extra => sprite({variables, lists, blocks, ...extra})};
}

test('runs fixture variables, lists, operators, repeat, if/else, procedures and easyRenderer.line', () => {
  const f = fixture({
    variables: {score: ['score', 0]},
    lists: {items: ['items', []]},
  });
  const globals = {variables: {haku: ['CHART.haku', 2]}, lists: {e: ['easyRenderer', Array(20).fill('')]}};
  // procedure bump %s: change score by arg + 0
  const arg = f.add('argument_reporter_string_number', {fields: {VALUE: ['p0', null]}});
  const bumpBody = [
    f.add('data_changevariableby', {inputs: {VALUE: [3, arg, [4, '']]}, fields: {VARIABLE: ['score', 'score']}}),
  ];
  const proto = f.add('procedures_prototype', {
    shadow: true,
    mutation: {proccode: 'bump %s', argumentids: '["arg0"]', argumentnames: '["p0"]', argumentdefaults: '[""]', warp: 'false'},
  });
  const def = f.add('procedures_definition', {inputs: {custom_block: [1, proto]}});
  f.blocks[def].next = f.link(bumpBody);
  const scoreRead = () => f.add('data_variable', {fields: {VARIABLE: ['score', 'score']}});
  const label = f.add('operator_join', {inputs: {STRING1: S('n'), STRING2: [3, scoreRead(), [4, '']]}});
  const addItem = f.add('data_addtolist', {inputs: {ITEM: [3, label, [4, '']]}, fields: {LIST: ['items', 'items']}});
  const gtBlock = f.add('operator_gt', {inputs: {OPERAND1: [3, scoreRead(), [4, '']], OPERAND2: N(1)}});
  const ifBody = f.sub([
    addItem,
    f.call('bump %s', [N(5)]),
    f.call('easyRenderer.line', [N(0), N(0), N(100), N(50), N(2), S('#ff00ff')]),
  ]);
  const ifBlock = f.add('control_if', {inputs: {CONDITION: [2, gtBlock], SUBSTACK: ifBody}});
  const repeatBody = f.sub([
    f.add('data_changevariableby', {inputs: {VALUE: N(1)}, fields: {VARIABLE: ['score', 'score']}}),
    ifBlock,
  ]);
  const green = f.script('event_whenflagclicked', {}, [
    f.add('data_setvariableto', {inputs: {VALUE: N(0)}, fields: {VARIABLE: ['score', 'score']}}),
    f.add('control_repeat', {inputs: {TIMES: N(3), SUBSTACK: repeatBody}}),
  ]);
  assert.ok(green);
  const sandbox = createScratchSandbox(f.sprite(), {
    permissions: ['draw'], globals, limits: {stepsPerTick: 200},
  });
  sandbox.start({timeMs: 0});
  let last;
  for (let i = 1; i <= 5; i++) last = sandbox.tick({timeMs: i * 16});
  assert.equal(sandbox.snapshot().variables.score, 13);
  assert.deepEqual(sandbox.snapshot().lists.items, ['n2', 'n8']);
  assert.equal(last.drawRows.length, 2);
  assert.deepEqual(last.drawRows.map(command => [command.type, command.layer, command.color, command.stroke]),
    [[1, 0, '#ff00ff', [[0, 0], [100, 50], 2]], [1, 0, '#ff00ff', [[0, 0], [100, 50], 2]]]);
  assert.equal(last.activeThreads, 0);

  // Every emitted row is a valid easyRenderer frame for the shared renderer.
  const outList = sandbox.snapshot().lists.easyRenderer;
  assert.equal(outList.length, 20 + 40);
  assert.equal(decodeModDrawCommands(outList).length, 2);
});

test('event order: green flag scripts, case-insensitive broadcast and broadcastAndWait', () => {
  const f = fixture({lists: {log: ['log', []]}});
  const addLog = text => f.add('data_addtolist', {inputs: {ITEM: S(text)}, fields: {LIST: ['log', 'log']}});
  // Green scripts run in block order; broadcast listeners run after them.
  f.script('event_whenflagclicked', {}, [addLog('A1'), f.add('event_broadcast', {inputs: {BROADCAST_INPUT: S('go')}}), addLog('A2')]);
  f.script('event_whenflagclicked', {}, [addLog('B1')]);
  f.script('event_whenbroadcastreceived', {BROADCAST_OPTION: ['GO', 'm1']}, [addLog('heard')]);
  // broadcastAndWait keeps the sender waiting until listener threads finish.
  f.script('event_whenflagclicked', {}, [addLog('C0'), f.add('event_broadcastandwait', {inputs: {BROADCAST_INPUT: S('wait')}}), addLog('C-done')]);
  f.script('event_whenbroadcastreceived', {BROADCAST_OPTION: ['wait', 'm2']}, [
    addLog('L1'),
    f.add('control_repeat', {inputs: {TIMES: N(2), SUBSTACK: f.sub([addLog('L2')])}}),
  ]);
  const sandbox = createScratchSandbox(f.sprite(), {limits: {stepsPerTick: 200}});
  sandbox.start({timeMs: 0});
  const log = () => sandbox.snapshot().lists.log;
  sandbox.tick({timeMs: 16});
  assert.deepEqual(log(), ['A1', 'A2', 'B1', 'C0']);
  sandbox.tick({timeMs: 32});
  assert.ok(log().includes('heard'));
  for (let i = 3; i <= 10 && !log().includes('C-done'); i++) sandbox.tick({timeMs: i * 16});
  assert.deepEqual(log().slice(log().indexOf('L1')), ['L1', 'L2', 'L2', 'C-done']);
  assert.equal(sandbox.state().activeThreads, 0);
});

test('capabilities are permissioned and unknown opcodes/APIs are rejected explicitly', () => {
  const f = fixture();
  f.script('event_whenflagclicked', {}, [
    f.add('motion_gotoxy', {inputs: {X: N(10), Y: N(20)}}),
  ]);
  const noPermission = createScratchSandbox(f.sprite(), {permissions: []});
  noPermission.start({timeMs: 0});
  assert.throws(() => noPermission.tick({timeMs: 16}), error => error instanceof ModSandboxError && /sandbox権限がありません: motion/.test(error.message));
  const withPermission = createScratchSandbox(f.sprite(), {permissions: ['motion']});
  withPermission.start({timeMs: 0});
  withPermission.tick({timeMs: 16});
  assert.deepEqual([withPermission.state().root.x, withPermission.state().root.y], [10, 20]);

  const sound = fixture();
  const soundName = S('hit');
  sound.script('event_whenflagclicked', {}, [sound.add('sound_play', {inputs: {SOUND_MENU: soundName}})]);
  const deniedAudio = createScratchSandbox(sound.sprite(), {permissions: []});
  deniedAudio.start({timeMs: 0});
  assert.throws(() => deniedAudio.tick({timeMs: 16}), /sandbox権限がありません: audio/);
  const notAllowed = createScratchSandbox(sound.sprite(), {permissions: ['audio'], host: {allowedSounds: ['other']}});
  notAllowed.start({timeMs: 0});
  assert.throws(() => notAllowed.tick({timeMs: 16}), error => error instanceof ModSandboxError && /許可されていない音です: hit/.test(error.message));
  const allowed = createScratchSandbox(sound.sprite(), {permissions: ['audio'], host: {allowedSounds: ['hit']}});
  allowed.start({timeMs: 0});
  assert.deepEqual(allowed.tick({timeMs: 16}).effects.audio, [{type: 'play', name: 'hit', untilDone: false}]);

  assert.throws(() => createScratchSandbox(sound.sprite(), {permissions: ['fs']}), /不明な権限/);

  const unknown = fixture();
  unknown.script('event_whenflagclicked', {}, [unknown.add('looks_unrecognized')]);
  assert.throws(() => compileScratchTarget(unknown.sprite()), error => error instanceof ModUnsupportedError && /未対応のブロックです: looks_unrecognized/.test(error.message));

  const ext = fixture();
  ext.script('event_whenflagclicked', {}, [ext.call('easyRenderer.text', [S('hi'), N(0), N(0)])]);
  assert.throws(() => createScratchSandbox(ext.sprite(), {permissions: ['draw']}),
    error => error instanceof ModUnsupportedError && /未対応の拡張APIです: easyRenderer\.text/.test(error.message));

  const extLine = fixture();
  extLine.script('event_whenflagclicked', {}, [extLine.call('easyRenderer.line', [N(0), N(0), N(1), N(1), N(1), S('#ffffff')])]);
  const extDenied = createScratchSandbox(extLine.sprite(), {permissions: []});
  extDenied.start({timeMs: 0});
  assert.throws(() => extDenied.tick({timeMs: 16}), /sandbox権限がありません: draw/);
});

test('input sensing, key hats fire once per new press, and the timer reads host time', () => {
  const f = fixture({lists: {log: ['log', []]}});
  const addLog = value => f.add('data_addtolist', {inputs: {ITEM: value}, fields: {LIST: ['log', 'log']}});
  f.script('event_whenflagclicked', {}, [
    f.add('control_forever', {inputs: {SUBSTACK: f.sub([
      f.add('control_if_else', {inputs: {
        CONDITION: [2, f.add('sensing_keypressed', {inputs: {KEY_OPTION: S('d')}})],
        SUBSTACK: f.sub([addLog(S('down'))]),
        SUBSTACK2: f.sub([addLog(S('up'))]),
      }}),
    ])}}),
  ]);
  f.script('event_whenkeypressed', {KEY_OPTION: ['k', null]}, [addLog(S('k-hat'))]);
  f.script('event_whenflagclicked', {}, [addLog([3, f.add('operator_join', {inputs: {STRING1: S('t='), STRING2: [3, f.add('sensing_timer'), [4, '']]}}), [4, '']])]);
  const sandbox = createScratchSandbox(f.sprite(), {permissions: ['input', 'looks'], limits: {stepsPerTick: 100}});
  sandbox.start({timeMs: 0});
  sandbox.tick({timeMs: 500, keys: ['d']});
  sandbox.tick({timeMs: 1000, keys: ['D']});
  sandbox.tick({timeMs: 1500, keys: []});
  sandbox.tick({timeMs: 2000, keys: ['k']});
  sandbox.tick({timeMs: 2500, keys: ['k']});
  const log = sandbox.snapshot().lists.log;
  // Tick 1: green scripts run in block order; keys are case-insensitive; the
  // key hat fires only on the newly pressed tick (not while held).
  assert.deepEqual(log, ['down', 't=0.5', 'down', 'up', 'up', 'k-hat', 'up']);
  assert.equal(log.filter(entry => entry === 'k-hat').length, 1);

  // Timer reads host-provided time exactly (2.5s at the last tick) in a fresh sandbox.
  const timer = fixture({lists: {log: ['log', []]}});
  timer.script('event_whenflagclicked', {}, [
    timer.add('data_addtolist', {inputs: {ITEM: [3, timer.add('sensing_timer'), [4, '']]}, fields: {LIST: ['log', 'log']}}),
  ]);
  const timerSandbox = createScratchSandbox(timer.sprite(), {permissions: ['input']});
  timerSandbox.start({timeMs: 1000});
  timerSandbox.tick({timeMs: 3500});
  assert.deepEqual(timerSandbox.snapshot().lists.log, [2.5]);

  const denied = createScratchSandbox(timer.sprite(), {permissions: []});
  denied.start({timeMs: 0});
  assert.throws(() => denied.tick({timeMs: 16}), /sandbox権限がありません: input/);
});

test('clones copy local state, run start-as-clone scripts, are capped and delete cleanly', () => {
  // `log` is a stage (global) list so clones share it; `counter` is sprite-local
  // and each clone gets its own copy (Scratch semantics).
  const f = fixture({variables: {counter: ['counter', 0]}});
  const globals = {lists: {log: ['log', []]}};
  f.script('event_whenflagclicked', {}, [
    f.add('control_repeat', {inputs: {TIMES: N(3), SUBSTACK: f.sub([
      f.add('control_create_clone_of', {inputs: {CLONE_OPTION: S('_myself_')}}),
    ])}}),
  ]);
  f.script('control_start_as_clone', {}, [
    f.add('data_changevariableby', {inputs: {VALUE: N(1)}, fields: {VARIABLE: ['counter', 'counter']}}),
    f.add('data_addtolist', {inputs: {ITEM: [3, f.add('data_variable', {fields: {VARIABLE: ['counter', 'counter']}}), [4, '']]}, fields: {LIST: ['log', 'log']}}),
    f.add('control_delete_this_clone'),
  ]);
  const sandbox = createScratchSandbox(f.sprite(), {permissions: ['clone'], globals, limits: {stepsPerTick: 200}});
  sandbox.start({timeMs: 0});
  for (let i = 1; i <= 8; i++) sandbox.tick({timeMs: i * 16});
  assert.deepEqual(sandbox.snapshot().lists.log, [1, 1, 1]);
  assert.equal(sandbox.snapshot().variables.counter, 0);
  assert.equal(sandbox.state().clones, 0);
  assert.equal(sandbox.state().activeThreads, 0);

  const capped = createScratchSandbox(f.sprite(), {permissions: ['clone'], globals, limits: {maxClones: 1, stepsPerTick: 200}});
  capped.start({timeMs: 0});
  assert.throws(() => {
    for (let i = 1; i <= 6; i++) capped.tick({timeMs: i * 16});
  }, error => error instanceof ModBudgetError && /クローンの上限/.test(error.message));
});

test('performance guards: per-tick budget starves fairly, total budget and list/recursion caps error', () => {
  const f = fixture({lists: {log: ['log', []]}});
  const addLog = () => f.add('data_addtolist', {inputs: {ITEM: S('x')}, fields: {LIST: ['log', 'log']}});
  f.script('event_whenflagclicked', {}, [f.add('control_forever', {inputs: {SUBSTACK: f.sub([addLog(), addLog(), addLog()])}})]);
  f.script('event_whenflagclicked', {}, [f.add('control_forever', {inputs: {SUBSTACK: f.sub([addLog()])}})]);
  const limited = createScratchSandbox(f.sprite(), {limits: {stepsPerTick: 10, maxTotalSteps: 500}});
  limited.start({timeMs: 0});
  const first = limited.tick({timeMs: 16});
  assert.ok(first.steps > 0 && first.steps <= 40, 'one slice per thread stays bounded: ' + first.steps);
  assert.equal(first.activeThreads, 2);
  // Both forever loops yielded instead of blocking; each progresses across ticks.
  assert.equal(first.steps, 6);
  const logAfterFirst = limited.snapshot().lists.log.length;
  limited.tick({timeMs: 32});
  assert.ok(limited.snapshot().lists.log.length > logAfterFirst);
  assert.throws(() => {
    for (let i = 3; i < 200; i++) limited.tick({timeMs: i * 16});
  }, error => error instanceof ModBudgetError && /総実行ステップ上限/.test(error.message));

  const bigList = fixture({lists: {items: ['items', []]}});
  bigList.script('event_whenflagclicked', {}, [
    bigList.add('control_repeat', {inputs: {TIMES: N(6), SUBSTACK: bigList.sub([
      bigList.add('data_addtolist', {inputs: {ITEM: N(1)}, fields: {LIST: ['items', 'items']}}),
    ])}}),
  ]);
  const listSandbox = createScratchSandbox(bigList.sprite(), {limits: {maxListLength: 3, stepsPerTick: 100}});
  listSandbox.start({timeMs: 0});
  assert.throws(() => {
    for (let i = 1; i <= 8; i++) listSandbox.tick({timeMs: i * 16});
  }, error => error instanceof ModBudgetError && /リストの長さが上限/.test(error.message));

  const rec = fixture();
  const proto = rec.add('procedures_prototype', {
    shadow: true,
    mutation: {proccode: 'rec', argumentids: '[]', argumentnames: '[]', argumentdefaults: '[]', warp: 'true'},
  });
  const def = rec.add('procedures_definition', {inputs: {custom_block: [1, proto]}});
  rec.blocks[def].next = rec.add('procedures_call', {mutation: {proccode: 'rec', argumentids: '[]', argumentnames: '[]', warp: 'true'}});
  rec.script('event_whenflagclicked', {}, [rec.add('procedures_call', {mutation: {proccode: 'rec', argumentids: '[]', argumentnames: '[]', warp: 'true'}})]);
  const recSandbox = createScratchSandbox(rec.sprite(), {limits: {maxCallDepth: 8, stepsPerTick: 500}});
  recSandbox.start({timeMs: 0});
  assert.throws(() => recSandbox.tick({timeMs: 16}), error => error instanceof ModBudgetError && /深さ上限/.test(error.message));

  const cycle = fixture();
  const a = cycle.add('data_addtolist', {inputs: {ITEM: N(1)}, fields: {LIST: ['x', 'x']}});
  const b = cycle.add('data_addtolist', {inputs: {ITEM: N(1)}, fields: {LIST: ['x', 'x']}});
  cycle.blocks[a].next = b; cycle.blocks[b].next = a;
  cycle.blocks[a].topLevel = true; // attach as loose top-level chain inside a hat
  cycle.blocks[a].topLevel = false;
  cycle.script('event_whenflagclicked', {}, [a]);
  assert.throws(() => compileScratchTarget(cycle.sprite()), /循環参照/);
});

test('stop options halt this script, other scripts in sprite and all scripts', () => {
  const f = fixture({lists: {log: ['log', []]}});
  const addLog = text => f.add('data_addtolist', {inputs: {ITEM: S(text)}, fields: {LIST: ['log', 'log']}});
  f.script('event_whenflagclicked', {}, [addLog('one'), f.add('control_stop', {fields: {STOP_OPTION: ['this script', null]}}), addLog('unreachable')]);
  f.script('event_whenflagclicked', {}, [f.add('control_repeat', {inputs: {TIMES: N(5), SUBSTACK: f.sub([addLog('two')])}})]);
  const sandbox = createScratchSandbox(f.sprite(), {limits: {stepsPerTick: 100}});
  sandbox.start({timeMs: 0});
  sandbox.tick({timeMs: 16});
  assert.equal(sandbox.snapshot().lists.log.includes('unreachable'), false);
  assert.equal(sandbox.snapshot().lists.log.filter(x => x === 'two').length, 1);
  for (let i = 2; i <= 10; i++) sandbox.tick({timeMs: i * 16});
  assert.equal(sandbox.snapshot().lists.log.filter(x => x === 'two').length, 5);

  const stopper = fixture({lists: {log: ['log', []]}});
  stopper.script('event_whenflagclicked', {}, [stopper.add('control_stop', {fields: {STOP_OPTION: ['all', null]}})]);
  stopper.script('event_whenflagclicked', {}, [stopper.add('control_forever', {inputs: {SUBSTACK: stopper.sub([
    stopper.add('data_addtolist', {inputs: {ITEM: S('never')}, fields: {LIST: ['log', 'log']}}),
  ])}})]);
  const stopSandbox = createScratchSandbox(stopper.sprite(), {limits: {stepsPerTick: 100}});
  stopSandbox.start({timeMs: 0});
  const result = stopSandbox.tick({timeMs: 16});
  assert.equal(result.stopped, true);
  assert.deepEqual(stopSandbox.snapshot().lists.log, []);
  assert.equal(stopSandbox.tick({timeMs: 32}).activeThreads, 0);
});

test('pinned original MOD-playtutorial now compiles; its rows are checked by the frame-equality gate', {skip: !process.env.RELASER_REFERENCE}, () => {
  const bytes = readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const project = JSON.parse(bytes);
  const tutorial = project.targets.find(target => target.name === 'MOD-playtutorial');
  assert.ok(tutorial);
  const program = compileScratchTarget(tutorial);
  assert.ok(program.procedures.has('draw'));
  assert.ok(program.procedures.get('draw').warp);
  assert.ok(program.scripts.some(script => script.opcode === 'event_whenflagclicked'));
  assert.ok(program.scripts.some(script => script.opcode === 'event_whenbroadcastreceived'));
});

test('a // comment call is a no-op but any other unresolved procedure still rejects', () => {
  const f = fixture({lists: {log: ['log', []]}});
  const addLog = text => f.add('data_addtolist', {inputs: {ITEM: S(text)}, fields: {LIST: ['log', 'log']}});
  f.script('event_whenflagclicked', {}, [
    f.call('// %s', []),
    f.call(' // %s', []),
    addLog('ran'),
  ]);
  const sandbox = createScratchSandbox(f.sprite(), {});
  sandbox.start({timeMs: 0});
  sandbox.tick({timeMs: 16});
  assert.deepEqual(sandbox.snapshot().lists.log, ['ran']);
  const g = fixture({});
  g.script('event_whenflagclicked', {}, [g.call('missing %s', [])]);
  assert.throws(() => compileScratchTarget(g.sprite()), error =>
    error instanceof ModUnsupportedError && /未対応のプロシージャです: missing %s/.test(error.message));
});

test('a local easyRenderer.text definition wins over the extension rejection', () => {
  const f = fixture({lists: {log: ['log', []]}});
  // local easyRenderer.text: log its first argument, nothing else.
  const arg = f.add('argument_reporter_string_number', {fields: {VALUE: ['p0', null]}});
  const textBody = [
    f.add('data_addtolist', {inputs: {ITEM: [3, arg, [4, '']]}, fields: {LIST: ['log', 'log']}}),
  ];
  const proto = f.add('procedures_prototype', {
    shadow: true,
    mutation: {proccode: 'easyRenderer.text', argumentids: '["arg0"]', argumentnames: '["p0"]', argumentdefaults: '[""]', warp: 'false'},
  });
  const def = f.add('procedures_definition', {inputs: {custom_block: [1, proto]}});
  f.blocks[def].next = f.link(textBody);
  f.script('event_whenflagclicked', {}, [f.call('easyRenderer.text', [S('hello')])]);
  const sandbox = createScratchSandbox(f.sprite(), {});
  sandbox.start({timeMs: 0});
  sandbox.tick({timeMs: 16});
  assert.deepEqual(sandbox.snapshot().lists.log, ['hello']);
});

test('warp procedures run whole in one tick and control_forever counts full iterations', () => {
  const f = fixture({variables: {n: ['n', 0], frames: ['frames', 0]}});
  // warp procedure spin %s: repeat_until n >= 300, changing n by 1.
  const cond = f.add('operator_lt', {inputs: {OPERAND1: [3, f.add('data_variable', {fields: {VARIABLE: ['n', 'n']}}), [4, '']], OPERAND2: N(300)}});
  const spinBody = f.sub([f.add('data_changevariableby', {inputs: {VALUE: N(1)}, fields: {VARIABLE: ['n', 'n']}})]);
  const spinUntil = f.add('control_repeat_until', {inputs: {CONDITION: [2, cond], SUBSTACK: spinBody}});
  const proto = f.add('procedures_prototype', {
    shadow: true,
    mutation: {proccode: 'spin %s', argumentids: '[]', argumentnames: '[]', argumentdefaults: '[]', warp: 'true'},
  });
  const def = f.add('procedures_definition', {inputs: {custom_block: [1, proto]}});
  f.blocks[def].next = f.link([spinUntil]);
  f.script('event_whenflagclicked', {}, [
    f.add('control_forever', {inputs: {SUBSTACK: f.sub([
      f.call('spin %s', []),
      f.add('data_setvariableto', {inputs: {VALUE: N(0)}, fields: {VARIABLE: ['n', 'n']}}),
    ])}}),
  ]);
  const sandbox = createScratchSandbox(f.sprite(), {limits: {stepsPerTick: 5000}});
  sandbox.start({timeMs: 0});
  const first = sandbox.tick({timeMs: 16});
  assert.equal(sandbox.snapshot().variables.n, 0);
  assert.ok(first.framesCompleted >= 1, `framesCompleted=${first.framesCompleted}`);
  const second = sandbox.tick({timeMs: 32});
  assert.ok(second.framesCompleted > first.framesCompleted);
});

test('an empty warp procedure does not leak warp depth into its caller', () => {
  const f = fixture({variables: {n: ['n', 0]}});
  const proto = f.add('procedures_prototype', {
    shadow: true,
    mutation: {proccode: 'noop', argumentids: '[]', argumentnames: '[]', argumentdefaults: '[]', warp: 'true'},
  });
  const def = f.add('procedures_definition', {inputs: {custom_block: [1, proto]}});
  // Empty body: the definition has no next block.
  assert.equal(f.blocks[def].next, null);
  f.script('event_whenflagclicked', {}, [
    f.add('control_forever', {inputs: {SUBSTACK: f.sub([
      f.call('noop', []),
      f.add('data_changevariableby', {inputs: {VALUE: N(1)}, fields: {VARIABLE: ['n', 'n']}}),
    ])}}),
  ]);
  const sandbox = createScratchSandbox(f.sprite(), {limits: {stepsPerTick: 5000}});
  sandbox.start({timeMs: 0});
  const first = sandbox.tick({timeMs: 16});
  const second = sandbox.tick({timeMs: 32});
  // One full forever iteration per tick: the loop must yield after the empty
  // warp call instead of spinning to the step cap.
  assert.equal(first.framesCompleted, 1);
  assert.equal(second.framesCompleted, 2);
  assert.equal(sandbox.snapshot().variables.n, 2);
  assert.ok(first.steps < 100 && second.steps < 100);
});

test('host state feeds variables and lists by name, and tick accepts it per tick', () => {
  const f = fixture({lists: {seen: ['seen', []]}});
  const haku = f.add('data_variable', {fields: {VARIABLE: ['CHART.haku', 'T']}});
  const key0 = f.add('data_itemoflist', {inputs: {INDEX: N(1)}, fields: {LIST: ['PLAYER.keys.config', 'Qe']}});
  f.script('event_whenflagclicked', {}, [
    f.add('control_forever', {inputs: {SUBSTACK: f.sub([
      f.add('data_addtolist', {inputs: {ITEM: [3, f.add('operator_join', {inputs: {STRING1: [3, haku, [4, '']], STRING2: [3, key0, [4, '']]}}), [4, '']]}, fields: {LIST: ['seen', 'seen']}}),
    ])}}),
  ]);
  const globals = {
    variables: {T: ['CHART.haku', 0]},
    lists: {Qe: ['PLAYER.keys.config', ['d', 'f', 'j', 'k']], e: ['easyRenderer', Array(20).fill('')]},
  };
  const sandbox = createScratchSandbox(f.sprite(), {globals});
  sandbox.start({timeMs: 0});
  sandbox.tick({timeMs: 16, hostState: {variables: {'CHART.haku': 12}, lists: {'PLAYER.keys.config': ['a', 's', 'd', 'f']}}});
  sandbox.tick({timeMs: 32, hostState: {variables: {'CHART.haku': 13}}});
  assert.deepEqual(sandbox.snapshot().lists.seen.slice(0, 2), ['12a', '13a']);
  sandbox.updateHostState({variables: {'CHART.haku': 14}});
  assert.equal(sandbox.snapshot().variables['CHART.haku'], 14);
});

test('resetDrawRows clears the easyRenderer list to its header each frame', () => {
  const f = fixture({});
  const globals = {lists: {e: ['easyRenderer', Array(20).fill('')]}};
  f.script('event_whenflagclicked', {}, [
    f.call('easyRenderer.line', [N(0), N(0), N(10), N(10), N(1), S('#000000')]),
  ]);
  const sandbox = createScratchSandbox(f.sprite(), {permissions: ['draw'], globals});
  sandbox.start({timeMs: 0});
  const first = sandbox.tick({timeMs: 16});
  assert.equal(first.drawRows.length, 1);
  assert.equal(sandbox.snapshot().lists.easyRenderer.length, 40);
  sandbox.resetDrawRows();
  assert.equal(sandbox.snapshot().lists.easyRenderer.length, 20);
  const second = sandbox.tick({timeMs: 32});
  assert.equal(second.drawRows.length, 0);
});

test('show/hide variable and list monitors are reported with live values', () => {
  const f = fixture({variables: {v: ['v', 1]}, lists: {l: ['l', ['a']]}});
  f.script('event_whenflagclicked', {}, [
    f.add('data_showvariable', {fields: {VARIABLE: ['v', 'v']}}),
    f.add('data_showlist', {fields: {LIST: ['l', 'l']}}),
    f.add('data_setvariableto', {inputs: {VALUE: N(7)}, fields: {VARIABLE: ['v', 'v']}}),
  ]);
  const sandbox = createScratchSandbox(f.sprite(), {});
  sandbox.start({timeMs: 0});
  const shown = sandbox.tick({timeMs: 16});
  assert.deepEqual(shown.monitors.variables, [{name: 'v', value: 7}]);
  assert.deepEqual(shown.monitors.lists, [{name: 'l', items: ['a']}]);
  const g = fixture({variables: {v: ['v', 1]}});
  g.script('event_whenflagclicked', {}, [
    g.add('data_showvariable', {fields: {VARIABLE: ['v', 'v']}}),
    g.add('data_hidevariable', {fields: {VARIABLE: ['v', 'v']}}),
  ]);
  const hidden = createScratchSandbox(g.sprite(), {});
  hidden.start({timeMs: 0});
  assert.deepEqual(hidden.tick({timeMs: 16}).monitors.variables, []);
});
