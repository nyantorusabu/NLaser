import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixtureOriginal, withBootFixtureAudio} from './original-pack.mjs';
import {parseProject} from '../web/charts.mjs';
import {routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';

const deps = process.env.RELASER_BROWSER_DEPS;
const catalogue = withBootFixtureAudio(parseProject({targets: [{isStage: true, lists: {a: ['譜面データ/charts', [
  '#ライアーダンサー/120/140', '*EASY/3', '1/1/0/1/null', '8/4/0/1/null',
  ...['ウルトラトレーラー', 'イレギュラーマン', 'オーバーライド', 'Reference', 'Archive'].flatMap(name =>
    ['#' + name + '/120/0', '*HARD/5', '1/1/0/1/null', '4/4/0/1/null']),
]]}}]}));

async function boot(t, viewport, reducedMotion = 'reduce') {
  const {default: app} = await import('../dist/server/index.js');
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1'), original = fixtureOriginal(catalogue, u);
    if (original) { res.setHeader('content-type', original[1]); res.end(original[0]); return; }
    const reply = await app.fetch(new Request(u)); res.writeHead(reply.status, Object.fromEntries(reply.headers));
    res.end(Buffer.from(await reply.arrayBuffer()));
  }).listen(0, '127.0.0.1');
  t.after(() => server.close()); await once(server, 'listening');
  const {chromium} = await import(pathToFileURL(join(deps, 'playwright-core/index.mjs')));
  const {default: chrome} = await import(pathToFileURL(join(deps, '@sparticuz/chromium/build/index.js')));
  const browser = await chromium.launch({executablePath: await chrome.executablePath(), args: chrome.args});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport, reducedMotion, hasTouch: true, deviceScaleFactor: 1});
  page.setDefaultTimeout(15_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await routeScratchFixtureAudio(page);
  await page.addInitScript(() => {
    // Init scripts run before <body> exists, so observe only once it does.
    window.__seenPhases = [];
    const observe = () => {
      if (!document.body) return;
      window.__seenPhases.push(document.body.dataset.phase);
      new MutationObserver(() => window.__seenPhases.push(document.body.dataset.phase))
        .observe(document.body, {attributes: true, attributeFilter: ['data-phase']});
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observe);
    else observe();
  });
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.locator('#boot-loader').waitFor({state: 'hidden'});
  // The title intro (2600ms) ignores input until it finishes: wait for
  // the established readiness signal, as difficulty-prefetch does — and
  // then the full intro length, because under reduced motion the
  // title-intro class clears at once while atTitle() still uses real
  // elapsed time since the title mounted.
  await page.waitForFunction(() => document.body.dataset.titleReady === 'true' && !document.querySelector('.entry').classList.contains('title-intro'), null, {polling: 50, timeout: 30_000});
  await page.waitForTimeout(3000);
  const phase = p => page.waitForFunction(p => document.body.dataset.phase === p, p, {polling: 40});
  const heading = name => page.waitForFunction(name => {
    if (document.querySelector('#nyaddon-title')?.textContent === name) return true;
    const scene = JSON.parse(document.querySelector('#nyaddon canvas')?.dataset.nyaScene || '{}');
    return (scene.labels || []).some(l => l.text === name);
  }, name, {polling: 25});
  return {page, phase, heading, errors};
}

// Quality wave items 4+5 (2026-12-23): the old Pack list screen is removed
// and the Pack rail chip opens the manager directly — one tap from Maps,
// no detour through Settings or through the old list. The chip itself
// stays: it is the manager entry the user asked for at 15:11 JST.
for (const [name, viewport] of [['portrait 540x1170', {width: 540, height: 1170}], ['landscape 1920x959', {width: 1920, height: 959}]])
  test(`Chromium ${name}: one PACK tap from Maps opens Manage Package, and the old Pack list is unreachable`,
    {skip: !deps, timeout: 120_000}, async t => {
    const {page, phase, heading, errors} = await boot(t, viewport);
    await page.getByRole('button', {name: 'PRESS START'}).tap();
    await phase('songs');
    // The old Pack list has no entry point left: no button names it.
    assert.equal(await page.getByRole('button', {name: 'Pack一覧'}).count(), 0, 'a Pack-list button still exists');
    assert.equal(await page.getByRole('button', {name: 'Package一覧'}).count(), 0, 'a Package-list button still exists');
    // The Pack chip stays, beside history in the left rail, naming the
    // manager it opens.
    const chip = page.locator('#picker-packs');
    assert.equal(await chip.count(), 1);
    assert.equal(await chip.isVisible(), true);
    assert.equal((await chip.textContent()).trim(), 'PACK');
    assert.equal(await chip.getAttribute('aria-label'), 'Manage Packageを開く');
    // One tap from Maps opens the manager directly.
    await chip.tap();
    await phase('nyaddon');
    await heading('Manage Package');
    assert.equal((await page.evaluate(() => window.__seenPhases)).includes('packs'), false, 'the old packs phase was entered');
    // Back out of the manager lands on the Map list, and Escape from the
    // Map list goes nowhere (B1: no return to title, no Pack list).
    await page.keyboard.press('Escape');
    await phase('songs');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => document.body.dataset.phase), 'songs', 'Escape left the Map list');
    assert.equal((await page.evaluate(() => window.__seenPhases)).includes('packs'), false, 'Escape reached the old packs phase');
    // The same one-tap entry works from the difficulty screen.
    await page.getByRole('button', {name: 'ライアーダンサー'}).tap();
    await phase('difficulty');
    assert.equal(await chip.isVisible(), true, 'no Pack chip on the difficulty screen');
    await chip.tap();
    await phase('nyaddon');
    await heading('Manage Package');
    assert.equal((await page.evaluate(() => window.__seenPhases)).includes('packs'), false, 'the old packs phase was entered from difficulty');
    assert.deepEqual(errors, []);
  });

// Gemini real-device playtest, 2026-12-23 19:34 JST, short rail layout
// (landscape phone): the PACK chip's rect overlaps AUTO's expanded 44px
// hit target, and #picker-auto came later in the DOM, so taps on the
// PACK chip's centre toggled AUTO instead of opening anything. The chip
// is painted after AUTO, so it is visually on top there — the hit order
// must match the paint order. The sort-type chip also read "Pack" next
// to the PACK chip, so the name appeared twice; it now reads "Pack順".
test('Chromium short landscape 844x390: PACK centre opens the manager, AUTO still toggles, no duplicate Pack label',
  {skip: !deps, timeout: 120_000}, async t => {
  const {page, phase, heading, errors} = await boot(t, {width: 844, height: 390}, 'no-preference');
  await page.getByRole('button', {name: 'PRESS START'}).tap();
  await phase('songs');
  assert.equal(await page.locator('#picker-sort-type').textContent(), 'Pack順', 'sort label still duplicates PACK');
  assert.equal((await page.locator('#picker-packs').textContent()).trim(), 'PACK');
  const chip = page.locator('#picker-packs');
  const box = await chip.boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [cx, cy]), 'picker-packs', 'AUTO still wins the PACK chip centre');
  assert.equal(await page.locator('#picker-auto').getAttribute('aria-pressed'), 'false');
  await page.touchscreen.tap(cx, cy);
  await phase('nyaddon');
  await heading('Manage Package');
  assert.equal((await page.evaluate(() => window.__seenPhases)).includes('packs'), false, 'the old packs phase was entered');
  // A second tap at the same point must not open a difficulty screen:
  // on the old build the first Map row landed where ALL had been.
  await page.waitForTimeout(1300);
  await page.touchscreen.tap(cx, cy);
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => document.body.dataset.phase), 'nyaddon', 'retap left the manager');
  await page.keyboard.press('Escape');
  await phase('songs');
  const autoBox = await page.locator('#picker-auto').boundingBox();
  await page.touchscreen.tap(autoBox.x + autoBox.width / 2, autoBox.y + autoBox.height / 2);
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => document.body.dataset.phase), 'songs');
  assert.equal(await page.locator('#picker-auto').getAttribute('aria-pressed'), 'true', 'AUTO no longer toggles');
  assert.deepEqual(errors, []);
});
