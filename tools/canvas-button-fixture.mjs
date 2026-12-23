// Click helpers for the Canvas-drawn play/result buttons. The old HTML
// #stop / #result-back locators are gone; positions come from the same
// layout functions the app uses, imported in the page from the served dist,
// so the helper cannot drift from the drawn buttons. Safe-area insets are
// zero in the headless fixture (no notch); the app reads the same zero there.
export async function canvasButtonPoint(page, kind, actionId = null, actions = ['history', 'replay', 'download']) {
  return page.evaluate(async ({kind, actionId, actions}) => {
    const c = document.querySelector('#canvas'), r = c.getBoundingClientRect(), ratio = c.width / r.width;
    const mode = document.body.dataset.screenMode;
    const coarse = matchMedia('(pointer:coarse)').matches;
    if (kind === 'back') {
      const {backButtonLayout} = await import('/pause-stage.mjs');
      const L = backButtonLayout(c.width, c.height, mode, {pixelRatio: ratio});
      return {x: r.left + L.cx / ratio, y: r.top + L.cy / ratio};
    }
    if (kind === 'result-back') {
      const {resultBackLayout} = await import('/result-stage.mjs');
      const L = resultBackLayout(c.width, c.height, mode, {pixelRatio: ratio, coarse});
      return {x: r.left + L.cx / ratio, y: r.top + L.cy / ratio};
    }
    if (kind === 'result-action') {
      const {resultActionLayout} = await import('/result-stage.mjs');
      const L = resultActionLayout(c.width, c.height, mode, actions.map(id => ({id})), {pixelRatio: ratio, coarse}).find(l => l.id === actionId);
      if (!L) throw new Error('no result action ' + actionId);
      return {x: r.left + L.cx / ratio, y: r.top + L.cy / ratio};
    }
    throw new Error('unknown canvas button ' + kind);
  }, {kind, actionId, actions});
}
export async function clickCanvasBack(page) {
  const p = await canvasButtonPoint(page, 'back');
  await page.mouse.click(p.x, p.y);
}
export async function tapCanvasBack(page) {
  const p = await canvasButtonPoint(page, 'back');
  await page.touchscreen.tap(p.x, p.y);
}
export async function clickCanvasResultBack(page) {
  const p = await canvasButtonPoint(page, 'result-back');
  await page.mouse.click(p.x, p.y);
}
export async function tapCanvasResultBack(page) {
  const p = await canvasButtonPoint(page, 'result-back');
  await page.touchscreen.tap(p.x, p.y);
}
export async function clickCanvasResultAction(page, id, actions) {
  const p = await canvasButtonPoint(page, 'result-action', id, actions);
  await page.mouse.click(p.x, p.y);
}
// The picker info panel is Canvas-drawn (2026-12-23 voice item 6): its
// footer/close hit rects are exposed on the layer as data-action-* in
// stage coordinates, so the click point comes from the same layout the
// app draws, mapped through the live stage viewport.
export async function pickerInfoActionPoint(page, actionId) {
  return page.evaluate(async (actionId) => {
    const layer = document.querySelector('#picker-info-layer');
    const rect = layer?.dataset['action' + actionId[0].toUpperCase() + actionId.slice(1)];
    if (!rect) throw new Error('no picker info action ' + actionId);
    const [x, y, w, h] = rect.split(',').map(Number);
    const c = document.querySelector('#picker-canvas'), r = c.getBoundingClientRect();
    const {uiStageViewport} = await import('/picker-stage.mjs');
    const stage = uiStageViewport(r.width, r.height, document.body.dataset.screenMode || 'native');
    return {x: r.left + stage.px + (x + w / 2) * stage.sx, y: r.top + stage.py + (y + h / 2) * stage.sy};
  }, actionId);
}
export async function clickPickerInfoAction(page, actionId) {
  const p = await pickerInfoActionPoint(page, actionId);
  await page.mouse.click(p.x, p.y);
}
export async function tapPickerInfoAction(page, actionId) {
  const p = await pickerInfoActionPoint(page, actionId);
  await page.touchscreen.tap(p.x, p.y);
}

export async function resultActionLayoutInPage(page, actions = ['history', 'replay', 'download']) {
  return page.evaluate(async (actions) => {
    const c = document.querySelector('#canvas'), r = c.getBoundingClientRect(), ratio = c.width / r.width;
    const {resultActionLayout} = await import('/result-stage.mjs');
    return resultActionLayout(c.width, c.height, document.body.dataset.screenMode, actions.map(id => ({id})), {pixelRatio: ratio, coarse: matchMedia('(pointer:coarse)').matches});
  }, actions);
}
// The play back button's layout in CSS pixels (geometry assertions replacing
// the old #stop boundingBox checks).
export async function canvasBackLayoutInPage(page) {
  return page.evaluate(async () => {
    const c = document.querySelector('#canvas'), r = c.getBoundingClientRect(), ratio = c.width / r.width;
    const {backButtonLayout} = await import('/pause-stage.mjs');
    const L = backButtonLayout(c.width, c.height, document.body.dataset.screenMode, {pixelRatio: ratio});
    return {cx: r.left + L.cx / ratio, cy: r.top + L.cy / ratio, halfX: L.halfX / ratio, halfY: L.halfY / ratio};
  });
}
