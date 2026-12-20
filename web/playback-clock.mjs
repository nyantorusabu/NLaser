export const RELASER_PREROLL_SECONDS = 4;
const SCHEDULE_AHEAD_SECONDS = .2;

// Scratch's CHART.ms counts up from -4000; its music starts when CHART.ms
// reaches -CHART.offset. WASM note times, instead, are relative to audio zero
// and already include the authored offset. Both need the same audio origin.
export function musicStartTime(contextTime, chartOffsetMs, imported) {
  if (!imported) return contextTime + SCHEDULE_AHEAD_SECONDS;
  return contextTime + Math.max(SCHEDULE_AHEAD_SECONDS, RELASER_PREROLL_SECONDS - chartOffsetMs / 1000);
}

export function playbackTimeMs(adjustedContextTime, musicStart, inputOffsetMs) {
  return (adjustedContextTime - musicStart) * 1000 - inputOffsetMs;
}

// Original Scratch %PLAYER.fadein.ms and PLAYER.drawUI() record a linear
// white-to-clear veil, independent of the song offset / input offset.
export function playEntryOpacity(elapsedSeconds) {
  const progress=Math.max(0,Math.min(1,elapsedSeconds/.375));
  return Math.floor(255*(1-progress))/255;
}
