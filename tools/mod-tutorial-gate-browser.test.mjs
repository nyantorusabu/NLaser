import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

// Browser frame-equality gate: the tutorial's first/middle/end frames,
// rendered in Chromium with the real glyph atlas and the real allow-listed
// costumes, checked structurally from canvas pixels. The Node gate
// (tools/mod-tutorial-gate.test.mjs) pins the rows and lens exactly; this
// gate pins that the rows actually paint: 013chan present in frame ranges,
// the arrow rotated to point down, text pixels where the rows say, nothing
// painted when no range is active, and the lens shifting the projection.
const deps = process.env.RELASER_BROWSER_DEPS;
const W = 960, H = 720;

test('Chromium: tutorial frames paint real glyphs, costumes and lens', {skip: !deps, timeout: 150_000}, async t => {
  const {default: packed} = await import('../dist/server/index.js');
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const response = await packed.fetch(new Request(url));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const {chromium} = await import(pathToFileURL(join(deps, 'playwright-core/index.mjs')));
  const {default: chrome} = await import(pathToFileURL(join(deps, '@sparticuz/chromium/build/index.js')));
  const browser = await chromium.launch({executablePath: await chrome.executablePath(), args: chrome.args});
  t.after(() => browser.close());
  const address = 'http://127.0.0.1:' + server.address().port;
  const page = await browser.newPage({viewport: {width: W, height: H}});
  await page.route('**/*', route => (route.request().url().startsWith(address + '/') ? route.continue() : route.abort()));
  await page.goto(address, {waitUntil: 'commit'});
  const gate = await page.evaluate(async () => {
    const {createTutorialModSession} = await import('/mod-play.mjs');
    const {loadGlyphAssets} = await import('/glyph-stage.mjs');
    const {loadOriginalArt} = await import('/original-art.mjs');
    const {cameraProjection} = await import('/playfield.mjs');
    const glyphsLoaded = await loadGlyphAssets();
    const artLoaded = await loadOriginalArt();
    const session = await createTutorialModSession({chart: {modReferences: ['how2play']},
      wasm: {chart_beat: ms => ms / 100, camera_event_axis: i => [0, 250, 80, 0, -90, 0][i]},
      keyCodes: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], enabled: true});
    if (!session) throw new Error('no session');
    session.start();
    const canvas = document.createElement('canvas');
    canvas.width = 960; canvas.height = 720;
    const ctx = canvas.getContext('2d');
    const px = (sx, sy) => [480 + sx * 2, 360 - sy * 2];
    const count = (box, test) => {
      const [x0, y0, x1, y1] = box.map((v, i) => Math.max(0, Math.min(i % 2 ? 720 : 960, Math.round(v))));
      if (x1 <= x0 || y1 <= y0) return 0;
      const data = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (test(data[i], data[i + 1], data[i + 2], data[i + 3])) n++;
      return n;
    };
    const painted = (r, g, b, a) => a > 10;
    const frames = {};
    // Tick 0 is the wait iteration; each later tick draws at its haku.
    session.tick({chartMs: 0});
    for (const haku of [30, 50, 183.09, 400]) {
      const result = session.tick({chartMs: haku * 100});
      ctx.clearRect(0, 0, 960, 720);
      session.draw(ctx, 960, 720);
      const rows = result.drawRows;
      const frame = {rows: rows.length, total: count([0, 0, 960, 720], painted), lens: session.lens.slice()};
      const chan = rows.find(c => c.type === 3 && c.name === '013chan');
      if (chan) {
        // Rotated -90: the 952x490 costume at size 80 draws 392 wide, 761 tall.
        const [cx, cy] = px(chan.x, chan.y);
        frame.chan = count([cx - 196, cy - 380, cx + 196, cy + 380], painted);
      }
      const arrow = rows.find(c => c.type === 3 && c.name === 'arrow');
      if (arrow) {
        // Bitmap points up (apex top, shaft below); dir 180 must point it
        // down. Area above/below is near-equal (the head is only 6 of 16
        // rows), so compare widths: the shaft is 6px wide, the head 12px.
        // Pointing down, the band just below the shaft/head boundary is
        // wide and the band high in the shaft is narrow; pointing up, the
        // two bands swap. Tint #eeaa00, ghost 50.
        const [cx, cy] = px(arrow.x, arrow.y);
        const orange = (r, g, b, a) => a > 100 && r > 100 && g > 60 && b < 80;
        frame.arrowShaft = count([cx - 28, cy - 34, cx + 28, cy - 26], orange);
        frame.arrowHead = count([cx - 28, cy + 8, cx + 28, cy + 16], orange);
      }
      const texts = rows.filter(c => c.type === 2);
      if (texts.length) {
        let n = 0;
        for (const cmd of texts) {
          const [x, y] = px(cmd.x, cmd.y);
          const wide = Math.max(1, cmd.text.length) * cmd.dx * 2 + 4;
          n += count([x - 4, y - cmd.size * 2, x + wide, y + cmd.size * 2], painted);
        }
        frame.text = n;
      }
      frames[haku] = frame;
    }
    // Lens: with a zero camera the projection is exact. A point on the
    // z-axis projects to the centre; the lens shifts it by its offsets and
    // scales its factor by its zoom.
    const plain = cameraProjection([0, 0, 0, 0, 0, 0], 960, 720);
    const lensed = cameraProjection([0, 0, 0, 0, 0, 0], 960, 720, frames[50].lens);
    const p = plain.point([0, 0, 100]);
    const q = lensed.point([0, 0, 100]);
    return {glyphsLoaded, artLoaded, frames,
      lens: {plain: p, lensed: q, ratio: q[2] / p[2], expected: frames[50].lens}};
  });
  assert.equal(gate.glyphsLoaded, true, 'glyph atlas loads');
  assert.equal(gate.artLoaded, true, 'original art loads');
  const f30 = gate.frames[30], f50 = gate.frames[50], f183 = gate.frames[183.09], f400 = gate.frames[400];
  assert.equal(f30.rows, 8);
  assert.ok(f30.total > 2000, `haku 30 paints the frame, got ${f30.total} px`);
  assert.ok(f30.chan > 5000, `013chan present at haku 30, got ${f30.chan} px`);
  assert.ok(f30.arrowHead > f30.arrowShaft * 1.3,
    `arrow points down: head ${f30.arrowHead} vs shaft ${f30.arrowShaft}`);
  assert.equal(f50.rows, 9);
  assert.ok(f50.total > 2000, `haku 50 paints the frame, got ${f50.total} px`);
  assert.ok(f50.chan > 5000, `013chan present at haku 50, got ${f50.chan} px`);
  assert.ok(f50.text > 200, `text paints at haku 50, got ${f50.text} px`);
  assert.equal(f183.rows, 7);
  assert.ok(f183.total > 2000, `haku 183.09 paints the frame, got ${f183.total} px`);
  assert.ok(f183.chan > 5000, `013chan present at haku 183.09, got ${f183.chan} px`);
  assert.equal(f400.rows, 0);
  assert.equal(f400.total, 0, 'no range active paints nothing');
  const [ox, oy, zoom] = gate.lens.expected;
  assert.deepEqual(gate.lens.plain, [480, 360, 8]);
  assert.ok(Math.abs(gate.lens.lensed[0] - (480 + ox * 2)) < 1, `lens shifts x by ${ox * 2}`);
  assert.ok(Math.abs(gate.lens.lensed[1] - (360 - oy * 2)) < 1, `lens shifts y by ${-oy * 2}`);
  assert.ok(Math.abs(gate.lens.ratio - zoom) < 0.001, `lens scales by ${zoom}`);
});
