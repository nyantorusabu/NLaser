# P1: SKIP INTRO, PRACTICE FC/AJ and play/audio/record regression

Source reference: `docs/original-practice.md` (Re:LASER Scratch project `main`
sprite trace). This document specifies the port, not the Scratch trace itself.

## 1. Port decision: direct play, no Scratch fast-forward

The Scratch build skips an intro by playing the music muted at raised pitch
(`+360`), then slowing (`-120`) until it aligns with the chart clock. That
pitch/fast-forward path exists because of Scratch's clock; the port does not
copy it. The user's latest timing rule stays in force everywhere:

- A normal song start uses a four-beat tempo-aware preparation (Scratch 2.17
  used four seconds, not the port behavior). The recording starts at sample zero.
- Resume from pause uses four tempo-aware beats and four hit sounds on the
  visible beat boundaries at the paused position.
- Pause UI is Canvas-only; the timing bar is off by default.
- SKIP INTRO and PRACTICE restart directly at a calculated recording position
  without pitch change or muted fast-forward. Four beats at the target tempo
  provide preparation. The audio epoch is preserved for cue and judgement sync.

`web/play-records.mjs` is intentionally untouched on this branch: the record
key format and optional 4th Just% element stay byte-compatible. (The Edit
branch's note-layout hash separation for edited charts is a separate change.)

## 2. Game menu options (picker left rail)

Original `MENU.draw.leftBar` places SKIP INTRO (50×15 field, center (30,209) in
480×360) and PRACTICE (75×15, center (42.5,254)) in the song/difficulty menu.
The port draws both in the picker's left rail with the same Canvas-first layer
used by the rest of the picker:

- `SKIP INTRO` box `[4,197,80,32]`: white field, ink label, seconds value and
  `s`. Native overlay `<input id="picker-skip-intro" type="number" min="0"
  max="9999" step="1" inputmode="numeric">` (transparent text; the Canvas draws
  the value live and a focus frame while focused).
- `PRACTICE` box `[4,233,80,34]`: white when off, active `#6666ff` with white
  value when FC/AJ. Native overlay `<button id="picker-practice" data-mode>`.
  Cycle matches the original: `- (off) → FC → AJ → -`.
- Both are visible on song/ALL and difficulty screens (hidden on Package list).
- Persistence (global options like Re:LASER OPTION):
  - `rustlaser-skip-intro-ms`: whole seconds clamped to 0..9999,
    Scratch-rounded (`Math.round`), stored in milliseconds. Invalid values → 0.
  - `rustlaser-practice-mode`: `'off' | 'fc' | 'aj'`, default `'off'`.
- Enter/Escape blur the number field; Escape in the field does not navigate
  back. Typed values are clamped on input and rewritten to the normalized
  whole seconds on change/blur.
- `web/practice-mode.mjs` owns these pure rules
  (`normalizeSkipIntroSeconds/Ms`, `read/writeSkipIntroMs`, `cyclePracticeMode`,
  `practiceFailure`, `practiceRestartTargetMs`, `practiceFadeAlpha`).

## 3. SKIP INTRO start clock

`skipIntroStart(contextTime, chartOffsetMs, skipMs, imported = true, audioDurationMs = Infinity)`
in `web/playback-clock.mjs`. `skipMs` is chart milliseconds after beat 0 (the
same axis as `note_time - chart.offset`); the target audio position is
`targetAudioMs = chart.offset + skipMs`.

```text
if !imported || skipMs <= 0 || targetAudioMs > audioDurationMs:
    normal start: startAt = contextTime + max(0.2, prepareMs/1000 - chart.offset/1000)
                  audioStartMs = 0, audioOrigin = startAt, skipMs = 0
else:
    startAt      = contextTime + max(0.2, (prepareMs - targetAudioMs)/1000)
    audioStartMs = max(0, targetAudioMs - (prepareMs - 200))
    audioOrigin  = startAt - audioStartMs/1000
```

- `audioOrigin` is the context time of audio zero. All judgement/display clocks
  and SFX cues use one epoch:
  `t = playbackTimeMs(c, audioOrigin, inputOffset)`.
  At `contextTime + prepareMs/1000`, `t = chart.offset + skipMs` and chart time is exactly
  `skipMs`; at `contextTime` it is `skipMs - prepareMs`. Preparation is never
  shorter than four seconds.
- If `targetAudioMs <= prepareMs - 200`, the recording cannot start before audio zero:
  `audioStartMs = 0` and the schedule time is delayed so the target still
  arrives at `contextTime + prepareMs/1000` (e.g. offset 0, skip 1000 ms → audio starts at
  `epoch + 3.0 s` and chart time at launch is −3000 ms).
- If `targetAudioMs > prepareMs - 200`, audio starts at `epoch + 0.2 s` directly from
  `audioStartMs = targetAudioMs - (prepareMs - 200)` (e.g. 120 BPM, offset 140, skip 5000 ms →
  `when = epoch + 0.2`, `offset = 3340 ms`, `audioOrigin = epoch - 1.14 s`,
  chart time at launch = 1000 ms, target at `epoch + prepareMs/1000`).
- Skip targets past the recording (`targetAudioMs > duration`), non-imported
  charts and the generated practice meter use the normal start clock.
- Judgement OFFSET still only shifts the judgement/display clock, never the
  audio origin. Pause/Resume uses `audioOrigin`; Resume re-seeks the same
  audio position with the four-beat count-in. Retry applies the SKIP INTRO
  option again (PLAYER.skipMs is initialized per start, like the original).

### WASM `skip_before(time)`

`src/lib.rs` adds `skip_before(timeMs)` (exported as `skip_before`). Called
after `wasm.reset()` with `chart.offset + skipMs`:

- Every note with authored `note_time < timeMs` becomes `handled = true`,
  `state = 5` (hidden, not drawn). No judgement event, score, combo break,
  Just% entry or OFFSET sample is created — checking starts on the first played
  frame and skipped notes produce nothing.
- Links touching a skipped note become `Done` without scoring. A link from a
  skipped head to a still-playable target detaches the target (`detached[i]`):
  it is judged as an ordinary pressable/missable note, not as a held joint.
  Playable edges after it (chain/branch) remain active when the target is hit.
- `incoming_open` is recomputed from playable edges; `reset()` clears
  `detached` and restores every edge, so later rewinds/replays can skip
  different regions safely.
- `chart_combo` is unchanged: skipped notes stay in the score denominator, so
  skipping an intro cannot inflate score or rank (4 of 6 notes JUST → 666667 /
  F, not 1,000,000).

### SFX cues

`createNoteCues(records).start(context, musicStart, schedule, adjustment, fromMs)`
accepts an optional 5th `fromMs`. `scheduleAttempt` passes
`chart.offset + skipMs` when skipping, so cues for skipped notes are never
scheduled (even during the 4-second preparation when their time would still be
in the future). Note times are scheduled at `audioOrigin + (note_time + sfx
offset)/1000`. Cues stop on pause, practice fade and exit.

## 4. PRACTICE FC/AJ

Original scratch trace: accept a MISS for FC or a non-JUST judgement for AJ
from the first eligible judgement; fade 500 ms with white veil over
`fade = 0..0.75`; restart when fade exceeds 1 at `skipMs = max(progress - 1500, 0)`.

Port (`web/practice-mode.mjs` + `web/app.mjs`):

- Modes: `off`, `fc` (restart on MISS, kind 4), `aj` (restart on any judgement
  that is not JUST — EARLY 2, LATE 3, MISS 4). Link held completions are JUST
  (kind 1); link breaks/target misses are kind 4. Empty presses create no
  judgement and never fail.
- Checked on every frame's new judgments from the first frame of play
  (including the preparation and after a restart).
- Failing position = judged note's chart position
  `records[judgment_note(i)].time - chart.offset`.
  Rewind target = `max(0, position - 1500)` (ms after beat 0).
- On failure: audio and hit cues stop immediately; input clears; the chart
  clock freezes at the failure frame `t`; `recordingPlay` is dropped so a
  partial practice run can never enter local records. The 500 ms fade advances
  by `rAF timestamp delta / 500` (test harness passes fake timestamps);
  `practiceFadeAlpha(fade) = clamp(fade / 0.75, 0, 1)`. The Pause button is
  hidden and Pause/blur are ignored during the transient fade. The veil is
  drawn over the frozen game frame.
- When `fade > 1`: `wasm.reset()`, HUD/effects/Just%/timing ticks/playback
  judgement marks/input clear, then `scheduleAttempt(audio.currentTime,
  rewindTarget, ticket)` uses the same SKIP INTRO start clock (direct seek +
  four-beat preparation + `skip_before`) and reschedules future cues. The
  PRACTICE rewind target overrides the SKIP INTRO option for that attempt;
  target 0 uses the normal start clock.
- A run with PRACTICE on that completes without any failing judgement is a
  normal full completion (recorded if `recordingPlay` is set). Any run that
  restarted is not recorded even if it later reaches the end (verified: 5 JUST
  of 6 notes, 833333 / C, records remain empty).
- Interaction with SKIP INTRO: the initial start uses the option; a practice
  rewind then uses `max(failPosition - 1500, 0)` and clears notes before that
  target.

## 5. Verification and numeric evidence

### New tests

- `tools/playback-clock.test.mjs`: skip clock formulas (offset 140 / skip
  30000 etc.), the prepareMs-minus-200 boundary, clamp cases, fallback past duration, and all
  29 original charts (`skipIntroStart(launch, offset, 10000)` invariants).
- `tools/practice-mode.test.mjs` (5): skip seconds clamp/round/persistence,
  PRACTICE cycle/persistence, FC/AJ failure rules, rewind `5294.117647 →
  3794.117647`, fade mapping `0.375 → 0.5`, `0.75 → 1`.
- `tools/skip-intro-practice-browser.test.mjs` (Chromium 2 pass, WPE 2 SKIP):
  - UI click/typing/pixel colours, clamping (`99999→9999`, `2.6→3`), storage
    keys, seeded reload values.
  - SKIP INTRO 5 s at offset 140: music `when=0.2`, `offset=3.34 s`; only 4
    hit cues for note times 5140/5640/6140/6640 at `-1.14 + (t-90)/1000`; no
    MISS during the skipped region; 4 JUST at launch+4.0/4.5/5.0/5.5 s;
    result JUST 4 / FAR 0 / MISS 0 / score 666667 / F; record
    `[666667,"F",1,100]`.
  - PRACTICE FC/AJ: FC allows EARLY −80 ms (combo 2), restarts on MISS with
    fade 0.5 at +250 ms (veil not white), fade 1.0 at +500 ms (full white),
    restart only after >1 at +500 ms + 50 ms; target 0 → normal `when = epoch
    + 1.0 s` (offset 3000). AJ restarts on EARLY and MISS; failing at chart
    2500 → rewind 1000 ms → `when = epoch + 0.2`, `offset = 200 ms` (seek),
    skipped note rel 500 not judged, 5 JUST / 0 FAR / 0 MISS, score 833333 /
    C, records empty; audio/cue single active source (no double playback).
- `tools/p1-play-regression.test.mjs` (6):
  - Exact timing boundaries: 866 ms no event; 867 (−133) and 899 (−101) kind
    4; 900 (−100) and 933 (−67) EARLY 2; 934 (−66) and 1066 (+66) JUST 1;
    1067 (+67) and 1100 (+100) LATE 3; 1101 (+101) MISS 4; blank frame at
    +133 no timeout, +134 kind 4 (source 4). Signed errors −66/+66.
  - Four-key chords all pressed → 4 JUST, 1,000,000, AJ rank; single press
    leaves other chord notes to MISS individually (1 JUST / 3 MISS); wrong-lane
    and extra presses create 0 judgements; equal-zone two-finger mask `1|8`
    hits lanes 1 and 4 together; rearm count tests.
  - Tempo 120→240 at beat 4, speed 0 (beat 2–4) and −1 after beat 4:
    beat_time 135/2000/2250, note times 2385/2635, position difference 0 and
    −250 ms, judgements still JUST at authored times.
  - 60 fps (10 ms, 281 frames) vs 5 fps (200 ms, 15 frames) vs a 600 ms gap
    produce identical events `[JUST, JUST, link-complete JUST, JUST, MISS]`,
    stats `[4,0,1,0]`, score 800000; the gap misses once.
  - Hits +25/+25/+80 ms → JUST×2 + LATE, recommended OFFSET delta +43;
    timeout MISS does not change it; score 625000, rank F.
  - Menu preview: one source per selected track, repeated wake/request does
    not start a second source, track change stops the old source once and
    starts one new one, double stop is idempotent.
- `cargo test --locked` (host linker zigcc): 26 passed (includes new
  `skip_before_passes_notes_without_judgement_and_detaches_crossing_links`).

### Full suite status (2026-12-21, branch feat/p1-skip-practice-play)

`node --test tools/*.test.mjs` was run file by file with the plan environment
(`RELASER_REFERENCE=/workspace/work/nlaser_ref/project.json`, Chromium deps,
WPE unset). 94 test files: 74 files clean, 20 files with failures
(224 pass / 20 fail / 57 skip). All 20 failing files reproduce the same
failures on the unchanged base `eca9e4d` (`/workspace/work/nlaser`):

- Non-browser (3): `chart-guides` float tolerance, `core` studio pagination
  expectation, `rlmap` fake File without `slice`.
- Browser/environment (17): `song-audio-browser`, `menu-preview-browser`,
  `settings-sfx-offset-browser`, `settings-speed-browser`,
  `settings-focus-browser`, `options-extras-browser`, `mobile-entry` (#4 touch
  flow), `nyankotouch-slide-browser`, `official-start-browser`,
  `picker-all-maps-browser`, `difficulty-prefetch-browser`,
  `download-cache-browser`, `manage-beatmap-browser`, `mod-renderer-browser`,
  `remote-audio-browser`, `play-back-browser`, `play-entry-browser` (#2).
- WPE WebKit tests skip because `RELASER_WEBKIT_PATH` is not configured.
  `title-music-browser` and some readiness/mod tests skip without their
  optional fixture env (`RELASER_TITLE_AUDIO_FIXTURE`, etc.).

Passing regression coverage for this item: `pause-browser` (Canvas pause,
blur/hidden, 2000 ms resume count-in, record non-pollution), `timing-just-browser`
(Just%, timing bar, settings persistence), `playback-judgment-browser`,
`result-stage-browser` (score/result/OFFSET recommendation not auto-applied),
`play-records-browser` + `play-records.test` (records, no low-score overwrite,
natural finish only), `sfx-browser` (bank/mixer/cues/timing), `hit-sync-browser`,
`lead-in`, `held-laser`, `title-audio-browser`, `lead-in`, `link-topology` (8
tests: converging links, missed parent, joint recovery, same-time chains,
backward links, all 29 charts), `frame-input` (ties, moving link FAR bound,
all four-key chords across the reference project), `original-*`,
`editor-*` (all 5 Chromium suites), `picker-stage`/`picker-motion` etc.

### Screenshots (Chromium, 480×360 Scratch stage, packaged build)

- `/workspace/work/nlaser_screenshots/p1_picker_skip_practice.png` — picker
  difficulty screen with SKIP INTRO `5 s` field and active `PRACTICE FC` box.
- `/workspace/work/nlaser_screenshots/p1_skip_intro_playing.png` — SKIP INTRO
  5 s play at launch+4 s with note at rel 5000 JUST (skipped notes hidden).
- `/workspace/work/nlaser_screenshots/p1_practice_fade.png` — FC MISS fade at
  +250 ms (white veil).
- `/workspace/work/nlaser_screenshots/p1_practice_restart.png` — after fade
  >1, restarted attempt from rewind target (HUD cleared, pause button back).

### Known unverified / open

- WPE WebKit not run (`RELASER_WEBKIT_PATH` unset); no Android/iOS real-device
  touch/audio-latency/listening check was performed here.
- `mobile-entry` browser four-lane flow, `nyankotouch-slide-browser`, and the
  legacy audio/settings browser suites fail identically on the unchanged base
  in this environment; their deterministic unit coverage passes.
- SKIP INTRO completion currently counts as a natural finished play (score
  denominator stays full-chart; Just% spans the judged notes only). Whether
  partial/skipped runs should be excluded from future online leaderboards is
  for the leaderboard spec, as is the Edit branch's note-layout hash record
  separation.
