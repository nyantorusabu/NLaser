export const LEAD_IN_BEATS = 4;
// Safety bounds for extreme BPM values: 4 beats at 240 BPM is 1 s and at
// 30 BPM is 8 s, so BPM outside [30, 240] still gets a usable preparation
// time instead of collapsing to instantaneous playback or stalling for 24 s.
export const MIN_LEAD_IN_MS = 1000;
export const MAX_LEAD_IN_MS = 8000;
export const FALLBACK_BPM = 120;
const SCHEDULE_AHEAD_SECONDS = .2;
// Short silent re-entry when resuming from pause: the chart clock stays frozen
// at the paused position while the player gets ready for the audio to restart.
export const PAUSE_REENTRY_SECONDS = .75;

const finiteBpm = value => {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
};

// Duration of `beats` chart beats ending at beat 0 using the authored tempo
// map (same marker semantics as the sorted WASM tempo markers: a marker at
// beat b applies from b onward, and the initial chart BPM applies before the
// first marker). Tempo changes after beat 0 do not shorten the pre-roll.
export function tempoLeadInMs(bpm, tempo = [], beats = LEAD_IN_BEATS) {
  const count = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  if (count === 0) return 0;
  const base = finiteBpm(bpm) ?? FALLBACK_BPM;
  const events = [];
  if (Array.isArray(tempo)) {
    for (const row of tempo) {
      if (!Array.isArray(row) || row.length < 2) continue;
      const at = Number(row[0]);
      const value = finiteBpm(row[1]);
      if (Number.isFinite(at) && value !== null) events.push([at, value]);
    }
  }
  events.sort((a, b) => a[0] - b[0]);
  const bpmAt = beat => {
    let value = base;
    for (const [at, markerBpm] of events) {
      if (at <= beat) value = markerBpm;
      else break;
    }
    return value;
  };
  const start = -count;
  const points = [start];
  for (const [at] of events) if (at > start && at < 0) points.push(at);
  points.push(0);
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += (points[i] - points[i - 1]) * 60000 / bpmAt(points[i - 1]);
  }
  return total;
}

export function leadInMs(bpm, tempo = [], beats = LEAD_IN_BEATS, { min = MIN_LEAD_IN_MS, max = MAX_LEAD_IN_MS } = {}) {
  const raw = tempoLeadInMs(bpm, tempo, beats);
  if (!Number.isFinite(raw)) {
    const fallback = beats * 60000 / FALLBACK_BPM;
    return Math.min(max, Math.max(min, fallback));
  }
  return Math.min(max, Math.max(min, raw));
}

// Scratch's CHART.ms counted up from -4000 because of its processing budget.
// The current start plays the recording normally from its own beginning and
// only reserves a four-beat preparation time before beat 0. Notes, judgement
// offset, SFX cues and the AudioContext epoch all share `musicStart`.
export function musicStartTime(contextTime, chartOffsetMs, imported, { bpm, tempo } = {}) {
  if (!imported) return contextTime + SCHEDULE_AHEAD_SECONDS;
  const offset = Number.isFinite(Number(chartOffsetMs)) ? Number(chartOffsetMs) : 0;
  const lead = leadInMs(bpm, tempo);
  return contextTime + Math.max(SCHEDULE_AHEAD_SECONDS, lead / 1000 - offset / 1000);
}

export function playbackTimeMs(adjustedContextTime, musicStart, inputOffsetMs) {
  return (adjustedContextTime - musicStart) * 1000 - inputOffsetMs;
}

// Original Scratch %PLAYER.fadein.ms and PLAYER.drawUI() record a linear
// white-to-clear veil, independent of the song offset / input offset.
export function playEntryOpacity(elapsedSeconds) {
  const progress = Math.max(0, Math.min(1, elapsedSeconds / .375));
  return Math.floor(255 * (1 - progress)) / 255;
}
