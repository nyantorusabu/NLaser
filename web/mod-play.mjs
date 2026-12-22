// Play loader for the chart Mods: MOD-playtutorial on the `start!` chart and
// MOD-HOW2 on the `modをつくる` chart.
//
// A session owns one Scratch sandbox (permissions ['draw'] only) and the
// per-frame host feed. It never touches score, the chart clock, or the
// camera axes: the host pushes the variable-API channels every tick
// (web/mod-variable-api.mjs), the Mod writes only 3D.camera items 7-9 (the
// bounded visual-only lens, tutorial only — HOW2 never writes the lens),
// and the loader merges the host axes over the Mod-written lens each tick
// so the lens survives the push.
//
// Lifecycle, mirroring the original: start() runs the green flag, then
// broadcasts 'MOD' (the forever loop) and the Mod's setup broadcast
// ('how2play' / 'how2mod'). Each animation frame the loader clears the
// easyRenderer rows once, then sub-ticks until the Mod's forever loop
// completes one frame; the drawn rows and the lens from that frame are what
// draw() paints and what the playfield projects with. stop() broadcasts
// 'stopPlayer' and stops.
//
// The session never throws out of tick/draw/stop and never freezes the
// page: a sandbox error, or a frame that never completes within the
// sub-tick cap, disables the Mod for the rest of the chart and leaves
// normal play untouched. Enablement stays off until the tutorial gate
// passes; createTutorialModSession returns null unless enabled. HOW2 has
// its own flag (MOD_HOW2_ENABLED in app.mjs, off): its channels are wired
// and tested here, but it is not enabled in real play until its own gate
// passes.
import {createModSandbox} from './mod-runtime.mjs';
import {captureHow2PlayState, captureHow2State, scratchKeyName, HOW2PLAY_HOST, HOW2_HOST} from './mod-host-state.mjs';
import {boundLens, mergeCameraLens, MOD_VARIABLE_CHANNELS, MOD_MONITOR_LAYOUT} from './mod-variable-api.mjs';
import {drawModDrawCommands} from './mod-renderer.mjs';
import {drawStageText} from './glyph-stage.mjs';

// Monitor presentation: one line per visible monitor, at its original
// position, as text only (no widget background). Variable monitors show
// `name value`; list monitors show the name, then up to 8 items. Stage
// text size 12, line step 14 stage units. Names without a pinned layout
// entry are not drawn.
export function drawModMonitors(ctx, monitors, width, height) {
  if (!monitors || !(width > 0 && height > 0) || !Number.isFinite(width + height)) return;
  const scale = Math.min(width / 480, height / 360);
  const ox = (width - 480 * scale) / 2, oy = (height - 360 * scale) / 2;
  const line = (text, x, y) => drawStageText(ctx, text, ox + x * scale, oy + y * scale, 12 * scale, 480 * scale, 'left', '#ffffff');
  for (const {name, value} of monitors.variables ?? []) {
    const layout = MOD_MONITOR_LAYOUT[name];
    if (!layout || layout.mode !== 'default') continue;
    line(`${name} ${String(value ?? '')}`, layout.x, layout.y);
  }
  for (const {name, items} of monitors.lists ?? []) {
    const layout = MOD_MONITOR_LAYOUT[name];
    if (!layout || layout.mode !== 'list') continue;
    line(name, layout.x, layout.y);
    (items ?? []).slice(0, 8).forEach((item, i) => line(String(item ?? ''), layout.x, layout.y + (i + 1) * 14));
  }
}

export const TUTORIAL_MOD_SIGNAL = HOW2PLAY_HOST.signal;
export const TUTORIAL_MOD_PERMISSIONS = Object.freeze(['draw']);
export const TUTORIAL_MOD_MAX_SUBTICKS = 32;
export const HOW2_MOD_SIGNAL = HOW2_HOST.signal;
export const HOW2_MOD_PERMISSIONS = Object.freeze(['draw']);
export const HOW2_MOD_MAX_SUBTICKS = 32;

// The tutorial feed: beat, camera axes and lane-key config, as before.
function buildTutorialHostState(frame, session) {
  return captureHow2PlayState(session.wasm, {chartMs: frame.chartMs ?? 0, keyCodes: session.keyCodes});
}

// The HOW2 feed: everything the tutorial feeds, plus the score, colour and
// key-state channels, the beat delta and the remaining note ids. The frame
// carries the sampled palette and the remaining note ids from the host; the
// session carries the previous beat and held lanes across ticks, so the
// delta and the before-state are per-tick values, not recomputed guesses.
function buildHow2HostState(frame, session) {
  const state = captureHow2State(session.wasm, {chartMs: frame.chartMs ?? 0, keyCodes: session.keyCodes,
    palette: frame.palette ?? null, heldLanes: frame.heldLanes ?? [],
    prevHeldLanes: session.prevHeldLanes, prevBeat: session.prevBeat,
    remainingNoteIds: frame.remainingNoteIds ?? []});
  session.prevBeat = state[HOW2_HOST.beat];
  session.prevHeldLanes = [...(frame.heldLanes ?? [])];
  return state;
}

export async function createTutorialModSession({chart, wasm, keyCodes, enabled = false} = {}) {
  if (!enabled) return null;
  if (!chart || !Array.isArray(chart.modReferences) || !chart.modReferences.includes(TUTORIAL_MOD_SIGNAL)) return null;
  if (!wasm || typeof wasm.chart_beat !== 'function' || typeof wasm.camera_event_axis !== 'function') return null;
  const {MOD_PLAYTUTORIAL_TARGET} = await import('./mod-tutorial-target.mjs');
  const sandbox = createModSandbox('sprite3', {target: MOD_PLAYTUTORIAL_TARGET},
    {permissions: [...TUTORIAL_MOD_PERMISSIONS]});
  return new ChartModSession({sandbox, wasm, keyCodes,
    setupSignal: HOW2PLAY_HOST.signal, buildHostState: buildTutorialHostState});
}

export async function createHow2ModSession({chart, wasm, keyCodes, enabled = false} = {}) {
  if (!enabled) return null;
  if (!chart || !Array.isArray(chart.modReferences) || !chart.modReferences.includes(HOW2_MOD_SIGNAL)) return null;
  if (!wasm || typeof wasm.chart_beat !== 'function' || typeof wasm.camera_event_axis !== 'function'
    || typeof wasm.stat !== 'function' || typeof wasm.chart_combo !== 'function'
    || typeof wasm.score_points !== 'function') return null;
  const {MOD_HOW2_TARGET} = await import('./mod-how2-target.mjs');
  const sandbox = createModSandbox('sprite3', {target: MOD_HOW2_TARGET},
    {permissions: [...HOW2_MOD_PERMISSIONS]});
  return new ChartModSession({sandbox, wasm, keyCodes,
    setupSignal: HOW2_HOST.signal, buildHostState: buildHow2HostState});
}

class ChartModSession {
  constructor({sandbox, wasm, keyCodes, setupSignal, buildHostState}) {
    this.sandbox = sandbox;
    this.wasm = wasm;
    this.keyCodes = keyCodes;
    this.setupSignal = setupSignal;
    this.buildHostState = buildHostState;
    this.disabled = false;
    this.started = false;
    this.error = null;
    this.drawRows = [];
    this.lens = [0, 0, 1];
    this.prevBeat = undefined;
    this.prevHeldLanes = [];
    this.monitors = Object.freeze({variables: Object.freeze([]), lists: Object.freeze([])});
  }

  start() {
    if (this.disabled || this.started) return false;
    try {
      this.sandbox.start();
      this.sandbox.broadcast('MOD');
      this.sandbox.broadcast(this.setupSignal);
      this.started = true;
      return true;
    } catch (error) { this.disable(error); return false; }
  }

  // One animation frame. frame: {chartMs, heldLanes, mouseX, mouseY, mouseDown,
  // palette, remainingNoteIds}. heldLanes are lane indexes (0-3); they are
  // fed as Scratch key names. palette and remainingNoteIds are only read by
  // the HOW2 feed; the tutorial ignores them. Returns the tick result, or
  // null when the session is disabled.
  tick(frame = {}) {
    if (this.disabled || !this.started) return null;
    try {
      const flat = this.buildHostState(frame, this);
      const current = this.sandbox.snapshot().lists[MOD_VARIABLE_CHANNELS.camera.name];
      const lens = boundLens(Array.isArray(current) ? current.slice(6, 9) : [0, 0, 1]);
      const camera = mergeCameraLens(flat[MOD_VARIABLE_CHANNELS.camera.name], lens);
      const keys = Array.isArray(frame.heldLanes)
        ? frame.heldLanes.filter(lane => Number.isInteger(lane) && lane >= 0 && lane < this.keyCodes.length)
          .map(lane => scratchKeyName(this.keyCodes[lane])) : [];
      const hostState = {variables: {}, lists: {}};
      for (const channel of Object.values(MOD_VARIABLE_CHANNELS)) {
        if (!(channel.name in flat)) continue;
        if (channel.kind === 'variable') hostState.variables[channel.name] = flat[channel.name];
        else if (channel.kind === 'list' && channel.name !== MOD_VARIABLE_CHANNELS.camera.name) {
          hostState.lists[channel.name] = flat[channel.name];
        }
      }
      hostState.lists[MOD_VARIABLE_CHANNELS.camera.name] = camera;
      this.sandbox.resetDrawRows();
      const before = this.sandbox.state().framesCompleted;
      let result = null, subTicks = 0;
      do {
        result = this.sandbox.tick({hostState, timeMs: frame.chartMs ?? 0, keys,
          mouseX: frame.mouseX ?? 0, mouseY: frame.mouseY ?? 0, mouseDown: frame.mouseDown ?? false});
        subTicks++;
      } while (result.framesCompleted === before && subTicks < TUTORIAL_MOD_MAX_SUBTICKS);
      if (result.framesCompleted === before) {
        return this.disable(new Error('Modの1フレームが制限内に完了しませんでした。'));
      }
      this.drawRows = result.drawRows;
      this.monitors = result.monitors;
      const written = this.sandbox.snapshot().lists[MOD_VARIABLE_CHANNELS.camera.name];
      this.lens = boundLens(Array.isArray(written) ? written.slice(6, 9) : [0, 0, 1]);
      return result;
    } catch (error) { return this.disable(error); }
  }

  // Paint this frame's Mod rows, then its visible monitors. camera is the playfield's screenProjection.
  draw(ctx, width, height, camera) {
    if (this.disabled) return;
    try {
      if (this.drawRows.length) drawModDrawCommands(ctx, this.drawRows, width, height, camera);
      drawModMonitors(ctx, this.monitors, width, height);
    } catch (error) { this.disable(error); }
  }

  stop() {
    if (!this.started) return false;
    try { this.sandbox.broadcast('stopPlayer'); } catch { /* teardown: the session is going away */ }
    try { this.sandbox.stop(); } catch { /* teardown */ }
    this.started = false;
    this.drawRows = [];
    return true;
  }

  state() {
    return {disabled: this.disabled, started: this.started, error: this.error,
      framesCompleted: this.sandbox.state().framesCompleted, lens: this.lens.slice(),
      monitors: this.monitors, drawRows: this.drawRows.length};
  }

  disable(error) {
    this.disabled = true;
    this.started = false;
    this.drawRows = [];
    if (error) this.error = error;
    try { this.sandbox.stop(); } catch { /* already stopped */ }
    return null;
  }
}
