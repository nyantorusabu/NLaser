import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join, extname} from 'node:path';
import {pathToFileURL} from 'node:url';

const deps = process.env.RELASER_BROWSER_DEPS;
const webRoot = new URL('../web/', import.meta.url);
const contentTypes = {'.mjs': 'text/javascript', '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css'};
const harness = `<!doctype html><meta charset="utf-8"><title>Mod sandbox harness</title><body></body>`;

test('Chromium: chart-local Mod sandbox runs bounded, stays offline and returns valid draw commands', {skip: !deps, timeout: 120000}, async t => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/harness.html') {
      res.writeHead(200, {'Content-Type': 'text/html'}); res.end(harness); return;
    }
    if (!/^\/[A-Za-z0-9_.-]+\.mjs$/.test(url.pathname)) { res.writeHead(404); res.end('not found'); return; }
    try {
      const bytes = await readFile(new URL(url.pathname.slice(1), webRoot));
      res.writeHead(200, {'Content-Type': contentTypes[extname(url.pathname)] ?? 'text/javascript'});
      res.end(bytes);
    } catch { res.writeHead(404); res.end('not found'); }
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const {chromium} = await import(pathToFileURL(join(deps, 'playwright-core/index.mjs')));
  const {default: chrome} = await import(pathToFileURL(join(deps, '@sparticuz/chromium/build/index.js')));
  const browser = await chromium.launch({executablePath: await chrome.executablePath(), args: chrome.args});
  t.after(() => browser.close());
  const page = await browser.newPage();
  const requests = [], errors = [];
  page.on('request', req => requests.push(req.url()));
  page.on('pageerror', error => errors.push(error.message));
  const origin = 'http://127.0.0.1:' + server.address().port;
  await page.goto(origin + '/harness.html');

  const result = await page.evaluate(async () => {
    const {createModSandbox} = await import('/mod-runtime.mjs');
    const {parseModTypeScript} = await import('/mod-ts.mjs');
    const diagnostics = {};

    // 1. Hikkaku TypeScript lowering + block sandbox in Chromium.
    const hikkaku = `import { Project } from 'hikkaku';
import { whenFlagClicked, repeat, say, join, changeVariableBy, gt, ifThen } from 'hikkaku/blocks';
const project = new Project();
const sprite = project.createSprite('MOD-browser');
const score = sprite.createVariable('score', 0);
sprite.run(() => { whenFlagClicked(() => { repeat(3, () => { changeVariableBy(score, 1); ifThen(gt(score.get(), 1), () => { say(join('score ', score.get())); }); }); }); });
export default project;
`;
    const hs = createModSandbox('hikkaku-ts', {text: hikkaku}, {permissions: ['looks'], limits: {stepsPerTick: 100}});
    hs.start({timeMs: 0});
    diagnostics.hikkakuSays = [];
    for (let i = 1; i <= 5; i++) diagnostics.hikkakuSays.push(...hs.tick({timeMs: i * 50}).effects.say);
    diagnostics.hikkakuState = hs.state();

    // 2. Dedicated API drawing through the shared renderer decoder.
    const api = `import { onStart, onFrame, draw, audio, input, host } from 'rustlaser';
let ticks = 0;
onStart(() => { draw.rect(0, 0, 8, 4, '#6969ff', 10); });
onFrame((t: number) => {
  ticks += 1;
  if (input.isDown('d') && host.beat() >= 4) { draw.line(0, 0, 100, 50, 2, '#ff00ff', 3); audio.play('hit'); }
});
`;
    const as = createModSandbox('rustlaser-ts', {text: api}, {
      permissions: ['draw', 'audio', 'input', 'host'], host: {allowedSounds: ['hit']}, limits: {stepsPerTick: 2000},
    });
    as.start({timeMs: 0, beat: 4});
    const frame = as.tick({timeMs: 16, beat: 4, keys: ['d']});
    diagnostics.apiDraw = frame.drawRows;
    diagnostics.apiAudio = frame.effects.audio;
    diagnostics.apiVars = as.snapshot().variables;

    // 3. Permission denial and infinite-loop budget guard are explicit errors.
    const denied = createModSandbox('rustlaser-ts', {text: api}, {permissions: []});
    try { denied.start({timeMs: 0}); denied.tick({timeMs: 16}); diagnostics.denied = 'NO-ERROR'; }
    catch (error) { diagnostics.denied = error.name + ': ' + error.message; }

    const loopStart = performance.now();
    const loop = createModSandbox('rustlaser-ts', {
      text: `import { onFrame } from 'rustlaser'; onFrame(() => { let i = 0; while (true) { i = i + 1; } });`,
    }, {limits: {stepsPerTick: 5000}});
    loop.start({timeMs: 0});
    try { loop.tick({timeMs: 16}); diagnostics.loop = 'NO-ERROR'; } catch (error) { diagnostics.loop = error.name + ': ' + error.message; }
    diagnostics.loopWallMs = performance.now() - loopStart;

    // 4. Forever loop threads stay bounded per tick and keep the page responsive.
    const foreverStart = performance.now();
    const fs = createModSandbox('hikkaku-ts', {
      text: `import { Project } from 'hikkaku';
import { whenFlagClicked, forever, changeVariableBy } from 'hikkaku/blocks';
const project = new Project();
const sprite = project.createSprite('MOD-forever');
const n = sprite.createVariable('n', 0);
sprite.run(() => { whenFlagClicked(() => { forever(() => { changeVariableBy(n, 1); }); }); });
export default project;`,
    }, {limits: {stepsPerTick: 25, maxTotalSteps: 200}});
    fs.start({timeMs: 0});
    diagnostics.foreverSteps = [];
    try {
      for (let i = 1; i <= 200; i++) { const r = fs.tick({timeMs: i * 16}); if (i <= 3) diagnostics.foreverSteps.push(r.steps); }
      diagnostics.forever = 'NO-ERROR';
    } catch (error) { diagnostics.forever = error.name + ': ' + error.message; }
    diagnostics.foreverWallMs = performance.now() - foreverStart;

    // 5. Dangerous source text is rejected statically in the browser.
    try { parseModTypeScript('rustlaser-ts', 'window.__modTouched = true;'); diagnostics.hostile = 'NO-ERROR'; }
    catch (error) { diagnostics.hostile = error.name + ': ' + error.message; }

    diagnostics.touched = typeof window.__modTouched;
    return diagnostics;
  });

  assert.deepEqual(result.hikkakuSays, ['score 2', 'score 3']);
  assert.equal(result.hikkakuState.activeThreads, 0);
  assert.deepEqual(result.apiDraw.map(command => command.type), [4, 1]);
  assert.deepEqual(result.apiDraw[1].stroke, [[0, 0], [100, 50], 2]);
  assert.deepEqual(result.apiAudio, [{type: 'play', name: 'hit', untilDone: false}]);
  assert.equal(result.apiVars.ticks, 1);
  assert.match(result.denied, /^ModSandboxError: sandbox権限がありません: draw/);
  assert.match(result.loop, /^ModBudgetError: Modの実行ステップ上限を超えました/);
  assert.ok(result.loopWallMs < 2000, 'infinite loop guard returned in ' + result.loopWallMs + 'ms');
  assert.ok(result.foreverSteps.every(steps => steps > 0 && steps <= 30), JSON.stringify(result.foreverSteps));
  assert.match(result.forever, /^ModBudgetError: Modの総実行ステップ上限/);
  assert.ok(result.foreverWallMs < 4000, 'forever guard returned in ' + result.foreverWallMs + 'ms');
  assert.match(result.hostile, /^ModSecurityError: .*window/);
  assert.equal(result.touched, 'undefined');
  assert.deepEqual(errors, []);
  assert.ok(requests.every(url => url.startsWith(origin)), 'Mod runtime must not request outside the origin: ' + requests.filter(url => !url.startsWith(origin)).join(', '));
  t.diagnostic(JSON.stringify({loopWallMs: Math.round(result.loopWallMs), foreverWallMs: Math.round(result.foreverWallMs), foreverSteps: result.foreverSteps}));
});
