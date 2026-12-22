// Play loader for the one Mod: MOD-playtutorial on the `start!` chart.
//
// The session owns one Scratch sandbox (permissions ['draw'] only) and the
// per-frame host feed. It never touches score, the chart clock, or the
// camera axes: the host pushes CHART.haku / 3D.camera items 1-6 /
// PLAYER.keys.config every tick (variable API, web/mod-variable-api.mjs),
// the Mod writes only 3D.camera items 7-9 (the bounded visual-only lens),
// and the loader merges the host axes over the Mod-written lens each tick
// so the lens survives the push.
//
// Lifecycle, mirroring the original: start() runs the green flag, then
// broadcasts 'MOD' (the forever loop) and 'how2play' (STAT setup). Each
// animation frame the loader clears the easyRenderer rows once, then
// sub-ticks until the Mod's forever loop completes one frame; the drawn
// rows and the lens from that frame are what draw() paints and what the
// playfield projects with. stop() broadcasts 'stopPlayer' and stops.
//
// The session never throws out of tick/draw/stop and never freezes the
// page: a sandbox error, or a frame that never completes within the
// sub-tick cap, disables the Mod for the rest of the chart and leaves
// normal play untouched. Enablement stays off until the tutorial gate
// passes; createTutorialModSession returns null unless enabled.
import {createModSandbox} from './mod-runtime.mjs';
import {captureHow2PlayState, scratchKeyName, HOW2PLAY_HOST} from './mod-host-state.mjs';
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

export async function createTutorialModSession({chart, wasm, keyCodes, enabled = false} = {}) {
  if (!enabled) return null;
  if (!chart || !Array.isArray(chart.modReferences) || !chart.modReferences.includes(TUTORIAL_MOD_SIGNAL)) return null;
  if (!wasm || typeof wasm.chart_beat !== 'function' || typeof wasm.camera_event_axis !== 'function') return null;
  const {MOD_PLAYTUTORIAL_TARGET} = await import('./mod-tutorial-target.mjs');
  const sandbox = createModSandbox('sprite3', {target: MOD_PLAYTUTORIAL_TARGET},
    {permissions: [...TUTORIAL_MOD_PERMISSIONS]});
  return new TutorialModSession({sandbox, wasm, keyCodes});
}

class TutorialModSession {
  constructor({sandbox, wasm, keyCodes}) {
    this.sandbox = sandbox;
    this.wasm = wasm;
    this.keyCodes = keyCodes;
    this.disabled = false;
    this.started = false;
    this.error = null;
    this.drawRows = [];
    this.lens = [0, 0, 1];
    this.monitors = Object.freeze({variables: Object.freeze([]), lists: Object.freeze([])});
  }

  start() {
    if (this.disabled || this.started) return false;
    try {
      this.sandbox.start();
      this.sandbox.broadcast('MOD');
      this.sandbox.broadcast('how2play');
      this.started = true;
      return true;
    } catch (error) { this.disable(error); return false; }
  }

  // One animation frame. frame: {chartMs, heldLanes, mouseX, mouseY, mouseDown}.
  // heldLanes are lane indexes (0-3); they are fed as Scratch key names.
  // Returns the tick result, or null when the session is disabled.
  tick(frame = {}) {
    if (this.disabled || !this.started) return null;
    try {
      const host = captureHow2PlayState(this.wasm, {chartMs: frame.chartMs ?? 0, keyCodes: this.keyCodes});
      const current = this.sandbox.snapshot().lists[MOD_VARIABLE_CHANNELS.camera.name];
      const lens = boundLens(Array.isArray(current) ? current.slice(6, 9) : [0, 0, 1]);
      const camera = mergeCameraLens(host[MOD_VARIABLE_CHANNELS.camera.name], lens);
      const keys = Array.isArray(frame.heldLanes)
        ? frame.heldLanes.filter(lane => Number.isInteger(lane) && lane >= 0 && lane < this.keyCodes.length)
          .map(lane => scratchKeyName(this.keyCodes[lane])) : [];
      const hostState = {
        variables: {[MOD_VARIABLE_CHANNELS.beat.name]: host[MOD_VARIABLE_CHANNELS.beat.name]},
        lists: {
          [MOD_VARIABLE_CHANNELS.camera.name]: camera,
          [MOD_VARIABLE_CHANNELS.keysConfig.name]: host[MOD_VARIABLE_CHANNELS.keysConfig.name],
        },
      };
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
