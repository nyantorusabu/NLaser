import {validCameraRow} from './charts.mjs';
// PORT: convert the raw camera rows already carried by parseRows. No visual state
// or animation clock lives here; the renderer consumes this from its chart clock.
const number = value => value === undefined || value === '' ? 0 : Number(value);

/** Load raw chart camera rows into the Rust/WASM player track. */
export function loadCameraEvents(wasm, rows, {mirror = false} = {}) {
  wasm.camera_events_clear();
  let accepted = 0;
  for (const row of rows) {
    if(!validCameraRow(row))continue;
    const [rawStart,rawDuration,typeOrX,...tail]=row;
    const type = typeof typeOrX === 'string' ? typeOrX.trim().toLowerCase() : '';
    const kind = type === 'abs' ? 1 : type === 'res' ? 2 : 0;
    const axes = kind ? tail : [typeOrX, ...tail];
    const values = Array.from({length: 6}, (_, i) => number(axes[i]));
    accepted += wasm.camera_event_add(number(rawStart), number(rawDuration), kind, ...values, Number(mirror));
  }
  return accepted;
}

/** Call with BPM-clock beats; scroll freezes and reversals are not camera clock events. */
export function stepCameraEvents(wasm, previousBeat, beat) {
  if (!wasm.camera_events_tick(previousBeat, beat)) throw RangeError('invalid camera frame');
  return Array.from({length: 6}, (_, i) => wasm.camera_event_axis(i));
}

/** Adapter between the retained chart events and a single playback clock. */
export function chartCamera(wasm, rows) {
  loadCameraEvents(wasm, rows);
  const home = Array.from({length:6}, (_, i) => wasm.camera_event_axis(i));
  let prior = -Infinity, pose = home;
  return {
    home,
    reset() {
      wasm.camera_events_reset();
      prior = -Infinity;
      pose = home;
    },
    sample(ms) {
      const beat = wasm.chart_beat(ms);
      // Output timestamp corrections may move backwards briefly. Advancing
      // history again would replay additive events; an actual restart resets.
      if (Number.isFinite(beat) && beat > prior) {
        pose = stepCameraEvents(wasm, prior, beat);
        prior = beat;
      }
      return pose;
    },
  };
}
