# Play timing: four-beat lead-in, pause, timing bar and Just%

## 1. Four-beat lead-in (replaces the fixed 4-second preroll)

`web/playback-clock.mjs` keeps one audio epoch for the recording, hit-sound
cues, judgement clock and chart offset:

```text
leadInMs(bpm, tempo, beats=4) = clamp(tempoLeadInMs(bpm, tempo, 4), 1000, 8000)
tempoLeadInMs                  integrates beat 0 back 4 beats through the
                               authored tempo markers, using the same
                               piecewise-constant BPM clock as WASM
musicStart = epoch + max(0.2 s, leadInMs/1000 - chart.offset/1000)   (imported chart)
musicStart = epoch + 0.2 s                                          (practice meter)
```

- The recording is never fast-forwarded (`source.start(musicStart, 0)`); a long
  authored intro (`offset` >= leadInMs - 200 ms) already provides at least
  200 ms of preparation, so the audio starts at `epoch + 0.2 s`.
- `chartMs = (contextTime - musicStart) * 1000 - inputOffset - chart.offset`.
  Beat 0 of the WASM clock (`beat_time(0) = offset`) lands at
  `epoch + max(leadInMs, 200 + chart.offset) / 1000`.
- Judgement OFFSET (`inputOffset`) shifts only judgement/display time.
  Hit sounds use `musicStart + (note_time - 90 + sfx adjustment) / 1000`, where
  `note_time` already includes the authored offset (`docs/original-hit-timing.md`).
- BPM safety bounds: `leadInMs` is always between 1000 ms (BPM >= 240) and
  8000 ms (BPM <= 30). Missing/invalid BPM falls back to 120 BPM (2000 ms);
  non-numeric tempo entries are ignored. Tempo changes at or after beat 0 do
  not alter the lead-in.
- WASM export `beat_time(beat)` (same for negative beats) is used by
  `tools/playback-clock.test.mjs` to check all 29 original charts: the JS
  tempo integral equals `beat_time(0) - beat_time(-4)`, beat 0 lands at the
  prepared time, and `note_time(0)` maps to the same context time for SFX.

## 2. Pause / Resume / Retry / Exit

States: `playing` -> `paused` (Esc, the `#pause` HUD button, blur, or
`visibilitychange` while hidden) -> `playing` or `paused` (resuming count-in)
-> `playing`.

- On pause, the current chart time `t` is sampled from the audio clock.
  The active music source and all pending note cues are stopped, held input
  and `pressed` are cleared, the animation frame loop stops and the pause
  dialog (`#pause-menu`, Resume / Retry / Exit) is shown. While paused,
  `now()` returns the frozen `t`; WASM does not advance, no input is recorded,
  no new music/cue source is started, and the frozen frame keeps drawing.
- Resume schedules a new music source `PAUSE_REENTRY_SECONDS = 0.75 s` in the
  future from the saved audio position `(t + inputOffset) / 1000`. The chart
  clock stays frozen at `t` during that silent re-entry; when audio time
  reaches the new source start, the phase becomes `playing` with
  `musicStart = resumeAt - (t + inputOffset) / 1000`, so the first playing
  frame is still at `t`. Hit notes are re-reserved from the new `musicStart`:
  cues before `resumeAt` are skipped (never replayed in a burst) and future
  cues are scheduled with the original relative spacing.
- Double activation is ignored by the `resuming` flag and the pause
  generation; only one resumed source is created. Escape (and the HUD pause /
  dialog Resume buttons) toggles pause/resume; Escape during re-entry cancels
  the count-in and returns to the pause menu. `blur` or becoming hidden pauses while playing,
  and cancels an in-progress re-entry back to the pause menu.
- Retry restarts the same imported/local chart and key from a fresh epoch
  (`wasm.reset`, cleared HUD, new lead-in) without touching records. Exit
  leaves to the picker. Both call `stops()`, which clears
  `recordingPlay`, stops audio/cues and removes the pause state, so an
  unfinished play is never written to local records. A naturally finished
  play after any number of pauses/retries records once.

## 3. Timing error bar

`drawTimingErrorBar` in `web/playfield.mjs` is separate from the playback
progress bar and its judgement marks; it sits at the bottom centre of the
HUD (`timingBarLayout`). It is not interactive.

- The latest judged non-miss press (`kind` 1 JUST, 2 EARLY, 3 LATE) from WASM
  `judgment_error_ms` drives it; Miss and empty presses do not move it.
- `timingErrorFraction(errorMs) = 0.5 + clamp(errorMs, -missMs, +missMs) / (2 * missMs)`
  with `TIMING_BAR_MISS_MS = 133` (= WASM `miss_window_ms`, the existing Miss
  boundary). Negative (EARLY) is left, 0 is centre, positive (LATE) is right;
  +/-133 ms sits at the ends. The mark text uses `formatTimingErrorMs`
  (`+80ms`, `-80ms`, `0ms`). Colours: EARLY `#55ccff`, LATE `#ffcc55`,
  JUST uses the HUD contrast colour.
- Reset on chart route / new play / retry; shown for both charts and practice.

## 4. Just% (optional display)

Definition (per the user's 0 ms = 100, Miss boundary = 0, overall ratio):

```text
accuracy(judgment) = max(0, 1 - |errorMs| / missBoundaryMs) * 100   for JUST/EARLY/LATE
                   = 0                                             for MISS
Just% = average of accuracy over all judged notes (JUST+EARLY+LATE+MISS)
```

- The existing judgement windows (JUST/EARLY/LATE/MISS) are unchanged; the
  denominator uses `JUST_PERCENT_MISS_MS = 133` (WASM `miss_window_ms()`).
- WASM `judgment_error_ms(i)` returns the signed press error for manual
  presses, `0` for a link completed by holding (a held link that finishes on
  time is a 100% judgment), and the signed remaining-time difference for
  broken/missed links. Miss events have kind 4 and contribute 0%.
- Empty/extra presses that produce no judgement event are outside the
  denominator (same as the score/combo denominator). The pure helper
  `summarizeJustPercent(entries)` maps null/miss entries to 0 and counts them
  when present, and `justAccuracy(kind, errorMs)` returns 0 for invalid input
  or kind 4; `NaN`/infinite errors are 0.
- Display rounds half-up to 2 decimals (`roundJustPercent`, epsilon 1e-9);
  `formatJustPercent` shows `--` when no judgement exists.
- Setting: Settings -> 表示 tab -> `#option-just-percent` toggles display
  On/Off, persisted under `rustlaser-just-percent-display` (`'1'` = on;
  default off). This is independent from score, lane keys, audio and timing
  settings. Turning it off hides Just% everywhere without modifying records.
- When on: HUD shows `Just% xx.xx%` at the right column; the result stage
  draws `Just%` under the counts and `#result-just-row` is visible; local
  record rows append ` · Just xx.xx%`.
- Local records: a completed play always stores its rounded Just% (independent
  of the display toggle, so enabling the setting later still shows past
  results). `recordCompletedPlay(key, score, rank, storage, justPercent)` keeps
  the v1 `[best, rank, plays]` shape for old records and for plays without
  Just%; with Just% it stores `[best, rank, plays, bestJust]` where `bestJust`
  is the maximum valid Just% seen, independent of score (a lower score can
  keep/raise Just%; score and rank still only improve on higher score).
  Invalid Just% values (outside 0..100 / NaN) are ignored. `readPlayRecord`
  only adds `.just` when a valid fourth value exists.

## Known unverified items

- WebKit/WPE WebKit browser tests are skipped in this environment because
  `RELASER_WEBKIT_PATH` is not configured (Chromium covers the new tests).
- Real-device audio latency / actual wall-clock listening checks on the
  Android phone were not performed here; timing is verified by deterministic
  clock browser tests and WASM export tests.
- Online leaderboard schema/sync/anti-cheat remains unspecified.
