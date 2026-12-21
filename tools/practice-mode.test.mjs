import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  SKIP_INTRO_STORAGE_KEY, PRACTICE_MODE_STORAGE_KEY, SKIP_INTRO_MAX_SECONDS,
  PRACTICE_MODES, PRACTICE_LABELS, PRACTICE_FADE_MS, PRACTICE_REWIND_MS,
  normalizeSkipIntroSeconds, normalizeSkipIntroMs, skipIntroSeconds,
  readSkipIntroMs, writeSkipIntroMs, normalizePracticeMode, cyclePracticeMode,
  readPracticeMode, writePracticeMode, practiceFailure, practiceRestartTargetMs,
  practiceFadeAlpha,
} from '../web/practice-mode.mjs';

const store = () => {
  const items = new Map();
  return {getItem: k => items.get(k) ?? null, setItem: (k, v) => items.set(k, v), items};
};

test('OPTION.skipMs keeps whole seconds 0..9999 rounded to milliseconds', () => {
  assert.equal(SKIP_INTRO_MAX_SECONDS, 9999);
  assert.equal(SKIP_INTRO_STORAGE_KEY, 'rustlaser-skip-intro-ms');
  assert.equal(normalizeSkipIntroSeconds(5), 5);
  assert.equal(normalizeSkipIntroSeconds('5'), 5);
  assert.equal(normalizeSkipIntroSeconds(5.5), 6); // Scratch round (Math.round)
  assert.equal(normalizeSkipIntroSeconds('5.4'), 5);
  assert.equal(normalizeSkipIntroSeconds(-3), 0);
  assert.equal(normalizeSkipIntroSeconds(99999), 9999);
  assert.equal(normalizeSkipIntroSeconds('bad'), 0);
  assert.equal(normalizeSkipIntroSeconds(''), 0);
  assert.equal(normalizeSkipIntroSeconds(NaN), 0);
  assert.equal(normalizeSkipIntroMs(5000), 5000);
  assert.equal(normalizeSkipIntroMs(5400), 5000);
  assert.equal(normalizeSkipIntroMs(5600), 6000);
  assert.equal(normalizeSkipIntroMs(99999999), 9999000);
  assert.equal(normalizeSkipIntroMs(-1), 0);
  assert.equal(skipIntroSeconds(30000), 30);
  const storage = store();
  assert.equal(readSkipIntroMs(storage), 0);
  writeSkipIntroMs(storage, 12500);
  assert.equal(storage.items.get(SKIP_INTRO_STORAGE_KEY), '13000');
  assert.equal(readSkipIntroMs(storage), 13000);
  storage.setItem(SKIP_INTRO_STORAGE_KEY, 'garbage');
  assert.equal(readSkipIntroMs(storage), 0);
  storage.setItem(SKIP_INTRO_STORAGE_KEY, '-100');
  assert.equal(readSkipIntroMs(storage), 0);
  assert.equal(readSkipIntroMs({getItem() { throw Error('disabled'); }}), 0);
});

test('PRACTICE cycles - → FC → AJ → - and persists only valid modes', () => {
  assert.deepEqual(PRACTICE_MODES, ['off', 'fc', 'aj']);
  assert.deepEqual({...PRACTICE_LABELS}, {off: '-', fc: 'FC', aj: 'AJ'});
  assert.equal(cyclePracticeMode('off'), 'fc');
  assert.equal(cyclePracticeMode('fc'), 'aj');
  assert.equal(cyclePracticeMode('aj'), 'off');
  assert.equal(cyclePracticeMode('unknown'), 'fc');
  assert.equal(normalizePracticeMode(undefined), 'off');
  assert.equal(normalizePracticeMode('FC'), 'off');
  const storage = store();
  assert.equal(readPracticeMode(storage), 'off');
  writePracticeMode(storage, 'fc');
  assert.equal(storage.items.get(PRACTICE_MODE_STORAGE_KEY), 'fc');
  assert.equal(readPracticeMode(storage), 'fc');
  writePracticeMode(storage, 'aj');
  assert.equal(readPracticeMode(storage), 'aj');
  writePracticeMode(storage, 'broken');
  assert.equal(readPracticeMode(storage), 'off');
  assert.equal(readPracticeMode({getItem() { throw Error('disabled'); }}), 'off');
});

test('PRACTICE failure rules: FC restarts on MISS, AJ on any non-JUST judgement', () => {
  const kinds = (...values) => values.map((kind, i) => ({kind, chartMs: 1000 + i * 500}));
  assert.equal(practiceFailure('off', kinds(4, 2, 3)), null);
  assert.equal(practiceFailure('fc', kinds(1, 2, 3)), null);
  assert.deepEqual(practiceFailure('fc', kinds(1, 2, 4, 2)), {kind: 4, chartMs: 2000});
  assert.equal(practiceFailure('aj', kinds(1, 1, 1)), null);
  assert.deepEqual(practiceFailure('aj', kinds(1, 2, 4)), {kind: 2, chartMs: 1500});
  assert.deepEqual(practiceFailure('aj', kinds(1, 3)), {kind: 3, chartMs: 1500});
  assert.deepEqual(practiceFailure('aj', kinds(4)), {kind: 4, chartMs: 1000});
  assert.equal(practiceFailure('fc', []), null);
  assert.equal(practiceFailure('fc', null), null);
  assert.equal(practiceFailure('fc', [{}, null, {kind: NaN, chartMs: 1}]), null);
});

test('PRACTICE rewind goes 1500 ms before the failing position, never below zero', () => {
  assert.equal(PRACTICE_REWIND_MS, 1500);
  assert.equal(practiceRestartTargetMs(5294.117647), 3794.117647);
  assert.equal(practiceRestartTargetMs(1500), 0);
  assert.equal(practiceRestartTargetMs(800), 0);
  assert.equal(practiceRestartTargetMs(12000), 10500);
  assert.equal(practiceRestartTargetMs(NaN), 0);
  assert.equal(practiceRestartTargetMs(-500), 0);
});

test('PRACTICE fade lasts 500 ms and maps 0..0.75 to the white veil', () => {
  assert.equal(PRACTICE_FADE_MS, 500);
  assert.equal(practiceFadeAlpha(0), 0);
  assert.equal(practiceFadeAlpha(-1), 0);
  assert.equal(practiceFadeAlpha(0.375), 0.5);
  assert.equal(practiceFadeAlpha(0.75), 1);
  assert.equal(practiceFadeAlpha(0.9), 1);
  assert.equal(practiceFadeAlpha(1), 1);
  assert.equal(practiceFadeAlpha(NaN), 0);
});
