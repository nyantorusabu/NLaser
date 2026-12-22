# NLaser remediation plan — 2026-12-22

- Branch: `muse/remediation-1222`, from main `3ffadb9`. No push, no publish/deploy.
  Publishable quality is the goal; speed is not. Workstream by workstream,
  each verified before the next lands. Small meaningful commits on this branch.
- Sources: `understanding-code-dive.md`, `understanding-ui-animation.md`,
  `understanding-mod-sprite3.md` (all uncommitted, read-only), `Tasks.md`,
  `HANDOFF.md`, `AGENTS.md`, `~/workspace/user/files/HANDOFF_2026-12-22_0_inm9.md`,
  and the user's judgments in `~/MEMORY.md` (NLaser section).
- Standing rules (never break): coordinates from `project.json` + real screen
  (no guessed placement); no modals except browser-required UI such as
  `<input type="file">`; no floating rounded white cards; Map = 1 row;
  NJust independent, default off; no copying/shipping of NODENOTE 1.0.2 code or
  art (reference only, `local-evidence/nodenote_1_0_2`, uncommitted);
  no copying of original assets beyond what is already licensed/used.
- Verification per workstream (repo AGENTS.md): `cargo test --locked`,
  `sh build.sh`, `node tools/package.mjs`, `node --test tools/*.test.mjs`
  (relevant subset first, then full regression), browser fixtures where
  available, pinned original `project.json` SHA `7eff6921…b2b68`
  via `tools/fetch-original-pinned.mjs`, `git diff --check`. A fix is not done
  until its test evidence exists. Never claim a test passed that was not run.
  Never present behaviour matching spec as a bug; never add a new mechanism
  to fix a micro-difference.

## Decided — user answers 2026-12-22 22:44 JST (all six, no longer blocked)

- B1. Songs→title return path: NONE. No need to return, so no button.
  No Escape-key / `pickerBack()` path added either.
- B2. NODENOTE Style goal: window-ise inside the screen — panel placement
  + buttons make windows within the fullscreen frame (not floating windows
  outside it).
- B3. FILTER and sort placement: (b) inside the list, like the original's
  sort button — FILTER goes in with it.
- B4. Pause design: (c) keep the current modal (RESUME / RETRY / EXIT).
  Do not align to the original freeze-only. The resume count-in 2-beat vs
  4-beat discrepancy is still to be resolved separately.
- B5. STG Mod compatibility: Mods are built on variable access, so provide
  a variable API. Watch version differences in variables. Do not expose
  score mutation through a general host binding; provide it as a variable
  API instead.
- B6. Hit-sound provenance: PERMANENTLY SETTLED, do not reopen. All
  Scratch assets are CC-BY-SA 2.0; usable with credit, and credit to the
  original already exists, so including them is fine. Do not touch this
  again. WS7/D03 updated accordingly.

## Workstreams (priority order)

### WS0 — Tap judgment in note mode: "unpressable" [TOP PRIORITY, user 2026-12-22 22:30 JST]
- User report: with tap judgment set to note mode, hits register at an
  incomprehensible level — the hit judgment is simply too bad to press;
  only the link-art start point registers, so notes cannot be pressed.
  "全ての機能を満足行くクオリティにしてほしい" — every feature to a
  satisfactory quality.
- This is the top-priority defect in the remediation, ahead of WS1–WS7.
  It is directly the two unchecked Tasks.md top items (long mid/joint-note
  tap acceptance; airborne-note thin display) — see WS6, which WS0
  absorbs and supersedes.
- Root-cause review required, cross-checked against the code dive:
  joint pickup is bound by the visible set (`refreshNoteTouchView()` only
  adds `z===null` joints at depth 0) and by Rust's half-frame condition
  (`judge_inputs`: a joint is only picked up when `n.time - t < half_frame`
  and `|dt| <= FAR` / lane mask hits), so early-side taps within the
  133ms window can be dropped; `jointTargets` only sees `visible` notes;
  the thin airborne outline is drawn only for `visible` notes, so its set
  disagrees with the tap-pick set. Suspected link-start dependence: verify
  whether non-head notes (mids, joints, independent notes) are actually
  reachable by tap at all, and whether the projected-face hit
  (`hitProjectedNote` / `containsFace`) is what makes everything except
  the link-art start point miss.
- Scope of the review: horizontal tolerance (NOTE_TOUCH_SLOT 24 / joint
  40 CSS px — is it enough for a finger, and is it applied where the
  finger actually lands?), height (same-lane different-height exclusion
  must not reject the note the player meant), time window (JUST 66 /
  FAR 100 / MISS 133ms — windows themselves are NOT to be changed per
  Tasks.md; the pickup/binding around them is), link-start dependence,
  `jointTargets` / `indexTouchChains` / `coveredProjectedLinks` /
  `sampleExactTouch` / `setFieldTouch` paths, Rust `manual_hit` /
  `judge_inputs` / `update_links` / `miss_note` paths, replay
  (`exact` IDs) and server re-judgment agreement.
- Verification must be play-equivalent tapping, not unit tests alone:
  synthetic charts exercising head / mid / joint / branch / reverse-link /
  independent notes, tapped at early / on-time / late offsets across the
  window, must show "pressable" by measurement (hit rate per case,
  before/after). A fix is not done until the measured hit rate is shown.
- Runs in parallel with WS1 (different files: `web/note-touch.mjs`,
  `src/lib.rs`, `web/app.mjs` touch paths, `tools/note-touch.test.mjs`);
  before committing, rebase onto the latest `muse/remediation-1222`
  state and resolve any `app.mjs` overlap with WS1 by keeping both.

### WS1 — Maps header removal + picker layout [in progress]
- Remove the header band entirely (`picker-stage.mjs` `pickerLayout`
  header `[0,0,width,95]`, gear trapezoid, white back plate `[64,8,86,70]`,
  FILTER chip, sort chips in the header). List starts at the top edge.
- Relocate, without inventing a new header: settings gear into the left
  rail (original: left panel gear); sort into the list (original: button
  inside the list, ID → LV cycle); FILTER also inside the list, with sort
  (decided B3). AUTO at stage centre (70,120), history at (18,75) —
  project.json coordinates, already in place, must survive.
- Fix left-rail geometry per D01 20:35: gentle curve at top-right of the
  left column (original: two 15-wide lines + 125-wide fill, not a single
  angular polygon); sort white chip must not overflow its base; EDIT text
  must not double-draw.
- Remove the leftover ACCOUNT entry from song select (D01 20:35); Account
  lives in Settings only.
- No songs→title return path at all (decided B1): remove the header back
  plate and do NOT add any button, Escape-key route, or `pickerBack()`
  call in its place. There is no need to return.
- Tests: existing picker tests updated (no PACKS / split-row / `.open`
  assumptions); new tests for header absence, list starting at top, sort
  and settings reachability, portrait + landscape + 4:3 + Full.
- Done: header gone on every picker screen (list top=11, first row
  centre 37), rail redrawn as the original three strokes, sort at the
  original positions, FILTER in the list footer `[right-96, height-30,
  96, 20]`, AUTO/history anchors kept, EDIT single-draw and ACCOUNT
  absence verified in portrait/landscape/4:3/Full screenshots.
  Evidence: picker subset 25 tests, 20 pass, 0 fail, 5 skipped (WPE
  WebKit); `cargo test --locked` 35 passed; `sh build.sh` and
  `node tools/package.mjs` succeed; `git diff --check` clean.
  Notes: `picker-exit-browser` had to drop its 503 audio-failure
  recovery — the chart/audio are preloaded at boot and no play-time
  fetch exists to fail (audio now loads via the relay, not
  `assets.scratch.mit.edu/.../get`); the test now covers the exit
  animation, cancel, and starts-once instead. Pre-existing stale
  `'Pack一覧'` / `'#picker-packs'` references in other tests were left
  untouched.

### WS2 — Screen transitions (white circular wipe + entry motions)
- Title→songs: restore the original white circular wipe (white circle
  expanding, left→right, <1s, list scrolling up into place during the
  wipe). Remove/replace the blue-icon 800ms expansion + blue landing ring
  as the transition; `titleWipeScale` must actually wipe.
- Keep the slide numbers that already match the original (600ms / 1000ms
  quadratic, chosen-row 150ms delay, songs→difficulty, difficulty→play
  exit, result→songs). Do not rebuild those.
- Remove instant cuts where the original animates: settings in/out,
  play→result entry, editor in/out — only after confirming the original's
  motion for each from project.json / frame playtest; do not invent a
  motion. If the original's motion for a screen is unconfirmed, record it
  and use the 600ms slide only as an explicitly interim, flagged choice.
- Play start: replace the 0.375s white-veil flash with the original's
  4-second preroll entry (notes approaching during preroll); keep the
  4-beat resume count-in per playback-clock (resolve the 2-beat vs 4-beat
  discrepancy seen in play vs code).
- Tests: frame-level browser tests for each transition (mid-transition
  screenshots), `prefers-reduced-motion` respected.

### WS3 — Editor rebuild (largest; the user's most-hated screen)
- Goal (user's instruction): overwhelmingly more usable than the original,
  fully using the non-Scratch environment. One screen, Canvas throughout.
- One-screen: note/guide/event placement, meta (title/BPM/offset/difficulty
  name/level), events (SPEED/BPM/CAM/COL lanes always visible), Guide tool,
  WRENCH individual edit, Link 1-tap connect/disconnect with 2+ selected,
  preview with playhead/timeline following audio, export — all in one
  screen. No separate screens, no HTML dialogs (except browser-required
  file input), no `.editor-mods` modal section, no export `<details>` +
  Hub form as a separate screen.
- Canvas, not HTML: toolbar (~45 buttons), sliders, panels, Mod screen
  become Canvas-drawn with transparent hit layer (as the rest of the app);
  remove the `opacity:0` double structure. Keep the existing
  `editor-model.mjs` (undo/redo, rectangular select, copy/paste with
  stable IDs, link references) and `editorDockBounds` docking.
- No useless buttons: every visible control must work; hidden-by-default
  controls (guide/link tools, event lanes, guide height) become visible
  and working; craft buttons get parameters (real NODENOTE craft) or go;
  disabled undo/redo/copy/link states must be honest (hidden or clearly
  disabled, never a dead button that toasts).
- Missing settings restored in-editor: HEI, DIS, guide height, event
  lanes, guide tool, note-type tools, numeric input for beat/lane/
  width/height/BPM/Speed/Camera 6 axes/Color, waveform, metronome,
  jump-to-beat, autosave indicator.
- Touch: 4 drag kinds separated (timeline vertical drag, range-select
  drag, note-move drag, two-finger pan/zoom), per handover §2 rule 7.
- Tests: existing editor tests (`editor-viewport`, `editor-browser`,
  `editor-mobile*`, `editor-export*`, `editor-styles-undo-browser`,
  `editor-history`) must pass; add browser tests for one-screen flow,
  1-tap link, numeric input, preview follow, touch-drag separation.
  Split into sub-steps if needed; do not land a half-rebuilt editor.

### WS4 — NODENOTE Style, proper (UI + Edit)
- Checked against real 1.0.2 in `local-evidence/nodenote_1_0_2` (reference
  only — no code/art copied or shipped). Current state per the UI dive:
  same structure as Re:Laser with only colour/corner/font changed;
  accent `#99d9f9` vs real `#88ddff`; stray `#bfbfbd`; missing N button,
  Search field, difficulty-card hover + spanner, floating play window,
  editor ink header band, inventory [save/load/reset], thumbnails,
  parameterised craft; no NODENOTE branch at all in title/play/pause/result.
- UI Style and Edit Style stay separate (D02). Apply the real dark header,
  clipped-corner cards, accent and selection states to settings / package /
  songs / difficulty, and the real graph-paper editor look to Edit Style.
- Window chrome (decided B2): window-ise inside the screen — panel
  placement + buttons make windows within the fullscreen frame, not
  floating windows outside it.
- Tests: `ui-style-browser`, `ui-fixes-browser`, `editor-styles-undo-browser`
  plus screenshot comparison against the 1.0.2 reference screens.

### WS5 — Mod / Sprite3 wiring (tutorial first)
- Exactly one Mod first: MOD-playtutorial on the `start!` chart, per
  `understanding-mod-sprite3.md` §7 and `docs/original-mod-contract.md`:
  loader + explicit permissions + `start()` on green flag + `how2play`
  broadcast + per-tick feed (real chart ms / lane keys / mouse) +
  `stopPlayer` on end, globals via `captureHow2PlayState`.
- Resolve the `// %s` no-op (cross-sprite empty procedure → no-op or
  sibling-sprite resolution; record the decision, do not guess silently).
- Implement type 3 (text) and type 2 (image) rendering in `mod-renderer`
  with the original glyph data and the two allow-listed costumes
  (`arrow`, `013chan`); bounded visual-only lens output for `3D.camera`
  items 7–9. Frame-equality gate: first/middle/end frames vs the original.
- Then HOW2 monitor semantics; then STG via the variable API (decided B5):
  expose the needed state through a variable API only — never as a general
  host binding for score mutation — and check variable names against the
  original across versions.
  Keep Mod enablement off until the tutorial gate passes; the editor
  "再生未対応" label stays honest until then.
- Tests: `mod-block-runtime`, `mod-ts-runtime`, `mod-ts`, `mod-sources`,
  `mod-runtime-browser` plus a new tutorial-gate browser test.

### WS6 — Top Tasks.md tap / judgment items (2026-12-22)
- (a) Long mid/joint-note tap acceptance: joint tap hits all linked notes
  within horizontal tolerance regardless of height; exclude independent /
  out-of-range notes; verify duplicate scoring, branching, reverse links,
  input-position boundaries, replay/server re-judgment agreement.
  Note: Rust half-frame condition + visible-set binding mean early-side
  taps within 133ms can still be missed — fix the binding, do not change
  the 66/100/133ms windows.
- (b) Airborne-note thin display: thin outline on the judgment surface for
  notes in the time window, including off-screen joints; must not add note
  count or judgments; verify portrait/landscape, lane moves, camera changes.
  Draw set and touch-pick set must agree (they currently do not).
- Tests: `note-touch.test.mjs` (needs `sh build.sh` first — WASM was
  missing in this checkout), plus replay agreement tests.

### WS7 — Remaining UI defects (from the UI dive §6 + code dive §7)
- Title glitch (logo must glitch/noise like the original; fix N overlapping
  the blue circle); title double-play of music.
- Settings: blank bottoms, tabs cut off at the right edge, SFX OFFSET
  slider overflowing, tofu (missing-glyph) text in Touch/Display tabs,
  heading cut off at top.
- FILTER difficulty column mixing chart names; sort white chip overflow
  (also WS1); SKIP INTRO label not updating after 20→0.
- Pause: keep the current modal (RESUME / RETRY / EXIT) — decided B4, do
  NOT align to the original freeze-only. Resolve the resume count-in
  2-beat vs 4-beat discrepancy separately.
- Combo number overlapping notes; judgment line ambiguity (which of two
  horizontal lines); timing bar nearly invisible at the top edge.
- Replay `<dialog>`s (history/export/progress) → wire `replay-overlay.mjs`
  (Canvas) and remove the dialogs; same for `picker-info-dialog` and
  `scoreboard-result.mjs` dynamic dialog (handover §2 rule 2).
- D01 Full coordinates/ratio (UI in 4:3 trap, non-uniform stretch, settings
  lower rows staying 4:3-wide) and D04 hidden-note exposure — large items;
  take them after WS1–WS6 unless a WS1 fix covers them.
- D03 hit-sound provenance is RESOLVED PERMANENTLY per B6 (CC-BY-SA 2.0,
  credit to the original already exists) — do not reopen, do not touch
  again. D10 .ndnt import, M01 origin migration, R01 WebM/ranking are
  NOT in this remediation (separate tracks; do not fold them in silently).

## Intelligence resources used
- Record here what each external resource actually contributed; do not
  fabricate model use. So far: Muse itself + subagents only (code dives,
  UI dive, Mod dive, browser playtests by the parent agent). No external
  brain has been used yet in this remediation; use them only where they
  genuinely help design judgment, under the Untrusted boundary (no
  credentials, personal information, or internal information).

## Status log
- 2026-12-22: plan written; branch `muse/remediation-1222` created from
  `3ffadb9`. WS1 spawned first.
- 2026-12-22 22:30 JST: user added tap judgment as the top-priority defect
  (note-mode taps do not register; only the link-art start point hits).
  Added as WS0 above WS1; WS0 spawned in parallel with WS1 (different
  files; rebase before committing).
- 2026-12-22 (WS0 done): tap judgment fixed and measured. Root causes:
  Rust half-frame gate dropped single-frame taps on linked notes
  (and `incoming_open>0` skipped them before the joint branch entirely);
  JS `touch_note_candidate` excluded linked notes with an open incoming
  link; the pick tested only the airborne face, 54–89 px from a line tap
  at −100 ms. Fixes: exact taps accepted inside FAR with no half-frame
  gate (one tap scores once; already-resolved incoming restarts without
  re-scoring), candidate widened to unhandled linked notes, discrete
  taps also test the face at depth 0 (held contacts keep the airborne
  test only), past-the-line in-window candidates rescued at depth 0,
  thin outline redrawn as the face at depth 0 over the same set as the
  pick. Windows 66/100/133 ms unchanged. Note-replay judge version
  raised `ne013-judge-note-v2` → `ne013-judge-note-v3` (judgment rule
  changed); v2 stays playable, never submittable. Measured with
  `tools/note-touch-measure.mjs`: line-tap in-window hit rate 24.2% →
  100% (62/62, 480x360 and 412x915 identical), in-rule overall 32.9% →
  78.3% (remainder is rule-correct: ±133 ms outside FAR scores MISS,
  dense-chart nearest-time tiebreaks, on-note taps past the line with no
  face to tap). Tests: cargo 35/35 (4 new), node note-touch +
  ranked-score 11/11 (3 new), full suite 302 pass / 3 pre-existing
  failures (pause-stage, song-audio-grouping ×2, identical on pristine
  3ffadb9) / 220 skipped (browser fixtures unavailable in this shell).
  `sh build.sh` stops at `original-pack` (`RELASER_REFERENCE` unset in
  this environment, pre-existing); WASM builds and `node
  tools/package.mjs` passes. Tasks.md top two items checked with the
  evidence above. Remaining for the parent: live-browser pointer
  playtest (real device feel, camera-event play), server re-judgment of
  note replays (no server implementation in this repo).
- 2026-12-22 22:44 JST (from MEMORY.md, for the coordinator): the user
  decided all six blocked items — B1 no songs→title return at all; B2
  NODENOTE Style window-ised inside the screen via panel placement +
  buttons; B3 FILTER and sort inside the list; B4 keep the pause modal
  (RESUME/RETRY/EXIT); B5 Mods are built on variable access, provide a
  variable API and watch version differences in variables; B6 hit-sound
  provenance permanently settled (all Scratch assets CC-BY-SA 2.0,
  usable with credit, credit already exists, never reopen). The plan's
  Blocked section above still lists them as open questions and needs to
  be folded in by the coordinator.
- 2026-12-22 22:44 JST: user decided all six blocked items (B1–B6).
  Plan updated: B1 no return path at all; B2 window-ise inside the screen;
  B3 FILTER + sort inside the list; B4 keep the pause modal; B5 variable
  API for Mods; B6 hit-sound provenance permanently settled, never
  reopen. WS1/WS4/WS5/WS7 sections and Tasks.md D03 updated to match;
  WS1 agent notified of B1/B3.
- 2026-12-22 23:49 JST: WS1 done on branch `muse/remediation-1222`
  (unpushed). Header removed on every picker screen; rail redrawn as the
  original three strokes; sort at original positions; FILTER in the list
  footer; AUTO/history anchors kept; EDIT single-draw and ACCOUNT absence
  verified in portrait/landscape/4:3/Full screenshots. Picker subset 25
  tests, 20 pass, 0 fail, 5 skipped (WPE WebKit); cargo 35 passed; build
  and package succeed. `picker-exit-browser` drops the 503 audio-failure
  recovery (audio is preloaded at boot; no play-time fetch exists to
  fail). Tasks.md D01/D06 updated. Full-suite regression count is being
  established before the commits land.
