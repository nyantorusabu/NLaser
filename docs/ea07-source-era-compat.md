# EA07 · Re:LASER event/visibility compatibility evidence

This is a source and loopback-test audit, not an EA sign-off. Compare game versions
by the original main sprite's `%version` when present, not by Scratch VM version
or by Scratch-generated variable/list IDs. Only public project metadata and
project.json were read in the ordinary Scratch flow. No raw reference projects,
temporary tokens, or music are part of this change.

## Readable formats confirmed

| Public project | Game / VM | List owner + logical name | Recording scope | Chart count | cam / col / spd / bpm / line / mod |
|---|---|---|---|---:|---|
| [388537072](https://scratch.mit.edu/projects/388537072/) | 2.17 / 15.1.1 | Stage · 譜面データ/charts | MUSIC | 29 | 1611 / 1811 / 1665 / 76 / 2403 / 3 |
| [1101359652](https://scratch.mit.edu/projects/1101359652/) | unmarked / 11.1.0 | Stage · 譜面データ/charts (ID differs) | MUSIC | 1 | 850 / 365 / 272 / 0 / 0 / 0 |
| [918564483](https://scratch.mit.edu/projects/918564483/) | unmarked / 2.0.5 | main · songsdata | main | 1 | 5 / 0 / 39 / 0 / 0 / 0 |
| [1219512272](https://scratch.mit.edu/projects/1219512272/) | 2.13.3 / 13.7.4-svg | Stage · 譜面データ/charts | MUSIC | 8 | 268 / 489 / 190 / 0 / 438 / 0 |
| [1389117141](https://scratch.mit.edu/projects/1389117141/) | 2.15.1 / 15.1.1 | Stage · 譜面データ/charts | MUSIC | 1 | 2 / 1 / 36 / 1 / 0 / 0 |

The last three are from [studio 26812335](https://scratch.mit.edu/studios/26812335/).
This is a selected sample, not a census. The executable inventory test pins SHA-256,
counts and modes for all five. A separate Studio entry, 656120677, did not return
its public project body before timeout and is not classified. `Editor-TIM` is the
existing explicit 2× height marker, not a general old-format proxy; no sampled
project declares it. The historical `main` list is used only if the named Stage
list is absent; an invalid/oversize preferred list is not disguised by a fallback.

## Block-to-consumer map (2.17 block IDs are revision-local)

| Original source and row | Ne engine consumer | What is and is not reproduced |
|---|---|---|
| `ad%` → `f:/vz`, `vF/vB`, `f=`: note depth and face; nested `vQ/bS` feeds `BA` pending Long; `akE/c{` separately submits tracked Long | `web/playfield.mjs` `authoredNoteDepth`, indexed chronological source window, separate held-link list; `web/app.mjs` per-frame projection | -100/1000 inclusive face gates, strict far boundary for pending source, no behind-zero linked face, clipped valid pending span, independent active span. Pure visibility; no score rules changed. |
| `az!` → `dV/nC` / clear alpha `bGZ/bG*`, note faces `R+/BC`, shadows `Bo/Su`; `#U` color procedure prototype | `chartColors` (BPM beat), then independent face/lane Canvas passes | Two engines retain the active palette through pause/resume. Zero-alpha suppresses the face; the lane shadow can remain. Fixed key judging continues (actual hit produces state 1); Note direct-touch uses only a visible face or link. |
| `al)` → `BW/cn/BY/TD/BX`; `Tz` camera prototype; `aRf` add normalization | `chartCamera` / `loadCameraEvents` → Rust `camera_event_*` then Canvas camera projection | Add, absolute and reset; separate BPM beat clock (not signed scroll). Actual 2.15.1 example: Z −200 at start/33.25, −240 after 33.25, −240 at reset start 35, −220 at 35.5, −200 at 36. Bare reset/shorter legacy rows and 2.17 empty offset cells remain supported. |
| `b%/aff` speed list → `@PLAYER.MS2Z` (`aOF`) versus `@PLAYER.MS2HAKU` (`aN}`) | Signed `position(t)` for geometry, `chart_beat(t)` for BPM staging; game cue timing stays separate | Freeze/reverse/jump retain the source value; 2.13.3 actually has a finite 999999999999 jump, retained. Neither camera nor color is driven by scroll distance. |
| `PLAYER.drawLines()` (`ck%`) / `h%` call | `compileGuides/createGuideTrack` then Canvas line projection | Preserve one-based guide row topology and placeholders even for malformed coordinates; older and new same-named events need not have identical authored pen geometry. |
| `x}` → `b;` → `af~`: Mod reference and broadcast | Store chart-local `modReferences` without executing on import | Row is neither a note nor an event silently executed by loading a chart. Full Scratch/sprite/extension runtime compatibility and explicit import permissions are a separate gate. |

For the Liar Dancer EASY frame difference see [Directed note-link visibility](authored-link-visibility.md).
An actual local .sb3 through the game's file input reports 6 erroneous/unknown rows,
stays playable, does not paint a malformed color as black, and does not shift note/
guide identity. Valid authored zero-duration clear is still visible at exactly beat 1,
hidden after beat 1 through exactly beat 3, and shown after beat 3. Held Long transitions
and pure fixed/Lane/Note scoring use the same pinned WASM as before.

## Still open

The historical 918564483 `drawnotes/Oc → d[` and 1101359652 `YW → e}`
draw routines differ from 2.15.1/2.17: the old model adds +50 note-plane height
and writes a vertical shadow pole. Project 918564483 also uses a -150 default
camera Z. Newer routines keep independent color/face/lane passes and ground
projection. An unmarked release cannot be safely inferred from a generated
block/list ID, and this patch does not silently map arbitrary old renderer blocks
to current geometry. Validate more older charts and compactly model versioned
rendering only with reliable declaration and a verified execution oracle. No
claim of full historical rendering, complete all-frame Scratch VM parity, all
community/project Mods, physical device parity, or release deployment.
