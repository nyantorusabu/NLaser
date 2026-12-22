// Variable API (decided B5): the only state a Mod may exchange with the
// host. Names are pinned to the original project 388537072 (SHA
// 7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68);
// a name not listed here is not fed, and a Mod reading a name the host
// never pushes fails explicitly in the sandbox (`未定義の変数です`), never
// silently with a zero. Score is never a general host binding for
// mutation: the loaders feed score read-only (see MOD_VARIABLE_CHANNELS),
// and a Mod that writes it only changes its own sandbox copy. A Mod that
// reads a score name no loader feeds fails the same way.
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
// HOW2 additionally reads the score, colour and key-state channels below,
// plus CHART.hakuΔ and notes.ID. All are fed read-only by the HOW2 loader
// (web/mod-host-state.mjs captureHow2State): a Mod that writes one only
// changes its own sandbox copy — the host score lives in WASM, the host
// palette in the colour sampler, and the host key state in the input masks,
// none of which the variable API ever writes back to. That is the B5 rule:
// score is never exposed through a general host binding for mutation; the
// variable API feeds it read-only, and only read-only.
//
// STG reads a wider set including PLAYER.option.*, TIME.delta* and
// PLAYER.score.*. The read-only part it can use is listed in
// MOD_STG_COMPATIBILITY.feedable and fed by captureStgReadState; what it
// still cannot do, and why, is in MOD_STG_COMPATIBILITY.blocked. STG does
// not run: it fails to compile on sensing_of (see docs/mod-runtime.md).
export const MOD_VARIABLE_CHANNELS = Object.freeze({
  beat: Object.freeze({name: 'CHART.haku', kind: 'variable', direction: 'host-to-mod'}),
  beatDelta: Object.freeze({name: 'CHART.hakuΔ', kind: 'variable', direction: 'host-to-mod'}),
  camera: Object.freeze({name: '3D.camera', kind: 'list', direction: 'shared',
    hostItems: Object.freeze([0, 1, 2, 3, 4, 5]), modItems: Object.freeze([6, 7, 8])}),
  keysConfig: Object.freeze({name: 'PLAYER.keys.config', kind: 'list', direction: 'host-to-mod'}),
  keysNow: Object.freeze({name: 'PLAYER.keys.now', kind: 'list', direction: 'host-to-mod'}),
  keysBefore: Object.freeze({name: 'PLAYER.keys.before', kind: 'list', direction: 'host-to-mod'}),
  score: Object.freeze({name: 'PLAYER.score', kind: 'variable', direction: 'host-to-mod'}),
  scoreChartCombo: Object.freeze({name: 'PLAYER.score.chartCombo', kind: 'variable', direction: 'host-to-mod'}),
  scoreCombo: Object.freeze({name: 'PLAYER.score.combo', kind: 'variable', direction: 'host-to-mod'}),
  scoreJust: Object.freeze({name: 'PLAYER.score.just', kind: 'variable', direction: 'host-to-mod'}),
  scoreFar: Object.freeze({name: 'PLAYER.score.far', kind: 'variable', direction: 'host-to-mod'}),
  scoreMiss: Object.freeze({name: 'PLAYER.score.miss', kind: 'variable', direction: 'host-to-mod'}),
  colorBackGround: Object.freeze({name: 'PLAYER.color.backGround', kind: 'variable', direction: 'host-to-mod'}),
  colorLane: Object.freeze({name: 'PLAYER.color.lane', kind: 'variable', direction: 'host-to-mod'}),
  colorLanePressed: Object.freeze({name: 'PLAYER.color.lanePressed', kind: 'variable', direction: 'host-to-mod'}),
  colorNotes: Object.freeze({name: 'PLAYER.color.notes', kind: 'variable', direction: 'host-to-mod'}),
  notesId: Object.freeze({name: 'notes.ID', kind: 'list', direction: 'host-to-mod'}),
});

// Names the original's later Mods read that the tutorial loader does not
// feed. Listed so a missing channel is a deliberate gap, not an oversight.
// HOW2's channels are all fed now (see MOD_VARIABLE_CHANNELS); nothing
// remains in its disabled list.
export const MOD_KNOWN_DISABLED_CHANNELS = Object.freeze({
  how2: Object.freeze([]),
  stg: Object.freeze(['PLAYER.score.chartCombo', 'PLAYER.score.combo', 'PLAYER.score.just',
    'PLAYER.score.miss', 'PLAYER.option.autoPlay', 'PLAYER.option.offset', 'PLAYER.option.speed',
    'PLAYER.fixedSfxOffset', 'PLAYER.skipMs', 'TIME.delta', 'TIME.deltaMs', 'CHART.ms',
    'CHART.hakuΔ', 'CHART.Z', '%3D.bigger', '%3D.screenDist', 'PLAYER.color.lane',
    'PLAYER.color.lanePressed', 'PLAYER.color.notes', 'PLAYER.log.notesHit']),
});

// STG compatibility, per Mod (decided B5: variable API only, never a general
// host binding for score mutation). `feedable` is what the variable API can
// supply read-only — implemented in captureStgReadState — and `blocked` is
// what STG still cannot do, with the reason. Nothing here is forced: STG
// does not compile (sensing_of) and has no loader session.
export const MOD_STG_COMPATIBILITY = Object.freeze({
  feedable: Object.freeze(['CHART.ms', 'CHART.haku', 'CHART.hakuΔ', 'TIME.delta',
    'TIME.deltaMs', 'PLAYER.option.autoPlay', 'PLAYER.option.offset', 'PLAYER.option.speed',
    'PLAYER.fixedSfxOffset', 'PLAYER.skipMs', 'PLAYER.color.lane', 'PLAYER.color.lanePressed',
    'PLAYER.color.notes', '%3D.bigger', '%3D.screenDist']),
  blocked: Object.freeze([
    Object.freeze({name: 'sensing_of', reason: 'STG queries the volume with sensing_of; the sandbox rejects that block at compile time, so STG cannot compile at all, and the variable API has no equivalent for the volume query.'}),
    Object.freeze({name: 'PLAYER.score.chartCombo', reason: 'STG writes this count as its damage/heal mechanic (change by 1, 2, 86); score mutation through any host binding is forbidden by B5, and the variable API feeds score read-only — a Mod write would land only in its sandbox copy and never reach the host score.'}),
    Object.freeze({name: 'PLAYER.score.combo', reason: 'STG resets and increments the combo itself; same B5 reason as chartCombo.'}),
    Object.freeze({name: 'PLAYER.score.just', reason: 'STG increments just by 1, 20, 25 and 41 on its own hits; same B5 reason as chartCombo.'}),
    Object.freeze({name: 'PLAYER.score.miss', reason: 'STG increments miss by 1 and 2 on its own misses; same B5 reason as chartCombo.'}),
    Object.freeze({name: 'PLAYER.log.notesHit', reason: 'STG appends damage/slash/miss entries to the hit log; the host log is append-only from the judge, and a Mod append through the variable API cannot reach it.'}),
    Object.freeze({name: 'stack', reason: 'STG pushes and pops the shared stack, which main also writes; a Mod write stays sandbox-local and is invisible to the host.'}),
    Object.freeze({name: '_console', reason: 'STG inserts into the shared console list; same sandbox-local reason as stack.'}),
    Object.freeze({name: '3D.camMatrix', reason: 'STG reads items of the host camera matrix; the matrix is not exposed through the variable API and no channel is defined for it.'}),
    Object.freeze({name: 'CHART.Z', reason: 'STG reads the chart Z position; no verified host equivalent is wired.'}),
    Object.freeze({name: 'PLAYER.event.BPM', reason: 'STG reads the BPM event tables (ms/haku/value); the tempo tables are not fed through the variable API.'}),
    Object.freeze({name: 'PLAYER.event.speed', reason: 'STG reads the speed event tables (ms/haku/value); same reason as the BPM tables.'}),
    Object.freeze({name: '013chan-damage2 / slash', reason: 'STG plays these two sounds; the loader grants draw only and passes no allowed-sounds list, so the sandbox would reject the play call even if STG compiled.'}),
    Object.freeze({name: 'notes.ID items', reason: 'STG reads items of notes.ID, not only its length; feeding the remaining-note ids is possible in principle, but moot until sensing_of is resolved.'}),
  ]),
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
