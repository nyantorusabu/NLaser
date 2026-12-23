import {drawOptionButton} from './settings-stage.mjs';
import {drawStageText, setStageTextMode} from './glyph-stage.mjs';
import {stageViewport} from './picker-stage.mjs';
import {NODE_CHROME,nodeText,drawNodeWindowFrame} from './nodenote-style.mjs';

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

// Canvas-space layout of the top-left back button (#stop): the same 40-unit
// hit box (44 CSS px on coarse pointers) at the CSS position — 4:3 centres
// it at (50%-210u, 50%-150u), Full anchors it 30 units from the safe-area
// left/top edges (web/style.css). The Pause button hangs below it with a
// 6-unit gap.
export function backButtonLayout(w, h, mode = 'native', {pixelRatio = 1, safe = {}} = {}) {
  const ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  const scale = Math.min(w / 480, h / 360);
  const half = Math.max(20 * scale, 22 * ratio);
  let cx, cy;
  if (mode === 'native') {
    const sx = Number.isFinite(safe.left) ? safe.left : 0;
    const sy = Number.isFinite(safe.top) ? safe.top : 0;
    cx = Math.max(sx + half, sx + 30 * scale);
    cy = Math.max(sy + half, sy + 30 * scale);
  } else {
    cx = Math.max(half, w / 2 - 210 * scale);
    cy = Math.max(half, h / 2 - 150 * scale);
  }
  return {cx, cy, halfX: half, halfY: half, unitX: scale, unitY: scale};
}

export function hitBackButton(x, y, layout) {
  return Math.abs(x - layout.cx) <= layout.halfX && Math.abs(y - layout.cy) <= layout.halfY;
}

// The back arrow is the #stop SVG path (M1 13 14 1v8h17v22H6v-8h7v5h4v-8h5v-3h-8v8z),
// as plain Canvas path commands so the Node tests can run it with a stub
// context. 32 units in the 40-unit hit box; colour from the caller
// (stage-ink while loading, the playfield colour while playing). Hover is
// the CSS :hover opacity (.5); the CSS :active/:hover scale (.9) is not
// drawn, matching the Pause button's hover-only feedback.
const BACK_ARROW = [[1, 13], [14, 1], [14, 9], [31, 9], [31, 31], [6, 31], [6, 23], [13, 23], [13, 28], [17, 28], [17, 20], [22, 20], [22, 17], [14, 17], [14, 25]];
export function drawBackButton(ctx, w, h, {mode = 'native', color = '#ffffff', hovered = false, focused = false, pixelRatio = 1, safe = {}} = {}) {
  const L = backButtonLayout(w, h, mode, {pixelRatio, safe});
  if (!(L.unitX > 0) || !(L.unitY > 0)) return;
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = hovered ? .5 : .3;
  ctx.beginPath();
  BACK_ARROW.forEach(([x, y], i) => {
    const px = L.cx + (x - 16) * L.unitX, py = L.cy + (y - 16) * L.unitY;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath(); ctx.fill();
  ctx.restore();
  if (focused) drawHudFocusRing(ctx, L);
}

// The NODENOTE play window's ↻ (web/style.css #play-window-reset): a 28-unit
// system glyph at 30% opacity (.5 on hover), one hit box right of the back
// button with the same 6-unit gap. NODENOTE only; the caller gates it.
export function resetButtonLayout(w, h, mode = 'native', opts = {}) {
  const back = backButtonLayout(w, h, mode, opts);
  return {cx: back.cx + 2 * back.halfX + 6 * back.unitX, cy: back.cy, halfX: back.halfX, halfY: back.halfY, unitX: back.unitX, unitY: back.unitY};
}

export function hitResetButton(x, y, layout) {
  return Math.abs(x - layout.cx) <= layout.halfX && Math.abs(y - layout.cy) <= layout.halfY;
}

export function drawResetButton(ctx, w, h, {mode = 'native', hovered = false, focused = false, pixelRatio = 1, safe = {}} = {}) {
  const L = resetButtonLayout(w, h, mode, {pixelRatio, safe});
  if (!(L.unitX > 0) || !(L.unitY > 0)) return;
  ctx.save();
  ctx.globalAlpha = hovered ? .5 : .3;
  nodeText(ctx, '↻', L.cx, L.cy, 28 * L.unitX, 2 * L.halfX, 'center', '#ffffff');
  ctx.restore();
  if (focused) drawHudFocusRing(ctx, L);
}

// Keyboard focus ring for the play HUD buttons: the global
// button:focus-visible outline (2px var(--accent), offset 3px).
function drawHudFocusRing(ctx, L) {
  ctx.save();
  ctx.strokeStyle = '#a8c9fa'; ctx.lineWidth = 2;
  ctx.strokeRect(L.cx - L.halfX - 3, L.cy - L.halfY - 3, 2 * L.halfX + 6, 2 * L.halfY + 6);
  ctx.restore();
}

// Canvas-space layout of the in-field Pause button, below the top-left back
// button. `pixelRatio` is backing pixels per CSS pixel so the touch
// target is at least 44 CSS px even on the small 480x360 canvas. Pause
// sits directly under the back button with the same 6-unit gap, so the two
// never overlap and the top-right corner is free for the title/difficulty/
// Just% column.
export function pauseButtonLayout(w, h, mode = 'native', opts = {}) {
  const back = backButtonLayout(w, h, mode, opts);
  const gap = 6 * back.unitX;
  return {cx: back.cx, cy: back.cy + back.halfY + gap + back.halfY, halfX: back.halfX, halfY: back.halfY, unitX: back.unitX, unitY: back.unitY};
}

export function hitPauseButton(x, y, layout) {
  return Math.abs(x - layout.cx) <= layout.halfX && Math.abs(y - layout.cy) <= layout.halfY;
}

export function drawPauseButton(ctx, w, h, {mode = 'native', color = '#ffffff', hovered = false, focused = false, pixelRatio = 1, safe = {}} = {}) {
  const L = pauseButtonLayout(w, h, mode, {pixelRatio, safe});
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
  if (focused) drawHudFocusRing(ctx, L);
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

export function drawPauseStage(ctx, w, h, {mode = 'scratch', chart = null, focus = 0, uiStyle = 'nelaser'} = {}) {
  const L = pauseStageLayout(w, h, mode);
  setStageTextMode(ctx, mode);
  const flat = uiStyle === 'nodenote';
  const text = flat ? nodeText : drawStageText;
  const {blue, light, white, gray, veil} = PAUSE_COLORS;
  ctx.save();
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, w, h);
  ctx.scale(L.sx, L.sy);
  ctx.translate(L.offsetX, L.offsetY);
  const {left, top, width, height} = L.panel;
  // Sharp white menu surface and solid blue header bar: the game's own menus.
  // WS4: the NODENOTE pause window is the same RESUME / RETRY / EXIT menu
  // (B4) in flat chrome: ink header band, ink window frame, square rows,
  // #88ddff active row, system font.
  ctx.fillStyle = flat ? NODE_CHROME.white : white;
  ctx.fillRect(left, top, width, height);
  ctx.fillStyle = flat ? NODE_CHROME.ink : blue;
  ctx.fillRect(left, top, width, L.headerHeight);
  if (flat) drawNodeWindowFrame(ctx, left, top, width, height);
  text(ctx, 'PAUSED', left + width / 2, top + L.headerHeight / 2 + 1, 24, 240, 'center', white);
  const title = chart?.title ?? '', difficulty = chart?.difficulty ?? '';
  if (title) text(ctx, title, left + width / 2, L.titleY, 10.5, 260, 'center', flat ? NODE_CHROME.ink : blue);
  if (difficulty) text(ctx, difficulty, left + width / 2, L.difficultyY, 8, 260, 'center', flat ? NODE_CHROME.subtle : gray);
  L.rows.forEach((row, index) => {
    const active = index === focus;
    const x=row.centerX-row.radius,width=row.right-x;
    if (flat) {
      ctx.fillStyle = active ? NODE_CHROME.active : NODE_CHROME.blue;
      ctx.fillRect(x, row.y - row.radius, width, row.radius * 2);
      text(ctx, row.label, x + width / 2, row.y, 15, width - 24, 'center', NODE_CHROME.ink);
    } else {
      drawOptionButton(ctx,x,row.y-row.radius,width,row.radius*2,active?blue:light);
      drawStageText(ctx,row.label,x+width/2,row.y,15,width-24,'center',white);
    }
    // The focused row is the keyboard target (ArrowUp/Down + Enter): the
    // active fill alone is not a focus indicator, so the same #a8c9fa ring
    // the HUD buttons use outlines it.
    if (active) drawHudFocusRing(ctx, {cx: x + width / 2, cy: row.y, halfX: width / 2, halfY: row.radius});
  });
  ctx.restore();
}

export function countInState(remainingMs, totalMs, beats = 4, cueMs) {
  const total = Number.isFinite(Number(totalMs)) && Number(totalMs) > 0 ? Number(totalMs) : 0;
  const count = Number.isFinite(Number(beats)) ? Math.max(0, Math.floor(Number(beats))) : 0;
  const raw = Number.isFinite(Number(remainingMs)) ? Number(remainingMs) : 0;
  const remaining = Math.max(0, Math.min(total, raw));
  const remainingBeats = total > 0 && count > 0 && remaining>0
    ? Array.isArray(cueMs)&&cueMs.length===count
      ? count-cueMs.slice(1).filter(at=>at<=total-remaining+1e-7).length
      : Math.max(0,Math.min(count,Math.ceil(remaining/total*count-1e-9)))
    : 0;
  return {totalMs: total, remainingMs: remaining, beats: count, remainingBeats,
    progress: total > 0 ? Math.max(0, Math.min(1, 1 - remaining / total)) : 1, ready: remaining <= 0};
}

// Four-beat resume count-in drawn on top of the frozen field: pixel READY,
// one pip per remaining beat and the remaining beat count.
export function drawResumeCountIn(ctx, w, h, {mode = 'scratch', remainingMs = 0, totalMs = 0, beats = 4,cueMs} = {}) {
  const {width, height, sx, sy} = stageViewport(w, h, mode);
  const state = countInState(remainingMs, totalMs, beats,cueMs);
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
