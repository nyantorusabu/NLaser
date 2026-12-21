import {drawStageText, setStageTextMode} from './glyph-stage.mjs';
import {stageViewport} from './picker-stage.mjs';

// Re:LASER's own menu palette (MENU.draw / result): vivid blue active rows,
// light blue idle rows, white panel and pixel glyph lettering.
export const PAUSE_COLORS = {
  blue: '#6666ff',
  light: '#aaccff',
  white: '#ffffff',
  gray: '#aaaaaa',
  passed: '#4d4d70',
  veil: '#000000b8',
};
export const PAUSE_OPTIONS = [
  {id: 'resume', label: 'RESUME', aria: '再開'},
  {id: 'retry', label: 'RETRY', aria: 'リトライ'},
  {id: 'exit', label: 'EXIT', aria: '終了'},
];

// Sharp 480x360 stage composition centred in the playfield (same composition
// as the result stage). Only original flat shapes, pixel glyphs and capsules.
const STAGE = {
  panel: {left: 90, top: 62, width: 300, height: 234},
  headerHeight: 42,
  titleY: 116,
  difficultyY: 130,
  rowLeft: 110,
  rowRight: 370,
  rowRadius: 22,
  rows: [
    {id: 'resume', label: 'RESUME', aria: '再開', y: 164},
    {id: 'retry', label: 'RETRY', aria: 'リトライ', y: 212},
    {id: 'exit', label: 'EXIT', aria: '終了', y: 260},
  ],
};

// Canvas-space layout of the in-field Pause button (top-right HUD gutter).
// `pixelRatio` is backing pixels per CSS pixel so the touch target is at
// least 44 CSS px even on the small 480x360 canvas.
export function pauseButtonLayout(w, h, mode = 'native', {pixelRatio = 1} = {}) {
  const ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  if (mode === 'full') {
    const vx = w / 480, vy = h / 360;
    const halfX = Math.max(20 * vx, 22 * ratio), halfY = Math.max(20 * vy, 22 * ratio);
    return {cx: w - 30 * vx, cy: 30 * vy, halfX, halfY, unitX: vx, unitY: vy};
  }
  const scale = Math.min(w / 480, h / 360);
  const half = Math.max(20 * scale, 22 * ratio);
  return {cx: w - 30 * scale, cy: 30 * scale, halfX: half, halfY: half, unitX: scale, unitY: scale};
}

export function hitPauseButton(x, y, layout) {
  return Math.abs(x - layout.cx) <= layout.halfX && Math.abs(y - layout.cy) <= layout.halfY;
}

export function drawPauseButton(ctx, w, h, {mode = 'native', color = '#ffffff', hovered = false, pixelRatio = 1} = {}) {
  const L = pauseButtonLayout(w, h, mode, {pixelRatio});
  if (!(L.unitX > 0) || !(L.unitY > 0)) return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = hovered ? .55 : .3;
  // Same two-bar mark as the original pause path in a 32-unit box.
  for (const [x0, x1] of [[8, 14], [18, 24]]) {
    ctx.fillRect(L.cx + (x0 - 16) * L.unitX, L.cy + (4 - 16) * L.unitY,
      (x1 - x0) * L.unitX, 24 * L.unitY);
  }
  ctx.restore();
}

export function pauseStageLayout(w, h, mode = 'scratch') {
  const {width, height, sx, sy} = stageViewport(w, h, mode);
  const offsetX = (width - 480) / 2, offsetY = (height - 360) / 2;
  const rows = STAGE.rows.map(row => {
    const radius = STAGE.rowRadius;
    const centerX = STAGE.rowLeft + radius;
    return {...row, radius, centerX, right: STAGE.rowRight};
  });
  return {sx, sy, width, height, offsetX, offsetY, panel: STAGE.panel, headerHeight: STAGE.headerHeight,
    titleY: STAGE.titleY, difficultyY: STAGE.difficultyY, rows};
}

// `x`,`y` are canvas backing-store pixels. Returns an option id or null.
export function pauseOptionAt(layout, x, y) {
  const lx = x / layout.sx - layout.offsetX;
  const ly = y / layout.sy - layout.offsetY;
  if (lx < 96 || lx > 376) return null;
  for (const row of layout.rows) {
    if (ly >= row.y - row.radius - 2 && ly <= row.y + row.radius + 2) return row.id;
  }
  return null;
}

export function pauseOptionCenter(layout, id) {
  const row = layout.rows.find(entry => entry.id === id);
  if (!row) return null;
  return {x: (row.centerX - row.radius + row.right) / 2 * layout.sx + layout.offsetX * layout.sx,
    y: row.y * layout.sy + layout.offsetY * layout.sy};
}

export function drawPauseStage(ctx, w, h, {mode = 'scratch', chart = null, focus = 0} = {}) {
  const L = pauseStageLayout(w, h, mode);
  setStageTextMode(ctx, mode);
  const {blue, light, white, gray, veil} = PAUSE_COLORS;
  ctx.save();
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, w, h);
  ctx.scale(L.sx, L.sy);
  ctx.translate(L.offsetX, L.offsetY);
  const {left, top, width, height} = L.panel;
  // Sharp white menu surface and solid blue header bar: the game's own menus.
  ctx.fillStyle = white;
  ctx.fillRect(left, top, width, height);
  ctx.fillStyle = blue;
  ctx.fillRect(left, top, width, L.headerHeight);
  drawStageText(ctx, 'PAUSED', left + width / 2, top + L.headerHeight / 2 + 1, 24, 240, 'center', white);
  const title = chart?.title ?? '', difficulty = chart?.difficulty ?? '';
  if (title) drawStageText(ctx, title, left + width / 2, L.titleY, 10.5, 260, 'center', blue);
  if (difficulty) drawStageText(ctx, difficulty, left + width / 2, L.difficultyY, 8, 260, 'center', gray);
  L.rows.forEach((row, index) => {
    const active = index === focus;
    const shifted = row.centerX + (active ? -8 : 0);
    ctx.fillStyle = active ? blue : light;
    ctx.fillRect(shifted, row.y - row.radius, Math.max(0, row.right - shifted), row.radius * 2);
    ctx.beginPath();
    ctx.arc(shifted, row.y, row.radius, 0, Math.PI * 2);
    ctx.fill();
    // Focus/hover follows the picker's selected-row style: active blue fill
    // with a leftward shift, without an extra rectangular outline.
    drawStageText(ctx, row.label, (shifted - row.radius + row.right) / 2, row.y, 15, 220, 'center', white);
  });
  ctx.restore();
}

export function countInState(remainingMs, totalMs, beats = 4) {
  const total = Number.isFinite(Number(totalMs)) && Number(totalMs) > 0 ? Number(totalMs) : 0;
  const count = Number.isFinite(Number(beats)) ? Math.max(0, Math.floor(Number(beats))) : 0;
  const raw = Number.isFinite(Number(remainingMs)) ? Number(remainingMs) : 0;
  const remaining = Math.max(0, Math.min(total, raw));
  const remainingBeats = total > 0 && count > 0
    ? Math.max(0, Math.min(count, Math.ceil(remaining / total * count - 1e-9)))
    : 0;
  return {totalMs: total, remainingMs: remaining, beats: count, remainingBeats,
    progress: total > 0 ? Math.max(0, Math.min(1, 1 - remaining / total)) : 1, ready: remaining <= 0};
}

// Four-beat resume count-in drawn on top of the frozen field: pixel READY,
// one pip per remaining beat and the remaining beat count.
export function drawResumeCountIn(ctx, w, h, {mode = 'scratch', remainingMs = 0, totalMs = 0, beats = 4} = {}) {
  const {width, height, sx, sy} = stageViewport(w, h, mode);
  const state = countInState(remainingMs, totalMs, beats);
  setStageTextMode(ctx, mode);
  ctx.save();
  ctx.scale(sx, sy);
  ctx.translate((width - 480) / 2, (height - 360) / 2);
  const plate = {left: 120, top: 136, width: 240, height: 88, radius: 12};
  const radius = plate.radius;
  ctx.beginPath();
  ctx.moveTo(plate.left + radius, plate.top);
  ctx.arcTo(plate.left + plate.width, plate.top, plate.left + plate.width, plate.top + plate.height, radius);
  ctx.arcTo(plate.left + plate.width, plate.top + plate.height, plate.left, plate.top + plate.height, radius);
  ctx.arcTo(plate.left, plate.top + plate.height, plate.left, plate.top, radius);
  ctx.arcTo(plate.left, plate.top, plate.left + plate.width, plate.top, radius);
  ctx.closePath();
  ctx.fillStyle = '#000000c8';
  ctx.fill();
  ctx.strokeStyle = PAUSE_COLORS.blue;
  ctx.lineWidth = 2;
  ctx.stroke();
  drawStageText(ctx, 'READY', 240, 161, 24, 180, 'center', PAUSE_COLORS.white);
  const count = Math.max(0, state.beats), pipWidth = 30, pipHeight = 8, gap = 10;
  const span = count * pipWidth + Math.max(0, count - 1) * gap;
  const startX = 240 - span / 2;
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i < state.remainingBeats ? PAUSE_COLORS.light : PAUSE_COLORS.passed;
    ctx.fillRect(startX + i * (pipWidth + gap), 183, pipWidth, pipHeight);
  }
  drawStageText(ctx, `RESUME IN ${state.remainingBeats}`, 240, 205, 8.5, 180, 'center', PAUSE_COLORS.gray);
  ctx.restore();
}
