// Re:LASER OPTION.skipMs / PRACTICE (`- → FC → AJ → -`), ported without the
// Scratch pitch fast-forward. The skip target is chart milliseconds after
// beat 0 (the same axis as note_time - chart.offset); the start clock in
// playback-clock.mjs keeps the original four-second preparation before it.
export const SKIP_INTRO_STORAGE_KEY = 'rustlaser-skip-intro-ms';
export const PRACTICE_MODE_STORAGE_KEY = 'rustlaser-practice-mode';
export const SKIP_INTRO_MAX_SECONDS = 9999;

export const PRACTICE_MODES = Object.freeze(['off', 'fc', 'aj']);
export const PRACTICE_LABELS = Object.freeze({ off: '-', fc: 'FC', aj: 'AJ' });
// Re:LASER TY→TZ→T#: fade advances by frame delta / 500; the white veil maps
// 0..0.75 to alpha 0..1 and the restart begins once the fade exceeds 1.
export const PRACTICE_FADE_MS = 500;
// Rewind target on failure: max(progress - 1500, 0).
export const PRACTICE_REWIND_MS = 1500;

// Original OPTION.skipMs stores milliseconds after Scratch-rounding whole
// seconds and clamps seconds to 0..9999.
export function normalizeSkipIntroSeconds(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(SKIP_INTRO_MAX_SECONDS, Math.max(0, Math.round(numeric)));
}

export function normalizeSkipIntroMs(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return normalizeSkipIntroSeconds(numeric / 1000) * 1000;
}

export function skipIntroSeconds(ms) {
  return normalizeSkipIntroMs(ms) / 1000;
}

export function readSkipIntroMs(storage = globalThis.localStorage) {
  try { return normalizeSkipIntroMs(storage?.getItem(SKIP_INTRO_STORAGE_KEY)); }
  catch { return 0; }
}

export function writeSkipIntroMs(storage, ms) {
  try { storage?.setItem(SKIP_INTRO_STORAGE_KEY, String(normalizeSkipIntroMs(ms))); }
  catch {}
}

export function normalizePracticeMode(value) {
  return PRACTICE_MODES.includes(value) ? value : 'off';
}

export function cyclePracticeMode(mode) {
  const current = normalizePracticeMode(mode);
  return PRACTICE_MODES[(PRACTICE_MODES.indexOf(current) + 1) % PRACTICE_MODES.length];
}

export function readPracticeMode(storage = globalThis.localStorage) {
  try { return normalizePracticeMode(storage?.getItem(PRACTICE_MODE_STORAGE_KEY)); }
  catch { return 'off'; }
}

export function writePracticeMode(storage, mode) {
  try { storage?.setItem(PRACTICE_MODE_STORAGE_KEY, normalizePracticeMode(mode)); }
  catch {}
}

// Re:LASER accepts a non-JUST judgement for AJ and a MISS for FC. A judgement
// is {kind, chartMs}: kind 1=JUST, 2=EARLY, 3=LATE, 4=MISS; chartMs is the
// judged note's position after beat 0. Returns the first failing judgement or
// null. Empty presses produce no judgement and never fail.
export function practiceFailure(mode, judgments) {
  const active = normalizePracticeMode(mode);
  if (active === 'off' || !Array.isArray(judgments)) return null;
  for (const judgment of judgments) {
    if (!judgment || !Number.isFinite(judgment.kind)) continue;
    const fails = active === 'fc' ? judgment.kind === 4 : judgment.kind !== 1;
    if (fails) return judgment;
  }
  return null;
}

export function practiceRestartTargetMs(chartMs, rewindMs = PRACTICE_REWIND_MS) {
  const numeric = Number(chartMs);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, numeric - rewindMs);
}

// White veil alpha for a fade in progress (0..1); unchanged after 0.75.
export function practiceFadeAlpha(fade) {
  const numeric = Number(fade);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return Math.min(1, Math.max(0, numeric / 0.75));
}
