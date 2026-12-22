# Ne:013 — local replays and v1 boundaries

Base: bd6ce7c. No publishing or external score submission is performed by
this branch.

**On this device:** Regular completed plays can be watched from the result
or Settings → システム → リプレイ履歴. One library covers all Maps. The
initial limit is five; a nonnegative integer may be set. At zero, older
records are discarded and the current official result can still be
watched until it is left. Views, unsuccessful/interrupted attempts,
demo and FC/AJ practice never add a replay or increment the official
local play count. With an import that exists only for this session,
the result is available in memory but is not listed as durable history.
The separate replay database never owns or deletes Maps and recordings.

History needs the same installed Map version and the same encoded
recording. It refuses a missing or edited version and does not fall
back to a similarly named song. The chart digest covers render and
judge data; the recorded audio hash is local only. Map and recording
files are not duplicated into the archive. Inaccessible storage or
the bounded 250,000-frame cap do not interrupt the game (a saved replay
may be unavailable). No connection is required for local replay.

## Wire format and replay timing

Version 1 uses `kind: 'nelaser-replay'`, `version: 1`, `judgeVersion:
'ne013-judge-v1'`, `chartDigest` as SHA-256 over the fixed ordered chart
data in `replayChartDigest`, and:

- `options`: `inputOffsetMs` as given to the original run's output
  clock, `skipMs` for the effective skip (zero if none),
  `skipBeforeMs` as actually passed to WASM (null if none), and
  `sfxOffsetMs` for playback. The chart's own offset is in its digest.
- `frames`: each `[judgeChartMs, heldMask, pressedMask]` is the actual
  `judge_frame` call, including empty frames. Values are the original
  JS numbers passed to WASM; lanes use bits 0–3. Keys, taps, simultaneous
  input, release and continuous touch re-arm are already combined.
  Keep invocation order, including equal times or brief negative clock
  corrections. Sparse input transitions alone do not preserve the
  engine's half-frame long-note behaviour.
- `pauses`: `[indexOfNextFrame, frozenJudgeChartMs]`. A viewer leaves
  out idle Pause and count-in wall time, but uses the recorded
  judgement frames on each side of it rather than reinterpreting the
  release or replaying the pause dialog. SKIP uses the actual prepared
  starting position. Viewer layout follows the current display settings.
- `result`: exact engine score/rank, `counts: [just, far, miss]` and
  raw `justPercent`. Local playback checks the recomputed result and
  natural completion; it does not create another attempt.

Only that replay object is the wire shape. The local wrapper
`{replay, locator}` is not for upload. The record contains no system key
names, personal identity, Map files or recordings. Version/digest
matching are not a proof of authenticity. A server must resolve an
authoritative registered chart, apply its own eligibility and caps,
recompute using the exact compatible WASM and reject a missing replay.
A version bump is required when judgement rules change. There is no
network score API or leaderboard wired into the client in this patch.

## Integration and evidence

`mountGame({replayExporter})` accepts an optional exporter; without
one, the download button stays hidden. It is called with
`(record, {startReplay, signal})`. On actual replay, `startReplay`
has `beforeStart({canvas, audioContext, audioOutputs, effectsBus, hasAudio, signal})`,
`onSound({buffer, when, offset, gain})` for the actual scheduled music
source at the same clock (local observer only),
`onFrame(audioContextTime)` just after drawing,
`onEnd()` after the final draw before the screen changes, and
`onAbort(error)` for cancellation/failure. Optional `captureHeight`
sets the backing-store height for 360/720/1080 capture without moving
the UI. A wide canvas is bounded at a 4,096-ish backing dimension for
the added capture scaling. Encoder, download settings and bitrate/
codec verification are a different patch, as are server enforcement
and production testing. Both replay actions are in the blue heading's
right-side group (Back at left). The original result centre remains
available for an explicitly configured submission interaction in the
score patch; watching does not submit or reopen a submission request.

Tests and before/after:
- Rebuild in a new physical workspace (never the previously linked
  gate-contract web-dist). Use the same WASM for both sides, since Rust
  code is unchanged. `node --test tools/replay.test.mjs`.
- Set RELASER_BROWSER_DEPS and RELASER_WEBKIT_PATH and run
  `node --test tools/replay-browser.test.mjs tools/replay-view-hooks-browser.test.mjs`.
  RELASER_REPLAY_BASE pointing to the fixed bd6ce7c pack makes the first
  browser test deliberately fail only on the absent result replay action.
- Browser regression uses a synthetic score and an instrumented audio
  clock, with real pointer/keyboard DOM events, Canvas, IndexedDB and
  WASM. It verifies an input mask of held 1 / pressed 3 at 1,120 ms,
  release, a long note, the freeze index/position at 2,150 ms and first
  resumed frame, exact 833333/C (5/0/0), no score writes on watch, a
  restored history after reload, rejecting a changed same-name chart,
  oldest-first trimming to five and result-only replay at zero. Not
  an actual listening, physical-device or WebM/container test.
