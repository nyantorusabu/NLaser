// Re:LASER reserves a four-second preparation before beat 0 when a chart
// starts (Scratch counted CHART.ms up from -4000). The port plays the
// recording normally from its own beginning and schedules it for
// max(200 ms, 4 s - chart offset), the same margin as the original game.
export const RELASER_PREROLL_SECONDS = 4;
const SCHEDULE_AHEAD_SECONDS = .2;

// Resume from pause counts in four beats at the paused position's BPM.
export const LEAD_IN_BEATS = 4;
// Safety bounds for extreme BPM values: 4 beats at 240 BPM is 1 s and at
// 30 BPM is 8 s, so BPM outside [30, 240] still gets a usable count-in
// instead of collapsing to instantaneous playback or stalling for 24 s.
export const MIN_LEAD_IN_MS = 1000;
export const MAX_LEAD_IN_MS = 8000;
export const FALLBACK_BPM = 120;

const finiteBpm = value => {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
};

function tempoEvents(tempo) {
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
  return events;
}

// Effective chart BPM at `beat` using the same marker semantics as the sorted
// WASM tempo markers: a marker at beat b applies from b onward, and the
// initial chart BPM applies before the first marker.
export function bpmAtBeat(bpm, tempo = [], beat = 0) {
  let value = finiteBpm(bpm) ?? FALLBACK_BPM;
  const at = Number.isFinite(Number(beat)) ? Number(beat) : 0;
  for (const [markerBeat, markerBpm] of tempoEvents(tempo)) {
    if (markerBeat <= at) value = markerBpm;
    else break;
  }
  return value;
}

// Duration of `beats` chart beats starting at `fromBeat`, integrating the
// authored tempo map (piecewise-constant BPM, the same clock as WASM).
export function tempoBeatSpanMs(bpm, tempo = [], fromBeat = 0, beats = LEAD_IN_BEATS) {
  const count = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  if (count === 0) return 0;
  const base = finiteBpm(bpm) ?? FALLBACK_BPM;
  const events = tempoEvents(tempo);
  const bpmAt = beat => {
    let value = base;
    for (const [markerBeat, markerBpm] of events) {
      if (markerBeat <= beat) value = markerBpm;
      else break;
    }
    return value;
  };
  const start = Number.isFinite(Number(fromBeat)) ? Number(fromBeat) : 0;
  const end = start + count;
  const points = [start];
  for (const [markerBeat] of events) if (markerBeat > start && markerBeat < end) points.push(markerBeat);
  points.push(end);
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += (points[i] - points[i - 1]) * 60000 / bpmAt(points[i - 1]);
  }
  return total;
}

// Duration of `beats` chart beats ending at beat 0 (kept for the tempo-clock
// agreement tests with WASM beat_time(0) - beat_time(-beats)).
export function tempoLeadInMs(bpm, tempo = [], beats = LEAD_IN_BEATS) {
  const count = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  return tempoBeatSpanMs(bpm, tempo, -count, count);
}

// Four-beat resume count-in at `beat`, bounded to a usable preparation time.
export function resumeLeadInMs(bpm, tempo = [], beat = 0, beats = LEAD_IN_BEATS, { min = MIN_LEAD_IN_MS, max = MAX_LEAD_IN_MS } = {}) {
  const raw = tempoBeatSpanMs(bpm, tempo, beat, beats);
  if (!Number.isFinite(raw)) {
    const fallback = beats * 60000 / FALLBACK_BPM;
    return Math.min(max, Math.max(min, fallback));
  }
  return Math.min(max, Math.max(min, raw));
}

// Four-beat count-in from beat 0 (bounded). Kept as a convenient alias of the
// same bounded beat-span used when resuming from pause.
export function leadInMs(bpm, tempo = [], beats = LEAD_IN_BEATS, options = {}) {
  return resumeLeadInMs(bpm, tempo, 0, beats, options);
}

// Scratch's CHART.ms counted up from -4000; its music starts when CHART.ms
// reaches -CHART.offset. WASM note times are relative to audio zero and
// already include the authored offset. Both need the same audio origin.
export function musicStartTime(contextTime, chartOffsetMs, imported) {
  if (!imported) return contextTime + SCHEDULE_AHEAD_SECONDS;
  const offset = Number.isFinite(Number(chartOffsetMs)) ? Number(chartOffsetMs) : 0;
  return contextTime + Math.max(SCHEDULE_AHEAD_SECONDS, RELASER_PREROLL_SECONDS - offset / 1000);
}

// SKIP INTRO: Re:LASER's Scratch build fast-forwards through the intro by
// raising the pitch and then slowing down to align. This port never
// fast-forwards: the recording starts directly at the audio position that
// still leaves the original four-second preparation before the skip point
// (`skipMs` chart milliseconds after beat 0), with the same 200 ms
// schedule-ahead minimum as a normal start. `audioOrigin` is the context time
// of audio zero, so playbackTimeMs() and SFX cues use one coherent epoch:
// at `contextTime + 4 s` the chart time equals `skipMs`, and during the
// preparation the chart clock runs from `skipMs - 4000`. A skip target past
// the recording (or on the practice meter / non-imported chart) falls back to
// the normal start clock.
export function skipIntroStart(contextTime, chartOffsetMs, skipMs, imported = true, audioDurationMs = Infinity) {
  const offset = Number.isFinite(Number(chartOffsetMs)) ? Number(chartOffsetMs) : 0;
  const requested = Number.isFinite(Number(skipMs)) ? Math.max(0, Number(skipMs)) : 0;
  const duration = Number.isFinite(Number(audioDurationMs)) && audioDurationMs > 0 ? Number(audioDurationMs) : Infinity;
  if (!imported || requested <= 0 || offset + requested > duration) {
    const musicStart = musicStartTime(contextTime, offset, imported);
    return { startAt: musicStart, audioStartMs: 0, audioOrigin: musicStart, skipMs: 0 };
  }
  const targetAudioMs = offset + requested;
  const startAt = contextTime + Math.max(SCHEDULE_AHEAD_SECONDS, RELASER_PREROLL_SECONDS - targetAudioMs / 1000);
  const audioStartMs = Math.max(0, targetAudioMs - (RELASER_PREROLL_SECONDS - SCHEDULE_AHEAD_SECONDS) * 1000);
  const audioOrigin = startAt - audioStartMs / 1000;
  return { startAt, audioStartMs, audioOrigin, skipMs: requested };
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
