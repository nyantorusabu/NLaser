// In-play / result judgement display modes and colours (local settings).
//
// Base mode:
//   just   — original Just / Early / Late / Miss feedback (default)
//   eljust — split the Just window (±66 ms, src/lib.rs JUST) into thirds:
//            the middle third (|error| <= 22 ms) stays "Just";
//            the outer two thirds show EJust (early) / LJust (late) and
//            count as NJUST on the result screen (JUST becomes pure Just).
//   ms     — signed millisecond error, e.g. -12ms / +8ms
//   per    — running Just% value
// Colour:
//   false  — original HUD colour (default)
//   true   — NJUST purple, Just green, Far yellow, Miss red
import {formatJustPercent} from './just-percent.mjs';

export const JUDGE_WINDOW_MS = 66; // src/lib.rs JUST
export const NJUST_LIMIT_MS = JUDGE_WINDOW_MS / 3; // 22 ms: centre 1/3 is pure Just
export const JUDGE_DISPLAY_MODES = Object.freeze(['just', 'eljust', 'ms', 'per']);
export const JUDGE_DISPLAY_LABELS = Object.freeze({just: 'Just', eljust: 'E/LJust', ms: 'Ms', per: 'Per'});
export const JUDGE_DISPLAY_MODE_KEY = 'rustlaser-judge-display-mode-v1';
export const JUDGE_DISPLAY_COLOR_KEY = 'rustlaser-judge-display-color-v1';
// Independent NJust toggle: when enabled, the centre third of the Just window
// (|error| <= 22 ms) is NJust (purple); the outer thirds in E/LJust mode stay
// EJust/LJust (green). Off: everything inside the Just window is plain Just.
export const JUDGE_NJUST_KEY = 'rustlaser-judge-njust-display-v1';
// Same family as the timing bar's Just/Far/Miss colours, plus purple for NJust.
export const JUDGE_COLORS = Object.freeze({
  njust: '#c084fc',
  just: '#4ade80',
  far: '#facc15',
  miss: '#ff5566',
});

export function normalizeJudgeDisplayMode(mode) {
  return JUDGE_DISPLAY_MODES.includes(mode) ? mode : 'just';
}
export function nextJudgeDisplayMode(mode) {
  const index = JUDGE_DISPLAY_MODES.indexOf(normalizeJudgeDisplayMode(mode));
  return JUDGE_DISPLAY_MODES[(index + 1) % JUDGE_DISPLAY_MODES.length];
}
export function readJudgeDisplayPrefs(storage) {
  let mode = 'just', color = false, njust = false;
  try { mode = normalizeJudgeDisplayMode(storage?.getItem(JUDGE_DISPLAY_MODE_KEY)); } catch {}
  try { color = storage?.getItem(JUDGE_DISPLAY_COLOR_KEY) === '1'; } catch {}
  try { njust = storage?.getItem(JUDGE_NJUST_KEY) === '1'; } catch {}
  return {mode, color, njust};
}
export function writeJudgeDisplayPrefs(storage, prefs) {
  const mode = normalizeJudgeDisplayMode(prefs?.mode), color = Boolean(prefs?.color), njust = Boolean(prefs?.njust);
  try {
    storage?.setItem(JUDGE_DISPLAY_MODE_KEY, mode);
    storage?.setItem(JUDGE_DISPLAY_COLOR_KEY, color ? '1' : '0');
    storage?.setItem(JUDGE_NJUST_KEY, njust ? '1' : '0');
  } catch {}
  return {mode, color, njust};
}
// NJust is the more accurate Just: inside the centre third of the Just window
// (|error| <= 22 ms). EJust / LJust are the rest of the Just window.
export function isNJust(kind, errorMs) {
  return kind === 1 && Number.isFinite(errorMs) && Math.abs(errorMs) <= NJUST_LIMIT_MS;
}
// Colour/display group of a judgement: njust | just | far | miss.
export function judgeGroup(kind, errorMs, mode = 'just', njust = false) {
  if (kind === 4) return 'miss';
  if (kind !== 1 && kind !== 2 && kind !== 3) return null;
  if (kind === 1) return normalizeJudgeDisplayMode(mode) === 'eljust' && njust && isNJust(kind, errorMs) ? 'njust' : 'just';
  return 'far';
}
export function formatJudgeErrorMs(errorMs) {
  const rounded = Math.round(errorMs);
  const value = Object.is(rounded, -0) ? 0 : rounded;
  return (value > 0 ? '+' : '') + value + 'ms';
}
// Returns {label, group, color} for one popup. label null for Miss keeps the
// original miss costume; color falls back to baseColor when colour is off.
export function judgmentFeedback(kind, errorMs, {mode = 'just', color = false, njust = false, percent = null, baseColor = '#000000'} = {}) {
  const normalized = normalizeJudgeDisplayMode(mode);
  const group = judgeGroup(kind, errorMs, normalized, njust);
  if (!group) return null;
  let label = null;
  if (kind === 4) label = null;
  else if (normalized === 'per') label = 'Just% ' + formatJustPercent(percent);
  else if (normalized === 'ms') label = Number.isFinite(errorMs) ? formatJudgeErrorMs(errorMs) : null;
  else if (kind === 1) {
    if (normalized === 'eljust' && !isNJust(kind, errorMs)) label = errorMs < 0 ? 'EJust' : 'LJust';
    else label = 'Just';
  } else label = kind === 2 ? 'Early' : 'Late';
  return {label, group, color: color ? (JUDGE_COLORS[group] ?? baseColor) : baseColor};
}
export function judgementTimingText(lastTimingError, {mode = 'just', percent = null} = {}) {
  if (!lastTimingError) return '';
  const {kind, ms} = lastTimingError;
  const normalized = normalizeJudgeDisplayMode(mode);
  const formatMs = errorMs => {
    const rounded = Math.round(errorMs);
    const value = Object.is(rounded, -0) ? 0 : rounded;
    return (value > 0 ? '+' : '') + value + 'ms';
  };
  if (normalized === 'ms') return formatMs(ms);
  if (normalized === 'per') return 'Just% ' + formatJustPercent(percent);
  if (normalized === 'eljust' && kind === 1 && !isNJust(kind, ms)) return (ms < 0 ? 'EJUST ' : 'LJUST ') + formatMs(ms);
  return `${kind === 1 ? 'JUST' : kind === 2 ? 'EARLY' : 'LATE'} ${formatMs(ms)}`;
}
