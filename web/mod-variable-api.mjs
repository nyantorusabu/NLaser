// Variable API (decided B5): the only state a Mod may exchange with the
// host. Names are pinned to the original project 388537072 (SHA
// 7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68);
// a name not listed here is not fed, and a Mod reading a name the host
// never pushes fails explicitly in the sandbox (`未定義の変数です`), never
// silently with a zero. Score is never a general host binding: the loader
// feeds no score channel at all, and a Mod that reads one fails the same way.
//
// Channels the tutorial loader feeds, every tick:
//   CHART.haku (variable) — the chart beat from Rust chart_beat. Host to Mod,
//     read-only: the Mod never writes it.
//   3D.camera (list, 9 items) — host owns items 1-6 (sampled camera axes);
//     the Mod writes items 7-9 (screen X offset, screen Y offset, zoom),
//     the bounded visual-only lens. The loader merges the host axes over the
//     Mod-written lens each tick; it never overwrites the lens with the
//     neutral [0,0,1].
//   PLAYER.keys.config (list, 4 items) — the configured lane keys as Scratch
//     key names. Host to Mod, read-only.
//   easyRenderer (list) — Mod output only, never a host input.
//
// HOW2 additionally reads CHART.hakuΔ, PLAYER.color.* and PLAYER.score.*,
// PLAYER.keys.before/now and notes.ID; STG reads a wider set including
// PLAYER.option.*, TIME.delta* and PLAYER.score.*. None of those are fed by
// the tutorial loader; they stay known-but-disabled until their own step
// wires them through this same API, one channel at a time.
export const MOD_VARIABLE_CHANNELS = Object.freeze({
  beat: Object.freeze({name: 'CHART.haku', kind: 'variable', direction: 'host-to-mod'}),
  camera: Object.freeze({name: '3D.camera', kind: 'list', direction: 'shared',
    hostItems: Object.freeze([0, 1, 2, 3, 4, 5]), modItems: Object.freeze([6, 7, 8])}),
  keysConfig: Object.freeze({name: 'PLAYER.keys.config', kind: 'list', direction: 'host-to-mod'}),
});

// Names the original's later Mods read that the tutorial loader does not
// feed. Listed so a missing channel is a deliberate gap, not an oversight.
export const MOD_KNOWN_DISABLED_CHANNELS = Object.freeze({
  how2: Object.freeze(['CHART.hakuΔ', 'PLAYER.color.backGround', 'PLAYER.color.lane',
    'PLAYER.color.lanePressed', 'PLAYER.color.notes', 'PLAYER.score', 'PLAYER.score.chartCombo',
    'PLAYER.score.combo', 'PLAYER.score.far', 'PLAYER.score.just', 'PLAYER.score.miss',
    'PLAYER.keys.before', 'PLAYER.keys.now', 'notes.ID']),
  stg: Object.freeze(['PLAYER.score.chartCombo', 'PLAYER.score.combo', 'PLAYER.score.just',
    'PLAYER.score.miss', 'PLAYER.option.autoPlay', 'PLAYER.option.offset', 'PLAYER.option.speed',
    'PLAYER.fixedSfxOffset', 'PLAYER.skipMs', 'TIME.delta', 'TIME.deltaMs', 'CHART.ms',
    'CHART.hakuΔ', 'CHART.Z', '%3D.bigger', '%3D.screenDist', 'PLAYER.color.lane',
    'PLAYER.color.lanePressed', 'PLAYER.color.notes', 'PLAYER.log.notesHit']),
});

// Monitor layout (HOW2) pinned to the original project's top-level
// `monitors` array: name -> {mode, x, y} in stage coordinates, origin at
// the stage's top-left corner. The sandbox reports which monitors the Mod
// showed and their live values; the loader draws them at these positions.
// Only the names HOW2 shows are listed; a monitor with no entry here is
// not drawn. The original's grey widget background is not reproduced:
// monitors draw as text only, at the original position with the live value.
export const MOD_MONITOR_LAYOUT = Object.freeze({
  'CHART.haku': Object.freeze({mode: 'default', x: 258, y: 180}),
  'CHART.hakuΔ': Object.freeze({mode: 'default', x: 258, y: 250}),
  'PLAYER.color.backGround': Object.freeze({mode: 'default', x: 38, y: 254}),
  'PLAYER.color.lane': Object.freeze({mode: 'default', x: 38, y: 276}),
  'PLAYER.color.lanePressed': Object.freeze({mode: 'default', x: 38, y: 298}),
  'PLAYER.color.notes': Object.freeze({mode: 'default', x: 38, y: 320}),
  'PLAYER.score': Object.freeze({mode: 'default', x: 233, y: 337}),
  'PLAYER.score.chartCombo': Object.freeze({mode: 'default', x: 234, y: 205}),
  'PLAYER.score.combo': Object.freeze({mode: 'default', x: 233, y: 237}),
  'PLAYER.score.far': Object.freeze({mode: 'default', x: 234, y: 291}),
  'PLAYER.score.just': Object.freeze({mode: 'default', x: 234, y: 268}),
  'PLAYER.score.miss': Object.freeze({mode: 'default', x: 233, y: 314}),
  'PLAYER.keys.config': Object.freeze({mode: 'list', x: 377, y: 63}),
  'PLAYER.keys.before': Object.freeze({mode: 'list', x: 365, y: 47}),
  'PLAYER.keys.now': Object.freeze({mode: 'list', x: 354, y: 32}),
});

// The lens (3D.camera items 7-9) is visual-only: it shifts and zooms the
// projected notes and lanes, and never touches the camera axes, the chart
// clock or the score. Bounds are one full stage (480x360) of offset and a
// 0.25-4x zoom; anything outside is clamped, never rejected, so a wild Mod
// cannot break the playfield.
export const MOD_LENS_BOUNDS = Object.freeze({offsetX: 480, offsetY: 360, minZoom: 0.25, maxZoom: 4});
// The Mod writes list items as Scratch values, so lens items arrive as
// strings ("-50", "0.7917"); coerce before clamping, falling back to the
// neutral value when the text is not a finite number.
const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return Math.max(min, Math.min(max, Number.isFinite(n) ? n : fallback));
};

/** Clamp a raw [offsetX, offsetY, zoom] lens to the visual-only bounds. */
export function boundLens(lens) {
  const [x = 0, y = 0, zoom = 1] = Array.isArray(lens) ? lens : [];
  return [clamp(x, -MOD_LENS_BOUNDS.offsetX, MOD_LENS_BOUNDS.offsetX, 0),
    clamp(y, -MOD_LENS_BOUNDS.offsetY, MOD_LENS_BOUNDS.offsetY, 0),
    clamp(zoom, MOD_LENS_BOUNDS.minZoom, MOD_LENS_BOUNDS.maxZoom, 1)];
}

/**
 * Merge a fresh host camera (items 1-6) over the Mod-written lens (items
 * 7-9) into one 9-item 3D.camera list. The lens argument is the Mod's
 * current lens, already bounded; the host axes are never taken from the Mod.
 */
export function mergeCameraLens(hostCamera, modLens) {
  if (!Array.isArray(hostCamera) || hostCamera.length < 6) throw new RangeError('Invalid host camera axes.');
  return [...hostCamera.slice(0, 6), ...boundLens(modLens)];
}
