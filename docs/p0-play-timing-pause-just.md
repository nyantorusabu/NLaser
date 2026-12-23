# Play timing: start preroll, four-beat resume count-in, Canvas pause, timing bar and Just%

## 1. Song start: musical preparation, common audio epoch

In the upstream Scratch 2.17 source the preparation is a fixed four seconds.
Ne:Laser restores that fixed preroll for imported starts (`RELASER_PREROLL_SECONDS
= 4`); only pause/resume counts four beats at the paused BPM. A SKIP INTRO target
is also reached four seconds after the epoch while starting the recording
directly at `max(0, targetAudioMs - 3800)`. Non-imported practice meters keep the
0.2 s schedule-ahead.

```text
prepareMs = 4000                                                (imported starts)
musicStart = epoch + max(0.2 s, 4 - (chart.offset + skip) / 1000)
audioOrigin = musicStart - audioStartMs / 1000
musicStart = epoch + 0.2 s                                      (calibration meter)
```

A normal recording always starts at sample zero. Audio-zero time is shared:
`chartMs = (contextTime - audioOrigin) * 1000 - inputOffset - chart.offset`.
The hit cue is `audioOrigin + (note_time - 90 + sfx adjustment) / 1000`; changing
the judgement offset does not move it. The optional initial four-count
(`firstNoteCountPlan` / `initialCountSchedule`) is overlaid on that same start
timeline without shifting it: beats before the epoch are dropped, display steps
and their end follow `inputOffset` to match the visual/judgement tap moment, and
count cues use the authored beat time with `defaultSfxOffsetMs + sfxTiming` so
the last count is one musical beat before the first note's hit sound. Startup
verifies and caches built-in recordings, checks the raw effects bank and loads
result artwork before play.

Original 2.17 (all 29 charts), 90/180 BPM real native WebAudio, a public older
Scratch project, and Long-feedback/continuation have separate QA cases. In
particular the physical audio device, all unlicensed recordings and complete
EA/style parity are not implied.

## 2. Pause / Resume / Retry / Exit (Canvas UI only)

States: `playing` -> `paused` (Esc, the in-Canvas pause button below the
top-left back button, `blur`, or `visibilitychange` while hidden) -> `playing` or `paused`
(resuming count-in) -> `playing`.

There is **no HTML pause button or modal**: `#pause` and `#pause-menu` were
removed from `web/index.html` and `web/style.css`. Everything is drawn by
`web/pause-stage.mjs` on the game Canvas in the original Re:LASER palette and
pixel-glyph font (`drawStageText`), with screen-mode composition shared with
the picker/result stages (`stageViewport`):

- **Pause button** (`drawPauseButton` / `pauseButtonLayout` / `hitPauseButton`):
  the original two-bar mark, below the top-left back button (`#stop`). The
  title, difficulty and Just% column sit flush against the right edge now
  that no gutter is reserved for it. The hit box is at least 20 stage units and at least 22 CSS px per side
  (44×44 CSS px touch target) mapped from canvas backing pixels through
  `getBoundingClientRect()`.
- **PAUSED menu** (`drawPauseStage` / `pauseStageLayout` / `pauseOptionAt`):
  a sharp white panel (stage 90,62, 300×234) with a solid `#6666ff` header bar,
  white pixel-font `PAUSED`, the chart title (`#6666ff`) and difficulty
  (`#aaaaaa`). Three capsule rows: RESUME / RETRY / EXIT. The focused/hovered
  row is active blue `#6666ff` shifted 8 units left; idle rows are light blue
  `#aaccff`; labels are white pixel glyphs. This matches the picker's
  selected-row style (no extra rectangular outline).
- **Operation**: pointer/touch taps hit-test the same drawn rows and activate
  RESUME / RETRY / EXIT; mouse hover moves focus; ArrowUp/W and ArrowDown/S
  move focus; Enter/NumpadEnter/Space activates; Escape toggles pause/resume
  (during count-in Escape cancels back to the pause menu). The minimal
  screen-reader text lives in the existing `.sr-only` block:
  `<span id="pause-status" role="status" aria-live="polite">` reports
  `一時停止中: 再開/リトライ/終了` and `再開準備中 残りN拍`.
- On pause, the current chart time `t` is sampled from the audio clock; the
  active music source and all pending note cues are stopped, held input and
  `pressed` are cleared, the animation frame loop stops, and the frozen frame
  plus Canvas pause menu are drawn. While paused, `now()` returns `t`, WASM
  does not advance and no input is recorded.

### Resume: four-beat count-in at the paused BPM

- `resumeLeadInMs(bpm, tempo, beat, beats=4, {min:1000, max:8000})` integrates
  the authored tempo map forward from the paused beat over four beats
  (`bpmAtBeat`, `tempoBeatSpanMs`), clamped to 1000–8000 ms; invalid BPM falls
  back to 120 BPM (2000 ms). Resume at beat `b` therefore waits
  `4 * 60000 / bpmAt(b)` (at constant tempo) and follows any tempo marker
  inside that span.
- `resumePlay()` computes `beat = wasm.chart_beat(t + inputOffset)` (0 when
  unavailable), `bpm = bpmAtBeat(chart.bpm, chart.tempo, beat)` and
  `leadMs = resumeLeadInMs(bpm, chart.tempo, beat)`.
- A new music source is scheduled at `resumeAt = audio.currentTime +
  leadMs / 1000` from the saved audio position `(t + inputOffset) / 1000`
  with `musicStart = resumeAt - (t + inputOffset) / 1000`. The chart clock
  stays frozen at `t` during the count-in; the Canvas draws
  `drawResumeCountIn` (`READY`, one pip per remaining beat from 4 to 1, and
  `RESUME IN n`), driven by `countInState`. When audio time reaches
  `resumeAt`, the phase becomes `playing` at the same `t`; the hit-note cues
  are re-reserved from the new `musicStart`: cues before `resumeAt` are
  skipped (never replayed in a burst) and future cues keep their original
  relative spacing.
- Double activation is ignored by the `resuming` flag and the pause
  generation; only one resumed source is created. Escape or becoming hidden
  during count-in cancels back to the pause menu and stops the scheduled
  source.
- Retry restarts the same imported/local chart and key from a fresh epoch
  (`wasm.reset`, cleared HUD, new 4 s preroll) without touching records. Exit
  leaves to the picker. Both call `stops()`, which clears `recordingPlay`,
  stops audio/cues and removes the pause state, so an unfinished play is never
  written to local records. A naturally finished play after any number of
  pauses/retries records once.

## 3. Timing bar (off by default; Settings -> 表示)

`drawTimingErrorBar` in `web/playfield.mjs` is separate from the playback
progress bar and its judgement marks; it sits at the bottom centre of the HUD
(`timingBarLayout`) and is not interactive.

- **Setting**: Settings -> 表示 tab has `#option-timing-bar` next to Just%
  (`タイミングバー：オフ/オン`, `aria-pressed`). Default is OFF; persisted
  under `rustlaser-timing-bar-display` (`'1'` = on, `'0'` = off). When off,
  nothing of the bar is drawn in play.
- **Colours and zones**: JUST `#4ade80` (green), EARLY/LATE `#facc15`
  (yellow), MISS `#ff5566` (red). The track shows the authored windows via
  `timingZoneBands`: |error| ≤ 66 ms green JUST; 66 < |error| ≤ 100 ms yellow
  EARLY/LATE; 100 < |error| ≤ 133 ms red MISS near both ends.
  `timingErrorFraction(errorMs) = 0.5 + clamp(errorMs, -133, +133) / 266`
  maps negative (EARLY) left, zero centre, positive (LATE) right. Labels
  EARLY/LATE and the readout use the game's pixel-glyph font.
- **Fading history**: every recorded input adds a vertical coloured tick at
  its fraction (`addTimingTick`, up to 64, lifetime `TIMING_TICK_LIFETIME_MS =
  2000` ms with linear alpha fade). The newest tick also shows a coloured
  marker (r = 4.5 scale) and its readout (`formatTimingErrorMs`, or `MISS` for
  kind 4, clamped to the boundary). Ticks are cleared on new play / retry /
  route change.
- **What is recorded** (WASM export `judgment_source(i)`):
  - `1` manual press (tap, or the head press of a Long/link) -> coloured tick
    (JUST green, EARLY/LATE yellow).
  - `4` timeout/far MISS of a non-target note -> red tick at the clamped
    boundary (right/left end) labelled `MISS`.
  - `2` held Long completion and `3` Long break/target miss are **excluded**.
  - Empty presses create no judgement event, so they are naturally excluded.
- The HUD's sr-only `#play-timing-error` still shows the latest non-miss
  press sample (`JUST 0ms`, `EARLY -80ms`, ...); a miss does not replace it.

## 4. Judgement feedback (original Re:LASER parity)

The original `PLAYER.hanteiText.add` / `addeffect.far` draws judgement
feedback with the authored pixel costumes, not a custom bitmap font:

- JUST / EARLY / LATE pass the lowercase strings `"just"`, `"early"`, `"late"`
  to `easyRenderer.text` (font `"CC"`). Those are the game's single-character
  glyph costumes — the same pixel font as the HUD. Lowercase and uppercase
  costumes share the same image (`md5ext` verified for all letters in
  `just`/`early`/`late`). `drawFeedbackGlyph` now draws them with
  `drawStageText` at size `p.advance` (= 9·scale), which yields glyph cells
  6/16 of the MISS costume height with the original 4/3 tracking.
- MISS passes `":miss:"`, which `easyRenderer.text` resolves as the named
  costume `miss` (16×16 tapered X, asset
  `7b10185740b0d1bf16a64d5ed7ddb554.png`, bitmapResolution 2, rotation center
  8,8). The original PNG was added unchanged at `web/original-art/miss.png`
  (NOTICE updated) and is drawn tinted with the HUD colour and fading alpha
  through `drawOriginalArt`; an exact 16×16 pixel mask fallback
  (`MISS_COSTUME_ROWS` / `MISS_GLYPH_RUNS`) is used when the art is not loaded
  (unit tests). The previous procedural tapered X and 3×5 bitmap letters were
  removed because their shapes did not match the original costume/README
  glyphs.

## 5. Just% (optional display)

Definition (0 ms = 100, Miss boundary = 0, overall ratio):

```text
accuracy(judgment) = max(0, 1 - |errorMs| / missBoundaryMs) * 100   for JUST/EARLY/LATE
                   = 0                                             for MISS
Just% = average of accuracy over all judged notes (JUST+EARLY+LATE+MISS)
```

- The existing judgement windows (JUST/EARLY/LATE/MISS) are unchanged; the
  denominator uses `JUST_PERCENT_MISS_MS = 133` (WASM `miss_window_ms()`).
- WASM `judgment_error_ms(i)` returns the signed press error for manual
  presses, `0` for a link completed by holding, and the signed remaining-time
  difference for broken/missed links. Miss events have kind 4 and contribute
  0%. Just% still counts Long completion (`judgment_source == 2`); only the
  timing bar excludes it.
- Empty/extra presses that produce no judgement event are outside the
  denominator. `summarizeJustPercent(entries)` maps null/miss entries to 0 and
  counts them when present; `justAccuracy(kind, errorMs)` returns 0 for invalid
  input or kind 4; `NaN`/infinite errors are 0.
- Display rounds half-up to 2 decimals (`roundJustPercent`, epsilon 1e-9);
  `formatJustPercent` shows `--` when no judgement exists.
- Setting: Settings -> 表示 tab -> `#option-just-percent` toggles display
  On/Off, persisted under `rustlaser-just-percent-display` (`'1'` = on;
  default off). Turning it off hides Just% everywhere without modifying
  records.
- When on: HUD shows `Just% xx.xx%` in the right column (inside the gutter
  left of the Canvas Pause button); the result stage draws `Just%` under the
  counts (`#result-just-row` is sr-only only, no duplicate HTML); local record
  rows append ` · Just xx.xx%`.
- Local records store the rounded Just% on every completed play regardless of
  the display toggle (v1 `[best, rank, plays]` records remain readable;
  `[best, rank, plays, bestJust]` keeps the maximum valid Just% independently
  of score/rank).

## Known unverified items

- WebKit/WPE WebKit browser tests are skipped in this environment because
  `RELASER_WEBKIT_PATH` is not configured (Chromium covers the new tests).
- Real-device audio latency / actual wall-clock listening checks on the
  Android phone were not performed here; timing is verified by deterministic
  clock browser tests and WASM export tests.
- Online leaderboard schema/sync/anti-cheat remains unspecified.
