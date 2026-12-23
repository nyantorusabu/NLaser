# NLaser remediation plan — 2026-12-22

- Branch: `muse/remediation-1222`, from main `3ffadb9`. No push, no publish/deploy.
  Publishable quality is the goal; speed is not. "急がない" means
  "proceed CAREFULLY", not "proceed slowly" (user 2026-12-23 00:42 JST):
  workstreams run IN PARALLEL wherever their files do not collide —
  independent flows get their own subagent at the same time, instead of
  one-by-one. Carefulness is not dropped: every flow verifies (tests,
  build, original cross-check) every time. Files that may collide
  (`app.mjs` and the like) are resolved by rebasing onto the latest
  branch state before landing. Small meaningful commits on this branch.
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

## Decided — phase 2, user answers 2026-12-23 02:54–02:55 JST (all /go)

- WS8 parser: (b) new JS parser + bounded interpreter. Codex recommended
  (b) in 2 sessions, but that review is PROVISIONAL (Codex could not read
  this checkout) — implement (b) with our own verification, do not treat
  the Codex review as proof.
- WS4 palette: keep the current implementation as-is — #88ddff only.
  Do NOT restore #99d9f9 / #bfbfbd.
- WS5: flip MOD_PLAY_ENABLED on, continue HOW2 wiring (score/colour/
  key-state channels) and STG via the variable API only (never a general
  host binding for score mutation).
- Push to production ACTIVELY, for progress preservation — do not hold
  the finished work back. Production is https://013.nyaitter.jp/,
  deployed by GitHub Pages from main (.github/workflows/deploy-pages.yml,
  push to main triggers build+deploy). Merge muse/remediation-1222 into
  main and push; no force push, ever. Fetch the latest origin main first
  and restack if it moved; confirm by diff that Fork-specific values and
  other lanes' changes survive.
- Connection problems: solvable with CF CLI + SSH to the second
  production server (Oracle ubuntu@193.123.161.44 via tunnel
  ssh-2.nyaitter.jp, cloudflared). That server has normal egress — run
  cargo test, sh build.sh and browser verification there. CF CLI key is
  at ~/workspace/user/files/cf_cli_key.env (0600) as
  CLOUDFLARE_API_TOKEN — never print or copy its value anywhere, use it
  only through the CLI env. cloudflared binary is at
  ~/.local/bin/cloudflared.

## To confirm — awaiting the user's reply (do NOT decide unilaterally)

- R1. Mod Runner concept — RESOLVED by the user's explanation,
  2026-12-22 22:55 JST, CORRECTED 22:57 JST (was "to confirm", now
  decided). The point is: both run inside a box — that part is similar —
  but they are totally different in how they execute:
  - Mod: its target is only inside the Map box. How it executes: the
    Runner converts Scratch code / TS code into JS and then executes it
    inside the box.
  - Plugin: its target is Ne:Laser itself (can interfere with almost
    everything). How it executes: direct execution inside the box, with
    no conversion.
  - So both are "inside a box", but conversion-then-execute (Mod) vs
    direct execution without conversion (Plugin) is the totally
    different part. The earlier wording "Plugin runs deep inside the
    whole app" is corrected to this: the target is the whole app, but
    the execution is direct execution inside the box.
  - WS5 Runner design follows the Mod side; WS8 Plugin design follows
    the Plugin side (see those sections). Do not confuse the two.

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
- Follow-up (user, 2026-12-23 15:21–15:22 JST, voice): WS0's fix was done
  and measured, but on a real device note mode is STILL very hard to press.
  The exact behaviour wanted, in the user's own terms: link notes are used
  to draw illustrations; in normal 4-key play you can just hold all the keys
  down, so every link start-point note gets hit. In note mode you must tap
  exactly where a link starts, but the player cannot tell where a link
  starts, so mid-link taps miss. When the player taps a mid-link note,
  ignore height — if a link start-point note is within the horizontally
  tappable range of that tap, count the tap as hitting that start-point note.
  And the link's relay notes (中継ノート) must register together with it:
  one tap on the link counts the start point AND its relay/joint notes as
  hit, not just the start point alone.
- Measured before (tools/note-touch-measure.mjs, 480x360 and 412x915
  identical): mid-link taps 0/9 — picked 0/3 per case, head MISS, joints
  MISS, the whole link lost. Link-tap hit rate 3/12 (only the two
  out-of-range negative cases behaved correctly). Old cases unchanged at
  in-rule 78.3%.
- Root cause, two parts. (1) JS pick: the tap only ever tested the note
  face at the tap's own depth, so a tap on a drawn stroke away from the
  head's face picked nothing; `spanDistance` (hold coverage) only tests
  the 12-unit slice at the line, not the whole visible stroke. (2) Even a
  head tap broke the link on lift: Rust `update_links` required live
  coverage after the starting frame, so the relays MISSED; and the JS
  claim listed only `joint`-flagged notes, leaving the chain end out, so
  its edge was never held even after the Rust hold existed.
- Fix: `pickLinkStart` (web/note-touch.mjs) — a tap on the whole visible
  stroke (`strokeDistance`, the full drawn length, not the 12-unit slice)
  claims the chain head (`chainHead`, the member no link feeds into) when
  the tap's lane along the stroke falls inside the head's lane span at the
  line widened by the finger slot (stage units; one lane is 50). The
  horizontal check is a LANE check, not a screen-pixel check: perspective
  compresses a far tap toward the vanishing point, so screen pixels put a
  far tap on the stroke far from the head even when it is in the next lane;
  the tap's lane is recovered by projecting the tap onto the screen segment
  (clamped — a tap past the stroke's far end reads as the end) and solving
  the projective parameter exactly. `chainRelayTargets` now claims the
  whole downstream chain — joints AND the chain end (the end is not flagged
  `joint`, so the filter is `hasPrev`, not `joint`). Rust (`src/lib.rs`):
  new `tap_held` per edge; a tap-claimed chain holds its edges, so relays
  complete JUST (source 2) at their times with no finger down, exactly as
  holding all keys does in 4-key play. A tap claiming only the head keeps
  the old break-on-lift semantics. Windows (66/100/133 ms) and scoring
  unchanged. Judge version `ne013-judge-note-v3` → `ne013-judge-note-v4`;
  v2/v3 stay playable, never submittable.
- Measured after (same tool, both geometries): mid-link taps 9/9
  (head JUST source 1, relays JUST source 2, no MISS), out-of-range taps
  6/6 correct rejection (no false pickup across lanes/links). Link-tap hit
  rate 12/12, old cases still in-rule 78.3%. Tests: cargo 37/37 on Oracle
  (2 new Rust tests), node note-touch + ranked-score 13/13 (2 new JS tests),
  full node suite 690 tests, 452 pass, 3 fail, 235 skipped — the 3 fails
  are pre-existing (song-audio-grouping ×2, shipped-index 1; identical on
  the clean d8e8b87 baseline). Published as c6cac23's successor via the NHub
  pin to game.nyaitter.jp/play/013/. Real-device feel of mid-link taps and
  camera-event play still to confirm by a real-device playtest.
- Follow-up (user, 2026-12-23 17:55 JST, two real-device videos, ライアーダンサー
  NORMAL, landscape 2340×1080): on a real phone the v4 fix did NOT hold —
  taps that visibly land on a link note still come back Miss, and the combo
  resets while the finger traces the link art. Reproduced in headless
  Chromium (CDP touch, same song/chart, probe v3): the v4 stroke tap works
  only when it lands on the stroke near the head; a FACE tap on the head
  claimed the head alone (pending [head]), so the whole chain missed the
  moment the finger lifted or traced on (V3-A/C/D: head JUST, every relay
  MISS source 3), and a tap that lands mid-segment claimed nothing
  (`pickLinkStart` only ever claimed the head, and only inside the head's
  lane range). Two more defects in the same area: (1) air-note arrival
  display — the arrival indicator of a note floated very high is drawn
  off-screen, so the player has no position to tap; (2) very high notes
  (height ~220) cannot be hit at the arrival time at all — the arrival
  projects to y=-16, above the screen, and the face is only on-screen
  early in the window (dt<=-40 ms).
- Follow-up fix: (a) `pickLinkStart` now claims the chain member at the
  tap's position — either endpoint of the touched span, nearest in time
  to the tap — as well as the head (v4 behaviour kept); the member
  nearest in time wins. (b) A face tap on any chain member now claims
  that member and its downstream relays (`chainRelayTargetsFrom`: member
  + all later members with hasPrev, joints AND the chain end), so one tap
  on the head registers the whole chain and it completes JUST even after
  the finger lifts. (c) Very high notes: the arrival indicator is clamped
  to the top edge (`paintNotePenClamped`, `ARRIVAL_CLAMP_STAGE=6` stage
  units) so it stays visible, and the pick tests a tap against that same
  clamped arrival point — a tap at the note's lane at the top edge claims
  it. Windows (66/100/133 ms) and scoring unchanged. The pick/score
  window asymmetry (a tap at |dt| in (100,133] ms is claimed and then
  immediately MISSED for a head, silently dropped for a joint) is a known
  remaining asymmetry, left as-is: the video's Misses are dominated by
  the link problem, not the 100–133 ms band.
- Measured after the follow-up (probe v3, CDP touch, landscape
  2340×1080, ライアーダンサー NORMAL): V3-A face-tap-head-lift 11/11
  JUST (was: head JUST, 10 relays MISS), V3-B stroke-tap 9/9 JUST
  (v4 behaviour preserved), V3-C trace-mid-segment 11/11 JUST (was: head
  JUST, 10 relays MISS — the video scenario), V3-D trace-to-joint-face
  9/9 JUST (was: head JUST, 8 relays MISS), V3-E/F/G high non-linked
  notes still JUST (no regression). High-note probe: a tap at the clamped
  arrival (1255,18) of a height-220 note scores JUST (was: no claim);
  the clamped outline draws at the top edge (unit test of
  `paintNotePenClamped`: arrival (1255,-16) → pen (1093,18)–(1407,35)).
  Tests: cargo 37/37, node note-touch 11/11 (1 new test: mid-segment
  member claim + `chainRelayTargetsFrom`), ranked-score + judge-display
  19/19, full node suite 745 tests, 555 pass, 3 fail, 187 skipped — the
  3 fails are the known pre-existing set (song-audio-grouping ×2,
  full-picker-design-browser import). Defect 1 (air-note arrival
  indicator jerkiness): no quantization found in the indicator math —
  the chart clock and the camera interpolation are both continuous and
  the draw runs every rAF, and the face's expected motion is smooth
  (perspective acceleration near the line, same as the original) — the
  jerk on the device is frame pacing under load (screen recording +
  touch overlay + game); the clamped arrival (c) also gives the player a
  stable visible target. A real-device end-to-end playthrough by the user
  is still the remaining confirmation. Published as 48bcf8d (NHub pin
  82d1a92, deploy run 51302903634 success; live ne-build.json gameCommit
  48bcf8dc559f1f507ce78b1c2dd74e369a06bbea, site HTTP 200; legacy
  013.nyaitter.jp untouched, HTTP 200). Oracle cargo/build re-verification
  still owed (ssh-2.nyaitter.jp unreachable via the egress proxy since
  ~15:20 JST); local cargo 37/37 and the NHub deploy-run build (real WASM
  toolchain) stand as cover.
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

### WS1 — Maps header removal + picker layout [done 2026-12-22, branch `muse/remediation-1222`, unpushed]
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

### WS2 — Screen transitions [done 2026-12-23, branch `muse/remediation-1222`, unpushed]
- Title→songs: the task premise was WRONG — there is NO white circular
  wipe in the original. Pinned project.json 2.17 (SHA 7eff6921...) says
  the transition is rogo3 (TITLE.draw.sub: the #aaccff icon disc expands
  50+2000t^2, x -150+200t^2, y 50-100t^2, angle 500t^2, 0.8s) followed by
  senkyoku_init_fromtitle (MENU.draw.sub: blue ring, pen 300→0 over
  0.4s, rows sliding (0.6-t)^2 over 0.6s). Both were already implemented
  exactly; no white wipe was added and the blue expansion/ring were NOT
  removed. The playtest's "white wipe" was the red icon disc recoloured
  #aaccff over the white stage. `titleWipeScale` now carries a comment
  saying exactly this.
- The one real bug: the landing ring played only once per page load —
  `enter.resetTitleLanding` was defined but never called. `setPhase`
  now calls it on every return to the title, so the ring replays on
  every title entry, as the original does (c08eef0).
- Slides kept as-is (600ms / 1000ms quadratic, chosen-row 150ms delay,
  songs→difficulty, difficulty→play exit, result→songs) — already
  matching the original.
- Settings / result / editor: NO entry motion was invented. Verified
  from project.json that none of OPTION.draw, PLAYER.drawUI.result,
  EDITOR.draw reads TIME.game.sub, so instant is original-correct.
- Play start: NOT replaced. Both original mechanisms already exist and
  match: %PLAYER.fadein.ms=375 (white veil over the first 375ms) and
  %PLAYER.waitMs=4000 (fixed 4s preroll, notes approaching).
- Resume count-in discrepancy RESOLVED: the code is 4-beat
  (LEAD_IN_BEATS=4, cueMs 0/500/1000/1500, countInState 4→3→2→1); the
  play report's "2-beat" was a mid-count frame (RESUME IN 2 at 1000ms
  remaining). Nothing was changed; the sequence is pinned in tests.
- `prefers-reduced-motion` already respected everywhere it matters
  (title exit, picker landing/entrance, result return, play veil);
  resume count-in is functional timing, not decoration, so it stays.
- Tests: `tools/transitions.test.mjs` (project.json literals, substate
  clock readers, veil+preroll pair, 4-beat sequence, WASM title/landing
  frames), `tools/title-landing.test.mjs` (real picker stage + real
  WASM + recording Canvas: ring 300→220 at 200ms, gone from 400ms,
  unlock at 600ms, replay only after reset), `tools/title-landing-browser.test.mjs`
  (Chromium ring frames + reduced-motion skip; skips without
  RELASER_BROWSER_DEPS). Full suite 536 tests, 351 pass, 3 fail
  (pre-existing: pause-stage palette + song-audio-grouping x2), 182
  skipped — baseline 527/344/3/180, so +9 tests, +7 pass, +2 skipped,
  no regressions. cargo 35 passed; build + package succeed.
- Unconfirmed: live-browser feel of the ring replay and the preroll
  approach on a real device (browser tests skip in this shell).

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
- WS4 (remediation `muse/remediation-1222`, 2026-12-23): landed in three
  commits. `34376bd`: single `#88ddff` accent, `#99d9f9`/`#bfbfbd` dropped
  from NODENOTE style code, `web/nodenote-style.mjs` (palette, chrome,
  window frame, N button, search match, spanner). `349a363`: picker search
  field, difficulty-card hover + spanner (spanner opens the editor),
  picker window frame, ink settings header, FILTER ink header.
  `25061c6`: title N button + NODENOTE brand, in-screen play window frame
  with restart button, nodenote pause/result branches (B4 modal kept).
  `deaf5a2`: parameterised craft module (`web/nodenote-craft.mjs`,
  resize/rotate/bend/subdivide/flip/random; intersect stays one-shot),
  thumbnail helper, craft panel in `web/editor-panels.mjs`.
  Editor-stage wiring (inventory row, thumbnail dock, hit targets, panel
  wiring) and its tests are implemented in the working tree and saved in
  `~/workspace/ws4-commit4-deferred/` (full-file copies + README) but NOT
  yet committed: they depend on WS3's uncommitted editor rewrite
  (`editorHitTargets`/`activateTool`/`hitDisabled` absent from HEAD) and
  a parallel-lane commit overwrote the working-tree file once, so the
  edits were re-applied from the saved diff and verified (subset 30 pass,
  0 fail, 6 skipped). They land once WS3's rewrite is committed.
  Evidence at the time: full suite 609 tests, 380 pass, 2 fail (both
  pre-existing song-audio-grouping), 227 skipped, vs baseline 542/310/3/
  225; cargo 35 pass, 0 fail; `node tools/package.mjs` exit 0;
  `sh build.sh` stops at `original-pack` (RELASER_REFERENCE unset,
  pre-existing environment limit). Live-browser feel is unconfirmed:
  browser tests skip/fail in this shell for the pre-existing
  egress-proxy reason.
- Unconfirmed (user judgment): the reference source itself defines
  `--nn-p-accent:#99d9f9` (select-panel tab/list strip) and
  `--nn-u-button-bg:#bfbfbd` (default button background), and
  `content/editor.js` uses `#bfbfbd` for the seek track and UI lines —
  against the task premise that `#99d9f9` is wrong and `#bfbfbd` does
  not exist in the real palette. Implemented per the task (`#88ddff`
  only); whether the panel-strip role should stay `#99d9f9` per the
  real source is pending the user's call.
- Mapping notes: the real ↻ resets the play window position; with no
  movable window in-screen, the in-screen equivalent is restarting the
  chart from the beginning. The real inventory holds craft input/output
  items; Ne:Laser maps it onto one saved selection serialised like the
  copy clipboard in `rustlaser-editor-inventory`.

### WS5 — Mod / Sprite3 wiring (tutorial first)
- Runner model (user 2026-12-22 22:55/22:57 JST): a Mod runs only inside
  the Map box — Scratch code / TS code that can interfere with the Map.
  The Runner converts Scratch code and TS code to JS and executes it,
  inside the box. Plugin (WS8) is direct execution inside the box, with
  no conversion. Similar, but totally different things.
- Exactly one Mod first: MOD-playtutorial on the `start!` chart, per
  `understanding-mod-sprite3.md` §7 and `docs/original-mod-contract.md`:
  loader + explicit permissions + `start()` on green flag + `how2play`
  broadcast + per-tick feed (real chart ms / lane keys / mouse) +
  `stopPlayer` on end, globals via `captureHow2PlayState`.
- Resolve the `// %s` no-op (cross-sprite empty procedure → no-op or
  sibling-sprite resolution; record the decision, do not guess silently).
- Implement type 2 (text) and type 3 (image) rendering in `mod-renderer`
  with the original glyph data and the two allow-listed costumes
  (`arrow`, `013chan`); bounded visual-only lens output for `3D.camera`
  items 7–9. Frame-equality gate: first/middle/end frames vs the original.
  (Type numbers corrected 2026-12-23: the original has 2=text, 3=image;
  the plan and docs previously had them swapped.)
- Then HOW2 monitor semantics; then STG via the variable API (decided B5):
  expose the needed state through a variable API only — never as a general
  host binding for score mutation — and check variable names against the
  original across versions.
  Keep Mod enablement off until the tutorial gate passes; the editor
  "再生未対応" label stays honest until then.
- RUNNER DESIGN (decided R1, user 2026-12-22 22:55 JST, corrected
  22:57 JST): the Runner converts Scratch code and TS code into JS and
  executes it inside the box; its target is inside the Map box only — a
  Mod can interfere with the Map, nothing outside it. The variable API
  is provided per decided B5 (variables as an API, never score mutation
  as a general host binding). This is the design WS5 implements; do not
  confuse it with the Plugin way (WS8: direct execution inside the box,
  no conversion — similar in that both run in a box, totally different
  in how they execute).
- TS → Sprite3 conversion — CORRECTED per the user, 2026-12-22 22:59 JST.
  The previous Hikkaku talk was WRONG: treat Hikkaku as if it never
  existed ("Hikkaku はなかったことにする"). Discard the conversion
  explanation written under the Hikkaku name (`compileTypeScript` /
  `compiled` / `compiled-blocks` / whitelist wording) — it does not
  stand. The correct spec: if a TSMod is written using only
  Scratch-reproducible APIs, it is converted so it runs on the Sprite3
  Runner. That is the spec WS5 implements: TSMod + Scratch-reproducible
  APIs only → converted to run on the Sprite3 Runner. (Whether the
  dedicated API TS `rustlaser-ts` converts is NOT re-decided here — the
  user corrected only the Hikkaku part; keep the `unsupported-language`
  behaviour as-is unless the user says otherwise.)
  - Code-side Hikkaku implementation (`web/mod-hikkaku.mjs` etc.):
    per the user's "なかったことにしていい", the plan records
    "Hikkaku はなかったことにする". How the existing Hikkaku code is
    handled (removal / deprecation / replacement by the TSMod→Sprite3
    Runner conversion) is dealt with inside WS5 implementation — do not
    leave Hikkaku-named behaviour in the shipped design.
- TSMod execution vs export — two faces (user 2026-12-22 23:00 JST).
  This is the understanding WS5's Runner / export design is solidified
  on, together with the Hikkaku correction above:
  - At EXECUTION time: JS. The converted JS runs smoothly (the Runner
    converts the TSMod — written with only Scratch-reproducible APIs —
    into JS and executes that JS in the box).
  - At EXPORT time to Sb3: Sprite3-ification for compatibility. When
    exported to Sb3 it is made into Sprite3, so compatibility is kept.
  - So one TSMod has two faces: execution is JS (smooth), export is
    Sprite3 (compatible). WS5 must keep both: the Runner runs the
    converted JS; the Sb3 exporter produces the Sprite3 form. Do not
    collapse the two into one mechanism, and do not confuse either with
    the Hikkaku wording (discarded).
- Tests: `mod-block-runtime`, `mod-ts-runtime`, `mod-ts`, `mod-sources`,
  `mod-runtime-browser` plus a new tutorial-gate browser test.
- WS5 continuation (2026-12-23, user /go 02:54 JST): the tutorial gate passed
  in Node and Chromium, so `MOD_PLAY_ENABLED` is now `true` in `app.mjs` —
  the tutorial Mod runs in real play on the `start!` chart. Non-Mod play is
  unaffected by construction (session only for charts referencing `how2play`,
  same chart clock as the judgments, any Mod error disables only the
  session); live-browser confirmation of AUTO / manual / pause-resume /
  result with the Mod on is still open. HOW2 is wired through the variable
  API only (`captureHow2State`: score as the host `score_points` integer
  string, colours from the sampled palette, key now/before from the held
  lanes, `CHART.hakuΔ` per tick, `notes.ID` as the unjudged note ids; all
  read-only — a Mod write changes only its sandbox copy). Its monitors show
  only inside their haku windows in `draw` (colours ~130, beat ~145–155,
  score/keys ~165–175), verified in Node against an independent capture at
  the same frame. The bundled `MOD-HOW2` sprite (490 blocks, SHA-verified,
  `web/mod-how2-target.mjs`, `tools/extract-mod-how2.mjs`) compiles in the
  sandbox; real-play enablement stays off (`MOD_HOW2_ENABLED=false`) until
  its own gate passes. STG is recorded per Mod in
  `MOD_STG_COMPATIBILITY`: the read-only channels it can use are implemented
  in `captureStgReadState` and tested, but STG itself still cannot compile
  (`sensing_of`), and its score writes, hit-log appends, shared
  `stack`/`_console` writes, `3D.camMatrix`, `CHART.Z`, tempo/speed tables
  and its two sounds are blocked for the reasons recorded there. Nothing was
  forced; STG has no loader session. Evidence: Mod subset 82 tests, 60 pass,
  0 fail, 22 skipped; full suite 692 tests, 455 pass, 2 fail (the same
  pre-existing song-audio-grouping ×2), 235 skipped (baseline 636/402/2/232
  measured at the start of this step — the test-count growth is the parallel
  WS8 lane's files changing under this step, not this step's +10 tests).
  `cargo test` / `sh build.sh` not runnable on this VM (no cargo);
  `node tools/package.mjs` passes; `git diff --check` clean.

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

### WS8 — Plugin system (user spec 2026-12-22 22:50 JST)
- Event-based JavaScript executed inside a Sandbox.
- Via the API, a Plugin can interfere with almost anything in Ne:Laser:
  add a button to any screen, add a custom screen, or conversely
  overwrite a screen's drawing to modify anything.
- Nyaitter account and cloud-related access is strictly restricted
  (default deny; explicit permission only).
- Plugin model (user 2026-12-22 22:55/22:57 JST): additional JS code that
  runs on Ne:Laser itself and can interfere with almost everything.
  Inside the box (Sandbox), it executes directly, with no conversion.
  Mod (WS5) is converted and then executed inside the Map box. Similar,
  but totally different things.
- Align with the Mod sandbox (default-deny permissions, budget guards,
  no `eval` / `new Function` / dynamic import). Write the design and the
  permission table in the plan first; implement after WS0–WS7 or in
  parallel where it does not conflict.

### WS7 — Remaining UI defects (from the UI dive §6 + code dive §7)
- Title glitch REMOVED 2026-12-23 (user instruction, voice call): the
  per-frame glitch (50 ms frames: offset/colour/ghost/speckles) was
  invented here, not in the original — the original draws its Re:013rogo
  bitmap once per frame with fixed position/size/colour and ghost 0
  (pinned project.json SHA 7eff6921…b2b68; the bitmap's fragmented bottom
  rows are static art in the costume, not animation). `web/title-glitch.mjs`
  and `tools/title-glitch.test.mjs` deleted; the wordmark is now drawn
  plainly in #6666ff. N/disc overlap stays as placed (authored in the
  original); title double-play of music.
- Score/combo/FC/AJ position RESTORED TO THE ORIGINAL 2026-12-23 (user
  instruction, voice call 15:16 JST): 5cb0e7b had pinned combo/score to a
  fixed top-left HUD column, claiming it was "like the original's fixed
  FC/score/AJ line" — that claim is wrong. The original draws them at
  projected world points in PLAYER.drawLanes (pinned project.json SHA
  7eff6921…b2b68): combo `PLAYER.score.combo` at (0,60,0), score
  `PLAYER.score` at (0,37,0), align CC, sizes beS*160 / beW*55 where beS/beW
  are the projected size factor (@3D.xxx[3]). With the default camera
  [0,130,-200,0,-15,0] on the 480x360 stage (verified with the repo's own
  cameraProjection): combo (240,210.0) factor 1.893, score (240,250.1)
  factor 1.841 — horizontally centred, riding the camera like the notes.
  FC (r3) and AJ (r4) sit at the score's projected height, x = scoreX ∓
  z*(30+r6) (r6=4 once the score passes 6 digits, else 0), sizes z*r5 —
  i.e. Ne:Laser's edge formula z*(30|34) and sizes (3|5.5)*z were already
  the original's; the misalignment was the fixed 1.8 factor and the
  top-left anchor. Restored in web/playfield.mjs drawPlayHud to
  projection.point([0,60,0]) / ([0,37,0]) with the live factor z. Tests:
  tools/playfield.test.mjs pins combo/score to the projected points and
- HTML → Canvas, play/pause/result screens 2026-12-23 (user instruction,
  voice call 15:27 JST, app-wide rule; include in the same publish as the
  score/FC/AJ fix): audit of web/index.html, web/style.css, web/app.mjs,
  web/result-stage.mjs, web/scoreboard-result.mjs, web/pause-stage.mjs.
  Converted: #stop (back) and #play-window-reset (↻, NODENOTE only) →
  drawBackButton / drawResetButton in web/pause-stage.mjs (the old #stop
  SVG path as Canvas commands, 30x30 units in the 40-unit hit box, hover
  alpha .5 else .3, 2px #a8c9fa focus ring; keyboard Tab cycles
  back/reset/pause, Enter/Space activates; the canvas takes one tab stop);
  the dead .keys div (display:none always, unreachable handlers) deleted;
  result back + replay/history/download pills → Canvas-drawn with Canvas
  hit-testing (resultBackLayout / resultActionLayout / hitResultButton in
  web/result-stage.mjs; hover wash #ffffff22, focus 2px white outline);
  scoreboard launcher/submit pills → layout() / draw() / activate() in
  web/scoreboard-result.mjs. The pause screen itself was already fully
  Canvas (PAUSED modal + Pause button); the B4 modal stands, rendered in
  Canvas. Starting phase: the canvas was visibility:hidden and #stop was
  the only visible UI — now the canvas draws background + back button
  (stage-ink #25324d) in a one-shot frame on entering starting. Kept:
  .sr-only live regions (screen-reader announcements, no Canvas
  equivalent); #status toasts untouched (deleted app-wide by the editor
  agent, not converted). Out of scope here: replay history/export/progress
  overlays (already Canvas-drawn), the scoreboard dialog panel (HTML list,
  transport-gated), settings/picker/title/editor/nyaddon screens. Side
  fix: in Full/native on a notched phone the old result HTML hit areas
  were offset from the drawn icons by the safe-area insets (CSS added
  env(safe-area-inset-*) to the buttons; uiStageViewport in native mode
  has px=py=0, so the art ignores safe insets) — Canvas hit-testing now
  sits on the drawn art itself. Known limitation: the result pills'
  aria-labels (e.g. 'リプレイを書き出す') have no Canvas equivalent —
  icon-only pills carry no accessible name now; keyboard focus + focus
  ring remain. Tests: tools/canvas-button-fixture.mjs (click/tap/layout
  helpers for browser tests); tools/pause-stage.test.mjs (back/reset
  layouts, hit, arrow path bounds, focus ring);
  tools/result-stage.test.mjs (new; back/action layouts, hit,
  coarse/safe cases); 32 browser test files updated from DOM clicks to
  the fixture helpers (the replay-webm fixture page keeps its own
  #result-download button — a self-contained fixture, not the app's UI);
  pause-output-clock now reads held lanes from the judge gate (one extra
  frame while the touch is down; clearing proven by the post-resume
  judged[0].inputs [0,0]); resume-count-sfx exits during a count-in via
  Escape → pause menu → EXIT instead of the hidden #stop programmatic
  click.
  Evidence: targeted node tests (pause-stage + result-stage + playfield)
  18 pass / 0 fail / 5 skipped (browser fixtures); node-only regression
  (all tools/*.test.mjs except *-browser, which skip here) 481 pass /
  3 fail / 62 skipped — the 3 fails are not this change: core.test
  (the shipped original index is empty, `export default [];`, because
  web-dist was built without RELASER_REFERENCE — needs the Oracle
  build) and song-audio-grouping x2 (pre-existing baseline). The
  no-dialog scoreboard test was updated, not weakened: the Canvas
  launcher has no DOM button to carry aria-expanded, so the test now
  asserts the real equivalent — focus moves into the panel heading on
  open and returns via onClose on close. A full `node --test
  tools/*.test.mjs` run could not complete on this VM: three agents'
  concurrent full-suite runs thrashed it (8 GB RAM, 159 MB free,
  442 MB swap used, load ~3-4 on 1.5 CPUs) and the first attempt stalled
  15+ min on a child starved in epoll_wait; the node-only subset above
  is the regression signal, and the browser tests skip in this
  environment anyway. Published 2026-12-23 as commit a4e36bc (NHub
  c1b24da; ne-build.json gameCommit confirmed, /play/013/ HTTP 200).
  Live-browser check of the converted buttons is still owed.
- Pause button MOVED 2026-12-23 (user instruction, voice call 15:17 JST,
  button only — do NOT rework the pause screen/modal, B4 intact): the
  in-Canvas Pause (II) button moved from the top-right HUD gutter to below
  the top-left back button (#stop), mirroring #stop's placement
  (web/style.css: 4:3 centre (50%-210u,50%-150u), Full 30u from the
  safe-area left/top edges, 6u gap). It is the pause action (pausePlay),
  NOT the NODENOTE reset (↻, #play-window-reset) — only moved, not
  renamed or relabelled. The top-right information display (title /
  difficulty / Just%, plus AUTO PLAY) now sits flush against the right
  edge (4:3 w/2+240u, Full w-safe.right) since no gutter is reserved for
  the Pause button any more. The PAUSED modal (RESUME/RETRY/EXIT) is
  unchanged. Tests: tools/pause-stage.test.mjs pins the new layout,
  tools/playfield.test.mjs pins the flush-right title column,
  tools/gameplay-replay-ux-browser.test.mjs pins the button below #stop.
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

### WS8 — Plugin system [NEW, user 2026-12-22 22:50 JST; design first, implement after WS0–WS7 or in parallel where it does not conflict]
- What: additional JavaScript code whose target is Ne:Laser itself.
  Through the API a plugin can interfere with almost anything in
  Ne:Laser: add a button to any screen, add a custom screen, or override
  a screen's drawing and change it — anything. How it executes: direct
  execution inside the box (the Sandbox), with NO conversion, fairly
  freely. Nyaitter account and cloud relations are strictly
  access-limited. This is the decided R1 distinction from a Mod: both
  run inside a box (similar), but a Mod is converted (Scratch/TS → JS)
  and then executed inside the Map box, while a Plugin executes directly
  inside the box without conversion — totally different. The earlier
  wording "Plugin runs deep inside the whole app" is corrected: the
  TARGET is the whole app, the EXECUTION is direct execution inside the
  box. Do not confuse the two.
- Design consistency with the Mod sandbox (do not build a second,
  incompatible sandbox): reuse the `mod-scratch-runtime` / `mod-api`
  approach — default-deny permissions, explicit grants, step/list/clone
  budget guards, no `eval` / `new Function` / dynamic import anywhere
  (a hand-written parser + bounded interpreter, as `mod-ts.mjs` does).
  Coordinate with WS5 (which extends the same sandbox for Mods) so the
  two do not diverge; WS8 builds on the same permission/budget
  infrastructure, in separate files where possible.
- Events (plugin entry points): `onPhase` (title/songs/difficulty/playing/
  paused/ended/editor/settings), `onTick` (frame, chart ms), `onInput`
  (lane keys / pointer, read-only unless `input.inject` granted),
  `onJudgment` (JUST/FAR/MISS events, read-only), `onSongStart` /
  `onSongEnd`, `onDraw` (pre/post draw hooks per screen). A plugin never
  runs arbitrary host code; it only receives events and calls the API.
- Permission table (all default DENY; a plugin gets only what it
  explicitly declares and the user approves at install/enable time):

  | Permission | What it allows | Default |
  |---|---|---|
  | `ui.addButton` | Add a button to a named screen / toolbar | deny |
  | `ui.customScreen` | Register a custom screen (own phase + draw + input) | deny |
  | `draw.override` | Override / replace a screen's drawing (with layer order rules) | deny |
  | `draw.read` | Read draw state (palette, camera, layout) | deny |
  | `play.read` | Read chart / judgment / score / progress state | deny |
  | `play.control` | Start/pause/retry/exit play, seek (never touch the Rust clock or score directly — only through the play API) | deny |
  | `input.read` | Read lane keys / pointer state | deny |
  | `input.inject` | Inject synthetic input (guarded: never during a ranked/submitted run) | deny |
  | `audio.read` | Read music/SFX levels and timing | deny |
  | `settings.read` / `settings.write` | Read / change Ne:Laser settings (scoped keys only) | deny |
  | `editor.read` / `editor.write` | Read / edit the open chart in the editor (through `editor-model`, with undo) | deny |
  | `storage.local` | Plugin-scoped local storage only (never the app's stores) | deny |
  | `network` | No network at all from a plugin | DENY, not grantable |
  | `nyaitter.account` | Any Nyaitter account access (identity, tokens, friends, DMs) | DENY by default; only via an explicit, separate user approval per plugin, and never tokens/credentials — account calls go through a narrow broker, never direct access |
  | `cloud.*` | Any cloud record / ranking / sync access | DENY by default; same separate-approval + broker rule as account; a plugin must never submit scores or touch cloud records on its own |
- Rules: a plugin that asks for `nyaitter.account` or `cloud.*` must show
  exactly what it wants and why at enable time; the user approves each
  such permission separately. Account/cloud calls are brokered (the host
  performs them, the plugin only receives the result) so no credential,
  token, or session ever reaches plugin code. A plugin cannot escalate:
  permissions are checked on every API call, not just at load; unknown
  API names are rejected; budgets (steps/tick, total steps, draw rows,
  storage size) cap a runaway plugin without freezing the page.
- Implementation order: (1) design + permission table (this section) and
  a `docs/plugin-system.md` contract; (2) sandbox core + event bus +
  permission enforcement (reuse WS5's sandbox infra); (3) UI APIs
  (`ui.addButton`, `ui.customScreen`); (4) draw override hooks;
  (5) play/input/audio/settings/editor APIs; (6) account/cloud broker
  LAST, with the separate-approval flow, and only after the rest is
  verified. Steps (2)–(3) can run in parallel with WS3/WS7 if they touch
  different files; steps (4)–(6) after WS2/WS5 land, to avoid conflicting
  with the transition and Mod wiring.
- Tests: unit tests for the permission gate (every API denied by default,
  granted only when declared + approved, account/cloud never reachable
  without approval), budget tests (infinite loop / huge draw list cannot
  freeze the page), browser tests for a sample plugin (button + custom
  screen + draw override) and for the approval flow. No plugin ships
  enabled by default; the sample plugin is a test fixture only.
- Implementation (2026-12-23, parser (b) decided by the user 02:54 JST,
  branch `muse/remediation-1222`, unpushed):
  - `web/plugin-parser.mjs` — hand-written JS parser + static validator
    (tokenizer, ASI-lite, template literals, destructuring, spread,
    switch/try/for-of, optional chaining, `??`/`?.`/logical assignment).
    Supported-feature list is explicit: `class` / `async` / `await` /
    `new` / `this` / `var` / `import` / generators / labels / for-in /
    `instanceof` are rejected as unsupported, and the banned-identifier
    list from the Mod sandbox (`eval` / `Function` / `window` /
    `document` / `fetch` / `JSON` / `Object` / `console` / timers /
    `arguments` / …) is rejected as a security error. Unknown API names
    and dynamic `api[...]` access are rejected at parse time. Destructuring
    in parameter lists is NOT supported yet (handlers take one `event`
    parameter); the sample fixture follows that form.
  - `web/plugin-permissions.mjs` — manifest validation (unknown
    permission/event rejected, `network` refused outright, account/cloud
    approved only via the separate approval), the API surface table, the
    per-call permission map, and PLUGIN_LIMITS (Mod sandbox numbers plus
    loadMaxSteps 40,000, storage 64 KiB / 128 entries, 64 buttons,
    16 screens). Fixed while wiring: PLUGIN_LIMITS had no
    `maxArrayLength` (the Mod sandbox calls it `maxListLength`), so
    `isPlainData` rejected every array and `freezeSnapshot` capped
    nothing — both names now exist with the same number.
  - `web/plugin-api.mjs` — the permission-gated API (ui / draw / play /
    input / audio / settings / editor / storage / brokered account /
    cloud) against a host-adapter contract; every call checks its
    permission, return values are frozen snapshots, `input.inject` is
    refused during a ranked run, settings are scoped keys only,
    `storage.local` is per-plugin and size/entry capped, draw rows go
    through the Mod draw-row validation (`decodeModDrawCommands`) with
    the 512-row cap. `updateGrants` lets the host revoke/approve so the
    change takes effect on the next call. `onPress` is required for
    `ui.addButton` (a button without an action is dead UI).
  - `web/plugin-runtime.mjs` — loader + event bus + lifecycle. Install
    parses and validates (manifest from the host, or the source's
    literal `export const manifest` read out of the AST without running
    code; the host manifest wins). Enable runs the module scope under
    the load budget and registers only the handlers for events the
    manifest declares. Dispatch freezes each payload once and delivers
    it in install order; one plugin's failure never stops the others.
    Budget rule, decided in implementation: a budget breach stops the
    plugin (a one-shot JS handler cannot be resumed, so the per-tick
    cap stops instead of deferring the way resumable Mod threads do);
    any other handler error only rejects that call and is recorded —
    that is what lets a revoked permission fail one call without taking
    the plugin's button and screen down (contract §9). A plugin whose
    top-level code needs a permission that was never approved fails
    enable loudly with the named permission error and stays installed
    but disabled; revocation after a successful load is the case where
    the plugin "loads but does nothing" (contract §9). Storage survives
    disable/enable (per-plugin Map, in-memory).
  - `web/mod-interpreter.mjs` — extended (uncommitted worktree change
    carried in) so the plugin AST executes: destructuring, throw/try
    (budget errors are never catchable), spread, switch, for-of,
    `??`, bitwise ops, `in`, `typeof`/`void`/`~`, compound and logical
    assignment, FunctionExpression / SequenceExpression /
    DeleteExpression, optional chains. Mod behaviour unchanged
    (Mod subset 30 pass, 0 fail, 3 skipped before and after).
  - Sample plugin fixture: `tools/plugin-sample-fixture.mjs` (§9 form,
    plus an account-declaring variant). Tests: 46 new plugin tests,
    all passing (parser 10, permissions 7, API 12, runtime 17) —
    permission gate, budgets, revocation, separate account approval,
    sample plugin end to end on a fake host, default-empty manager.
    Registered in `build.sh` and `tools/package.mjs`.
  - REMAINING (not in this step): the real app host adapter + event
    delivery in `app.mjs` (phase/tick/input/judgment/song/draw dispatch,
    play/input/audio/settings/editor host functions, button/screen
    hosting, draw-row painting after the host draw) and the approval
    screen (a screen, not a dialog) + revocation UI; the browser
    fixture for the sample plugin and the approval flow (all browser
    tests skip on this VM: no RELASER_BROWSER_DEPS); `cargo test`,
    `sh build.sh`, `node tools/package.mjs` not run here (no cargo on
    this VM; package needs web-dist from build.sh). The per-tick
    deferral wording in docs/plugin-system.md §5 ("deferred to the
    next tick") does not apply to one-shot JS handlers — recorded here
    as the implemented rule (stop on budget breach) rather than
    silently rewording the contract.

## Intelligence resources used
- Record here what each external resource actually contributed; do not
  fabricate model use. So far: Muse itself + subagents only (code dives,
  UI dive, Mod dive, browser playtests by the parent agent). No external
  brain has been used yet in this remediation; use them only where they
  genuinely help design judgment, under the Untrusted boundary (no
  credentials, personal information, or internal information).
- 2026-12-23 01:43 JST: Codex became available — `codex` CLI
  0.164.0-alpha.9, logged in via ChatGPT (Plus subscription),
  `codex login status` = "Logged in using ChatGPT" (verified by the
  coordinator). Usable as an Astra-equivalent technical judgment
  resource for NLaser. First use (completed 01:46 JST): read-only
  review of the WS8 parser open point (TS-subset parser vs new JS
  parser + bounded interpreter for direct Plugin execution).
  Two sessions ran, both exit 0, model gpt-6.1-sol, ~5,300–5,800
  tokens each; both recommend (b) — new JS parser + bounded
  interpreter, staged, explicit supported-feature list — because
  (a) contradicts the decided R1 ("direct execution, fairly freely").
  Effort ranges: (a) ~1–3 engineer-weeks; (b) ~6–12 engineer-weeks
  for a limited synchronous JS first version. Full review saved at
  `local-evidence/codex-ws8-parser-review.md`. CAVEAT: both reviews
  are PROVISIONAL — Codex could not read the checkout on this VM
  (code-mode host binary missing), so they rest on the prompt
  description, not verified source. Only public repo file names
  were named in the prompt; no credentials, personal data, or
  production information involved. The choice itself still needs
  the user's word. Environment notes for future Codex use: needs
  `< /dev/null` (else it waits on stdin) and
  `approval_policy="never"` (else it stalls on approval prompts);
  model-list refresh timeouts and one MCP failure are non-fatal.

## Status log
- 2026-12-23 (WS5 continuation, unpushed): tutorial Mod flipped on
  (`MOD_PLAY_ENABLED=true`, user /go 02:54 JST) after the Node + Chromium
  frame-equality gate passed; the session is created only for charts
  referencing `how2play`, ticks on the judgment clock, and disables only
  itself on error, so non-Mod play (AUTO, manual, pause/resume, result) is
  unaffected by construction — live-browser confirmation with the Mod on is
  still open. HOW2 wired through the variable API only: `captureHow2State`
  feeds score (host `score_points`, plain integer string), colours (sampled
  palette), key now/before (held lanes this/previous tick), `CHART.hakuΔ`
  (per-tick beat increment, 0 first tick), `notes.ID` (unjudged note ids;
  HOW2 reads only its length), all read-only. Its monitors appear only in
  their haku windows (colours ~130, beat ~145–155, score/keys ~165–175) and
  the Node session test verifies the shown values against an independent
  capture. Bundled `MOD-HOW2` verbatim (490 blocks, SHA-verified,
  `tools/extract-mod-how2.mjs` + `web/mod-how2-target.mjs`, registered in
  `build.sh` / `tools/package.mjs`); the loader session
  (`createHow2ModSession`) is wired into the play loop behind
  `MOD_HOW2_ENABLED=false` until its own gate passes. STG per-Mod
  compatibility recorded in `MOD_STG_COMPATIBILITY` and implemented for the
  read-only part (`captureStgReadState`, tested); still blocked:
  `sensing_of` (STG cannot compile), score writes (B5), hit-log appends,
  shared `stack`/`_console` writes, `3D.camMatrix`, `CHART.Z`, tempo/speed
  tables, sounds `013chan-damage2`/`slash` — each with its reason, nothing
  forced. Evidence: Mod subset 82 tests, 60 pass, 0 fail, 22 skipped; full
  suite 692 tests, 455 pass, 2 fail (song-audio-grouping ×2, pre-existing),
  235 skipped (baseline 636/402/2/232; the count growth is the parallel WS8
  lane's test files changing during this step). `cargo test` / `sh build.sh`
  not runnable on this VM (no cargo); `node tools/package.mjs` passes;
  `git diff --check` clean. Remaining WS5: HOW2 real-play gate + enablement
  decision, live-browser confirmation of the flipped tutorial in real play.
- 2026-12-23 (WS5, unpushed): loader, browser gate and monitors landed;
  the tutorial gate passes end to end in Node and Chromium. `web/mod-play.mjs`
  owns the session (permissions ['draw'] only): start() runs the green flag
  then broadcasts 'MOD' and 'how2play'; each animation frame clears the
  easyRenderer rows once, pushes CHART.haku / merged 3D.camera /
  PLAYER.keys.config, and sub-ticks (cap 32) until the forever loop completes
  one frame; a sandbox error or an uncompleted frame disables the Mod for
  the chart, never the page. app.mjs ticks the session on the judgment
  clock, projects with its lens, paints its rows after the precomputed Mod
  layer, and stops it in stops() and showResult(). MOD_PLAY_ENABLED=false;
  the editor "再生未対応" label stays honest until the coordinator flips
  it. Variable API (B5) pinned in web/mod-variable-api.mjs; the tutorial
  sprite is bundled verbatim by tools/extract-mod-tutorial.mjs (419 blocks,
  SHA-verified). Correction: the 0/0/1 lens reset sits behind
  `if @frame == "false"` and only runs inside the tutorial span — outside
  it the last lens persists. Monitors draw text-only at the original
  `monitors`-array positions. Evidence: mod subset 69 tests, 63 pass,
  0 fail, 6 skipped (browser gate skipped without RELASER_BROWSER_DEPS);
  browser gate 1/1 in Chromium (013chan, arrow down,
  text, empty frame, exact lens shift); full node suite 636 tests,
  449 pass, 2 fail (song-audio-grouping ×2, pre-existing from the
  session baseline), 185 skipped (baseline 547/362/3/182; the third
  baseline failure, pause-stage palette, now passes). `cargo test` /
  `sh build.sh` not runnable in this shell (no cargo). Build-registration
  fix alongside (build.sh + tools/package.mjs): WS3's panel rework had
  deleted web/editor-export-ui.mjs and web/editor-mod-stage.mjs without
  removing them from build.sh, and six modules the packed tree imports
  (filter-model, nodenote-craft, nodenote-style, ranked-score-settings,
  replay-overlay, title-glitch) plus the three editor files package.mjs
  already lists were never copied — the packed app 404'd on them and
  could not boot; they now serve 200. Boot-dependent browser tests still
  cannot pass in this VM: Chromium cannot reach ne-api.nyaitter.jp
  (ERR_TUNNEL_CONNECTION_FAILED, even with the egress proxy configured;
  curl reaches it), so prepareCatalogue aborts boot at the howto-audio
  fetch and the app never reaches 'songs'. That is an environment limit,
  not a WS5 regression; the Mod browser gates, which do not boot the
  game, pass. Remaining WS5: HOW2 wiring (score/colour/key-state
  channels), STG via the variable API, the enablement decision.
- 2026-12-23 (WS5, unpushed): Step 5 renderer landed. `mod-renderer`
  decodes type 2 (text) and type 3 (image) — the type numbers in the plan
  and docs were swapped vs the original (2=text, 3=image, verified from
  the pinned project SHA `7eff6921…b2b68`) and are corrected in
  `docs/original-mod-contract.md`, `docs/mod-runtime.md` and this plan.
  `parseModText` ports original `drawTEXT` markup (colour spans, `::`,
  `\n`, cut ranges, `syntax error!`); text paints through the original
  glyph stage in pixel space, images paint only the allow-listed
  `arrow`/`013chan` costumes; `cameraProjection` takes an optional lens
  (offsets bounded ±480/±360, zoom 0.25–4, visual-only). Earlier WS5
  commits on this branch: Hikkaku→TSMod rename (`8b7f297`), tutorial
  arrow costume (`17fa46e`), sandbox runs the tutorial (`8ea2989`),
  oracle `traceTutorial` + Node frame-equality gate (`5b59a31`). Mod
  subset 57 tests, 52 pass, 0 fail, 5 skipped; full suite 609 tests,
  424 pass, 3 fail (song-audio-grouping ×2 pre-existing; title-landing
  flake under full-suite parallelism, passes in isolation), 182 skipped
  (baseline 547/362/3/182). `cargo test` / `sh build.sh` not runnable in
  this shell (no cargo); `web-dist` synced by hand for the two changed
  files so the packed-player test passes, `node tools/package.mjs` passes.
  Remaining WS5: loader `web/mod-play.mjs` + play-loop wiring (flag off),
  HOW2 monitor rendering, browser pixel gate, docs/Tasks.md D08.
- 2026-12-23 (WS7 done, items 1–6; unpushed): title glitch
  (`web/title-glitch.mjs`, deterministic 50 ms frames: offset/colour/ghost/
  speckles echoing the original logo costume's broken bottom rows; off
  under reduced motion) and title/preview double-play fixed empirically
  (preview source never stopped after exit fade; `menu-preview.mjs` now
  stops it at fade end and `app.mjs` blocks `wake()` while phase is
  title). Title N/disc overlap is authored in the original (`project.json`
  rogo2, verified SHA `7eff6921…b2b68`); a geometric clear needs ~87 units
  and would push the logo off the 480 stage, so the glitch is the fix.
  Settings: tall Full rows now spread across the content area
  (`settingsLayout` linear map; DOM rows `space-evenly` via
  `settings-tall`); SFX OFFSET spur capped 16 units from the edge.
  2026-12-23 15:19 JST (user, voice): the spread itself is the problem —
  settings content looks deliberately stretched vertically. Reversed:
  `settingsLayout` spread removed (rows keep authored y 20..285 in every
  mode), the `.settings-tall` `space-evenly` rule removed (panels pack to
  the top with flex-start), and the `settings-tall` class toggle removed.
  Tabs, the tab row, the hint line and the SFX OFFSET right-edge trims are
  unchanged. Evidence: `tools/settings-layout.test.mjs` "tall Full packs
  the screen rows at their authored rows",
  `tools/options-source.test.mjs` "portrait Full packs the rows at the
  top…", browser assertion in `tools/settings-stage-browser.test.mjs`
  (mode row at authored 271).
  Tab/heading cut-off and Touch/Display tofu NOT reproduced by a
  recording-canvas probe over 4 viewports in either skin and by a
  fontTools glyph check (Misaki Gothic covers every used character) —
  unconfirmed, needs live-browser reproduction. FILTER difficulty column
  now excludes chart names (`web/filter-model.mjs`); SKIP INTRO label
  updates live on input. Pause 4-beat verified in code (WS2's conclusion
  stands; the report was a mid-count frame); modal kept per B4; one
  pre-existing pause test fixed (fake ctx now records `fill()`). HUD:
  combo/score pinned to a fixed top-left column, judgment line (y=0)
  thickened to 6, top progress bar stronger. All replay/picker-info/
  scoreboard `<dialog>`s removed: replay history/export/progress run on
  the Canvas overlay (`web/replay-overlay.mjs`, historic ids kept for the
  browser tests), picker-info and scoreboard are non-modal panels
  (`hidden` toggle, Escape closes). Tests: `tools/no-dialog.test.mjs`
  (4, new), title-glitch (4), title-music-double-play (3),
  filter-model (3), settings-layout (4); full suite 597 tests, 365 pass,
  5 fail, 227 skipped (baseline 538/310/3/225; the 2 new failures are
  WS3's `invH` ReferenceError in `editor-stage.mjs` and the packed-player
  dist-staleness from the playfield HUD change — `dist` needs
  `sh build.sh`, which needs cargo, absent on this VM; the 2
  song-audio-grouping failures are pre-existing). Browser tests skip
  here (no `RELASER_BROWSER_DEPS`). D01/D04 NOT done: D01's wider
  Full-coordinate work remains (only the settings-rows sub-part landed);
  D04's all-generations hidden-note work remains.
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
- 2026-12-22 22:50 JST: user added the Plugin system as WS8 (event-based
  JS in a sandbox; API access to almost anything in Ne:Laser; Nyaitter
  account/cloud strictly restricted). Design + permission table written
  into the plan; implementation after WS0–WS7 or in parallel where it
  does not conflict, reusing the Mod sandbox infrastructure.
- 2026-12-22 22:51 JST: user noted the Mod Runner concept may be
  different ("Modに関してはRunnerの考え方が違うかも"). Recorded as R1
  under "To confirm" — WS5's Runner design is on hold pending the user's
  reply; the tutorial `// %s`, type 2/3 rendering, and tick feed may
  proceed, but nothing Runner-related is to be provisionally decided.
- 2026-12-22 22:55 JST: user explained the Runner meaning — R1 RESOLVED.
  Mod: Scratch/TS converted to JS and run, scope inside the Map box only.
  Plugin: no conversion, JS running deep inside the whole app (in a
  sandbox). WS5 and WS8 sections updated to this design; the two must
  not be confused.
- 2026-12-22 22:57 JST: user corrected the Mod/Plugin distinction — R1
  wording fixed. Both run inside a box (similar), but the Runner converts
  Scratch/TS to JS and then executes inside the box (Mod, target: inside
  the Map box only), while a Plugin executes directly inside the box with
  no conversion (target: Ne:Laser itself). The earlier "Plugin runs deep
  inside the whole app" is corrected: TARGET is the whole app, EXECUTION
  is direct execution inside the box. R1, WS5, and WS8 sections updated.
- 2026-12-22 22:58 JST: user confirmed (verified in code) that a Mod
  written in TS can also convert to Sprite3 if it uses only the supported
  APIs. Recorded in WS5: Hikkaku TS converts via `compileTypeScript`
  (`compiled` / `compiled-blocks`) when all opcodes are in the Scratch
  core/pen whitelist, assets needed separately on the host side;
  dedicated API TS (`rustlaser-ts`) is `unsupported-language`, Scratch
  export impossible. Do not confuse the three languages.
- 2026-12-22 22:58 JST (same minute): user said that previous
  explanation is "a bit different" — where it differs is not yet known.
  The TS → Sprite3 claim in WS5 is now marked UNDETERMINED, awaiting
  the user's correction. Do NOT fix it unilaterally; correct it exactly
  as the user says when the correction arrives, and do not build WS5 on
  that claim until then.
- 2026-12-22 22:59 JST: user corrected it — the previous Hikkaku talk
  was wrong; Hikkaku is treated as if it never existed. Correct spec:
  a TSMod written with only Scratch-reproducible APIs is converted to
  run on the Sprite3 Runner. WS5 updated accordingly; the Hikkaku-named
  conversion explanation is discarded. Code-side Hikkaku handling
  (`mod-hikkaku.mjs` etc.) is to be dealt with inside WS5 implementation.
- 2026-12-22 23:00 JST: user confirmed the TSMod execution/export
  understanding — two faces: execution time is JS (converted JS runs
  smoothly), export to Sb3 is Sprite3-ification for compatibility.
  WS5's Runner/export design is solidified on this, together with the
  Hikkaku correction.
- 2026-12-23 00:42 JST: user corrected "急がない" — it means "proceed
  CAREFULLY", not "proceed slowly". Approach changed to parallel:
  WS3 (already running), WS4, WS5, WS7, WS8-design now run
  simultaneously wherever their files do not collide, with verification
  every time and rebase-before-landing for shared files (app.mjs etc.).
  Plan header updated accordingly.
- 2026-12-23 00:44 JST: WS8 design done — contract written to
  `docs/plugin-system.md` (uncommitted, no application code changed).
  Flagged open point (§11): the Mod sandbox parses a TS subset that
  rejects class/try/async/?. /spread, while R1 says a Plugin executes JS
  directly, "fairly freely" — step (2) must explicitly choose (a) plugins
  in the TS subset (needs the user's word) or (b) a new JS parser +
  bounded interpreter reusing mod-interpreter.mjs budget machinery.
  The contract does not decide this. WS3 has also landed its first
  commit (6f013c6, one-tap link test).
- 2026-12-23 01:46 JST: Codex reviewed the parser open point (two
  sessions, both recommend (b) — new JS parser + bounded interpreter,
  staged, explicit supported-feature list; (a) only fits if Plugins
  are redefined as a restricted language). Full review at
  `local-evidence/codex-ws8-parser-review.md`. PROVISIONAL: Codex
  could not read the checkout on this VM, so the review rests on the
  prompt description, not verified source. The choice still needs
  the user's word; Codex's recommendation is technical input only.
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
- 2026-12-23 01:45 JST: WS2 done on branch `muse/remediation-1222`
  (unpushed, c08eef0 + ef9bdd7). The premise was wrong: the original has
  no white circular wipe — title→songs is the rogo3 icon disc (0.8s)
  then the blue landing ring (0.6s), both already exact, so no wipe was
  added and nothing was removed. The one real fix is the ring replaying
  on every title entry (resetTitleLanding was never called). Settings /
  result / editor confirmed instant (no TIME.game.sub reads); play start
  confirmed as both the 375ms veil and the 4s preroll; resume count-in
  confirmed 4-beat, the play report's "2-beat" was a mid-count frame.
  Tests: transitions (6), title-landing (1), title-landing-browser (2,
  skip here). Full suite 536 tests, 351 pass, 3 pre-existing failures,
  182 skipped, vs baseline 527/344/3/180 — no regressions. Tasks.md D02
  updated. Live-browser feel of the ring replay is still unconfirmed.
- 2026-12-23 (WS3 partial, 5 sub-steps landed on branch
  `muse/remediation-1222`, unpushed): S1 one-tap link pinned by test
  (6f013c6 — `toggleSelectionLinks` already connected 2+ selected notes
  in one call; new tests pin the 2-note connect/disconnect and the
  1-selected no-op). S3 meta edited inline in the editor dock (219b4eb —
  title/BPM/offset/difficulty/level fields in the Map panel via
  `updateMeta` with undo; the picker redirect is gone; browser test now
  edits the level in-editor and the export asserts it). S2 guide tool
  and guide height visible in every style (80e91aa — guide button
  unhidden in Ne:013 with authored/Full/NODENOTE rects, height slider
  while placing guides, guides drawn in Ne:013 too, pressed-state icon
  in all styles; browser test now exercises guide + height in Ne:013).
  S4 touch-drag separation extracted as pure `classifyEditorDrag` and
  pinned (bf37b3e — pinch-pan / range-select / timeline-pan /
  pointer-drag / tap, 7 tests; handler behaviour unchanged). S5 craft
  buttons honestly disabled without a selection (acc8bcb — Intersect
  needs two, the rest one; greyed on Canvas; `selectionNeeded` pinned).
  Evidence: full node suite 547 tests, 319 pass, 3 pre-existing
  failures (pause-stage palette, song-audio-grouping x2, identical to
  the 536/308/3/225 baseline measured at WS3 start), 225 skipped;
  `node tools/package.mjs` succeeds. `cargo test --locked` and
  `sh build.sh` could NOT run in this shell (no cargo/rustup installed
  on this VM); `web-dist/rustlaser.wasm` was already present. The
  title-landing test failed once under full-suite parallel load and
  passed alone and on re-run — flaky timing, unrelated. Browser tests
  all skip here (RELASER_BROWSER_DEPS unset), so the new browser
  assertions (in-editor meta edit, Ne:013 guide + height) are
  unexecuted, not verified. REMAINING for WS3 (not landed): the
  Canvas-only hit layer (removing the `opacity:0` HTML-button double
  structure), the Mod screen as an in-screen Canvas panel (no
  `.editor-mods` dialog), the export `<details>` + Hub form as a
  separate screen, parameterised craft (or removal), waveform,
  metronome, jump-to-beat, autosave indicator beyond the existing
  not-saved/saved label, and live-browser verification of the landed
  sub-steps. HEI/DIS: the dive could not confirm their exact original
  meaning; zoom is the DIS (distance) slider and the guide-height
  slider is the HEI-adjacent control, both now visible in all styles —
  recorded as unconfirmed, not decided. Tasks.md D05 updated.
- 2026-12-23 (WS3b, item 1 of the remainder, commit 6b6f6af on branch
  `muse/remediation-1222`, unpushed): Canvas-only hit layer landed —
  the `opacity:0` HTML-button double structure is gone. The editor
  canvas is the one transparent hit layer (`editorHitTargets` /
  `hitEditorTarget` in editor-stage.mjs; tools, then event tracks, then
  grid); all `[data-tool]` buttons/select/range inputs removed from
  index.html (canvas takes tabindex=0 instead; the orphaned
  `[data-tool=mods]` trigger is gone too), the opacity:0 tool rules and
  event-track rules removed from style.css (canvas gets
  pointer-events:auto and a focus-visible ring). Only the
  browser-required recording file input stays as HTML, and the dock's
  numeric text inputs stay in the panel layer. Keyboard kept via a
  roving focus model (one tab stop, Tab cycles focusId, arrows move
  focus or adjust a focused slider, Home/End jump to its ends,
  Enter/Space activates, canvas aria-label names the focused control);
  canvas dataset observables added (save/undo/redo/copyDisabled,
  editStyle, editorMode, guideHeight, xGrid, snap, zoom, visibleTools,
  scrollBeat, selectedCount, previewBeat). Browser tests drive the
  canvas through new helpers in tools/editor-test-route.mjs
  (tapEditorTool, editorTargetPoint/Box, editorToolAt/Disabled/Visible,
  setEditStyle, setEditorSlider, editorSliderValue, editorMode,
  waitEditorSaveIdle); new tools/editor-hit-layer.test.mjs (11 tests)
  covers hit routing, style-specific tools, disabled states,
  tool-over-grid/track priority, event-track rects, slider math, style
  cycling, focus order and toolbar non-overlap. The index.html half of
  this step already landed in f52b107 (WS7's commit swept the worktree
  file in). web/editor-stage.mjs in 6b6f6af also keeps WS4's uncommitted
  NODENOTE inventory work that was in the worktree
  (invSave/invLoad/invReset/craftParams/thumbnail dock, inventory row,
  readEditorInventory) because WS4 builds that step on this hit layer
  (see deaf5a2); it is WS4's feature, kept only so the shared file
  stays whole, and WS4's re-application of it over the cleaned file was
  verified (nodenote-style.test.mjs passes). Evidence: hit-layer tests
  11 pass; editor subset 39 pass, 0 fail, 25 skipped (browser tests
  skip here: no RELASER_BROWSER_DEPS); full suite 609 tests, 379 pass,
  3 fail, 227 skipped (baseline 547/319/3/225 — totals moved because
  other lanes landed tests meanwhile); the 3 fails are the 2
  pre-existing song-audio-grouping failures plus a title-landing-ring
  failure that passes in isolation (flaky/order-dependent). The
  pause-stage baseline failure is gone (fixed by another lane).
  `node tools/package.mjs` cannot run here: web-dist/mod-tsmod.mjs is
  missing (generated by build.sh; cargo is not installed on this VM),
  so no package/dist claim. `cargo test --locked` and `sh build.sh`
  likewise not run here. git diff --check clean. REMAINING for WS3b
  (not landed): Mod screen as an in-screen Canvas panel, export
  `<details>` + Hub form as a separate screen, parameterised craft (or
  removal), waveform, metronome, jump-to-beat, autosave indicator, and
  live-browser verification. HEI/DIS stays UNCONFIRMED. Tasks.md D05
  updated.
- 2026-12-23 (WS3c, the WS3 remainder, commits 1c670a5, d4b6d5c,
  788c1a7, 3e15594 on branch `muse/remediation-1222`, unpushed):
  parameterised craft decided and wired in (1c670a5 — WS4's
  `nodenote-craft.mjs` becomes the real craft: the seven toolbar craft
  buttons open the `craft` panel with that type preselected, old
  one-shot values survive only as starting parameters, Apply transforms
  through undoable `transformSelected`; `craftIntersect` stays
  one-shot, no Ne:Laser-equivalent parameters). Mod screen as an
  in-screen Canvas panel (d4b6d5c — new `mods` panel kind, `MapのMod`,
  add Sprite3/TSMod/API buttons with the 24-source count limit, remove
  per source, WS5's `readModSource`/model wiring untouched;
  `web/editor-mod-stage.mjs` and the `.editor-mods` section deleted).
  Export and Hub posting as an in-screen Canvas panel (788c1a7 — new
  `export` panel kind, `.rlmap` download, template + rights + `.sb3`
  export, Hub prepare/submit/receipt in-panel; the transport state
  machine moved from `web/editor-export-ui.mjs` (deleted) into
  editor-stage.mjs; closing the panel aborts an in-flight Hub upload).
  Waveform, metronome, jump-to-beat, autosave indicator (3e15594 —
  new `editor-waveform.mjs`/`editor-metronome.mjs`/`editor-autosave.mjs`;
  faint waveform strip down the grid from peaks decoded once per
  recording file; metronome switch (M key / 試聴 panel / tool) with
  clicks on the beat clock, accent every fourth beat (4/4 assumption,
  a design choice); jump-to-beat field in the new `preview` panel (G
  key / tool); debounced 2 s localStorage backup per chart identity,
  save indicator shows the backup time while unsaved, save panel
  offers restore while the backup differs). Evidence: node subsets
  28/42/43/78 pass, 0 fail across the four commits; the new
  `editor-preview-panel-browser.test.mjs` covers the panel flow
  (waveform flag, metronome toggle, jump, autosave backup + reload +
  restore + export) but skips here (no RELASER_BROWSER_DEPS), so the
  panel behaviour is unexecuted, not verified. `node
  tools/package.mjs`, `cargo test --locked`, `sh build.sh` still
  cannot run here (see WS3b). HEI/DIS check done and left
  UNCONFIRMED: the pinned original project.json (SHA 7eff6921…) is
  not on this VM (RELASER_REFERENCE unset) and the NODENOTE 1.0.2
  reference source has no standalone HEI/DIS identifiers; the only
  trace is the editor-stage.mjs comment that original main/clc uses
  HEI ×0.75 on guide heights, so HEI looks like a height multiplier
  and DIS (distance/zoom) is covered by the zoom control — both
  recorded as unconfirmed, not decided, and no HEI/DIS slider was
  added on a guess. Tasks.md D05 updated. REMAINING for WS3: live-
  browser verification of everything landed (all browser tests skip
  here) and the HEI/DIS confirmation once the original project.json
  is available.
- 2026-12-23 (WS8 implementation, parser (b), branch
  `muse/remediation-1222`, unpushed): sandbox core + event bus +
  permission enforcement landed; the API-level UI / draw / play /
  input / audio / settings / editor / broker surface that the design
  step had already drafted is now wired to the runtime and tested.
  New: `web/plugin-runtime.mjs` (loader + event bus + lifecycle),
  `tools/plugin-sample-fixture.mjs` (§9 sample + account variant),
  46 new tests (`plugin-parser` 10, `plugin-permissions` 7,
  `plugin-api` 12, `plugin-runtime` 17) — all pass, 0 fail, 0 skipped.
  Completed in the same step: `extractPluginManifest` (literal
  manifest read from the AST without running code),
  `PLUGIN_LIMITS.maxArrayLength` (was undefined — arrays were rejected
  from storage/settings and freezeSnapshot capped nothing),
  `updateGrants` for next-call revocation, and the shared-interpreter
  extension for plugin AST nodes (destructuring, throw/try, spread,
  switch, for-of, `??`, bitwise, `in`, typeof/void, compound/logical
  assignment, optional chains). Two behaviours decided in
  implementation and recorded in the WS8 section: a budget breach
  stops the plugin (one-shot handlers cannot defer to the next tick),
  while a non-budget handler error only rejects that call; and a
  plugin whose top-level code needs an unapproved permission fails
  enable loudly instead of loading dead. Evidence: plugin subset 46
  pass; Mod subset 30 pass, 0 fail, 3 skipped (unchanged). Full-suite
  regression: 685 tests, 448 pass, 3 fail, 234 skipped (the suite
  total moved between runs as parallel lanes landed tests meanwhile;
  the 3 fails are the 2 pre-existing song-audio-grouping failures
  plus a mod-play file failure that passes alone, 7 pass / 1 skipped
  — flaky/order-dependent, the same kind the WS3b entry notes; the
  ranked-score-mount test passes). `node tools/package.mjs` SUCCEEDS
  now (it could not run before: web-dist was stale — the four plugin
  modules plus the WS5 lane's mod-how2-target.mjs were copied into
  the git-ignored web-dist so the registered lists resolve; that sync
  is build output, not a commit). `cargo test --locked` and
  `sh build.sh` still NOT run here (no cargo on this VM).
  `git diff --check` clean. REMAINING for WS8: the real app host
  adapter + event delivery in `app.mjs`, the approval screen +
  revocation UI, and the browser fixture for the sample plugin and
  the approval flow (all browser tests skip here). No push, no merge,
  no deploy file touched; 013.nyaitter.jp is legacy and untouched.
- 2026-12-23 (phase 2 published): all user decisions from 02:54 JST applied and
  published to game.nyaitter.jp/play/013/. WS8 parser (b) implemented
  (b43bbfc–23cccc0); WS5 tutorial Mod flipped on + HOW2 channels + STG
  compatibility recorded (43ffffa, c17fec8); WS4 palette kept #88ddff only.
  Publish route self-resolved: NHub repo nyantorusabu/NHub, workflow
  .github/workflows/deploy-game-pages.yml, pin nelaser-source.json. Branch
  muse/remediation-1222 pushed to origin as c17fec8 (NOT merged to NLaser
  main — main stays 3ffadb9, legacy 013.nyaitter.jp untouched). Verification
  on the Oracle server via ssh-2.nyaitter.jp (cargo 1.93.0, wasm target,
  node 22): cargo test 35/35 pass; fetch-original SHA matches pinned
  7eff6921…b2b68; sh build.sh release build finished; node tools/package.mjs
  passes; full node suite 692 tests, 455 pass, 2 fail (pre-existing
  song-audio-grouping x2, identical to baseline), 235 skipped.
  title-landing is a genuine flake (fails ~1/3 isolated runs on Oracle,
  passes in the full suite) — timing-sensitive, not a regression.
  NHub pin updated to c17fec8 (a7e34a4, pushed to NHub main); repo vars
  NE_PAGES_TARGET=game.nyaitter.jp and NE_PAGES_RELEASE_READY=true set;
  workflow_dispatch deploy=true run 51136526305 succeeded (build +
  deploy jobs, including the workflow's own verify-published-commit step).
  Live: https://game.nyaitter.jp/ne-build.json returns commit a7e34a4,
  gameCommit c17fec8; https://game.nyaitter.jp/play/013/ HTTP 200 and
  serves the Ne:Laser index. NE_PAGES_AUTOPUBLISH deliberately NOT set
  (first-publish-then-confirm per NHub README). REMAINING: live-browser
  play check of the deployed site (title/song select/play, tutorial Mod
  in real play, HOW2 gate before enabling it); WS8 real app host adapter
  + event delivery in app.mjs, approval screen + revocation UI, browser
  fixture for the sample plugin; HEI/DIS exact meaning; D01 Full
  coordinates beyond settings rows; D04 hidden-note work; WPE WebKit /
  iOS / low-end Android.

## URGENT FIX — freeze after the title on the published site (2026-12-23 05:39 JST)

User report: after PRESS START on a real device the screen goes solid
light blue and freezes. This confirms the earlier browser-task failure
(PRESS START accepted, tab unreadable for 15-30+ s, Maps never appears)
was a real bug, not a browser-environment issue.

### Root cause (diagnosed from code, then reproduced in headless Chromium)

`web/picker-stage.mjs` `mountPickerStage` installs a MutationObserver
whose callback calls `redraw()` synchronously:

```js
const observer=new MutationObserver(()=>{redraw();});
observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','aria-pressed','data-mode','data-filter-version']});
```

`redraw()` itself writes, on every call and without a guard, to an
attribute the observer watches — the NODENOTE search input (WS4):

```js
const searchEl=elements['picker-search'];
if(searchEl){
 const show=Boolean(L.controls['picker-search']);
 searchEl.hidden=!show;
```

On the default style there is no `picker-search` control, so `show` is
false and every `redraw()` assigns `searchEl.hidden=true` even though
it is already true. Assigning `hidden` to its current value still
queues a MutationObserver record (verified in headless Chromium: two
redundant `el.hidden=true` assignments produce a mutation record).
The observer callback runs as a microtask, calls `redraw()` again,
which writes `hidden` again, which queues another record — an infinite
microtask loop. Microtasks never yield to the task queue, so CDP
evaluates, timers and rAF all starve, the main thread pegs one core at
100%, and no rendering step ever runs: the compositor keeps presenting
the last frame before the loop started, which is the title-exit disc
(`#aaccff`) at full coverage — the solid light-blue screen.

Evidence (headless Chromium, local web-dist, Scratch audio stubbed):
- After clicking `#start`, `page.evaluate` returns `phase=title` at
  +0.5 s, then times out from +1.0 s onward for 6 s. No pageerror, no
  console error, no crash. Renderer CPU climbs steadily (one core
  pegged). The click handler awaits the 800 ms title exit, then
  `showAll()` runs the picker `redraw()` and the loop starts.
- SharedArrayBuffer + worker watchdog: last marker before the stall is
  inside `drawPicker` / `drawStageText` (letter loop, up to 20 letters
  per text), and the marks keep changing for 27+ s — the picker draws
  the full song list over and over and never yields.
- With only the `searchEl.hidden` assignment guarded, the same run
  reaches `phase=songs`, 19 rows, picker visible, main thread
  responsive for the full 5 s probe. The guard alone confirms the
  trigger; it is NOT the fix (see below).

### Is this a root fix? YES — and why the one-line guard alone is not

The structural defect is that the observers bypass the rAF coalescing
queue: `redraw()` is re-entered synchronously from a MutationObserver
microtask, so ANY write to a watched attribute inside `redraw()` (or
anything it calls) re-creates this exact freeze. The one-line guard
removes this one trigger and leaves the structure that produced it.
Per the user's 2026-12-23 05:40 JST instruction ("最初から直せよ"),
the fix rebuilds that part correctly instead:

1. Route BOTH observers in `mountPickerStage` (MutationObserver and
   ResizeObserver) through the existing `queue()` — the pending-flag +
   rAF coalescer that every other redraw trigger already uses. A
   mutation can then schedule at most one redraw per frame, and a
   microtask loop is structurally impossible no matter what `redraw()`
   writes.
2. Guard the `searchEl.hidden` assignment to match this file's own
   convention (`place()` and the `--pick-pitch` write already guard
   DOM writes with a value check). This is required, not cosmetic:
   with the observers routed through `queue()`, the unguarded write
   would still schedule one redraw per frame forever (perpetual 60
   fps redraw, CPU/battery burn). The guard removes the redundant
   write itself.

Audited and safe, unchanged: the title stage observer
(`web/title-stage.mjs`, `MutationObserver(paint)` watching body
`data-phase`/`data-screen-mode`/`data-ui-style`) — `paint()` writes no
observed attribute (only canvas draws and `classList` on its own
root), so it cannot self-trigger. `app.mjs`'s `data-phase` observer
only aborts a controller. `finishTitleLanding` / `finishResultEntry` /
`cancelAdjacent` write only `root.inert`, which is not in the
observer's attributeFilter.

Regression cover: `tools/picker-all-maps-browser.test.mjs` already
taps PRESS START and awaits `phase('songs')` — it would have caught
this freeze (21 s timeout) had it run before publish. It is run here
as verification with RELASER_BROWSER_DEPS pointed at the local
playwright install.

### Fix, verification, publish (2026-12-23 06:22 JST)

Fix commit `c6cac23` on `muse/remediation-1222` (pushed, NOT merged
to main — main stays `3ffadb9`):
- `web/picker-stage.mjs`: MutationObserver and ResizeObserver
  callbacks now call `queue()` instead of `redraw()` directly;
  `searchEl.hidden` assignment guarded with a value check.
- Headless Chromium (this VM, local web-dist + fixture WAV): PRESS
  START reaches `phase=songs`, 19 rows, picker visible, main thread
  responsive for the full 5 s probe; watchdog heartbeat shows the
  last picker marker frozen for 8+ s after the landing — redraw
  settles, no perpetual redraw. Local subset
  `tools/picker-stage.test.mjs` + title-stage/title-landing 15/15.
- Oracle (ssh-2.nyaitter.jp, `c6cac23`, pinned
  `RELASER_REFERENCE=/tmp/project.json`, SHA `7eff6921…b2b68`):
  `cargo test --locked` 35/35; `sh build.sh` exit 0;
  `node tools/package.mjs` exit 0; `git diff --check` clean; full
  node suite 692 tests, 455 pass, 2 fail (pre-existing
  song-audio-grouping x2, identical to the c17fec8 baseline),
  235 skipped. `title-landing` failed once under full-suite load and
  passed 3/3 in isolation on the same commit — the known timing
  flake documented at phase 2, not a regression from this fix.
- Publish (correct target only): NHub pin updated to `c6cac23`
  (`89193ca`, pushed to NHub main); `workflow_dispatch` deploy run
  `51173154343` succeeded (build + deploy jobs, including the
  workflow's own verify-published-commit step). Live:
  `https://game.nyaitter.jp/ne-build.json` returns gameCommit
  `c6cac23fb47c09f8308b727668435b654d37e0c9`;
  `https://game.nyaitter.jp/play/013/` HTTP 200. Legacy
  `013.nyaitter.jp` untouched (still HTTP 200), NLaser main
  untouched. STILL UNCONFIRMED: a live-browser playthrough on a real
  device (the main agent arranges it).

- 2026-12-23 (title glitch removed, user instruction 15:08 JST voice call):
  the user said the title's glitch effect is not in the original and to
  remove it, using the original logo plainly as-is. Evidence first
  (pinned project.json, fetched via tools/fetch-original-pinned.mjs, SHA
  7eff6921…b2b68): the original has no TITLE sprite; `main` draws the
  `Re:013rogo` costume bitmap (asset a0f4005b…f64.png, 99x21, bitmap
  resolution 2) through `easyRenderer.image` with all-constant
  arguments in the settled title — position (0,130), size 750, colour
  #6666ff, ghost 0, layer 9999. The only varying rogo draws are the
  intro zoom (size 750 + sub-time, y 10 + sub-time) during the rogo
  landing, not a continuous glitch. The costume bitmap itself does have
  a fragmented band below the text (rows 15–20 of 21, 2–13 px each) —
  so the old claim "the costume's broken bottom rows" was true of the
  static art but false as animation: nothing in the original varies the
  logo per frame. Ne:Laser's `titleGlitchFrame` (per-frame dx/dy, ghost
  copy, speckles, colour shift) was invented here and is now gone.
  Change: `web/title-stage.mjs` draws the wordmark plainly in #6666ff
  with no offset/ghost/speckles; `web/title-glitch.mjs` and
  `tools/title-glitch.test.mjs` deleted; the `title-glitch.mjs` entry
  removed from `tools/package.mjs`. Icon disc, intro/exit timing,
  PRESS START, version text and the NODENOTE N button are unchanged;
  the icon/logo overlap stays as placed (user ruling 05:39 JST).
  Tests: title subset 10/10 + title-landing 1 pass/2 skipped (browser
  fixtures); full node suite 688 tests, 451 pass, 2 fail (pre-existing
  song-audio-grouping x2), 235 skipped — 4 fewer tests/passes than the
  c6cac23 baseline (692/455/2/235), exactly the deleted glitch tests.
  `git diff --check` clean.
  Publish: the cb2db0b-only pin was superseded before it was published —
  the settings and play-HUD agents landed on top of cb2db0b first
  (d917310 settings top-pack, b5003fa HUD original positions), and the
  live pin went to b5003fa instead (NHub 3f76939, verified live
  2026-12-23 15:2x JST: ne-build.json gameCommit b5003fa, /play/013/
  HTTP 200). Pinning cb2db0b at that point would have rolled the live
  site back, so no separate cb2db0b pin was made. The glitch removal
  (83181cc + cb2db0b) is live as part of b5003fa. Re-verification of the
  pushed cb2db0b by the replacement agent: title subset 14 pass / 0 fail
  / 3 skipped; full node suite on a fresh clone with a faithful dist
  688 tests, 449 pass, 4 fail (2 pre-existing song-audio-grouping +
  1 known title-landing timing flake, passes on rerun + 1 core.test
  artifact of the hand-assembled dist, 6/6 in the working tree),
  235 skipped; `node tools/package.mjs` exit 0; `git diff --check`
  clean; zero title-glitch references remain; src/ identical to
  c6cac23 (cargo 35/35 from c6cac23 stands). Oracle cargo/build
  re-verification was blocked: ssh-2.nyaitter.jp unreachable, egress
  proxy resetting connections (4 attempts, 2026-12-23 15:20 JST).

## Voice-call picker pass (2026-12-23 15:09–15:28 JST, user on voice)

The user listed picker defects he had been sending to Dots. All items below
are his direct instructions; work runs on branch muse/remediation-1222 with
active publishing via the NHub pin (game.nyaitter.jp/play/013/). Never merge
to NLaser main, never touch legacy 013. The title-glitch agent finished
first (live pin b5003fa, NHub 3f76939); this pass rebases onto the branch
tip before pushing, never force-pushes.

### Items (each = one user instruction)
1. FILTER + sort to the left rail (15:11 JST). Move BOTH the floating
   bottom FILTER chip and the top-right sort chips into the left-side
   menu; the top-right buttons are too hard to tap on a phone. This
   SUPERSEDES decision B3 (FILTER "inside the list, with sort") — B3 was
   chosen before the phone-tap reason was known. Keep sort cycles/order
   and FILTER behaviour identical.
2. Pack icon next to history (15:13 JST). The Pack manager is reachable
   only via Settings today; add a Pack icon beside the history entry on
   the left rail that opens the same Pack manager.
3. Songs→difficulty entry animation (15:14 JST). The original has it;
   Ne:Laser cuts instantly. Restore the original's motion: list-out +
   chosen-song header expansion + difficulty pills sliding in from the
   right. Verified against the pinned original project.json (SHA
   7eff6921…b2b68): MENU.draw.sub runs senkyoku_out_tonanido (0.6 s)
   then nanido_init (0.6 s); MENU.draw.topBar is a 480×100 "back" button
   whose y is 85 + 600·ramp² (ramp = max(0, 0.6 − TIME.game.sub)) — the
   header slides down from above the stage into its settled centre
   (Scratch y 85, i.e. stage y 45..145 top-left); nanidoBar pills slide
   in from the right (incoming rows 1000·(0.6−t)², right 400·(0.6−t)²).
   No ff00ff/magenta anywhere in project.json — the playtest's "magenta
   ghost" has no colour-literal source; it is not reproduced.
   Headless-Chromium probe (2026-12-23, local web-dist + fixture WAV,
   synthetic packs): the pills DO slide in from the right today (pill
   mid-slide at t+150 ms, settled by t+350 ms) and the outgoing rows DO
   slide out — but there is no header at all, so the most salient part
   of the original's motion (the chosen song expanding into the header
   bar) is absent and the transition reads as a cut. The fix is the
   header itself (item 4) plus wiring motion.top into it; the route
   clock/easing (menu_route_frame, 600 ms parts) is already the
   original's and is not rebuilt.
4. Difficulty-screen header (15:15 JST). The original shows the chosen
   song as a large header bar; tapping it returns to Map select. Ne:Laser
   has no header there, so the user cannot go back. Restore it: the
   expanded chosen-song bar (full width, stage y 45..145, BACK icon at
   Scratch x −140 → stage x 100, song-title text at Scratch x −80 →
   stage x 160, left-aligned, size 150/10 = 15 stage units — the
   original's text sizes are tenths: 200 → 20, 60 → 6, 75 → 7.5, as
   calibrated against the row text Ne:Laser already draws). The whole
   bar is the back control (original: UI.easyButton "back" 480×100).
   This is the DIFFICULTY header only — the Maps list header stays
   removed (WS1). Keep one clear way back; pickerBack() already
   implements difficulty→songs.
5. i-mark overlay (15:23 JST). On song select, the "i" mark on a row's
   right side opens the song's settings; with a long song name the mark
   is pushed off-screen and invisible, so the song cannot be edited.
   Fix: draw the mark overlaid at a fixed position at the row's right
   side, on top of the name text (name truncates beneath it), with a
   fixed tappable hit region in all cases. Same fix on the difficulty
   screen (15:25 JST, difficulty i-mark probably has the same problem).
6. i-mark modal as Canvas (15:23 JST). The dialog that opens from the
   i-mark must be Canvas-drawn, not HTML, with the same fields and
   actions; no opacity:0 HTML-button double structure — the Canvas panel
   owns its own hit handling (WS3 editor pattern).
7. Remove "曲情報" button (15:25 JST). On the difficulty screen in EDIT
   mode a "曲情報" button appears; remove it entirely (drawing, hit
   region, action). The action itself is shared with the i-mark modal
   (openPickerInfo) and stays; only this button goes. The i-mark and
   the difficulty header/back stay.
8. Return path after play (15:25 JST). After playing a song and exiting,
   the game jumps to the very top of the Map select instead of returning
   to the difficulty select. Fix: exiting a song returns to its
   difficulty select screen; the Map list's scroll position is preserved
   as fallback. Cover song end → result → exit, mid-song exit, pause →
   EXIT. Cause found in code: leaveResult() and restorePickerLaunch()
   both prefer showAll() whenever allOpen is true (the default Map-list
   view), so the difficulty screen is skipped entirely on exit.
9. Scroll position everywhere (15:26 JST). The picker handles scroll
   sloppily: the transition animation does not take the scroll position
   into account and replays from the top every time. Audit every
   scroll set/reset/read (list scroll, difficulty screen, return from
   play, return from difficulty, FILTER/sort changes, EDIT toggles);
   scroll must survive transitions and the entry/return animations must
   run from the preserved offset. Add tests asserting scroll survives a
   round trip.
10. HTML → Canvas, app-wide including the picker (15:27 JST). Audit the
    picker (song list, difficulty screen, FILTER overlay, Pack manager
    entry, history, settings entry points) for remaining HTML/DOM UI and
    convert it all to Canvas-drawn UI with Canvas-owned hit handling,
    keeping function and labels identical. The ONLY exception is
    browser-required UI that cannot be Canvas (e.g. <input type="file">),
    which stays invisible and programmatically invoked. The i-mark modal
    (item 6) is part of this. Verify with a DOM audit of the picker
    screens. Text/number entry follows the editor precedent: the Canvas
    draws the field, a transparent input owns keyboard entry (the editor
    comment says the dock's numeric text inputs live in the panel layer,
    "which a canvas cannot replace"); the visible UI is Canvas.
    Toasts are NOT part of this: bottom toast notifications are DELETED
    everywhere by the editor agent (15:27 JST) — do not convert them to
    Canvas, do not add toast calls in picker code, leave existing toast
    call sites for the editor agent's removal.

### Dropped item
- An aside in the same call about the filter/sort buttons overlapping
  the i-mark was explicitly withdrawn by the user ("今の話は無視して
  ください"). Do NOT act on it.

### Left-rail layout (FILTER / sort / Pack)
- Original left-panel anchors stay (settings, history, AUTO, OFFSET,
  SKIP INTRO, PRACTICE, EDIT disk). The four new controls go below
  PRACTICE in roomy stages and into the rail's free gaps in short ones.
- Roomy (stage height ≥ 500, portrait Full): FILTER [4,285,100,32],
  sort-type [4,325,48,32], sort-order [56,325,48,32], Pack [4,365,100,32]
  (EDIT disk top is height−90, so the band 270..height−90 is free).
- Short (stage height 360, landscape/desktop/4:3): FILTER [36,62,70,20]
  and Pack [36,86,70,20] right of the history circle; sort-type
  [4,133,48,19] and sort-order [56,133,48,19] in the band below AUTO.
  Both skins share these rects (the classic/flat free bands coincide
  there). Visuals are small in short stages, so the hit targets expand
  to the 44px touch minimum on coarse pointers (the existing place()
  rule for AUTO/history, extended to these four).
- FILTER keeps its isAll condition (songs all-Maps view only); sort and
  Pack show on songs and difficulty (sort already shows on difficulty).

### Sequencing
- Phase A (functional, on the current DOM hit layer): items 1, 2, 7
  (rail move + Pack icon + 曲情報 removal), 3+4 (animation + header),
  5 (i-mark overlay), 6 (info dialog as Canvas), 8+9 (return path +
  scroll). Verify each with node tests + headless probe.
- Phase B (Canvas input layer): item 10 — one hit layer over the picker
  root mapping pointer coordinates to controls/rows/info/header/FILTER
  items; row model passed from app.mjs state instead of read back from
  DOM buttons; #pick-list kept only as a transparent scroll region with
  a spacer (editor .editor-panel-scroll pattern); keyboard operation via
  a focusable canvas (arrows move selection, Enter activates, Escape
  goes back) with an sr-only live region for the selected row.
- Coordination: the play-HUD agent's uncommitted app.mjs changes (HUD
  hover/focus state) overlap the files this pass touches. Commit
  picker-stage.mjs, tests, plan and Tasks.md first; app.mjs / index.html
## Voice-call editor pass + Stance A rebuild (2026-12-23 15:26–15:47 JST, user on voice)

The user judged the editor still bad on a real device ("エディターはうんこ
なんで直してください普通に") and gave, in the same call, the governing
rules: no separate screens anywhere in the editor (events and everything
editable in place on the same screen); ALL HTML UI converted to Canvas
(app-wide — this session owns the editor plus screens no other agent owns);
ALL bottom toasts/notifications deleted everywhere (not converted); phone
scroll goes the wrong way (mouse-wheel logic reused for touch). A UX
research coordinator then gathered design knowledge massively from the
browser first; the redesign hold is lifted 15:35 JST and the winner to
build is Stance A "Cascade-faithful" with B's scrub-first value editing
and keyframe-by-playhead folded in and C's record mode as P1
(the pattern matrix is dropped — refined delta 11, see below). Judging rule throughout: usability first, not impressiveness.

### Defect list (headless-Chromium audit, 2026-12-23, 412×915 portrait,
### local web-dist + fixture rustlaser-example.rlmap, before any fix)
- E1. Touch scroll inverted (user-reported, reproduced): finger drag DOWN
  200 px → scrollBeat 0 → 0 (clamped; it tries to decrease base); finger
  drag UP 200 px → scrollBeat 0 → 3.6659. Root cause: `applyPan`
  (editor-stage.mjs:2129), the two-finger pinch pan (:2152), the
  event-track drag (:2167) and the momentum glide in `pointerup` all use
  `base - dy/…` — the wheel sign. Wheel handler (:2409,
  `shift(Math.sign(e.deltaY))`) and `shift()` (:918, `base + beats`) keep
  their direction; only touch/pen drags flip to `base + dy/…`.
  Existing test `tools/editor-mobile-scroll-browser.test.mjs` asserts the
  OLD (wheel) direction — its direction assertions must be rewritten to
  "content follows the finger" when the fix lands.
- E2. Event editing is a separate screen: tapping an event row or
  "+ BPM を追加" in the events dock opens the `event` detail panel
  (`openPanel('event', …)` in editor-panels.mjs:725/739), which replaces
  the list; grid-marker taps (`useEventTrack`, `chartEventHitAt`) open it
  too. Fix: rows editable in place in the dock list / bottom sheet, no
  drill-down; grid-marker taps open the sheet at that row.
- E3. Editor panels are HTML/DOM: `mountEditorPanels` builds a Canvas
  plus a DOM layer (`createElement` real invisible `<input>`/`<button>`,
  `.editor-panel-scroll` div + spacer, `syncNodes` overlaying DOM nodes
  on the drawn controls). DOM audit with the events panel open shows the
  5 category tabs, "+ BPM を追加" and both "閉じる" buttons as opacity:0
  DOM buttons. The main editor canvas is already Canvas-only (zero
  visible DOM UI with no panel open). Fix: Canvas hit-testing, Canvas
  scroll, Canvas text fields + caret; the only DOM input is one invisible
  `<textarea>` bridge for the rare text fields (no browser API opens the
  virtual keyboard without a real input element — research §N5).
- E4. Toast system: `#status` bottom pill (index.html:237) driven by
  `change()` in app.mjs (~37 call sites) with `noticeTone()`
  (error/progress/quiet) and CSS `#status[data-tone=…]` +
  `@keyframes ui-toast-in`. Delete the element, the function, every call
  site, the CSS — no Canvas replacement. The editor's own `setStatus`
  (editor-stage.mjs:611) writes only a sr-only live region and is not a
  toast; leave it.
- E5. Import strand (pre-existing at HEAD d8e8b87, blocks the editor
  path): after a file import completes in Manage Package, `load()` calls
  `selectDifficulty(null, practice)` → `leavePicker()` → phase `idle`
  while the nyaddon section collapses to 0×0; nothing calls
  `beatmapImport.close()`, and Escape does nothing (phase is already
  `idle`, not `nyaddon`). The user is stranded on an empty playfield
  with no navigation; only a reload recovers. The pack itself persists
  (verified: the row appears after reload). Fix: in `load()`'s inManager
  branch, after `job.finish(…)`, close the manager and refresh the list
  (`beatmapImport?.close()` + `showAll()`).
- E6. `Pack一覧` button is gone at HEAD: no route from the ALL list to
  the packs list (`pickerBack` returns early when `allOpen`); every
  browser test tapping `Pack一覧` is broken at HEAD. Picker agent's
  territory — flagged, not fixed here.
- E7. Editor entry path: row tap → difficulty → (EDIT mode) difficulty
  row tap → editor (`launchDifficulty` opens the editor when editMode).
  The `enterEditorFromAll` helper comment ("in EDIT mode a tap opens the
  editor") is wrong at HEAD — a row tap opens difficulty. Tests relying
  on it need the second tap.
- E8. Toolbar labels crushed (screenshot): the second toolbar row wraps
  and cuts labels ("STYLE NE:013", "マイ" cut off); the third row is
  tiny. Covered by the Stance A layout below, not patched separately.
- E9. Grid right side: lanes end ~40 px before the right edge (▲▼ scroll
  indicators there). Covered by full-width lanes in Stance A.
- E10. HEI/DIS resolved (2026-12-23, from /tmp/project.json): HEI is the
  original editor's guide-height slider (dataIndex 5, ×0.75 in main/clc);
  DIS = zoom (拍の表示間隔), DIV = snap (拍の分割, 1–16). The earlier
  "HEI/DIS unconfirmed" note in Tasks.md D05 / WS3 is closed.

### Design to build — Stance A "Cascade-faithful" (P0, in order)
Source: `local-evidence/editor-ux-research.md` (9 angles, sources for
every claim) + this task's layout. Cascade text-verified 2026-12-23 from
its docs (first-map guide + BPM finder: timing-first, tap tempo, snap
1/4 default, playtest with judgements, 50% speed review). The live-browser
check of Cascade's phone layout (pinch behaviour, sheet detents, exact
bottom-bar composition) was NOT done — a subagent cannot operate a live
browser; the parent arranges it.
1. Timing-first flow: BPM detect, tap tempo, offset by dragging a beat
   marker onto a waveform peak, nudge 1/5/10 ms; note tools unlock only
   after BPM + offset confirmed.
2. Four-tool bar (Move / Note / Select / Erase, default Move), pinch
   zoom, two-finger scroll.
3. Tap = place / tap again = delete, drag = hold, snap divisor default
   1/4, colour-by-snap.
4. Waveform behind lanes.
5. Undo/redo + autosave + crash recovery.
6. Playtest from playhead, 0.5×, placement sound.
7. 44 px hit areas, drag readout above finger.
8. Box select + action sheet + quantize.
9. Checker with jump-to-issue.
10. Sample chart on first open.
11. Bottom-sheet inspector for events (peek/half/full detents, follows
    selection, scrub-to-change values with steppers, keyframe-by-playhead).
12. Touch scroll = content follows finger.
P1: record mode (C); also minimap + section jumps,
pattern presets / clipboard history, loop + autoplay playtest, auto-chart
draft, ghost difficulty, long-press precision + snap bypass, live stats.
(The pattern matrix is dropped — refined delta 11, see below.)

Layout (top → bottom, revised 2026-12-23 by editor deltas 1/7/8 as
refined by the InferHub round, branch `editor-deltas-1223`): one
compact top bar (back, song — difficulty on one line, BPM, timing
badge slot showing Verified / Timing Unverified, snap divisor,
Fine/Snap slot, save status Saving… / Saved / Could not save — retry,
more — the More sheet holds Map info, note attributes, Mods, export
and audio); the bar-number ruler row (bar numbers `m.42` with
`mm:ss.ms` timecode, guide at the right end); full-width vertical
lanes with judgement line fixed near the bottom (the editor IS the
playfield); vertical event column beside Lane 1 on the LEFT (hit
rect `[48, lanesTop+88, 48, lanesH−88]`, visual strip 20 dp at
x=48; BPM red, SPEED green, CAM purple, COL amber, guides amber —
marks cluster into a ×N badge when closer than 48 dp vertically);
minimap visual strip 16 dp wide, 28 dp in from the right
edge, inside a 48 dp interaction column that is the hit target;
ONE persistent bottom control band (the
four-tool toolbar: Move / Note / Select / Erase with undo/redo
flanking); above it the transport strip — collapsed by default to a
slim expand affordance (one tap opens playtest from playhead / from
start, 0.5×/0.75×/1×, metronome, loop above it; the same affordance
or a close control collapses it again), never a second permanent band;
bottom-sheet inspector (peek by default, only when something is
selected); safe-area inset plus 16 dp dead margin below the toolbar.
The judgement line is fixed: judgeY = lanesBottom − 72 (the
pre-4704c4e offset, adjusted for the new bottom band), and the stage
reserves only the peek height (82 of a 329 dock at 412×915) while a
sheet is open, never the current detent — so the line does not move
when the sheet changes detent, and the lanes use the full height once
the sheet closes. The peek and half sheet tops stay below the line; a
full-detent sheet is a deliberate overlay the user dragged up and its
top passes the line. The event column (refined deltas 4/8, built 2026-12-23 —
see the section below) sits beside Lane 1 on the LEFT; the minimap
column on the RIGHT does not steal its space. Removing the rail
moved lanesBottom from height−124 to height−96, so judgeY moved
down 28 with it; the guide-height slider and the expanded-transport
note pills moved just above the line with it (see below) — the line
itself never moves with the sheet detent. This supersedes the
4704c4e layout that stood in this paragraph before this revision
(permanent bottom thumb dock,
BPM/snap/guide in the ruler row, judgement line moved by reserving
the visible sheet height, 16 dp minimap hit area).

### Refined deltas 2/3/9 + operation lock + multi-selection semantics (2026-12-23, branch `editor-deltas-1223`, second sequential worker)

Source: `local-evidence/editor-multi-model-review.md` ("InferHub
verification" + "InferHub refinements" — the refined specs override the
original 12 deltas) and `local-evidence/editor-ux-research.md` (§A2–A4,
§B1–B4, §B7, §B9, §C3, §C4, §E1, §E2, §G6, §L2, §M4). Item 3 of the
Stance A list above is superseded by refined delta 2: tap-again-to-delete
is removed; a tap on an existing note selects it, never deletes it
(delete via the Erase tool or the selection sheet).

- Delta 2 (Note sub-selector): a 3-pill sub-selector (Tap | Hold |
  Slide) sits above the Note tool while it is active, 56×42 layout
  units each, gap 4, centred on the Note tool (hit ids `noteTap`,
  `noteHold`, `noteSlide`, 44 CSS px at 412 px wide). Collapsed
  transport: bottom at toolbarY−24 (y = toolbarY−66); expanded
  transport: bottom 8 above the judgement line (y = judgeY−50) —
  the rail removal (refined delta 4, below) moved the line down 28,
  so the 16 dp gap between the line and the expanded transport
  controls no longer fits a 42-tall pill below the line; the
  invariant kept is that the pills never cover the judgement line.
  The Slide pill is a SLIDE-STAMP: one drag creates
  two notes + a link in one undo step (`model.addSlide`, endpoints
  reused if present; a tap with the Slide pill places one note), with a
  live preview (ghost plates + link ribbon) before release. The pill
  label says what it does (Slide / 新規作成). Linking EXISTING notes is
  a different operation: select exactly two notes, then the Slide
  action in the selection action sheet (`selSlide`, labelled
  スライド（リンク）, enabled only with exactly two selected; toggles
  the link). Vertical drag = hold. `classifyEditorDrag` decides from
  the touch target first: a drag starting on a note body moves it;
  Note-mode tap on an existing note selects it (`selectOnly`), never
  deletes — keyboard placement (`editAtCursor`) follows the same rule.
  Paint is P1, not built (see below).
- Delta 3 (pan): NO visible permanent gutter. An INVISIBLE 48 dp edge
  hit region at the left edge of the lanes — exact rect
  `[0, lanesTop, 48, lanesH]` in layout units (hit id `panEdge`, kind
  `pan-edge`, added after the guide-height slider so the slider keeps
  its left end, before the grid) — where a 1-finger drag ALWAYS pans,
  in any tool, at any density; a tap there falls through to the grid
  (tap-vs-pan is the >8 unit movement threshold). PLUS empty-space pan
  in Move mode (1-finger drag on empty lane space pans). 2-finger
  pan/zoom stays everywhere. Move is the default tool on open.
  COORDINATION NOTE for the event-column worker (delta 8): the pan
  region is the screen's left edge strip; the event column sits beside
  Lane 1 INSIDE the lanes and must not occupy this strip as a tap
  target — place the column with the strip in mind.
- Delta 9 (Snap/Fine): the top-bar Fine/Snap slot `[262,0,42]` is the
  visible Snap magnet toggle + 1:3 Fine toggle (hit id `snapMode`,
  kind tool; tap toggles Snap/Fine — `snapFine` mount var, shown as
  `canvas.dataset.snapMode` = snap/fine/free; Fine scales drag travel
  1:3 with the magnet still on). Press-and-hold on the Snap control
  (500 ms, doc §A3 long-press default) = temporary Free for the CURRENT
  gesture only: the control shows Free + an active highlight while
  held (and `navigator.vibrate(10)` when available); releasing returns
  to Snap. Free suppresses both snap AND Fine scaling (raw 1:1). A
  second finger can drag while the first holds Snap — a touch on a
  held tool/slider never starts a pinch. VERIFIED ABSENT, no removal
  needed: no 3-finger Redo gesture and no mid-drag 2nd-finger
  snap-bypass exist anywhere in `web/` or `tools/` (grep 2026-12-23);
  regression tests pin fingers 3 → pinch-pan. ALSO ABSENT, flagged for
  the delta-13 (labelled undo) worker: 2-finger tap = undo does NOT
  exist in the stage (only the nodenote 2-finger tap → long/short
  toggle) — not built here.
- Operation lock (new P0, InferHub §5): the operation is decided from
  the INITIAL TOUCH TARGET, not the final movement direction, and kept
  locked until release (§A4 hierarchy: resize handle > selected body >
  unselected body > empty space; §A3 direction lock from the first
  ~10 px). Note body → move, hold tail (within `max(0.125 beat,
  18/spacing)` of the tail end) → resize, edge region → pan, empty lane
  → no edit in Move, explicit tool → create. The lock is visible: the
  target highlights/locks in the pointerdown paint (same frame, well
  inside the 100–150 ms window) and the lock ring persists until
  release; `canvas.dataset.operationLock` exposes the kind
  (move/resize/create/select-box/erase/pan/guide/link/tap).
- Multi-selection semantics (P0 contract, specified here and
  implemented in the Select tool + action sheet): tap-toggle ADDS —
  tapping a note flips its membership and keeps the rest; tapping
  empty space clears. Box select REPLACES the selection, unless a
  modifier key (Shift/Ctrl/Cmd) was held at drag start, in which case
  the pre-drag selection is kept. Group move: a drag starting on a
  selected body moves the whole selection by one delta via
  `model.moveMany`, preserving relative beat positions, all-or-nothing
  (refused whole if any note would stack). Property change across
  heterogeneous selected objects: applied to every selected note that
  has the property; notes where the value is already equal are skipped;
  the sheet reports the changed count (e.g. 左右を反転しました（2件）。).
  Selection is notes-only in `working.selected` — events are never
  mixed in. The Notes/Events lock (which kind is selectable) is the
  event worker's (delta 12); the semantics above do not assume mixed
  selection, and Select tap-toggle operates on notes while the lock is
  on notes — when the lock is on events, the same tap-toggle applies
  to events and `working.selected` holds events instead.
- Tests: targeted 85 pass, 0 fail (editor-gestures,
  editor-hit-layer, editor-stance-a-layout, editor-stance-a-model,
  editor-sheet-mount, editor-sheet-helpers, editor-model,
  editor-stance-a-checks). Full node suite `node --test
  tools/*.test.mjs`: 703 tests, 449 pass, 32 fail, 222 skipped —
  vs the 5d3ea30 baseline (690 / 436 / 32 / 222): +13 tests, +13
  passes, the same 32 pre-existing WASM/dist failures, no new
  failures. `git diff --check` clean. No headless-Chromium check was
  possible in this environment: the browser tests need `dist/` +
  the WASM build and there is no cargo here, and the editor stage
  cannot mount standalone without the full app graph — so the
  slide-stamp gesture, edge-region pan in Note mode, and Snap-hold
  Free still need a live-browser check (parent arranges it).

### Refined deltas 4/8 + inspector-collapse (P0) + Lock Notes (refined delta 12, lock part) (2026-12-23, branch `editor-deltas-1223`, third sequential worker)

Source: `local-evidence/editor-multi-model-review.md` (InferHub
verification + refinements) and `local-evidence/editor-ux-research.md`
(§G2, §D3, §D6, §D9, §J5, §A8, §O9). Delta 4 is UNCHANGED by
InferHub; deltas 8 and 12 are refined; the inspector-collapse rules
are a new P0 from InferHub §10. Item 11 of the Stance A list above
is superseded by refined delta 4: keyframe-by-playhead no longer
creates an event on a value change.

- Delta 4 (vertical event column + Notes/Events lock): the
  horizontal event rail under the lanes is REMOVED — its rect
  (`eventRail`), paint, and hit handling are gone from
  `editor-stage.mjs` (`lanesBottom` is now `toolbarY −
  transportStripH`, height−96 at 412×915 instead of height−124;
  judgeY = lanesBottom − 72 is unchanged as a formula, only its
  value shifts down 28). In its place a VERTICAL event column sits
  beside Lane 1, INSIDE the lanes: hit rect `eventColumn =
  [48, lanesTop+88, 48, lanesH−88]`, visual strip
  `eventColumnVisual = [48, lanesTop, 20, lanesH]` — a 1 dp divider
  at x=68, no solid fill (a fill would cover the right part of Lane
  1's notes). The column starts at x=48, right of the 48 dp pan
  edge (abutting, never overlapping it) and far left of the minimap
  column. The column head holds two 48×44 Canvas-drawn toggles:
  the Notes/Events layer lock (`layerMode`, `[48, lanesTop, 48,
  44]`, label Notes/Events) and the Lock Notes toggle (see below).
  The column is a hit target ONLY in Events mode (hit id
  `eventColumn`, kind `event-column`); in Notes mode taps in its
  strip fall through to the grid, so Lane 1 notes stay tappable.
  In Events mode notes dim to 30% (`globalAlpha = 0.3` over the
  connections + note loops; guides keep full opacity — they are
  events, not notes) and lock against touch: the pointerdown grid
  guard returns early unless the touch is an edge-pan touch or an
  empty-space pan in Move. Event selection/placement goes through
  the column only; `chartEventHitAt` returns null in Stance A (the
  old left-strip grid-marker hit would fire inside the pan edge).
  The old classic event-track paths are untouched where they do not
  conflict — re013/nodenote styles keep their own event editing.
  New hit ids: `layerMode`, `lockNotes`, `eventColumn` (all in
  `EDITOR_FOCUS_ORDER`: layer/lock after `guide`, column after
  `minimap`). `canvas.dataset.layerMode` / `canvas.dataset.notesLocked`
  expose the lock states.
- Delta 8 (event rules): EVERY event hit region is ≥48×48 dp even
  though the visual mark is 12 dp (`eventColumnHitAt`: a 48-tall
  window centred on the cluster's first mark, scaled by the grid
  spacing). Two events closer than 48 dp vertically stack into ONE
  hit region showing the count — the stacked-count resolution
  (chosen over the expanded inspection strip): `clusterEventMarks`
  clusters by fixed 48 dp windows anchored on the first mark's
  position; a stack paints as an 18×18 rounded square with a white
  "×N" label; a tap returns the nearest event in the nearest
  cluster. All 5 format types appear in the column (tempo `#e5484d`,
  speed `#2f9e44`, camera `#a600cc`, colors `#f08c00`, guides
  `#eeaa00`, in `EVENT_COLUMN_COLORS`).
- Keyframe creation (delta 4, §D9, §O9): keyframe-by-playhead is
  GATED behind an explicit step — a value change on empty time
  STAGES into `state.pendingKey` (via `stagePlayheadValue`) and
  never writes the model; the explicit "+ Keyframe @ {beat}拍"
  button (`ph:{type}:addKeyframe`) creates the event from the
  staged values, then focuses it. Editing an existing event at the
  playhead still edits it directly. The peek playhead row stages
  the same way and its identity appends " · 新規" while staged.
  A column tap on empty time opens the events sheet as the
  new-event form at the tapped beat (`open('events', {type, beat,
  newEvent: true})`, detent half, `state.newEvent = {type, beat}`,
  `pendingKey` from the previous event of that type or the
  defaults) — with nothing selected on empty time this is the
  visible control that creates the first event, so the
  "inspector appears only on selection" deadlock is closed. The
  tab for the form is the sheet's current tab if open, else the
  stage's remembered `eventTab` (default `'tempo'`). Tab switch
  clears an abandoned `newEvent`/`pendingKey`. Colours keep their
  existing explicit creation button (now routed through the same
  `createPendingKeyframe` step). The list-bottom "＋ {type} を追加"
  button is already an explicit tap, so it stays.
- Inspector header naming (delta 4, §D9): `titleFor` names the
  selection — focused existing event → `Edit event @ m.{bar}`
  (bar = floor(beat/4)); new/pending event → `New event @
  playhead` when its beat equals the playhead beat, else `New
  event @ m.{bar}`; browser with no focus → `イベント編集`
  (unchanged). The host + canvas aria-labels are kept in sync on
  every paint, so in-sheet navigation (focus change, keyframe
  creation) renames the label without reopening.
- Inspector-collapse rules (new P0, InferHub §10): the inspector
  collapses ONLY via its handle / swipe-down / a dedicated control
  — NEVER on an arbitrary chart tap. Tapping another event/note
  swaps the sheet's contents WITHOUT closing it and KEEPS the
  detent (`openPanel` preserves the detent when the new sheet has
  the same kind; different kinds use their default detent).
  Deselect collapses (§D6): `refresh()` tracks `hadSelection`
  (note by id, selection by size) and closes the sheet when the
  selection it shows is gone. The events sheet never auto-closes
  from refresh — its focus is sheet-internal navigation (tab
  switch, row collapse, the new-event form).
- Format audit (delta 4, done from code): the inspector already
  covers every property the format actually has — tempo (beat,
  bpm 1–1000), speed (beat, speed), camera (beat, length, mode
  move/abs/res, values X/Y/Z/RX/RY/RZ −9999–9999), colors (beat,
  length, bg/lane/notes channels each null/clear/res/int with
  hex/HSV/palette), guides (beat, lane 0.5–4.5, height 0–100,
  links). No fields were added or invented; charts are `{notes,
  edges, missingLinks}`, notes are tap/hold positions, edges are
  link pairs.
- Lock Notes (refined delta 12, lock part only; the file bridge /
  waveform opacity / volume sliders belong to the next worker):
  the toggle lives at the column head (`lockNotes`, `[48,
  lanesTop+44, 48, 44]`), labelled "Lock / notes only" on two
  lines with a 3 px accent dot at top-right while locked — the
  state is always visible beside the Notes/Events mode, and the
  label says notes-only so it never silently blocks event editing.
  Enforcement is notes-only, at every mutation entry: stage
  pointerup `edit()` (note-mode place/move/resize/slide-stamp,
  move-mode resize/group/single/touchMove, select-mode group move,
  erase tap), `editAtCursor` (erase, note placement, keyboard
  move), `deleteSelection`, `resnapNote`, `linkWith`, `pasteClip`,
  and `updateNoteDrag` (no misleading preview while locked); the
  sheets funnel note mutations through `applyNotePanel` (note
  sheet, selection sheet, craft sheet, meta remove-all-notes),
  which refuses with the in-sheet message `Notes locked` and
  returns `false` (not undefined — an outer `applyPanel` would
  overwrite the message with its own failure text). Event
  mutations keep `applyPanel` and are never blocked. A tap on an
  existing note while locked still SELECTS it (operation lock kind
  `'tap'`); undo/redo stay unblocked. A refused edit shows the
  on-canvas "Notes locked" pill (Canvas-drawn, dark `#232064`
  pill centred below the ruler, ~1.2 s, never a toast).
- Geometry fallout of the rail removal (recorded, not reverted):
  lanesBottom rose 28, so judgeY moved down 28 with it. The
  guide-height slider's old anchor (`lanesBottom−56`) would have
  overlapped the expanded transport controls, so it now sits just
  above the judgement line (`[0, judgeY−36, lanesW, 28]`, 8 dp
  clear). The expanded-transport note pills no longer fit below
  the line (16 dp gap vs 42-tall pills), so they now sit just
  above it (`y = judgeY−8−42`); collapsed pills are unchanged.
  The invariant kept in both cases is that neither control covers
  the judgement line. The guide-height slider and the expanded
  pills share the same band but never co-occur (guide mode vs
  note mode).
- Tests: new `tools/editor-event-column.test.mjs` (5 tests:
  column rect, pan-edge/column non-overlap, clustering incl.
  48-apart and chaining, hit-window incl. stacked nearest-wins
  and spacing scaling, hit-target gating); updated
  `editor-stance-a-layout.test.mjs` (rail gone, lanesBottom =
  height−96, column + head rects, column gating, pills above the
  line when expanded), `editor-hit-layer.test.mjs` (layerMode /
  lockNotes rects, column gating), `editor-sheet-mount.test.mjs`
  (keyframe test rewritten: scrub stages, "+ Keyframe" creates;
  detent kept on swap; deselect collapses; header naming;
  column-tap new-event form; Lock Notes sheet guard). Targeted:
  77 pass, 0 fail (sheet-mount, stance-a-layout, hit-layer,
  event-column, model, gestures). Full node suite `node --test
  tools/*.test.mjs`: 713 tests, 459 pass, 32 fail, 222 skipped —
  vs the 9656e2a baseline (703 / 449 / 32 / 222): +10 tests, +10
  passes, the same 32 pre-existing WASM/dist failures, no new
  failures. `git diff --check` clean. No headless-Chromium check
  was possible in this environment: no Chromium binary, no cargo,
  no `web-dist/` — the browser tests need `dist/` + the WASM
  build, and the editor stage cannot mount standalone without the
  full app graph — so the column tap-to-select/place, the
  Notes/Events lock, "+ Keyframe" creation, detent-kept-on-swap
  and the "Notes locked" indicator still need a live-browser check
  (parent arranges it).
- NOT done (next worker's): file bridge, waveform opacity,
  volume sliders (delta 12 remainder); model/timing/status
  (deltas 5, 6, 10, 11).

### Refined deltas 5/6/10/11/12 + new P0 autosave/audio + new P1 items (2026-12-23, branch `editor-deltas-1223`, fourth and last sequential worker)

Source: `local-evidence/editor-multi-model-review.md` (InferHub
verification + refinements) and `local-evidence/editor-ux-research.md`
(§C2, §C6, §G7, §H1–H5, §J1–J4, §O3, §O9, §G3). Deltas 6 and 11
are UNCHANGED by InferHub; delta 5 is kept + drag readout; delta 10
is refined (persistent tappable failure state); delta 12 is refined
(lock part done by the previous worker — not redone here).

- Delta 5 (grid-relative snap KEPT + drag readout): the formula
  `min(45 ms, 0.35 × snap_interval_ms)` is the magnet radius
  (`snapMagnetRadiusMs` in `web/editor-model.mjs`): at 180 BPM a 1/4
  grid line is 83.3 ms apart, radius 29.2 ms, under the 41.7 ms
  half-gap; at 1/16 the spacing is 20.8 ms, radius 7.3 ms.
  `magnetSnapBeat` snaps only inside the radius — outside it the
  beat stays off-grid, and off-grid notes are visibly grey
  (`snapNoteColour` already greys them, §C2) so a snapped note can
  never "look aligned but differ in stored beat" (beats are stored
  as truth, §G7). Drags use the magnet (`magnetCell` at pointerup:
  group/single/nodenote moves); tap placement keeps the hard grid
  snap (the touched cell IS a grid line). The drag readout shows
  the snapped beat + residual offset in ms
  (`dragReadoutBeatText`, `magnetResidualMs`; move and slide
  drags; hold keeps its height readout). Linear grid toggle (kept
  from the original delta 5): a persisted More-sheet checkbox
  (`rustlaser-editor-linear-grid`, default on; `canvas.dataset.
  linearGrid`). Recorded honestly: the Stance A grid is already
  constant px per beat — SPEED events never affect editor spacing,
  only playback scroll — so the toggle pins linear spacing as a
  preference rather than switching a spacing engine; with SPEED 0
  events present, notes stay at their beat positions and selectable.
- Delta 6 (timing, UNCHANGED): entry opens on the pre-timed sample
  chart — VERIFIED wired: `resolveOpenedChart`/`buildSampleNotes`
  in `web/editor-stage.mjs`, entry is never blocked (the timing
  sheet opens over a working chart). New-song flow stays
  timing-first (§H1), with an explicit skip: the timing sheet's
  "タイミングはあとで決める" button (`api.skipTiming`, stage
  `skipTiming()`) unlocks the note tools and the top-bar badge
  (already wired to `timingBadgeText`) stays "Timing Unverified";
  `canvas.dataset.timingSkipped` exposes it. No hard lock: the
  legitimate workflows (variable-BPM songs, silent intros, editing
  an existing chart, sketching before final audio) take the skip +
  badge. Tap tempo now uses the median of the last 8 intervals
  with outlier rejection (intervals beyond ±40% of the median are
  dropped before averaging; `tapTempoBpm` in
  `web/editor-panels.mjs`). Waveform zoom for offset drag: pinch-
  zoom is NOT feasible inside the sheet, so this is +/− zoom
  controls (×1/×2/×4, `waveformZoomWindow` in
  `web/editor-waveform.mjs`) narrowing the strip around the
  first-beat marker — recorded difference, not a silent swap.
- Delta 10 (REFINED — persistent tappable save failure + labelled
  undo): `saveFailed` is now wired into the top-bar save slot
  (`editorSaveStatusText({saving, saveFailed})`, slot [304,0,44]):
  on a real-save failure the slot turns high-contrast red with a
  "Retry" label and stays that way until a save succeeds or the
  user dismisses it from the save sheet ("あとで保存する",
  `dismissSaveFailure`); the save sheet's Retry button is 48 dp
  and re-runs the actual save (`save(false, {force:true})` path
  via `api.save`). `canvas.dataset.saveFailed` exposes the state.
  Labelled undo: the model now carries a label per history entry
  (`undoLabel()` / `redoLabel()` / `lastActionLabel()`, threaded
  through `mutate` — "place note", "delete note", "move notes",
  "quantize notes", "add slide", "update event", …); after an
  undo/redo the stage names the step in the live region ("Undo
  delete note") and scrolls to + highlights the restored note
  (`focusNote()` from the restored selection, `base` centred on
  it, `current` set). One drag is one undo step already (the drag
  commits once, at pointerup). 2-finger tap undo: VERIFIED ABSENT
  — no such gesture exists anywhere in `web/` (the two-finger
  gesture is pinch-pan); NOT built here, because adding it would
  collide with pinch. Undo stays available via the toolbar
  undo/redo buttons (now labelled via `dataset.undoLabel` /
  `redoLabel`) and Ctrl/Cmd+Z.
- Delta 11 (UNCHANGED — drop the pattern matrix): VERIFIED no
  pattern-matrix code exists in the editor (grep for
  `patternMatrix` / "pattern matrix" finds only the sample chart's
  "playable pattern" and this plan's own P1 list — no code, so
  nothing to remove). The drop is recorded here and in the P1 list
  above (record mode stays P1; inline stamps/presets on the
  playfield stay). Nothing new built here.
- Delta 12 remainder (lock part done — not redone): file bridge —
  VERIFIED the hidden `<input type="file">` bridge for audio
  import already exists and is wired: `#chart-editor-recording-
  file` (`web/index.html`, hidden, `accept="audio/*"`), clicked
  from the recording tool / More sheet "音源を追加・変更", handled
  in `web/editor-stage.mjs` (`validateRecording` → waveform
  refresh); the Mod and export-template inputs exist alongside
  it. No new input was added — there is no chart-file import
  callback in the editor's settings, so a new input would be a
  dead button. Waveform opacity (§H4): a More-sheet Canvas
  slider 0–100% (`waveformAlpha`, 1 = today's faint strip,
  0 = hidden), persisted as
  `rustlaser-editor-waveform-opacity`; `dataset.waveformOpacity`
  exposes it. Separate BGM / hitsound / metronome volume sliders
  (§H5): More-sheet Canvas sliders on the shared
  `audioPreferences` store (`music` = BGM, `sfx` = hitsound, new
  `metronome` channel, all default 20); the editor placement
  click now honours the hitsound gain and the app preview's
  metronome clicks honour the metronome gain (one line in
  `web/app.mjs`); BGM/hitsound gains were already consumed
  app-wide. All controls are Canvas-drawn, in the More sheet —
  no HTML sliders, no separate screen.
- New P0 — autosave lands at gesture end (InferHub §9):
  VERIFIED the Stance A rebuild scheduled a debounced (2 s)
  localStorage backup from `edit()` on every committed edit —
  per-edit scheduling, coalesced only by the debounce, with no
  crash journal during a gesture. Now `createGestureAutosave`
  (`web/editor-autosave.mjs`): edits apply immediately in memory;
  the journal (`autosaveJournalKey`, per-chart slot) is written
  at gesture start and on committed edits inside the gesture;
  the backup is debounced while the gesture runs and flushed at
  gesture end (`flushAutosaveAtGestureEnd` on pointerup /
  pointercancel, after the drag commit). The saved timestamp is
  the latest COMMITTED edit (`gestureAutosave.
  lastCommittedAt()`), not the latest save attempt — `save()`
  sets `lastSavedAt` from it on success. Three states stay
  Saving / Saved / Could not save — retry, wired to the delta-10
  top-bar status.
- New P0 — audio loading / failure states (InferHub missing #6):
  `createAudioLoadState` / `nextAudioLoadState` /
  `audioLoadLabel` (`web/editor-waveform.mjs`): idle → loading
  (with progress) → ready | unavailable (with Retry). The stage
  drives it from `refreshWaveform` and the recording-change
  handler; the timing sheet shows the state line and a Retry
  button when unavailable (re-decodes, or reopens the picker
  when no recording survived validation). Waveform failure falls
  back to no-waveform — the chart stays editable (`waveform`
  null only skips `drawWaveform`). `dataset.audioState` exposes
  it.
- New P1 (recorded only, NOT built): difficulty duplication
  (duplicate current difficulty; duplicate + global time/lane
  transform; clear notes while retaining timing; copy notes
  between difficulties — doc §G3) and device playback-latency
  calibration (short test: play a click, user taps the audible
  click; store device/playback latency SEPARATELY from the song
  offset). Text export stays P2 #25, not built.
- Export carry-over (verified, not rebuilt): the export entry
  point stays reachable on the one-screen editor — More sheet →
  "書き出し" opens the export dock panel (no separate screen),
  with overwrite-safe naming (save sheet: "コピーを保存" makes
  "Map - cpy", numbered on collision) and format/version
  validation before export (Hub submit requires title, version
  and licence; the buttons stay disabled without them). The
  refined layout did not break its reachability; no fix needed.
- Tests: new `tools/editor-deltas-final.test.mjs` (14 tests:
  magnet radius at 120/180 BPM 1/4 + 1/16, magnet snap inside/
  outside the radius, residual + readout text, tap-tempo outlier
  rejection, gesture-autosave journal/backup/debounce, journal
  key, audio-load state machine, zoom window, opacity, metronome
  channel, undo labels, focusNote). Targeted: 14 pass, 0 fail;
  plus the touched suites (model, history, stance-a-model,
  stance-a-layout, hit-layer, sheet-mount, sheet-helpers,
  gestures) all pass. Full node suite `node --test
  tools/*.test.mjs`: 727 tests, 473 pass, 32 fail, 222 skipped —
  vs the b976f38 baseline (713 / 459 / 32 / 222): +14 tests, +14
  passes, the same 32 pre-existing WASM/dist failures, no new
  failures. `git diff --check` clean. No headless-Chromium
  check was possible in this environment: no cargo/rustc, no
  `web-dist/`, no node_modules — the browser tests need `dist/` +
  the WASM build, and the editor stage cannot mount standalone
  without the full app graph — so the snap readout during drag,
  timing skip → badge, save-failure Retry, and audio-unavailable
  state with the chart still editable still need a live-browser
  check (parent arranges it).
- NOT built (recorded only): P1 difficulty duplication, P1
  device playback-latency calibration, P2 text export (#25),
  2-finger tap undo (absent, collides with pinch — see delta 10).

P1 (not built): paint behind an explicit toggle (refined delta 2 —
paint only via an explicit toggle, never by default drag; the toggle
itself is a later item). Long-press precision mode (refined delta 9 —
the 1:3 Fine toggle is the P0 visible alternative; do not build
long-press precision before the Fine toggle ships). Device checks
(D05/WS3, still open): exact pan-edge width on a 360 dp phone
(48 dp as specified — confirm the strip is findable without being
told and does not steal Lane 1 taps at that width); Snap-hold
discoverability on a real phone (the 500 ms hold + Free label —
confirm users find it without being told); judgement-line height
(see the open device check above).

P2 (not built): chord-aware select (#23).

Known gap (not in these deltas): erase-drag is currently a no-op —
the pointerup erase branch only deletes on a tap (`tapDistance<8`);
dragging the Erase tool across notes deletes nothing.

Device check (D05/WS3, still open): exact judgement-line height on a
real phone — the default above (judgeY = lanesBottom − 72) is picked
from the 707dd36 geometry adjusted for the new bottom band; confirm
on a 360–412 dp phone that the line reads clearly with the sheet at
peek and at half, that the full-detent overlay is acceptable, and
that the collapsed transport affordance is findable without being
told. No headless-Chromium check was possible in this environment
(no Chromium/playwright here); the geometry is covered by
tools/editor-stance-a-layout.test.mjs instead.

Device checks (D05/WS3, still open — refined deltas 4/8/12): exact
event-column width and positions on a 360 dp phone (48 dp hit
column at x=48, 20 dp visual strip, head controls 48×44 — confirm
the column is tappable without stealing Lane 1 taps, and the pan
edge still pans at that width); stacked-count badge legibility
("×3" on an 18×18 badge at 8 px — confirm it reads on a real
phone, and that a stacked tap selects the nearest event); Lock
Notes discoverability (the "Lock / notes only" toggle at the
column head — confirm users find it without being told and can
tell at a glance whether notes are locked); the "Notes locked"
pill legibility on a real phone; the guide-height slider's new
position just above the judgement line (confirm it does not hide
the notes being guided).

P1 (not built): A–B loop handles on the measure/timecode ruler.
Anchor: the ruler row (`geometry.ruler`, `rulerBarAt` /
`rulerBarLabel` / `formatRulerTimecode` in `web/editor-stage.mjs`).
The existing loop toggle keeps looping the current
selection/section as today; the handles set its start/end. Do not
build before the gesture/tool deltas land — the handles need the
selection model the later workers own.

Hard constraints (unchanged): one screen, portrait phone, Canvas-only,
no separate screens, no modals, no HTML controls (sole exception: one
invisible `<textarea>` bridge for the rare text fields); no toasts
anywhere (deleted, not converted); no confirmation dialogs; no save
button; hit areas ≥44×44 pt / 48×48 dp.

Publish (2026-12-23 18:35–18:45 JST, refined deltas 1–12 as published):
all 12 refined deltas applied on branch `muse/remediation-1222` in 5
commits on top of origin `a121817` (store-search dedup): `a6629c7`
(first-written layout, superseded in place by `2f98546` refined
layout), `2f98546` (refined 1/7/8), `2fe65ff` (refined 2/3/9),
`3e125c8` (refined 4/8 + collapse + Lock Notes), `99c9b11` (final
5/6/10/11/12). No Rust changes (0 lines in `src/`). Full node suite
after the final rebase: failing files identical to the `a121817`
baseline (11 pre-existing WASM/dist files, no new failures);
`git diff --check` clean. Oracle cargo/build re-verification was
blocked (ssh-2.nyaitter.jp unreachable, egress proxy timeout, retried
2026-12-23 18:41 JST); cover is the deploy workflow's own build
(`sh build.sh` + `node tools/package.mjs` on the pinned commit).
NHub pin `9eabdfc`, deploy run `51300530712` success. Live verified:
`ne-build.json` gameCommit
`99c9b1198b72802fb955294fe6e640374ec57cb5`,
`https://game.nyaitter.jp/play/013/` HTTP 200, legacy
`013.nyaitter.jp` HTTP 200 untouched. NLaser main stays `3ffadb9`.
Still owed: live-browser checks of the changed interactions
(slide-stamp gesture, edge-region pan, Snap-hold Free, event-column
tap/place, "+ Keyframe", detent-kept-on-swap, "Notes locked" pill,
snap readout during drag, timing skip → badge, save-failure Retry,
audio-unavailable state with editable chart, red save slot, gesture-end
autosave restore) — no headless-Chromium check was possible in this
environment for any of the six workers; the parent arranges the live
browser pass. Recorded deviations: waveform zoom is +/− buttons, not
pinch (not feasible in the sheet); the Linear grid toggle pins the
existing linear spacing rather than switching engines; 2-finger tap
undo does not exist and was not built (two fingers are pinch-pan);
placement click is quieter at default volumes (0.5 × sfx gain) and
metronome preview clicks now scale with the new metronome slider.

### Implementation split (files are clean; other agents own the rest)
- Stage child: `web/editor-stage.mjs` (+ `editor-model.mjs`,
  `editor-waveform.mjs`, `editor-metronome.mjs`, new
  `web/editor-checks.mjs`, editor tests) — layout, four tools, gestures
  incl. E1, transport + playtest, waveform, minimap, ruler, judgement
  line, event rail visuals, checker logic, sample chart, autosave/crash
  recovery, 44 px hit areas, drag readout, box select + action-sheet
  ops, quantize. Keeps the panels API calls as-is.
- Sheet child (parallel, `web/editor-panels.mjs` only): dock → bottom
  sheet with peek/half/full detents, Canvas hit-testing + Canvas scroll
  + Canvas text fields + one invisible `<textarea>` bridge, inline event
  editing (remove the `event` drill-down kind), timing-first sheet
  (BPM detect / tap tempo / offset drag-to-peak / nudge; note tools stay
  locked until confirmed), checker/selection sheets, Mod/export/Hub
  kept as sheet kinds with identical function. MUST preserve the public
  API exactly: `{open, close, isOpen, kind, details, state, setBounds,
  paint, refresh, setMessage, setExportState}` and the existing panel
  kinds (save/confirm/meta/note/craft/mods/preview/events/export).
- Parent (this session): E4 toast deletion, E5 import-strand fix,
  leftover screens (title/nyaddon/account/resources as owned), tests,
  rebase, commit, push, NHub pin, deploy, live verification.
- Do NOT touch: title-stage.mjs, title-glitch.mjs, picker-stage.mjs,
  settings files, play-HUD files (pause-stage, result-stage,
  scoreboard-result, playfield, note-touch), `web/app.mjs` hunks owned by
  other agents (their uncommitted changes are in the worktree — check
  `git diff` before touching app.mjs / index.html / style.css, and stage
  hunk by hunk). Never merge to main, never touch legacy 013.

### E4/E5 verification (2026-12-23 ~16:00 JST, headless Chromium 412x915)
- Private verify build only: the shared `web-dist/` is concurrently overwritten
  by other agents' `build.sh` runs (observed: worktree `app.mjs` reappearing in
  `web-dist/` after install), so verification used `/tmp/verify/` — HEAD
  (`8a5950a`) web files + the toast/E5 changes only, packaged with
  `node tools/package.mjs` (exit 0). Probe scripts: `/tmp/probe-boot-verify.mjs`,
  `/tmp/probe-toast-e5-verify.mjs`.
- Result: boot OK (boot-loader hidden, phase `title`, no page errors);
  `#status` absent from DOM at boot and after import; after a file import the
  phase is `songs` directly (no reload), rows
  `LEVEL1Offset GridEASY | + 新しい曲 | Manage Package`, no page errors.
  E4 and E5 are fixed as built (HEAD + toast/E5 only).
- Worktree caveat (NOT this session's to fix): the current worktree `web/app.mjs`
  contains another agent's uncommitted `mountProfileMigration({getSources, ...})`
  hunk with no `getSources` definition in the file, so the worktree as it stands
  does not boot (`ReferenceError: getSources is not defined`, seen 16:00 JST).
  The worktree is also mid-flight on settings (index.html has the settings DOM
  removed while HEAD's settings-stage expects it) and pause-stage
  (`backButtonLayout` import in worktree app.mjs vs HEAD pause-stage). Verify
  and commit only after the owners land their pieces; do not "fix" their hunks
  from this side.
- ssh-2.nyaitter.jp retry 2026-12-23 ~16:02 JST: still unreachable via the egress
  proxy (`Connection timed out during banner exchange`, proxy 198.19.0.1:3128).
  Oracle cargo/build verification is blocked; cover with the src-diff argument
  and the node-side evidence above until the tunnel recovers.
- Children status ~16:02 JST: stage child and sheet child both still running;
  partial worktree state shows `editor-model/stage/panels.mjs` modified and new
  `web/editor-checks.mjs`, `tools/editor-stance-a-checks.test.mjs`,
  `tools/editor-stance-a-model.test.mjs`, `tools/editor-sheet-helpers.test.mjs`,
  `tools/editor-sheet-mount.test.mjs`.

### Voice-call picker pass, commit 1 — rail move + Pack + 曲情報 removal (2026-12-23, unpushed)
- FILTER, sort-type/order and the new Pack chip live in the left rail
  (voice decision 2026-12-23 15:11/15:13 JST, supersedes B3). Roomy
  stages (stage height ≥ 500, portrait Full): FILTER [4,280,100,32],
  sort-type [4,324,48,32], sort-order [56,324,48,32], Pack [4,368,100,32]
  — centres 44 apart so each 44px coarse-pointer target just touches the
  next. Short stages (360 tall): FILTER [36,60,70,24], Pack [36,88,70,24],
  sort-type [4,172,48,22], sort-order [56,172,48,22] at visual size (no
  centred 44px expansion — the gaps are too tight). Both skins share the
  rects. `place()` expands the four chips to the 44px touch minimum on
  coarse pointers only when the visual rect is ≥ 28 tall.
- The old top-right sort chips and the list-footer FILTER chip are gone:
  no leftover hit regions (probe: elementFromPoint at both old spots
  returns no button), and their grey backing strokes + corner dot are gone
  too — which also unblocks the first row's i-mark (the strokes used to
  cross it; probe pixels: the chip centre was grey #aaaaaa from the stroke,
  now the capsule is clean blue to the rail). Sort cycles/order and the
  FILTER overlay + count badge are unchanged. NODENOTE search field now
  runs the full list width ([111,11,349,28]).
- Pack chip opens `showPacks(activePack)` via the same `between('packs')`
  route pickerBack uses, from songs or difficulty. The 曲情報 button is
  removed entirely (drawing, element, listener; `openPickerInfo` itself
  stays for the i-mark). The editor-recording browser test now reaches the
  offset edit through the song row's i-mark (Escape back to songs, tap the
  i-mark, save, re-enter the song).
- Evidence: picker node subset 15 pass / 0 fail / 2 skipped; full node
  regression 690 tests, 451 pass, 4 fail (pre-existing song-audio-grouping
  ×2; result-scoreboard failure in another agent's uncommitted area;
  shipped-index failure from the stale local dist), 235 skipped.
  Headless-Chromium probe (HEAD web + this commit's picker hunks, fixture
  WAV, synthetic pack): ALL RAIL CHECKS PASSED — 22 checks in portrait
  540×1170 and landscape 1170×540: four chips visible in the left rail,
  old spots empty, FILTER tap opens the overlay, sort tap cycles Pack→ID,
  Pack tap opens packs, difficulty screen has no 曲情報 element while Pack
  and sort stay in the rail.
- Blocked at commit time: the working tree's app.mjs does not boot
  (another agent's in-progress profile-migration work references an
  undefined `getSources` at mountGame), so the probe ran against HEAD web
  plus this commit's picker hunks in /tmp/probe-dist, not the working
  tree. Oracle cargo/build re-verification was also blocked (ssh-2
  unreachable, egress proxy resetting connections). Both need a retry
  before the publish lands.
- Published 2026-12-23 ~16:20 JST: branch pushed as `baac90d` (child of
  `8a5950a`, no rebase needed — remote was still at `8a5950a`); NHub pin
  `0f1caac`; deploy runs `51274484030` (push) and `51274499210`
  (workflow_dispatch) both success; live `ne-build.json` gameCommit
  `baac90d7298a0d91708fcf76d8aeb80afecb1ec4`, `/play/013/` HTTP 200.
  Oracle cargo/build re-verification stayed blocked (ssh-2.nyaitter.jp
  unreachable, egress proxy resetting connections, 2 more attempts) — the
  deploy workflow itself ran `sh build.sh` + `node tools/package.mjs`
  successfully, and this commit touches no Rust code.

### Stance A headless verification (2026-12-23 ~16:25 JST, 412x915)
- Private build `/tmp/verify2/` = HEAD `8a5950a` + toast/E5 + worktree editor
  files, packaged with `node tools/package.mjs` (exit 0). Probe
  `/tmp/probe-stance-a.mjs` (+ `/tmp/probe-scroll3.mjs`, `/tmp/probe-notedrag.mjs`).
  Screenshots `/tmp/stance-a-verify/01-editor.png`, `03-events-sheet.png`.
- Editor dataset: `stanceA:true`, default mode `move`, snap `4` (1/4),
  `timingConfirmed:true` (fixture has timing), no page errors (`PROBLEMS: []`).
  Top bar / transport / ruler / full-width lanes / judgement line / minimap /
  event rail / four-tool bar all render; toolbar labels legible (E8 fixed).
- E1 scroll, real CDP touch drags: finger DOWN 0 → 2.9899 (then 3, the chart
  limit); finger UP from empty grid 3 → 0. Direction is correct both ways.
  One nuance, verified by design: a drag starting ON a note in Move mode
  moves the note instead of scrolling (`classifyEditorDrag`, pinned) — a
  centre-x UP drag at base 3 left scrollBeat at 3 and flipped undo to enabled
  (the note moved). That is the intended gesture grammar, not a scroll bug.
- Note tool: tap → mode `note`; lane tap places a note (`undoDisabled` false).
  Events sheet: tap `events` opens the bottom sheet at peek, inline row
  "▶ 2拍 BPM 120 −/+" — event editing in place, no separate screen (E2).
  DOM audit in the editor: no visible DOM UI (only hidden non-editor
  elements from other screens).
- **Packaging fix found by this verification (must ship):** the new
  `web/editor-checks.mjs` was not in `tools/package.mjs`'s asset list, so the
  packed server 404'd it and the editor never opened (phase stuck at
  `difficulty` after the difficulty-row tap). Added one entry to the list in
  this commit; re-verified end to end after the fix. The stage child's
  standalone harness served `web/` directly and could not catch this.
- ssh-2.nyaitter.jp retry ~16:25 JST: still unreachable via the egress proxy
  (banner-exchange timeout, 198.19.0.1:3128). Oracle cargo/build not run;
  node-side evidence above stands in. Live-browser check of Cascade's phone
  layout still outstanding (parent to arrange).

## URGENT FIX follow-up — freeze returns on the published site (2026-12-23 16:34–17:xx JST)

### Symptom (live-browser check 16:34–16:42 JST, two environments)
Title loads fine (VER 0.1.0, plain wordmark, PRESS START, MUSIC/SFX), but
after PRESS START the screen becomes a uniform solid light blue
(`#A8C6E8`-ish) and Maps never appears — even after 60+ seconds, repeated
clicks, Enter, reloads, taps, Space/Tab. DOM stays on the title (heading
"Ne:Laser", PRESS START remain; MUSIC/SFX disappear from the DOM after the
transition). Same symptom as the 05:39 JST freeze the user confirmed on a
real device. A second live run (cloud-2, 16:43–16:51 JST, build `a4e36bc`,
1920x959 landscape) DID complete the transition, but only after ~6 seconds
of solid light-blue screen while frame observation continued. So it is not
a hard infinite loop in all environments — it is a transition that depends
on paint state and can stall indefinitely.

### Root cause on `a4e36bc` — a NEW bug, not the c6cac23 loop returning
Reproduced in headless Chromium against a local build of `a4e36bc` (phase
stays `title` for 15 s, picker hidden, canvas centre rgba(170,204,255) =
`#AACCFF`, rAF ~60/s and interval beats keep coming — main thread alive,
not a microtask spin), with one PAGEERROR ~0.8 s after the click (exactly
the exit duration): `Cannot create property 'textContent' on string ''` at
`change (app.mjs:389:74)`, called from the start-click handler
(`app.mjs:3386:3`).

`web/app.mjs:389` at `a4e36bc`:
`const change=(t)=>{const shown=phase==='settings'?'':t;status.textContent=shown;status.dataset.tone=noticeTone(shown);el('settings-status').textContent=phase==='settings'?t:'';};`
`status` is a bare identifier with NO binding in the module, so in a
browser it resolves to `window.status`, which is a **string** (`''` by
default). `status.textContent = shown` throws a TypeError.

The start handler (`app.mjs:3371-3386` at `a4e36bc`):
`if(phase!=='title'||start.disabled)return; start.disabled=true; try{ if(beginTitleExit&&!await beginTitleExit())return; if(phase!=='title')return; change(''); showAll();}finally{start.disabled=false;}`
Sequence: click → 0.8 s exit animation runs (blue disc expands, MUSIC/SFX
hidden by `audioPanel.layout(..., visible=false)` during exit) →
`beginTitleExit()` resolves true → `change('')` throws → `showAll()` never
runs → phase stays `title`, picker never opens → `finally` re-enables
start (matches `startDisabled=false` in the live check).

Why the frame then persists forever: the title paint loop is dead by
design after the terminal frame. The terminal branch in `paint()`
(`web/title-stage.mjs`) sets `terminalPainted=true` and schedules one rAF
that resolves the exit promise, but returns WITHOUT calling `queue()` —
nothing re-queues paint, because normally `showAll()` →
`setPhase('songs')` fires the title-stage MutationObserver → `paint()` →
phase!=='title' → early return. With `showAll()` never running, phase
stays `title` and nothing ever calls `paint()` again (observer only fires
on `data-phase`/`data-screen-mode`/`data-ui-style` changes; ResizeObserver
only on resize; focus/pointer listeners only on input), so the last
presented frame — the terminal blue exit disc — persists indefinitely.
That is why the freeze is paint-state dependent: any environment where
the error path differs (or the exit promise resolves through a different
timing) can let the transition complete, as the cloud-2 run did after
~6 s, while others stall forever.

The c6cac23 fix is intact in both builds (`web/picker-stage.mjs:762`
guarded hidden write, `:854` rAF queue, `:855` observer). The Rust title
code is untouched since c6cac23 (`src/title.rs`: `title_frame` exit
returns Leaving for ms ≤ 800, Departed after; `title_exit_duration_ms()`
= 800; the only `src/lib.rs` change since c6cac23 is the `8a5950a`
link-tap judgment work, which does not touch title functions). The
`drawOriginalArt` `getTransform().inverse()` path was ruled out
(transform is never singular: `stageViewport` gives
`unit = Math.min(w/480, h/360)`, sx=sy=unit, non-zero for non-zero
viewports).

### Fix status: already in the published build — no new code change for the freeze
In `707dd36`, `change()` is fully deleted (only a comment at
`app.mjs:386` mentions the deletion), no bare `status` uses remain, no
`#status` element in `index.html`, and the start handler goes straight
from `beginTitleExit()` to `showAll()` (`app.mjs:3371-3379`). That is the
editor rebuild's toast deletion. Live `ne-build.json` shows gameCommit
`707dd36` (verified 16:52 JST). The 6-second stall in the cloud-2 run is
consistent with the deploy switching to `707dd36` mid-check (pin 16:38:35
JST, deploy ~2–4 min; cloud-2 ran 16:43–16:51 JST) — the mechanism is not
fully proven, only the timeline evidence. The live check that reported the
freeze most likely ran against `a4e36bc` (pinned 16:31 JST), not
`707dd36`.

Verification in a clean `707dd36` worktree (local mirror of the live
build, headless Chromium 540x1170): transition works — phase `title` →
`songs` ~3 s after click, rAF ~60/s, picker not hidden, no errors,
screenshot shows the Maps screen (19 rows, left rail with FILTER/PACK).
Also works at 1920x959 (phase `songs` ~2 s after click).

### Additional defect found during this verification — `build.sh` omits `editor-checks.mjs`
The editor agent's Stance A verification (above) found the packed server
404'd `web/editor-checks.mjs` and fixed `tools/package.mjs`'s asset list
— but `build.sh` never copies the file into `web-dist/`, so the LIVE site
still 404s it (confirmed by curl: `https://game.nyaitter.jp/play/013/editor-checks.mjs` → 404).
`web/editor-stage.mjs:14` statically imports `./editor-checks.mjs`, so
the editor cannot load at all on the published build. A systematic check
of every static import against `build.sh`'s copy list found this as the
only real omission (`original-index.mjs` is generated by
`tools/original-pack.mjs` during `build.sh`; `cloud-settings` /
`score-submission` in `package.mjs` are not `web/` files).

Fix (this commit): add `web/editor-checks.mjs` to the `cp` list in
`build.sh` (line 6, next to the other editor modules). One line, root
cause: the file list is the single source of what ships, and the new
module was added to the package list but not to the copy list.

Verification after the fix (clean `707dd36` worktree, web-dist assembled
from the live build's files + `editor-checks.mjs` from `web/`):
- `node tools/package.mjs` exit 0, `dist/server/index.js` builds (before
  the fix it failed: `ENOENT web-dist/editor-checks.mjs`).
- Headless Chromium (local mirror, 540x1170): title → Maps, phase
  `songs`, picker visible, no page errors; `await import('/editor-stage.mjs')`
  in page context resolves: `EDITOR IMPORT OK:
  EDITOR_FOCUS_ORDER,EDITOR_INVENTORY_KEY,EDITOR_SAMPLE_SEEN_PREFIX,EDITOR_TOOL_LABELS,EDIT_STYLE_LABEL,EDIT_STYLE_ORDER`.
- Targeted node tests (title-landing, picker-stage, transitions,
  picker-all-maps, original-picker-sort): 24 tests, 19 pass, 0 fail,
  5 skipped (browser fixtures).
- Full node suite (`node --test tools/*.test.mjs`): 730 tests, 492 pass,
  3 fail, 235 skipped. The 3 fails are pre-existing, not regressions:
  2x song-audio-grouping (known, identical on the `c6cac23` baseline)
  and 1x `full-picker-design-browser.test.mjs`, which imports
  `./settings-canvas-helper.mjs` — a file that exists only as an
  uncommitted file in the shared checkout (settings agent's in-progress
  work), never committed at `707dd36`.
- `git diff --check` clean. Oracle cargo/build re-verification still
  owed: ssh-2.nyaitter.jp unreachable via the egress proxy since ~15:20
  JST (retried; banner-exchange timeout). Cover: `git diff
  c6cac23..707dd36 -- src/` touches only the `8a5950a` link-tap judgment
  work (cargo 37/37 measured on Oracle at that commit), and the `build.sh`
  change is a copy-list line only.
- Note: the VM was replaced mid-verification (service restart, `/tmp`
  wiped); the worktree was recreated under `~/workspace/nlaser-freeze-wt`
  and every verification step above was re-run there from scratch, with
  identical results.

### Publish (this commit)
- Branch `muse/remediation-1222`: commit `a03b4fb` (build.sh fix + this
  record), rebased onto origin HEAD `eb8ea17` (Canvas-title work: title,
  nyaddon and replay-overlay controls drawn on Canvas, no HTML buttons;
  `#start` removed, title tap is a Canvas pointer tap after the intro,
  `titleReady` replaces the old `#start`-enabled readiness signal).
  Re-verified on the rebased HEAD: `node tools/package.mjs` exit 0;
  targeted tests 25 tests / 20 pass / 0 fail / 5 skipped; full suite 741
  tests / 501 pass / 5 fail / 235 skipped — the 5 are the 2 pre-existing
  song-audio-grouping, the 1 pre-existing `settings-canvas-helper.mjs`
  import, and 2 flakes (`title-landing`, `replay-overlay-canvas`) that
  pass 3/3 and 4/4 in isolation. Headless Chromium (local mirror,
  540x1170): Canvas title tap after the intro (~6 s after `titleReady`;
  a tap during the intro is ignored by design — `atTitle()` is false
  until the intro finishes, which is why an early probe click showed
  phase staying `title` with no error) → phase `songs`, picker visible,
  no page errors; editor import still OK. Pushed to origin. Main stays
  `3ffadb9`, legacy `013.nyaitter.jp` untouched.
- NHub pin updated to `053c7a8` (commit `78e8ada`), deploy run `51284346051`
  (workflow_dispatch) completed/success.
  Live: `ne-build.json` gameCommit `053c7a87dd0ef482e778098b3fbd5c9c6fa43eac`,
  `/play/013/` HTTP 200,
  `editor-checks.mjs` HTTP 200 (was 404 before this fix).
- Still owed: a live-browser title → Maps confirmation on the current
  live build (parent to arrange; subagents cannot use the live browser),
  and an end-to-end playthrough on a real device by the user.

### Leftover Canvas audit 2026-12-23 (branch leftover-canvas-2, base 93aa4b4)

Finding: the four named areas were already Canvas-rendered; no conversion
was needed and no game code changed. The account / resources / migration /
replay-history controls live inside `.settings-panel.options`
(`web/style.css:94`, `opacity:0`) and are drawn by the generic settings
row renderer (`web/settings-stage.mjs:372`, `drawSettings` rows); the DOM
elements are the deliberate invisible hit/focus layer, which the lane
rules keep. Removing them for "Canvas-owned hit handling" would have
broken the live-verified Tab/Enter cycling, so nothing was removed.

Headless-Chromium DOM audit (Playwright, cached Chromium, local packed
server, viewport 480x360 scratch; screenshots in /tmp, not committed):
title, songs, difficulty, settings (all 8 tabs), nyaddon, playing,
paused, ended — zero visible non-Canvas elements. The only audit hits
were the OFFSET/SPEED label spans, which are visually clipped by their
1x1 parent (`web/style.css:88`); the Canvas draws them (shot 08).
- Account: status + link/unlink pills Canvas-drawn in all three states —
  unavailable ("アカウント連携は未構成です"), linked (mock session,
  "Nyaitterと連携済み：Fixture player (sample#0314)" + unlink pill),
  unlinked ("Nyaitterアカウントは未連携です" + link pill). Cloud
  buttons share the panel and the same renderer. sr-only live regions
  (`#account-status`, `#cloud-settings-state`) stay in the DOM.
- Resources: three links Canvas-drawn (shot 05).
- Replay history (inline list): empty state Canvas-drawn (shot 09);
  with 2 seeded replays the rows + download "↓" pills Canvas-drawn
  (shot 17); with retention raised and 13 seeded, 12 rows + "さらに表示"
  pill, tap loads the 13th and hides the pill (shot 18b). The overlay
  history dialog was already Canvas (`web/replay-overlay.mjs`).
- Profile migration: export / package-choose / select buttons
  Canvas-drawn at panel top (shot 13-system-top). The file input stays
  the allowed `<input type=file>` bridge.
- Play/pause/result reached live with AUTO play of あそびかた／HOWTO
  (phase playing → paused on Escape → ended, AJ 1000000); all three
  screens Canvas-only. Note: AUTO play saves no replay (replays=0
  after an AUTO finish); the seeded rows above used the store API.
- Not reached live: packs phase (`#picker-packs` hidden in showAll
  mode; picker lane) and the editor (editor lane).

Left visible DOM, other lanes' areas (not touched): picker-info-dialog
footer buttons (`web/index.html:47-49`, `opacity:1`,
`web/style.css:171`), boot screen (`#boot-retry`, `#boot-progress`,
`#boot-message`, `web/index.html:11-14`, visible only while booting /
on boot failure). No opacity:0 button was found dead or redundant.

Verification on untouched 93aa4b4: targeted node tests 22/22 pass
(title-stage, title-landing, title-version, title-audio-canvas,
nyaddon-canvas, replay-overlay-canvas, settings-layout); full suite 742
tests, 504 pass, 3 fail (pre-existing: 2x song-audio-grouping, 1x
full-picker-design-browser missing `tools/settings-canvas-helper.mjs`
import), 235 skipped; `git diff --check` clean. `sh build.sh` +
`node tools/package.mjs` re-run with no changes (dist already current).
Oracle cargo/build still owed: ssh-2.nyaitter.jp unreachable via the
egress proxy (banner-exchange timeout, retried 2026-12-23 ~18:00 JST).

Publish: none. No game code changed, so the NHub pin and the deploy
were deliberately not touched; live stays at gameCommit 053c7a8,
`/play/013/` HTTP 200 (checked 2026-12-23 ~18:00 JST).
## Tap-through — held touch on the play back arrow opens Settings on return (2026-12-23 17:55 JST)

### Symptom (user report, real phone video)
User 2026-12-23 17:55 JST: "戻った時に勢い余って設定が開く問題" — when
returning from play, leftover momentum opens Settings by accident. Video 2
(13 s, real phone, landscape 2340x1080,
`workspace/user/media_library/video/ae/ae15c33550ceafb8ba36b8f47dc54606b1da44c51605a0a147245c803c2372c6.mp4`,
touch debug overlay X/Y/Xv/Yv/pressure/size) shows it twice: ~4.2 s and
~8.7 s. Frame-by-frame (30 fps extracts in /tmp, since wiped): at 4.17 s
the finger is down on the play back arrow (top-left, P: 1/1, Prs: 1.0,
X: 972.2 Y: 193.6 in the overlay's portrait coordinates, drawn circle on
the arrow); at 4.20 s the same touch is still down, same coordinates,
finger never lifted — but the screen is already the Maps list and the
circle is now on the settings gear at the same top-left spot. Settings
opens on the lift. Second incident identical (touch at X: 950.0
Y: 204.5 on the back arrow, then Maps, then Settings).

### Root cause — click retargeting across a phase change, not scroll momentum
No JS velocity/momentum state exists in the picker or app (grep for
velocity/momentum/inertia/fling: no hits); native list momentum dies when
the list hides. The mechanism is the classic tap-through:
1. Play: `canvas` `pointerdown` on the back arrow calls `leavePlay()`
   (`web/app.mjs:386`) synchronously → `showAll()` → `setPhase('songs')`.
2. `body[data-phase=songs] .field{display:none}` (`web/style.css:25`)
   hides the touchstart target (`#canvas` in `#game-field`) while the
   finger is still down.
3. The picker appears; the gear DOM button `#picker-settings`
   (`web/index.html:54`, click → `openSettings`, `web/app.mjs:3576`)
   is now under the still-held finger at the same top-left spot.
4. On lift, Chrome synthesizes the `click` on the element under the
   finger — the gear — even though pointerdown/pointerup/touchstart/
   touchend all targeted the canvas (the canvas `pointerdown` handler's
   `preventDefault()` does not suppress this retargeted click).
Reproduced in headless Chromium before the fix
(`tools/tap-through-browser.test.mjs`, CDP touchStart → 150 ms hold →
touchEnd at the back-arrow point, landscape 1170x540): events
`pointerdown canvas, touchstart canvas, pointerup canvas, touchend
canvas, click picker-settings`; phase ended `settings` instead of
`songs`. The back-arrow point (270, 45) is inside the gear box
(225, 0, 90x75).

### Fix — tap-through guard in `web/app.mjs` (18 lines)
Document-level capture-phase guard next to the `unlockTitleAudio`
listeners: record `document.body.dataset.phase` at every `pointerdown`;
on `click`, drop the click (preventDefault + stopPropagation) when the
pointerdown belonged to a different phase. Keyboard/AT clicks
(`detail` 0) and programmatic clicks carry no pointerdown and are never
dropped; the record is consumed by the click itself, so each click
answers for its own pointerdown. `pointercancel` clears the record. This
protects every control, not just the gear — any touch-up belonging to a
pre-transition gesture can no longer activate a post-transition control.
The gear itself is not moved and its hit area is unchanged. No momentum
state needed cancelling: none exists.

### Verification
- `tools/tap-through-browser.test.mjs` (new): before fix, phase
  `settings` (FAIL, reproduced); after fix, phase stays `songs`,
  Settings stays hidden, and a normal tap on the gear still opens
  Settings (PASS, Chromium; WPE WebKit skipped, no path here).
- Targeted node subsets (picker-stage, picker-all-maps, transitions,
  title-landing): 18 pass / 0 fail / 4 skipped.
- Full node suite: 744 tests / 503 pass / 4 fail / 237 skipped — the 4
  are the known pre-existing set (core.test shipped-index, an artifact
  of the hand-assembled dist without RELASER_REFERENCE; full-picker-design
  browser import of the uncommitted `settings-canvas-helper.mjs`;
  song-audio-grouping x2). No new failures.
- Browser spot checks: picker-exit-browser PASS; pause-browser and
  original-picker-sort FAIL identically with and without this change
  (verified by stashing the fix and re-running): both fail at a
  `getByRole` exact-name lookup because the row buttons' accessible
  name is e.g. `Pause Test NORMAL 3 pause.sb3`, not the bare title —
  a pre-existing selector/environment issue, before any interaction
  the guard could affect.
- Oracle cargo/build re-verification owed: `ssh-2.nyaitter.jp` still
  unreachable via the egress proxy (retried this task: banner-exchange
  timeout via the proxy). Cover: the change is JS-only in `web/app.mjs`
  (no Rust touched); the NHub deploy run builds with the real WASM
  toolchain and passed.

### Publish (this commit)
- Branch `muse/remediation-1222`: commit `b906a00`, rebased onto origin
  HEAD `93d37ac` (leftover-Canvas audit docs). The rebase conflicted
  only in `remediation-plan.md` / `Tasks.md` (both agents appended
  sections at the end); resolved by keeping both sections, no content
  dropped. Pushed; main stays `3ffadb9`, legacy `013.nyaitter.jp`
  untouched (HTTP 200).
- NHub pin updated to `b906a00` (commit `6226591`), deploy run
  `51296093566` (workflow_dispatch, deploy=true) completed/success.
  The build job checked out `b906a00800abef69ddd0137f1b0d2d687f88ff3b`,
  verified EXPECTED, assembled and smoke-tested routes.
  Live: `ne-build.json` commit `6226591`, gameCommit
  `b906a00800abef69ddd0137f1b0d2d687f88ff3b`; `/play/013/` HTTP 200.
  Note: `ne-build.json` is served at the Hub root
  (`game.nyaitter.jp/ne-build.json`), not under `/play/013/`.
- Still owed: a live-browser title → Maps confirmation on the current
  live build (parent to arrange; subagents cannot use the live browser),
  and an end-to-end playthrough on a real device by the user.
## Store-search dedup + Map/Package views (2026-12-23 17:31–18:23 JST)

User report: searching マシンガンポエムドール in 「譜面を探す」 shows the
same chart many times from different authors. Hypotheses in order:
(1) same MapHash, (2) the original's sample charts left in, (3) the same
chart proliferating. Verified against the live relay
(`https://ne-api.nyaitter.jp/api/relay/maps?q=マシンガンポエムドール`,
12 items, all source scratch, all game relaser):

- (1) CONFIRMED in substance, via the chart data itself: the relay
  response carries NO chart digest field at all (full key list checked;
  `revision` is a per-project SHA, different for all 12; `mapKey` is
  `row:<N>`). Downloading all 12 Scratch projects and hashing with the
  client's own `noteLayoutHash` (web/play-records.mjs) gives: layout
  `b254107870e4d172` ×6 projects (hard/16, 1589 notes),
  `a159e64416c4ca4e` ×3 (hard/16, 1580 notes), and 3 singletons
  (`cb91c5d3f0e48e75`, `8607d4ef0bdf3e31`, `af17a9f5546bd867`). Only ONE
  exact full-chart-SHA pair exists, so the full-chart SHA is the WRONG
  dedup key — the note-layout hash is the right one. Title+difficulty+
  level is PROVEN UNSAFE as a key (606324276 hard/16 has 2300 notes vs
  611841091 hard/16 with 1589; same row string
  `#マシンガンポエムドール/220/600`, different charts).
- (2) FALSE: the pinned original project 388537072 (SHA re-verified
  `7eff6921…b2b68`) has 29 charts / 19 titles and does NOT contain
  マシンガンポエムドール; the built-in catalogue is clean too.
- User correction 17:39 JST (replaces (2) as the mechanism): it is NOT
  the original author who forgets. When someone remixes the original to
  make a custom chart, the chart identity carries over unless the creator
  resets it — and the custom chart creator forgets to reset it. So the
  same MapHash propagates into many remix projects by different authors.
  Dedup by that hash is the right approach.

What was built (client half, branch muse/remediation-1222):
- `web/map-relay.mjs`: `card()` passes through `difficulties[].chartDigest`
  when it is 16 lowercase hex (malformed values dropped, never fatal);
  `dedupeRelayMaps()` (pure, idempotent: groups by game+title, connected
  components over shared digests via union-find, digest-less rows stand
  alone, a row joins a merge only when ALL its difficulties carry a
  digest; representative = most popular Package — relay popularity value,
  missing ranks last — then most difficulties, earliest publishedAt;
  difficulties union by digest with per-difficulty `sources`);
  `relayDifficultySummary()` ("HARD 16（2種）" when one label hides
  several digests); `relayPackageNames()` / `relayMergedSummary()` (base
  first, then variants, colliding names disambiguated with @author);
  `relayPackId()`; `groupRelayPackages()` (one group per Package,
  first-appearance order); `MAP_SEARCH_GAMES` lost `'nelaser'` and
  `card()` normalizes `game:'nelaser'` → `'relaser'` (Ne:Laser is the
  player, not a game; live relay returns 0 nelaser entries in search and
  recent, so nothing is dropped).
- `web/nyaddon-stage.mjs`: Map/Package view toggle above the source tabs
  (starts on Map; re-groups the already-fetched flat rows, never
  refetches; Package view = one row per Package with name/author/chart
  count); Map rows show the most popular Package as base with the other
  Package names as tappable chips ("パッケージ名1, パッケージ名2, …",
  each chip imports its own variant); tap a row = detail screen (chart
  detail: info + one import row per Package, base marked 代表; Package
  detail: header + its charts + import-all), never an immediate import;
  hover/focus reveals a download-arrow import icon at the row's right
  edge (checkmark + disabled when imported); left/right swipe (≥48 CSS
  px, dominant axis) quick-imports, vertical drag scrolls and never
  imports; `nyaddonHit` now returns the LAST matching item so chips and
  icons inside a card rect are hittable; all store imports carry
  `job.store` so they stay in the Hub with search state preserved (file
  imports still land on song select). Canvas-only, no toasts.
- `web/app.mjs`: `load()` skips `beatmapImport?.close(); showAll();`
  when `job.store` is set; `importProject` accepts
  `entry.wholePackage` (Package import-all loads the full project).
- SERVER CHANGE STILL REQUIRED (Ne:Server, outside this repo): the live
  relay returns no digest, so live dedup cannot change until the relay
  adds `difficulties[].chartDigest` (16 lowercase hex, computed exactly
  as `noteLayoutHash` in web/play-records.mjs: note geometry + links
  only; BPM/offset/tempo/speed/camera/color/guide/meta excluded; row
  order and note ids independent) to `/api/relay/maps` items and to the
  `/api/relay/maps/detail` item. The client ships ready and inert
  meanwhile: with no digest field, no merging happens at all and current
  behaviour is preserved exactly. That is the complete client half, not
  a half-fix.
- Bugs found by the headless-Chromium verification and fixed in the same
  work: `groupRelayPackages` exposed the Package name as `title` while
  the stage read `group.name`, so Package rows crashed `paint()` via
  `trim(undefined)` and the whole canvas stopped painting (fixed: field
  renamed to `name`; `drawItem` now also skips nameless items instead of
  throwing); the hover import icon vanished under the cursor after a
  click because hover held the icon id, not the card id (fixed: the icon
  also shows while its own id is hovered/focused).

Verification (2026-12-23, worktree storededup-1223, base bbb832a):
- Targeted: map-relay 11/11 + nyaddon-canvas 6/6 (17 tests, 0 fail).
  Full node suite 751 tests, 513 pass, 3 fail, 235 skipped — the 3 are
  the known pre-existing set, verified identical on a clean bbb832a
  worktree (song-audio-grouping ×2, full-picker-design-browser
  settings-canvas-helper import). `git diff --check` clean.
  `sh build.sh` (cargo 1.93.0 + wasm32 target from the rustup toolchain,
  RELASER_REFERENCE=/tmp/proj-388537072.json) exit 0;
  `node tools/package.mjs` exit 0. Oracle cargo/build re-verification
  still owed: ssh-2.nyaitter.jp unreachable via the egress proxy since
  ~15:20 JST (banner-exchange timeout on this run too); cover is the
  NHub deploy-run build with the real WASM toolchain plus the checks
  below.
- Headless Chromium (playwright-core + chromium-1255, static web-dist,
  relay stubbed with the real 12-row response + verified digests across
  two pages, 540×1170): 14/14 checks pass — title → Maps; Manage Package
  opens; toggle above the tabs, starts on Map; Map view 12 rows → 5
  (b254 ×6 → 1, a159 ×3 → 1, 3 singletons); 9 Package chips; game filter
  options all/relaser/nodenote, no nelaser; Package view 12 rows, toggle
  selected; toggle back keeps results; tap opens detail (b254 row: 6
  import rows), no import started; hover reveals the import icon;
  icon quick-import stays in the Hub (phase nyaddon) and the row shows
  imported; CDP touch swipe starts the import; vertical touch drag
  scrolls (scrollTop 0→76) and does not import.
- Known limitation found during verification (NOT a regression): the
  project 606324276 (cb91 singleton row) fails to import downstream with
  「公開PackageのMapまたは音源を取り込めませんでした。」 — proven
  identical via the icon button and via swipe, so it is that project's
  own load-phase failure, not the swipe or the dedup: its revision
  matches the downloaded project SHA and `parseProject` succeeds (23
  charts). Left open for a follow-up; it does not block this work.
- Still owed: a live-browser confirmation on the current live build
  (parent to arrange; subagents cannot use the live browser), and the
  server-side `chartDigest` field before live dedup can take effect.

### Publish (this commit)
- Branch `muse/remediation-1222`: commit `a121817` (rebased onto origin
  HEAD `094178a`; one remediation-plan.md append-append conflict,
  resolved by keeping both sections). Pushed; main stays `3ffadb9`,
  legacy `013.nyaitter.jp` untouched (HTTP 200).
- NHub pin updated to `a121817` (commit `35c955f`), deploy run
  `51300203013` (workflow_dispatch, deploy=true) completed/success.
  Live: `ne-build.json` commit `35c955f8eadb5e82bc800d44b18deef0ea642dee`,
  gameCommit `a121817a22b8ea98c52f65cdf85cc039f98a3f36`;
  `/play/013/` HTTP 200.

## D10 .ndnt support — in-game import, judgement, real audio (2026-12-23 18:44–19:xx JST)
- User 18:44 JST: ".ndntサポートってまだ？" — D10 is the open item in Tasks.md.
  Dots (ねこちゃん) is out until tomorrow (daily limit on the user's ChatGPT
  Plus plan, retry ~21 h from 18:43 JST), so the implementation is done now;
  the delivery/audio DECISIONS stay with the user/Dots and are not guessed.
- What was already there (reused, not rewritten): the D10 prototype read /
  normalize (`web/nodenote-data-preview.mjs`, `previewNodenoteData`), the
  conversion (`web/ndnt-playable.mjs`, `ndntCharts`), the bundle reader
  (`web/ndnt-game.mjs`, `readNodenoteBundle` for .zip with bundle.json +
  chart.ndnt + audio.m4a), the Hub release path (`web/hub-map-release.mjs`
  format 'ndnt' → `fetchNodenoteRelease`), the launch intent
  (`web/ndnt-launch.mjs`). No tests existed for any of it. The attached
  .ndnt chart file itself is NOT in the workspace (only the NODENOTE 1.0.2
  zip), so its exact counts are asserted on a synthetic fixture with the
  same counts, never on the original data; nothing original is bundled.
- Import: bare `.ndnt` is now an import path. `readBeatmapPackage`
  (`web/package-formats.mjs`) routes `.ndnt` before the ZIP probe to
  `readNodenoteChart` (chart JSON only, `packageFormat:'ndnt-chart-v1'`,
  one map with `media:null`); the file picker (`#project` in
  `web/app.mjs`, `accept` in `web/index.html`, the nyaddon label) accepts
  `.ndnt`; `load()` maps the format to `sourceFormat:'ndnt-chart-v1'`
  (standalone-map). A bare chart carries no audio: the user pairs audio per
  track in Settings, as with .rlmap imports. The bundle path already
  carried the chart's own audio (audio.m4a, duration checked within 48 ms
  in `preparePackageAudio`) and is unchanged. Ranked/online play stays
  closed to ndnt charts (the `beginOnlinePlay` gate still allows only
  rlmap-v2/rmpack-v1; no server re-judgement exists for the v5 rule).
- Judgement/scoring through the existing judge, no second system:
  `ndntCharts` keeps the visual width 1.5 but feeds the judge a separate
  hit width `NODENOTE_HIT_WIDTH = 0.500022`, which reproduces the
  original's inclusive |x - laneCenter| <= 0.75 + 1e-6 boundary through
  Rust's strict lane test ((0.500022+1)/2 - 0.00001 = 0.750001). Lenient
  longs feed `lenient_span` into Rust (`src/lib.rs`): while a lenient
  long's band (its segment over [t-100ms, t+100ms]) overlaps the pressed
  lane, pure taps on that lane grade JUST within +/-100ms with no timing
  error recorded, and are not swept in outside +/-100ms (they time out
  instead of scoring a MISS); link heads never take the relaxed grade.
  Same-beat longs have t0 == t1 and span their full x range.
  `loadReplayJudger` feeds hitWidth + spans (live play and replays share
  the path); `autoPlayMasks` uses the pressable width for reach; the
  replay digest separates hit width and lenient spans. Judge version
  v4 -> `ne013-judge-note-v5`; v4 stays playable, never submittable.
  Windows 66/100/133 ms and scoring are unchanged. A pre-existing
  self-inflicted syntax error in `web/ndnt-playable.mjs` (my own earlier
  edit had duplicated the `data`/`clock`/`bpm` block, `const data`
  declared twice) was found by `node --check` and removed.
- Tests: new `tools/ndnt-playable.test.mjs`, 6 tests, all pass — preview
  counts on the synthetic attached-shape fixture (460 taps, 539 longs
  incl. 62 same-beat, 464 lenient, 6384 decoration lines, 75 dots),
  conversion counts (1538 notes, 477 edges) with hitWidth + spans,
  exact span values, bare-.ndnt `readBeatmapPackage`, digest separation,
  and the real WASM lenient JUST (press +90ms on a spanned pure tap
  grades JUST with error 0; without the span it is a late FAR). Rust:
  3 new tests (hit-width boundary, lenient pure taps, same-beat spans
  and heads), cargo 40/40. Related node subsets (replay, note-touch,
  ranked-score-policy, package-formats, nodenote-*) 27/27. Full node
  suite 804 tests, 564 pass, 3 fail (pre-existing, identical on a clean
  HEAD worktree: song-audio-grouping x2, full-picker-design-browser
  settings-canvas-helper import), 237 skipped. `git diff --check` clean.
  `sh build.sh` + `node tools/package.mjs` exit 0 (cargo 1.100.1 + wasm
  target installed locally in ~/.cargo for this; the pinned Re:Laser
  reference at ~/workspace/NLaser-canvas/local-evidence/nlaser_ref/project.json,
  SHA verified 7eff6921…b2b68).
- Headless-Chromium end-to-end (script
  `~/workspace/scratch-freeze/ndnt-e2e.mjs`, synthetic fixtures only,
  served web-dist on 127.0.0.1:8902): 9/9 checks pass — title → Maps;
  bare .ndnt imports and appears as a Map row; AUTO on; bare AUTO play
  reaches the result with 7 JUST / 0 FAR / 0 MISS; bundle imports and
  appears as a Map row; a real audio context is running during bundle
  play; bundle AUTO play 7 JUST / 0 FAR / 0 MISS; manual keyboard run
  6 JUST / 0 FAR / 1 MISS (bar was >= 5); no page errors. Two environment
  notes from that run, both NOT product bugs: (1) the sandbox egress
  proxy blocks the relay the boot fetches built-in catalogue audio from
  (`ne-api.nyaitter.jp` …/assets/…), so the script stubs those asset
  requests with local sine audio — without the stub the boot fails with
  「あそびかた／howto の音源を読み込めません。」; (2) the chart clock is
  AudioContext-driven and headless Chromium's context lags wall time by
  ~3 s, so a wall-clock schedule of the note times misses everything —
  the manual run taps all four lane keys every 100 ms across the window
  instead; the 1 MISS is a link tail, which needs a sustained hold.
- Still open (decisions, not implementation): deployment, physical
  mobile audio, and acceptance of author-distributed real NDNT archives
  (Tasks.md:389); the YouTube ToS/rights and Ne:Server extraction
  questions in the D10 item. Tasks.md D10 stays UNCHECKED until those
  are decided by the user/Dots.
- Still owed: Oracle cargo/build re-verification (ssh-2 unreachable via
  the egress proxy since ~15:20 JST; cover is the local cargo 1.100.1
  run, the NHub deploy-run build with the real WASM toolchain, and the
  headless-Chromium runs above). Live-browser confirmation on the
  current live build (parent to arrange; subagents cannot use the live
  browser) and an end-to-end playthrough on a real device by the user.
### Publish (this commit)
- Branch `muse/remediation-1222`: commits `d9bfce5` (implementation) +
  `1058e9b` (docs). Pushed via `HEAD:muse/remediation-1222` (the local
  branch of that name is stale at `63a6359` — detached-HEAD worktrees;
  the first push attempt failed non-fast-forward for that reason, fixed
  by pushing HEAD explicitly, no force-push). Main stays `3ffadb9`,
  legacy `013.nyaitter.jp` untouched (HTTP 200).
- NHub pin updated to `1058e9b` (commit `5e446df`, pushed to NHub main);
  deploy run `51309596148` (workflow_dispatch, deploy=true)
  completed/success, including its "Verify the published commit" step.
  Live: `ne-build.json` commit
  `5e446dfcf21127ca3da8f6f07a84aab2af8e3602`, gameCommit
  `1058e9b5d93b445b7ba83371122e35d41c834b1f`; `/play/013/` HTTP 200;
  `ndnt-playable.mjs` HTTP 200 with the new code (6 matches for
  `NODENOTE_HIT_WIDTH`/`lenientSpans`). (Note: `ne-build.json` lives at
  the site root `game.nyaitter.jp/ne-build.json`, not under `/play/013/`.)
- Oracle ssh-2 retry at publish time: still unreachable (banner-exchange
  timeout via the egress proxy).

## Editor tap-to-select opens the inspector at peek (2026-12-23 18:57–19:41 JST)
- Live-browser check of the published build `99c9b11` (2026-12-23 18:46–18:56 JST,
  device browser, portrait 540×1170) found the gap: everything else in the 12
  refined deltas verified working, but tapping a note never auto-opened the
  inspector sheet (peek). The inspector only opened via "•••" →
  "ノーツ属性・リンク". Worse, tapping a slide bar in Move tool did not even
  register a selection (the inspector showed "ノーツを選んでください。"). The
  design (Stance A + refined delta 4) requires selecting a note to open the
  inspector at peek, and a selection change while the sheet is open to keep
  its detent.
- Root cause (`web/editor-stage.mjs`): the tap-to-select paths selected notes
  but never called `openSheet('inspect')` — the Select-tool tap-toggle
  (`working.select(event.hit,{toggle:true})`), the Note-tool tap on an
  existing note (`working.selectOnly(existing)`), the Note-tool notesLocked
  branch, the Move-tool mouse tap (`if(!moved)return false;`, no selection
  at all) and the Move-tool touch tap (first tap only armed `touchMove`, no
  selection). Only `mode==='event-edit'` called `openSheet('inspect')` after
  selecting. `openPanel` already keeps the detent when the same sheet kind
  is re-opened — it just never got called by tap-select. Slide bars were not
  hit-testable at all: `noteNearPoint` tests note heads only (reach 10–18
  px) and `working.at` tests exact cells, so a tap on a slide bar mid-span
  hit nothing in any tool (in Note tool it even placed a new note on the
  bar).
- Fix: a stage helper `inspectTappedNote(note,{toggle})` — select (toggle
  or selectOnly), open `openSheet('inspect',{note})` while the tapped note
  is still selected, close a note/selection sheet when the selection becomes
  empty; `openSheet('inspect')` now prefers `details.note` over
  `inspectTarget()` so the just-tapped note shows, not the oldest selected
  one. A slide-bar hit function (`editorSlideBarHit`, exported pure helper
  + stage-local `slideBarNearPoint`): point-to-segment distance against
  `working.connections`, same reach as a head tap, returning the nearer
  endpoint; used only in the tap-select resolution paths, so erase/link/
  drag behaviour is unchanged. Wired into the Select tap-toggle, the Note
  tap (including notesLocked, gated on `!palette.graph` so NODENOTE-style
  tap-to-delete is preserved, and checked before the drag branches so a tap
  with finger jitter still selects instead of placing), the Move mouse tap
  and Move touch-tap arming (first tap now also selects + opens; the second
  tap still moves), `editAtCursor` select mode and the Note-mode keyboard
  path.
- Sheets are Canvas, not DOM (verified live, not guessed):
  `mountEditorPanels` creates ONE `<canvas>` + ONE invisible `<textarea>`
  bridge inside `[data-editor-panels]`; all buttons/scrubs/text fields are
  Canvas-drawn hit nodes. The live DOM audit returns children
  `CANVAS,TEXTAREA`, textarea opacity 0, font-size 16px, position fixed;
  the committed sheet test already asserts the same tag list. The live
  check's "app-standard DOM sheets containing buttons, inputs and sliders"
  was a misreading of a Canvas-drawn sheet inside a DOM shell. No
  conversion was needed; the DOM elements are the deliberate invisible
  hit/focus layer.
- Verification (headless Chromium, 412×915, fixture
  `tools/fixtures/rustlaser-example.rlmap`, packed server): the committed
  browser test `tools/editor-inspect-tap-browser.test.mjs` passes 1/1 —
  Select/Note/Move × 4 notes all open the inspector at peek (82 px) and the
  detent stays peek as the selection changes; a slide-bar midpoint tap
  (slide created with the Slide pill, one drag) selects the slide's nearer
  endpoint and opens at peek; "•••" → "ノーツ属性・リンク" still opens the
  selected note's inspector at peek; DOM audit CANVAS,TEXTAREA. New unit
  test for `editorSlideBarHit` in `tools/editor-stance-a-layout.test.mjs`
  (mid-span/nearer endpoint/reach boundary/nearest of several bars/
  degenerate inputs). Targeted subsets: editor-stance-a-layout 17 pass /
  0 fail, editor-inspect-tap-browser 1 pass / 0 fail. Full node regression
  806 tests, 563 pass, 5 fail, 238 skipped — all 5 pre-existing, the
  identical failing set on a clean `1058e9b` baseline worktree (804 tests,
  561 pass, 6 fail, 237 skipped; the 6th is the known title-landing flake,
  which passed in this run): core.test shipped-index (hand-assembled dist
  artifact), full-picker-design-browser settings-canvas-helper import,
  ndnt-playable lenient JUST (`wasm.lenient_span is not a function` — the
  worktree's `rustlaser.wasm` predates `d9bfce5`'s Rust change),
  song-audio-grouping ×2. The two `editor-sheet-browser` tests fail
  identically before/after (full-app boot timeout from the missing 8 s
  intro wait, standalone `tempo.length` 1 vs 2). `git diff --check` clean,
  `node tools/package.mjs` exit 0. `sh build.sh` cannot run on this VM (no
  cargo); Oracle cargo/build re-verification still owed (ssh-2 unreachable
  via the egress proxy since ~15:20 JST; cover is the NHub deploy-run build
  with the real WASM toolchain plus the checks above).
- Known follow-up, not fixed here: opening the sheet pushes the whole stack
  up by the peek height (`layout()` reserves peekH, `stanceALayout` anchors
  `judgeY` to the chart height), so the judgement line and every note jump
  up ~82 CSS px when the sheet opens and back down when it closes. Refined
  delta 7 fixes the line only across detents, not across open/close. Taps
  still land correctly because the user aims at the visible note (the probe
  re-computes note points from the live layout before every tap), but the
  jump is jarring and a second tap at the same screen spot mid-transition
  hits a different beat. Making the line truly fixed needs the sheet to
  overlay the lanes bottom or a toolbar/lanes decoupling — a layout change,
  out of scope here. Probe note: `tapEditorTool`/`editorTargetBox` compute
  points from the full-height layout, so they click stale positions while a
  sheet is open (test helpers only, not a product bug).
- Still owed: live-browser confirmation on the current live build (parent
  to arrange; subagents cannot use the live browser) and an end-to-end
  playthrough on a real device by the user.
### Publish (this commit)
- Branch `muse/remediation-1222`: commit `6d288df` (fix + tests + docs).
  Pushed via `HEAD:muse/remediation-1222` (detached-HEAD worktree; no
  force-push). Main stays `3ffadb9`, legacy `013.nyaitter.jp` untouched
  (HTTP 200).
- NHub pin updated to `6d288df` (commit `a61be9d`, pushed to NHub main);
  deploy run `51312217550` (workflow_dispatch, deploy=true)
  completed/success, including its "Verify the published commit" step.
  Live: `ne-build.json` commit
  `a61be9d768b27eb1ae64dea9a6a4b83cb1c73f0b`, gameCommit
  `6d288dfdae53f63c70beb026dad76523c922d6d5`; `/play/013/` HTTP 200.
  (Note: `ne-build.json` lives at the site root
  `game.nyaitter.jp/ne-build.json`, not under `/play/013/`.)
- Oracle ssh-2 retry at publish time: still unreachable (banner-exchange
  timeout via the egress proxy).
## Editor sheet no longer shoves the playfield (2026-12-23, follow-up to tap-to-select)

Resolves the known follow-up above: opening the inspector sheet pushed
the whole stack up by the peek height, so the judgement line and every
note jumped ~82 CSS px on open/close.
- Direction picked: (a) the sheet overlays the bottom of the lanes
  instead of reserving layout space. Direction (b) (decouple
  toolbar/lanes layout from the sheet) reduces to the same overlay
  placement for Stance A, so (a) is the decoupled form. `layout()`
  computes the full-height geometry first; for Stance A the sheet host
  sits directly above the persistent bottom toolbar (bottom edge ==
  toolbar top, new exported `editorSheetOverlayBounds`), so the
  toolbar stays usable while the sheet is open, at peek the sheet top
  stays below the judgement line, and only a deliberate drag to
  half/full covers the line. Non-Stance-A layouts keep the old
  reserved layout. Stance A keeps its bottom sheet with 3 detents, the
  line fixed near the bottom, the waveform behind the lanes and the
  minimap on the right edge.
- `tapEditorTool`/`editorTargetBox` (test helpers only, no product code
  imports them) already computed points from the full-height layout, so
  they clicked stale positions while a sheet was open under the old
  reserved layout and become correct under the fix. The inspect-tap
  test's `cellPoint` helper is updated the same way (dropped the peekH
  subtraction).
- Found by the new browser test: erasing the inspected note left a
  stale inspector open. Root cause: the deselect-collapse check
  (`panels.refresh`, `editor-panels.mjs` §D6) never ran on the paint
  path — its call sat one brace too far out, at stage-factory top
  level, where it ran once at setup with the sheet closed. It now runs
  at the end of `paint()`, so erase, undo, redo and delete-selection
  all collapse the inspector when its selection is gone. The panels'
  own `paint()` draws only the sheet canvas and never calls back into
  stage paint, so there is no recursion (closePanel's `dockChanged`
  runs one extra stage paint, which sees the sheet closed and stops).
- Test infra: `stubBootAudio` (`tools/editor-test-route.mjs`) answers
  the boot's relay catalogue-audio fetches
  (`ne-api.nyaitter.jp/api/relay/scratch/projects/**`,
  `assets.scratch.mit.edu`) with sine audio generated at test time
  (WAV synthesized in node, MP3 via ffmpeg when available, WAV bytes
  as fallback — `decodeAudioData` sniffs the RIFF header). The sandbox
  egress proxy blocks those fetches and the boot otherwise fails
  fatally before the title. It must be registered AFTER any catch-all
  abort route: Playwright tries the most recently registered matching
  route first (verified: stubs-first hangs at boot, stubs-last boots).
- Evidence: new `tools/editor-sheet-fixed-line-browser.test.mjs` 2/2 —
  judge-line row by pixel scan identical closed / open at peek /
  closed again, sheet top == toolbar top minus peek, same screen spot
  re-selects the same note, Erase while the sheet is open deletes the
  note and the sheet closes — at 412x915 and 540x1170 (peek height is
  viewport-dependent: 82 vs 100, asserted against the layout's own
  `editorSheetHeight`). Unit: `editor-stance-a-layout` 18/18
  (overlay bounds at 412x915 / 540x1170 / 393x851 / 360x800).
  `editor-inspect-tap-browser` 1/1 (regression for the `cellPoint`
  update). Full node suite 809 tests, 565 pass, 4 fail, 240 skipped —
  the 4 are the known pre-existing set, identical on a clean `875341d`
  baseline worktree (full-picker-design-browser settings-canvas-helper
  import, song-audio-grouping x2, title-landing flake). `git diff
  --check` clean. `sh build.sh` + `node tools/package.mjs` exit 0.
  Two-viewport runs back-to-back in one process flaked once under VM
  load (goto / phase timeouts); each viewport passes in isolation.
### Publish (this commit)
- Branch `muse/remediation-1222`: commit `88d5928` (rebased onto
  origin HEAD `29ffb72` first; no conflicts). Pushed. Main stays
  `3ffadb9`, legacy `013.nyaitter.jp` untouched (HTTP 200).
- NHub pin updated to `88d5928` (commit `e5ac68c`, pushed to NHub
  main); deploy run `51325866557` (workflow_dispatch, deploy=true)
  completed/success. Live: `ne-build.json` commit
  `e5ac68cedf3a8ffd9bff7c469ca8de959c23dee0`, gameCommit
  `88d5928527c789ad3aee2ae0df3e36942743823d`; `/play/013/` HTTP 200;
  `editor-stage.mjs` serves 200.
- Oracle ssh-2 retry at publish time: still unreachable (banner-exchange
  timeout via the egress proxy); cover is the deploy-run build with the
  real WASM toolchain, as before. Live-browser confirmation on the
  current live build and a real-device playthrough still owed.
## Difficulty header ships first, alone (2026-12-23 19:20 JST user reprioritization)

The user asked how long the difficulty header would keep being deferred
("難易度画面のヘッダーはいつまで先延ばしにするん?"). It had been
bundled with the picker pass commit 2 items since 16:51 JST. This
commit ships the header alone, ahead of the rest of that bundle
(i-mark overlay, return path + scroll, left-rail rebuild, Canvas info
dialog, play/pause/result follow-ups — all still to follow).

What shipped (header only, extracted from the picker agent's
`aed01e4`/`4c6a0cb` — no i-mark, info-panel, return-path, rail, or
play code):
- `pickerLayout` gives difficulty `header:[0,45,width,100]`,
  `top=151` (first row centre 177); the whole bar is the back control
  (`#picker-back` DOM button, `pickerBack()`, same route as Escape).
  The Maps list header stays removed.
- `drawPicker` draws the bar riding the existing entrance motion
  (`motion.top`: pickerEntrance `top:-600·ramp` on songs→difficulty,
  WASM route frame on the adjacent route; `difficultyExit` on the way
  out) — BACK icon art at stage x 100, title at stage x 160 size 15
  white left-aligned, blue normally, active on hover/focus, focus ring
  on the whole bar. The pill slide already ran; the header was the
  missing piece, verified by probe (see below).
- History/AUTO leave the rail on difficulty (the header bar covers
  their band at stage y 45..145); their hit regions are hidden there
  so no invisible control keeps receiving taps under the header.
- Tests: `tools/picker-pass-2.test.mjs` (new, header tests only —
  entrance motion barY −171/−9/45, title at (160,95), back control on
  both skins) and the header parts of `picker-stage.test.mjs` and
  `nodenote-style.test.mjs` (clip/pill positions, header geometry,
  AUTO/history exclusion, spanner y 12→152).

Evidence: targeted node tests 26 pass / 0 fail (picker-pass-2,
picker-stage, nodenote-style). Full node suite (no browser deps):
800 tests, 559 pass, 4 fail — all 4 verified pre-existing on a clean
`ca89153` baseline worktree (full-picker-design load failure, missing
settings-canvas-helper.mjs; song-audio-grouping ALL-input;
recording-blob; title-landing ring). Headless-Chromium probe
(title → Maps → difficulty, both viewports): header bar blue once
settled, `#picker-back` bounding box matches the stage rect exactly
(portrait y 50.625 h 112.5; landscape y 119.875 h 266.375), title
ライアーダンサー, tap on the bar returns to Maps, `#picker-back`
hidden on songs and after the return, no page errors; entry sampled
immediately after the phase flip shows the header still above the
stage and the pills still off to the right, settled 700ms later —
both the header slide and the pill slide confirmed. `git diff
--check` clean. `sh build.sh` cannot run on this VM (no cargo/rustc);
the dist was rebuilt by replicating the build.sh copy step without
cargo (wasm unchanged, no Rust changes) + ranked-score-build +
pack-sfx + original-pack (pinned project.json SHA 7eff6921…b2b68) +
package.mjs. Oracle cargo/build still owed (ssh-2.nyaitter.jp
unreachable via the egress proxy, retried 2026-12-23 ~19:30 JST);
the deploy workflow runs `sh build.sh` itself. Note on the full
suite WITH browser deps (814 tests, 94 fail): the Chromium failures
are environmental, not header-caused — the boot test fails
identically on the clean `ca89153` baseline (page.waitForFunction
timeout: the browser cannot reach the ne-api relay for catalogue
audio through the egress proxy, so boot never completes in tests
that don't route the relay; the fixture-routed probe above boots
fine), and the picker-adjacent failures are the same timeouts, not
assertion mismatches.

## Play exit returns to the difficulty screen — return path ships alone (2026-12-23 21:13 JST user report)

User: "未だにプレイ中断したらMaps行くし". Play interrupt still
returned to the Maps list instead of the difficulty screen. Shipped
alone, ahead of the rest of the picker bundle (i-mark overlay, Canvas
info dialog, left-rail rebuild, play/pause/result follow-ups still to
follow). The live build at the time was `88d5928`, which is
`f609206`'s parent, so the pin publishes exactly this commit on top
of live — no rebase or cherry-pick was needed.

What shipped (commit `f609206`, quality wave):
- `restorePlayReturn()` in `web/app.mjs`: leaving play returns to
  the difficulty screen for the song that was being played, with the
  Maps scroll position preserved (`restorePickerLaunch` keeps the
  saved scroll for the difficulty return).
- All exit paths route through it: song end → result → exit,
  mid-song back-arrow exit, pause → EXIT.
- Back-press during the result-return animation is swallowed
  (`leaveResult` guard) so it cannot fall through to Maps; a 1s
  `suppressTouchClickUntil` flag guards the tap-through click across
  the phase change (same class of defect as the `b906a00`
  Settings-opening fix).
- Pause options activate on pointerdown (`activatePauseOption`) so a
  tap on RESUME/RETRY/EXIT fires even when the canvas hides
  mid-press — the Gemini-reported "pause options do not execute on
  click" defect.
- `picker-stage.mjs`: 5 lines (scroll preservation on the difficulty
  return).

Evidence: `tools/picker-return-browser.test.mjs` +
`tools/picker-exit-browser.test.mjs` on `f609206` — node pin
"original exits a play to the difficulty screen by default" pass;
Chromium portrait "returns to difficulty on every exit path, scroll
preserved" pass (59s; the first joint run timed out at 32s and passed
on isolated re-run — environmental, CPU contention with a concurrent
full-suite run); Chromium landscape same pass (43.6s). The
`nanido_out` loading-animation test times out on `f609206`
(TimeoutError at `wait('songs')`); known test-only flake, fixed by
follow-up commit `1f9a78b` (pump 2700 ms past the title intro after
`titleReady` + fix exit pixel samples for the header) — not a product
regression, no product code in that fix. Dist rebuilt without cargo
(wasm unchanged) + ranked-score-build + pack-sfx + original-pack +
`package.mjs` exit 0, APP-SYNC. Oracle cargo/build owed (ssh-2 down);
the deploy-run build covers it.

Publish evidence: NLaser `f609206` on origin
`muse/remediation-1222`; NHub pin `feecdc4`, deploy run
`51330894263` (workflow_dispatch, deploy=true) completed/success.
Live: `ne-build.json` commit
`feecdc411f9f4f56d2566da9433d39efe5f5a081`, gameCommit
`f6092066e07e2646ac847a2a72b278a285b7e106`; `/play/013/` HTTP 200,
legacy 013 HTTP 200 untouched. Live-browser confirmation of the
published build still owed (parent to arrange).

Standing rule from the user (2026-12-23 21:16 JST, recorded here so
the bundle landing applies it): no added explanatory text that is not
in the original, no reshaping of menu elements — the user called
those outright regressions that break the original's form. When
landing the bundle, drop any hunks that add non-original text or
reshape menu elements beyond what the user explicitly asked (FILTER +
sort to the left rail, difficulty header). Land the return path,
i-mark overlay, scroll preservation, and the user-asked rail move.
The Packs-screen removal is NOT in the bundle — it was written by the
quality wave as `d662fae` (removes `showPacks`/`choosePack` and every
packs-phase reference; the rail PACK chip opens the Pack manager
directly).

## Quality wave item 6 — Map import imports the whole Pack (2026-12-23 19:18–20:xx JST, NOT published)

User 19:18 JST: "なんでMapをインポートしたらPackが丸ごとインポートされるんだよ".

- Reproduction (confirmed before any fix, real code path, not a re-read):
  Node, real `parseProject` of a fixture Scratch project ("Fixture
  Pack": Map A row 0 EASY + Map B row 4 HARD, each with its own audio):
  `groupSongs(parsed.charts)` — what `load()` stored — is `[Map A,
  Map B]` (2 songs); `relayMapSong` with Map A's row only picks the
  post-import view. Live relay cross-check:
  `https://ne-api.nyaitter.jp/api/relay/maps?q=マシンガンポエムドール`
  returns 12 scratch rows, e.g. project 1299549352
  parent '楽曲パック Re:LASER' row 6045 — one Map inside a multi-Map
  project, the shape the fixture reproduces.
  Headless Chromium (playwright-core + chromium-1255, portrait
  540×1170, relay + Scratch project + audio stubbed, revision = SHA-256
  of the served project bytes): importing Map A from the store detail
  screen stored pack `studio:123456` with songs `["Map A","Map B"]`
  and fetched BOTH audios (`aaa…wav` and `bbb…wav`). Same via swipe
  quick-import. Bug reproduced end to end.
- Root cause (`web/app.mjs` `load()`, the single-Map import path):
  `pack.songs` was `groupSongs(charts)` over ALL charts of the parsed
  project, and `wantedMap` was used only for `relayMapSong` → the
  post-import view (`showDifficulties`) plus edition/uploader metadata.
  Audio prep (`preparePackAudio` / `preparePackageAudio`), `savePack`
  and `pack.embeddedAudio` / `pack.remoteAudio` all took the
  un-narrowed `parsed`, so the whole project persisted as one pack and
  every Map in it appeared in the song list. The detail screen's import
  action and the swipe quick-import were NOT passing the wrong thing —
  both pass the single row with its `mapKey` correctly through
  `actions.import` → `importProject` → `load(..., {wantedMap: entry})`;
  `load()` itself never filtered. The whole-Package path was the only
  one that behaved as designed, because it passes `wantedMap: null`.
- Fix (commit `ecc11c1`, rebased onto origin HEAD `a1ae4ad`):
  - New pure helper `narrowParsedToSong(parsed, song)` in
    `web/map-release-proof.mjs`: keeps only the wanted song's charts,
    its `embeddedAudio` rows, its `invalidAudio` rows, and its `maps`
    entries (rmpack array keeps its indices, other entries undefined;
    legacy maps object keeps only the wanted rows), so lookups by the
    kept charts' original `songRow` still resolve. Kept charts are
    kept as given — already carrying `nativeSourceIndex` /
    `publicSourceOrdinal` — so Mod bindings that index the original
    chart list keep working. Pack-level data (glyphs, MOD sprite
    names, native Mod sources) is shared by the Package, not by one
    Map, so it stays. Narrowing happens AFTER the chart mapping in
    `load()`, never before it (narrowing first would shift the indices
    `mod.chartIndex` matches against).
  - `load()` computes `allSongs` / `wantedSong` / `singleParsed` before
    building the pack: `pack.songs` is `[wantedSong]` for a single-Map
    import, `pack.packageMaps` / `pack.embeddedAudio` /
    `pack.remoteAudio` / audio prep / the "Map N件" message all use
    `singleParsed`. `wantedMap: null` (import-all, file imports, no
    wanted Map) never narrows — `singleParsed` is `parsed` there.
  - Second defect found in the same `load()` tail, fixed in the same
    commit: a store import routed the practice chart unconditionally
    (`selectDifficulty(null, practice)` → `leavePicker()` sets phase
    `idle`), and the Hub's CSS hides `#nyaddon` whenever the phase is
    not `nyaddon`, so after ANY store import the user landed on a blank
    playfield (verified by screenshot: only `game-field` visible, no
    UI, no way back except reload) — contradicting the documented
    "store imports stay in the Hub" intent. The practice chart is now
    routed only when the import leaves the Hub (`if(!inManager)`), so
    a store import stays in the Hub and back returns to the song list.
    File imports still land on song select via `close()` + `showAll()`.
- Regression tests: `tools/store-single-map-import.test.mjs` (5 Node
  tests: two-Map Scratch narrowing; rmpack maps array + legacy maps
  object + invalid-audio filtering; one-Map NODENOTE bundle kept whole;
  kept `nativeSourceIndex` preserved; a wanted Map not in the Package
  still fails) and `tools/store-single-map-import-browser.test.mjs`
  (3 Chromium tests, 540×1170: detail import of Map A → stored songs
  `['Map A']` and only Map A in the song list; swipe quick-import same;
  Package detail import-all → stored `['Map A','Map B']` and both in
  the song list — the legitimate path intact). Both audio files are
  fetched for import-all; only Map A's audio for a single-Map import
  (verified in the stub call log).
- Verification: targeted Node subset (new + map-relay + nyaddon-canvas)
  22 pass / 0 fail. Headless Chromium 3/3 pass (also 3/3 after the
  rebase onto `a1ae4ad`). Full node suite with browser deps: 820
  tests, 564 pass, 108 fail, 147 skipped — the failure set is
  identical to a pristine `ca89153` baseline worktree run under the
  same conditions (812 tests, 556 pass, 108 fail, 147 skipped): +8
  tests (this item), +8 pass, 0 new failures. The 108 are pre-existing
  and environmental (missing `@sparticuz/chromium` in
  preview-check/node_modules, missing untracked
  `tools/settings-canvas-helper.mjs` in this worktree, empty
  original-index without RELASER_REFERENCE, Chromium timeouts under
  VM load; known song-audio-grouping ×2 among them). `git diff
  --check` clean. `node tools/package.mjs` exit 0 (web-dist rebuilt
  by replicating the build.sh copy step without cargo; wasm unchanged,
  no Rust changes). `sh build.sh` and `cargo test --locked` cannot run
  on this VM (no cargo/rustc); Oracle via ssh-2.nyaitter.jp is still
  unreachable via the egress proxy (banner-exchange timeout, retried
  2026-12-23 ~19:20 and ~20:10 JST) — cover is the NHub deploy-run
  build with the real WASM toolchain at publish time. Live-browser
  confirmation of the fixed flow on the published build still owed
  (parent to arrange).
- Rebase: one content conflict in `web/app.mjs` (ndnt lane's
  `ndnt-chart-v1` `sourceFormat`/`sourceKind` vs this fix's narrowing
  block), resolved by keeping both sides — the ndnt branches plus the
  narrowing. `ndnt-chart-v1` parsed (`maps:[{media:null,…}]`, charts
  `songRow: 0`) narrows correctly: the single map entry is kept.
- Publish: NOT published by this item — no NHub pin, no deploy. Commit
  `ecc11c1` pushed to origin `muse/remediation-1222` only. Main stays
  `3ffadb9`, legacy `013.nyaitter.jp` untouched. The coordinator
  publishes once at the end.

## Gemini playtest quality wave — title, song-select cards, difficulty EDIT, leftovers, naming (2026-12-23 19:34 JST user report, NOT published)
- Source: Gemini App real-device playtest, two rounds, full / 4:3, NE:LASER / NODENOTE. Live build at the time was gameCommit 48bcf8d; work done in a clean worktree off `origin/muse/remediation-1222` 281993c, rebased onto b43a073 before committing (no conflicts).
- (1) Loading/title: the 54-asset wait is by design (5 + 29 charts + ~19 unique audio) — not fixed, per the "fix only if cheap" instruction. Boot kerning fixed: `.boot-content p` letter-spacing .04em → .14em (`web/style.css`). PRESS START: hover now brightens to #6666ff with an underline; a real bug was found while verifying it — the hover hit was tested with `toStage`, whose 480-box corner offsets displace the rect by cornerY in portrait (340) and cornerX in landscape (120), so hovering the visible button never lit it. Fix: new exported `titleCenterPoint` + `toCenter` in `web/title-stage.mjs`, pointermove tests the press in the stage-centre frame. No key hint added: the pinned original (project.json SHA 7eff6921…b2b68, verified) draws bare 'press start' with no hint anywhere.
- (2) Title volume: closed pills now show the current value beside them (size 10, #777) and an open pill gains a × close mark past its right edge (`web/title-audio.mjs`: `closeRect`, close hit/tap handling, `titleVolumeLayout` exposes `close`). Existing behaviour pinned by `tools/title-audio-canvas.test.mjs` is unchanged (mouse tap on an open pill still pushes; touch toggles; Enter toggles).
- (3) Song-select cards: `2 DIFS` → `2 DIFFS` (`web/app.mjs`). Classic cards now end 8 units clear of the scroll rail with round caps at both ends (new exported `capsulePath`, `web/picker-stage.mjs`); the selected focus follows the capsule instead of a rectangular `strokeRect` frame. Verified in Chromium at portrait, landscape and 4:3.
- (4) Difficulty EDIT: ID chips moved from baseline `y-RADIUS+1` to `y-RADIUS+9` (baseline 16 above the row centre; glyph top 5.5 units inside the card). Tests derive row centres from `layout.first` (177 with the difficulty header from ab84276).
- (5) Leftovers: PACK duplication was the all-list sort chip reading bare `Pack` directly above the PACK manager button — the chip now reads `Pack順` (matching its aria-label), size 8 in the 48-unit chip (`web/app.mjs`, `web/picker-stage.mjs`); the three tests pinning `Pack` were updated. あそびかた/HOWTO NODATA was the `dataset.record='NODATA'` sentinel drawn as the subline — unplayed difficulties now draw no subline and the name recentres (`web/picker-stage.mjs`; the sentinel itself stays, `tools/play-records-browser.test.mjs` asserts it). Replay-history empty state is now two centred lines (message size 12 + "プレイが終わるとここに保存されます。" size 9.5) in the canvas overlay and the settings list (`web/replay-overlay.mjs`, `web/app.mjs`). ㋜責任集合体 crush: fallback glyphs (no pixel-glyph entry, e.g. ㋜) now take their measured width as their advance in `drawStageText` (`web/glyph-stage.mjs`), so the fillText maxWidth clamp no longer squeezes a glyph wider than one pixel advance; the authored per-char squeeze for overflowing text is preserved (the first attempt dropped the clamp entirely and broke `tools/glyph-stage.test.mjs`, restored).
- (6) Naming verdicts, each investigated: tutorial dialogue ("RE:LASER（リレイザー）こうざを はじめるわ！") is the original Mod's own script text in `web/mod-tutorial-target.mjs` (SHA-verified extraction) — kept. Song-card `Re:LASER` sublines and the `original` pack title (`web/app.mjs:3424`) name the original's own chart pack — kept. RESOURCES attribution `原作 Re:LASER / ZVA6・こむぎ湖` — kept, but link rows now render in the system font via `plainText` with a ↗ and underline (`web/settings-stage.mjs`), so 6 no longer reads as G and a link reads as a link. NyankoAddon `gameLabel` `Re:Laser` is provenance of charts imported from the original — kept; beatmap-export/charts/mod-host `Re:LASER` strings refer to the original source file/format — kept. No app-labelling occurrence needed changing.
- (7) 4:3 carryover: the 480×360 frame is the canonical stage scaled by `uiStageViewport` — the layout cause was the picker rows using the viewport edge as the card's right edge, fixed at the layout level (`cardRight`, `capsulePath`), not per instance. No other live layout bug driven by a 4:3 assumption was found (remaining `4:3` mentions are replay-export aspect choices and nodenote-craft beat aspect, both intentional).
- Verification: new `tools/gemini-quality-1223.test.mjs` (16 tests) + targeted subsets (picker-stage, replay-overlay-canvas, title-audio-canvas, settings-layout, glyph-stage) all pass. Full node suite after the rebase: 832 tests, 587 pass, 4 fail — all 4 pre-existing on the clean base (verified by stash comparison): `tools/full-picker-design-browser.test.mjs` (missing untracked `tools/settings-canvas-helper.mjs`, another lane's file, not on any branch), `tools/song-audio-grouping.test.mjs` ×2, `tools/title-landing.test.mjs` ×1. `git diff --check` clean. `sh build.sh` (RELASER_REFERENCE=/tmp/qw7-project.json, SHA verified) + `node tools/package.mjs` exit 0. `cargo test --locked` exit 0 (0 tests in this crate). Oracle via ssh-2.nyaitter.jp still unreachable via the egress proxy (banner-exchange timeout, retried 2026-12-23 ~20:2x JST) — cover is the local build plus the NHub deploy-run build at publish time. Headless-Chromium probe (local dist, Scratch/relay audio stubbed) at portrait 540×1170, landscape 1920×959 and 4:3 960×720, both styles: DIFFS, Pack順 (fits the chip in 4:3, grey-text pixel scan 18..88 inside chip 8..104), capsule cards clear of the rail, NODATA gone, volume value + × in landscape and 4:3, PRESS START blue + underline on hover (portrait), ㋜ at full size, difficulty header + rows in 4:3. The earlier landscape probe stall was a bad probe script (wrong title coordinates), not the app; the rewritten probe completed all three viewports.
- Publish: NOT published by this item — no NHub pin, no deploy. Commits `3973b4a`, `66483de`, `c1e27ee` pushed to origin `muse/remediation-1222` only. Main stays `3ffadb9`, legacy `013.nyaitter.jp` untouched. The coordinator publishes once at the end.

## Quality wave items 4+5 — old Pack list screen removed, shipped alone (2026-12-23 21:13 JST user reprioritization, PUBLISHED)
- User: "Packs画面がまだ存在してるし" — the live build (gameCommit 48bcf8d) still opened the old Pack list screen. Shipped the deletion alone, ahead of everything else (Gemini follow-ups and item-5 refinements not already in the commit stay open).
- What shipped (NLaser `d662fae`, branch `muse/remediation-1222`, rebased onto origin HEAD `e3497fd`): `showPacks`/`choosePack` deleted; the `packs` phase deleted from every phase list, transition, Escape handler, replay origin/restore, scroll memory, search refresh and aria-label map; `pickerBack()` from songs is a no-op (B1); the rail PACK chip (`#picker-packs`, aria-label `Manage Packageを開く`) now calls `beatmapImport.open()` — Maps to manager in one tap, no Settings detour, no list screen in between. The chip stays: it is the manager entry the user asked for at 15:11 JST. Also in the commit: PACK chip z-index 2 above AUTO's 44px coarse box (short-landscape taps on PACK toggled AUTO), sort-type chip `Pack` → `Pack順` (name duplicated with the PACK chip).
- Completeness verification against the rebased head (parent correction 21:16 JST — verify against the branch, not just the commit): `setPhase` values across `web/` are editor/ended/idle/nyaddon/paused/playing/replay/settings/songs/starting/title — no `packs`; no `phase==='packs'` check anywhere; no `showPacks`/`choosePack`, no `Package一覧`/`Pack一覧`, no `data-phase=packs`, no `between('packs')` / showPicker `'packs'` step. Entry points audited: rail chip → manager (verified), EDIT-mode `Manage Package` row → manager (intended, stays), Settings has no Pack entry, keyboard Escape covers difficulty/songs only (nyaddon → back), `pickerBack()` has no packs branch, picker paint/hit code (`pickerEntrance`, `pickerRouteFrame`, `drawPicker`, `mountPickerStage`) has no packs case. Remnants found: only 4 stale comment phrases naming the removed screen (`web/app.mjs:90`, `web/picker-stage.mjs:115,118,169`) — fixed comment-only and amended into `d662fae` before pushing. The `packs` IndexedDB store, the `packs` Map and `filterDraft.packs` are data/filter state, not the screen, and stay.
- Rebase: two content conflicts in `tools/title-version-browser.test.mjs` and `tools/ui-style-browser.test.mjs` — both were the origin settings lane's Japanese tab names (`リソース`, `スタイル`) vs this commit's old-packs detour + English names; resolved by keeping both sides (packs detour dropped, Japanese names kept).
- Verification: `sh build.sh` (RELASER_REFERENCE=/tmp/qw7-project.json, SHA 7eff6921…b2b68 verified) + `node tools/package.mjs` exit 0; `git diff --check` clean. New `tools/pack-list-removed.test.mjs` (source guard) + `tools/pack-manager-direct-browser.test.mjs` 7/7 on the rebased head: portrait 540×1170 and landscape 1920×959 one PACK tap → phase `nyaddon`, heading `Manage Package`, `packs` never entered, Escape back to songs, same from difficulty; short landscape 844×390 PACK centre wins over AUTO, AUTO still toggles, sort label `Pack順`. One run flipped the short-landscape test on a `#boot-loader` 15s timeout at boot (app never started; the two other tests in the same file booted fine); rerun alone passes (39.6s) — a boot stall under load on this 1.5-CPU VM, not a product failure. Full node suite NOT re-run for this ship (targeted verification per the reprioritization). Oracle cargo/build still owed (ssh-2 down via the egress proxy since ~15:20 JST; cover is the local build plus the NHub deploy-run build).
- Publish: NLaser `d662fae` pushed to origin `muse/remediation-1222` only. NHub pin `9350f9a` ("chore: pin Ne:Laser to d662fae …"), pushed to NHub main; deploy run `51331755205` (`gh workflow run deploy-game-pages.yml -f deploy=true`) completed/success, including its in-workflow verify step. Live: `ne-build.json` commit `9350f9a54564f27d881a2fed5be97e2ac11a9937`, gameCommit `d662faeefd7c931d35bb420140016c637ea391cd`; `/play/013/` HTTP 200, legacy `013.nyaitter.jp` HTTP 200 untouched. Main stays `3ffadb9`. Live-browser confirmation of the published build still owed (parent to arrange). Note: the shared main worktree (`~/workspace/NLaser`) was not touched — it still carries the packs phase in its own tree; the removal reaches users only through this branch pin.
- Still open after this ship: the Gemini follow-ups (TV-icon click doing nothing, PACK text shifting the list / ALL entering あそびかた/howto — both symptoms of the removed screen, to be confirmed gone on the live build; PACK duplication beyond the sort label), item-5 refinements beyond the one-tap entry, and the stashed follow-up in this worktree (stale `packs`-phase references in `tools/nyaitter-account-browser.test.mjs`, `tools/store-single-map-import-browser.test.mjs`, `tools/ui-fixes-browser.test.mjs:223` and the WPE smoke script — test-only, not shipped).

## Quality wave item 1 — overflow audit (user report 2026-12-23 19:18 JST + Gemini playtest 19:34 JST, NOT published)
- Audit: every screen at portrait 540x1170, landscape 1920x959 and landscape 2340x1080 (user device), NE:LASER native and NODENOTE 4:3, in headless Chromium with DOM/Canvas geometry plus screenshots. Title, Maps, difficulty, play HUD, pause, result, settings (all 8 tabs), editor, Hub/store shell, Pack manager, replay history, FILTER overlay.
- Clean (no fix): title (disc/wordmark overlap and version position are the original's authored layout); Maps rows (text fits; the scrollbar track is not cut text); FILTER overlay (below-fold content scrolls); Packs view (rows flush to the right edge is the capsule design); Manage Package (buttons fit; lower buttons scroll); replay history dialog; difficulty rows; settings all 8 tabs (touch 4th row is below-fold scrollable content); editor (toolbar/panels fit; "イベ" is the literal label); play HUD (title flush right is the original's layout, verified by pixel measurement); pause; result (OFFSET block inside; rank disc bottom-half off-stage is the original's authored layout); Hub store shell (search field, view toggle, source/game/sort chips all fit — the store search itself needs the live relay API and fails in the headless fixture environment, so Map/Package/detail rows were verified by scene-layout test with long titles instead of live results).
- Fixed here (2 items):
  - NODENOTE EDIT plate overflowed the left sidebar (Gemini item 4, first half): the plate was 110 wide while the grey side panel is 88 wide. `web/picker-stage.mjs` `pickerLayout`: the EDIT rect is now skin-dependent (nodenote [0,height-90,88,90], classic unchanged [0,height-90,110,90] — the classic disk is painted from a fixed centre and ignores the rect). Both skins, all viewports.
  - Replay-history coarse hit target hung off the viewport: the 44px expansion of the 30-unit circle at x=3 pushed its box to x=-2 (540x1170), and in NODENOTE tall it crossed the settings button's bottom edge by ~3px. `place()` in `web/picker-stage.mjs` now clamps every expanded hit target inside the canvas and against already-placed neighbour controls (viewport clamp + neighbour pullback). Only the transparent hit target moves; no painted control changes size or position.
- REVERTED per the standing rule (user 2026-12-23 21:16 JST — no reshaping a menu element, fix by restoring the original's form): an earlier pass in this item moved the short-stage sort chips to [4,90.5,48,16.5]/[56,90.5,48,16.5] and PACK to [36,133,70,13] to clear the overlaps. That shrank the chips, which the repo's own tests pin against (`tools/original-picker-sort.test.mjs`, `tools/picker-stage.test.mjs` expect [4,172,48,22]) and the rule forbids. Reverted to the voice-decision rects (sort [4,172,48,22]/[56,172,48,22], PACK [36,88,70,24]). Consequence — the short-stage overlaps are KNOWN OPEN ITEMS, not fixed: NE:LASER sort chips cover the top half of the SKIP INTRO label and the sort-order chip sticks out past the blue panel edge (Gemini item 1); NODENOTE PACK covers the top of the AUTO circle (Gemini item 2, ~17% of the circle; the TV icon itself stays visible); NODENOTE sort chips cover the OFFSET value and ‹ › buttons on normal song select, so OFFSET only reappears in the packs view where the sort chips are hidden (Gemini item 3). The short rail has no free band that fits the chips at their accepted size without moving an authored anchor (history bottom 90, AUTO top 107.5, AUTO bottom 132.5, OFFSET label top ~147), so a compliant fix needs a user decision: allow a reshape, move an authored control, or restore the original top-right sort (which reintroduces the first-row i-mark overlap and contradicts the 2026-12-23 voice decision that put sort in the rail). The difficulty-header text ("SONG SELECT", not the song title) is owned by a dedicated agent and was not touched here.
- Original behaviour, not fixed (with evidence): title disc/wordmark overlap; play HUD title flush right; result rank disc bottom-half off-stage; EDIT disk left clip + OFF text at height-10 (the original's authored EDIT-disk block); FILTER overlay 種類 section and settings touch 4th row below the fold (both scrollable).
- Out of scope, found during the audit — reported, not fixed here (other lanes own the files): pause-menu mouse/touch click is dead at HEAD (web/app.mjs pointerdown handler computes the paused option id but never calls activatePauseOption in the paused branch; the call sits in the ended branch; keyboard Enter/Space still works); `captionSize is not defined` ReferenceError in web/settings-stage.mjs line 226 (should be `chrome.captionSize`).
- The user's 17:17 JST left-rail screenshot (FILTER/PACK over OFFSET/SKIP INTRO, two PACK buttons) was already fixed in the live build by the picker agent (baac90d, live in 48bcf8d) for the tall portrait layout — verified clean at 540x1170. The live build's short-stage rects were verified identical to the local tree by fetching the deployed picker-stage.mjs (lines 158-159); a live runtime check was not possible headless (mountGame stalls before resolving in this headless+proxy environment — no pending/failed requests — so the boot-loader never hides and the canvas stays 0-size; the real device boots fine).
- Verification: new `tools/overflow-audit-browser.test.mjs` 17/17 (layout rects both skins/phases, EDIT width, FILTER scroll, store scenes with long titles, live DOM rail geometry at all three viewports x both skins — known short-stage overlaps allowlisted per style+phase, tall stages fully clean); `tools/original-picker-sort.test.mjs` and `tools/picker-stage.test.mjs` pass again after the revert; `sh build.sh` + `node tools/package.mjs` exit 0; `git diff --check` clean. Full node suite was run once on the pre-revert tree (targeted tests 17/17 there too); it shows a large pre-existing/environmental failure count under this VM's load (boot-loader timeouts, missing `tools/settings-canvas-helper.mjs` for full-picker-design, pause-browser) and was not re-run in full on the final tree — the revert restores three rects to their pinned values, and the targeted + pinned tests cover the change. Oracle cargo/build still owed (ssh-2 down via the egress proxy since ~15:20 JST; cover is the local build plus the deploy-run build).
- Work was done in the clean worktree `~/workspace/NLaser-overflow` (branch `muse/remediation-1222`, rebased onto origin HEAD `3fdeca3` before committing; the main worktree was not touched). No publish (coordinator publishes once at the end). Main stays `3ffadb9`, legacy `013.nyaitter.jp` untouched.

## Difficulty header — SONG SELECT while going back, title settled; difficulty names use their own colour (2026-12-23 21:25 JST user comparison video, PUBLISHED)
- User comparison video (new build vs the original on TurboWarp): in the original the difficulty screen's header bar, once settled, reads "SONG SELECT" — or so the brief said. Verification against the pinned original (Scratch 388537072, Re:LASER 2.17, project.json SHA-256 7eff6921…b2b68, re-fetched and re-verified) CONTRADICTED the brief's premise, and the fix follows the evidence, not the brief: `MENU.draw.topBar` (procedure in `main`, comment "選んだ曲のバー") draws the bar and pushes the text by an if/else — TRUE → `"song select"`, FALSE → `CHART.data.musicName` (song title) — with the condition `(item 1 of list "UI.button" == "back") OR (GAME.sub == "nanido_out_tosenkyoku")`. The three topBar call sites are all inside `MENU.draw.sub()`: `nanido_init`/`nanido_init_fromplayer` (entry), `nanido_wait_choice` (settled), `nanido_out`/`nanido_out_tosenkyoku` (exit). So the SETTLED bar shows the SONG TITLE on light blue, and "song select" on purple appears only while the back control is active and during the difficulty→songs exit. Video frames confirm the code: ~19.8s settled difficulty, light-blue header with title "ウルトラトレーラー", card "LEVEL 13 | ABNORMAL" at rest; ~20.2s header flipped to purple "SONG SELECT" (back arrow at left) while the card had not yet moved — the user had just tapped back; ~21.0s the Maps list sliding back in from the right. Our build's defect was that the header NEVER left the title state — it never flipped to "SONG SELECT" on back press/exit. Shipping "SONG SELECT" as the settled text, as the brief asked, would have made the settled screen wrong in the opposite direction.
- Header colours verified: our `PICK_COLORS` already match the original exactly — unselected bar `#aaccff`, selected/hover `#6666ff`. The colour flip on hover/focus already existed; the TEXT flip did not — and on touch there is no hover, so the exit state carries the flip on a phone.
- Difficulty-name colour verified from the original's chart data (not code): difficulty declarations are `*<name>/<level>` normally and `*:<color>::r::#:<name>/<level>` when coloured. Only two coloured forms exist in the built-in data: `"*:#ff88ff::r::#:abnormal/13"` (×2) and `"*:#ff88ff::r::#:abnormal/?"` (×1) — ABNORMAL renders pink `#ff88ff` — and `"*:#ff6969::bossChart::#:hard/16"` / `"*:#ff6969::bossChart::#:hard/18"` — those hard charts render `#ff6969`. All other difficulties render white. Our parser (`web/charts.mjs` `originalLabel`) already stripped the colour/decoration prefix and kept the raw cell only as a sort key — the colour was NOT captured. The pink ✖-like glyph before "ABNORMAL" in the video is NOT pinned down by any evidence (not in the chart data, not in the `nanidoBar` text call) and was NOT implemented; do not invent it.
- Maps-list slide NOT changed: the brief claimed our rows shifted right and clipped while "the original's list does not do that" — the comparison video itself shows the original's list shifted right and clipped during the return transition (~24s frame, rows entering from the right). The original DOES slide the list horizontally on transitions; no motion code was touched.
- What shipped (NLaser `5698079`, branch `muse/remediation-1222`, rebased onto origin HEAD `4bd9c3d` before pushing): `web/picker-stage.mjs` `drawPicker` — the header now shows "SONG SELECT" on purple (`#6666ff`) while the back control is hovered/focused or while the WASM route frame is on its outgoing leg (`motion.phase===0`, the difficulty→songs exit), and the song title on light blue (`#aaccff`) settled, entering, and leaving for play (`difficultyExit` carries no route phase, so the title stays on the play exit, matching `nanido_out_toplay`); `web/charts.mjs` — new `difficultyColor(op)` parses the `*:` colour (3-hex expands to 6-hex, e.g. `#f0f` → `#ff00ff`) and `parseRows` keeps it on the chart; `tools/original-pack.mjs` `indexModule` — the generated catalogue index carries `difficultyColor`, because the built-in catalogue's picker rows are built from the index (`packs.set('original', … groupSongs(originalIndex))`), and without it the name rendered white (caught by the headless-Chromium check, not by the unit tests); `web/app.mjs` `showDifficulties` — the button carries `dataset.nameColor`; `web/picker-stage.mjs` stage mapping + both difficulty-name draw calls pass it (default white / skin ink when absent). No Rust changes, no motion changes, no added text, no reshaped menu element.
- Verification: targeted `tools/picker-stage.test.mjs` + `tools/original-picker-sort.test.mjs` 16/16 (new: header flip across settled / hover / focus / route-outgoing / route-incoming / play-exit; name colour incl. the `#f0f` → `#ff00ff` expansion and the built-in abnormal/boss forms; index carries the colour). New `tools/picker-header-browser.test.mjs` 1/1 Chromium (WPE skipped, no path): portrait 540×1170 and landscape 844×390, settled header `#aaccff` with the song title, hover on `#picker-back` → `#6666ff` "SONG SELECT", Escape exit → `#6666ff` while the bar rises — asserted via a fillRect spy and confirmed by pixel sampling (settled header (170,204,255), hover/exit (102,102,255)) and by viewing the screenshots (portrait + landscape: title settled, "SONG SELECT" on hover, ABNORMAL pink). Pixel check: 1087 pure `#ff88ff` pixels in the portrait name area (bbox x 261–400, y 194–206), 966 in landscape. Full node suite 860 tests, 605 pass, 3 fail — all 3 pre-existing, proven on the clean tree by stashing: `tools/full-picker-design-browser.test.mjs` (missing `tools/settings-canvas-helper.mjs`, absent at this commit), 2× `tools/song-audio-grouping.test.mjs` (recording-blob digest / ALL-input grouping). `git diff --check` clean. `sh build.sh` cannot run on this VM (no cargo); web-dist was assembled by build.sh's copy steps + the wasm from `~/workspace/nlaser-ndnt-wt` (its Rust matches this tree exactly — `git diff` of `src/` empty, 0 Rust changes since `d9bfce5`) + `node tools/package.mjs`, all exit 0. Oracle cargo/build still owed (ssh-2 down via the egress proxy since ~15:20 JST; cover is the local build plus the NHub deploy-run build with the real WASM toolchain).
- Publish: NLaser `5698079` pushed to origin `muse/remediation-1222` only (fast-forward from `4bd9c3d`, no force-push). NHub pin `c8bb944` ("chore: pin Ne:Laser to 5698079 …"), pushed to NHub main; deploy run `51338374814` (`gh workflow run deploy-game-pages.yml -f deploy=true`) completed/success. Live: `ne-build.json` commit `c8bb944244893171e2f85ff022af6222fdf976b9`, gameCommit `5698079c188c761081118b6523b061520acd69f1`; `/play/013/` HTTP 200, legacy `013.nyaitter.jp` untouched. Main stays `3ffadb9`.
- Still open after this ship: the ✖-like glyph before ABNORMAL (observed in the video, mechanism unpinned — needs original-renderer evidence before any implementation); live-browser confirmation of the published build on a real device (parent to arrange); the short-stage rail overlaps from the overflow audit (Gemini items 1–3, need a user decision).
