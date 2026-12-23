import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pickerLayout, pickerEntrance} from '../web/picker-stage.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = name => readFileSync(join(root, name), 'utf8');
const app = read('web/app.mjs');
const stage = read('web/picker-stage.mjs');
const html = read('web/index.html');
const css = read('web/style.css');

// The old Pack list screen (phase 'packs', showPacks) is removed
// (2026-12-23, quality wave items 4+5): the handover memo said the
// floating PACKS button and the old Pack list route go, and the Pack rail
// chip opens the Pack manager directly instead. This test guards the
// removal at the source level so the screen cannot come back through a
// careless rebase; the browser test proves the same thing at runtime.
test('old Pack list screen is gone from the app source', () => {
  for (const [name, src] of [['app.mjs', app], ['picker-stage.mjs', stage], ['index.html', html], ['style.css', css]]) {
    assert.equal(src.includes('showPacks'), false, `${name} still references showPacks`);
    assert.equal(src.includes('choosePack'), false, `${name} still references choosePack`);
    assert.equal(src.includes('Package一覧'), false, `${name} still names the Package list`);
    assert.equal(src.includes('Pack一覧を開く'), false, `${name} still labels a Pack-list opener`);
  }
  // No phase literal 'packs' anywhere in the picker code: the phase is
  // unreachable, not just unlinked. (The IndexedDB store named 'packs'
  // in pack-library.mjs is data storage, not a screen, and is untouched.)
  assert.equal(/phase\s*===\s*'packs'/.test(app), false, 'app.mjs still has a packs phase check');
  assert.equal(/phase\s*===\s*'packs'/.test(stage), false, 'picker-stage.mjs still has a packs phase check');
  assert.equal(app.includes("'packs'"), false, 'app.mjs still mentions the packs phase');
  assert.equal(stage.includes("'packs'"), false, 'picker-stage.mjs still mentions the packs phase');
  assert.equal(app.includes("between?.('packs'"), false, 'app.mjs still transitions to packs');
  assert.equal(css.includes('data-phase=packs'), false, 'style.css still styles a packs phase');
});

// The Pack rail chip stays: it is the manager entry the user asked for
// (2026-12-23 15:11 JST, Pack icon next to history opens the Pack
// manager). It must open the manager directly, not a list screen.
test('Pack rail chip stays and opens the manager directly', () => {
  assert.ok(html.includes('id="picker-packs"'), 'picker-packs button is gone from index.html');
  assert.ok(html.includes('aria-label="Manage Packageを開く"'), 'chip must name the manager it opens');
  assert.match(html, /id="picker-packs"[^>]*>PACK</, 'chip keeps its PACK label');
  const handler = app.slice(app.indexOf("pickerPacks?.addEventListener('click'"));
  assert.ok(handler.includes('beatmapImport?.open()'), 'chip handler must open the manager directly');
  assert.equal(handler.includes('showPacks'), false, 'chip handler must not open the old list');
  // The chip is laid out on the songs and difficulty screens only.
  const songs = pickerLayout(480, 360, 'scratch', 'songs', false, 'scratch');
  const difficulty = pickerLayout(480, 360, 'scratch', 'difficulty', false, 'scratch');
  assert.ok(Object.hasOwn(songs.controls, 'picker-packs'), 'no Pack chip on the songs screen');
  assert.ok(Object.hasOwn(difficulty.controls, 'picker-packs'), 'no Pack chip on the difficulty screen');
  // No entrance special-case for a removed phase.
  assert.equal(pickerEntrance('songs', 'difficulty', 1) === null, false, 'songs entrance lost');
});

// Gemini real-device playtest, 2026-12-23 19:34 JST (short rail layout):
// the PACK chip's rect overlaps AUTO's expanded 44px hit target, and
// #picker-auto comes later in the DOM, so taps on the PACK chip's centre
// toggled AUTO instead of opening anything. The chip is painted after
// AUTO, so it is visually on top there — the hit order must match the
// paint order, as #picker-settings already does.
test('Pack chip wins its overlap with AUTO (short layout)', () => {
  assert.ok(css.includes('.song-picker #picker-packs{z-index:2}'), 'picker-packs needs z-index above picker-auto');
});

// Same playtest: the sort-type chip read "Pack" right next to the PACK
// chip, so the name appeared twice. The sort criterion is now labelled
// "Pack順", matching its aria-label ("並び順の基準: Pack順").
test('sort criterion is labelled Pack順, not Pack', () => {
  assert.ok(app.includes("sort.type==='pack'?'Pack順'"), 'sort label is still Pack');
  assert.equal(app.includes("sort.type==='pack'?'Pack'"), false, 'bare Pack sort label remains in app.mjs');
  assert.ok(stage.includes("'Pack順'"), 'picker-stage does not paint the Pack順 label small');
});
