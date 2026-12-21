# Re:LASER original Mod boundary (audit, not runtime support)

The source is Scratch project **388537072**, pinned by `tools/original-pack.mjs` to
`7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68`.
The binding IDs and source rows below come from the pinned `project.json`,
not the public NYADDON wrapper. `node tools/mod-inspect.mjs <project.json>`
reports exact opcode counts and shared references without evaluating blocks.
The project declares only the Pen extension. The three Mod sprites themselves
contain no Pen/extension opcodes: they build `easyRenderer` rows that the base
game's `main` sprite ultimately draws. The authored broadcast hats don't
authorize arbitrary extension loading.

| Source row (0-based) / difficulty | Marker | Listener and source surface |
|---|---|---|
| 102 / `start!` | `mod/how2play` | `MOD-playtutorial` (target 8, `cBC`), 419 blocks. Control loops/conditionals, local storage, arithmetic/string operators and procedures; host beat and four lane labels; visual lens writes; line/image/text outputs. |
| 121 / `modをつくる` | `mod/how2mod` | `MOD-HOW2` (target 7, `cxR`), 490 blocks. The basic scheduler/operators plus monitor show/hide for Scratch variables and lists; easyRenderer lines, image, text, rectangle and 3D line procedures. Requires actual monitor semantics to reproduce the demo. |
| 22389 / `abnormal` | `mod/binarybullethell_hard` | `MOD-STG` (target 9, `cVM`, actual spelling `binaryBullethell_hard`), 2,821 blocks. Two per-frame loops, list editing, random, key sensing, a `volume` query and `013chan-damage2`/`slash` sounds. Direct writes to `PLAYER.score.chartCombo`, `PLAYER.score.combo`, `PLAYER.score.just` and `PLAYER.score.miss`; appends `PLAYER.log.notesHit` and edits shared `stack`/`_console`. Cosmetic-only support would not be faithful. |

The three sprites all have Green Flag, `MOD`, and `stopPlayer` lifecycle hooks.
For the tutorial, Green Flag initializes the local `MOD.STAT`, `how2play` arms
it, and the `MOD` loop dispatches the sprite's own `setup`, `draw`, and `end`
procedures. `setup`/`end` are empty in this pinned sprite; camera reset lives
in the drawing script, not those procedures. Resolve actual Scratch IDs and
scope for state; broadcast matching is case-insensitive, not a reason to make
arbitrary variable name matching case-insensitive.

## Host state implemented and tested, not wired into play

| Scratch stage channel | Host source / authority |
|---|---|
| `CHART.haku` (`T`) | Read the existing Rust `chart_beat(chartMs)`, not the scroll position or the browser wall clock. Pass the current host chart-clock ms; Rust already accounts for chart offset and BPM changes. |
| `3D.camera` (`~`) | Read Rust `camera_event_axis(0..5)` after the host's own camera sample, then append the neutral projection lens `[0,0,1]` as original one-based items 7–9. Current projection is neutral in RustLaser. |
| `PLAYER.keys.config` (`Qe`) | Copy four trusted host key bindings. Map browser codes to Scratch key labels (e.g. `KeyD` → `d`, `ArrowLeft` → `left arrow`). |
| `easyRenderer` (`e`) | Output-only future capability. Never share its mutable list with a Mod. |

`web/mod-host-state.mjs` returns only a deep-frozen snapshot of these three
readable tutorial channels. It does not pass the WASM exports, typed-array
memory, DOM, network, storage, or a general JS object for a Scratch program to
execute. No loader or runtime uses this module yet. The original tutorial
writes camera items 7/8/9 for screen X, screen Y, and zoom, and resets them to
`0/0/1`. The next step is an explicit bounded *visual-only* lens output,
applied to projection after the trusted camera sample. It must not let a Mod
change the six Rust camera axes, chart clock, or score.

Future HOW2 channels can derive combo/just/far/miss/chartCombo from Rust
`stat`/`chart_combo`, points from `score_points` with original formatting,
colors from the sampled palette, and `PLAYER.keys.now/before` from the actual
four-lane sampled frame. `CHART.hakuΔ`, the note ID list and monitor rendering
need source-aligned tests before enabling that Mod. STG's tempo/speed arrays,
matrix, hit log, input, score changes and sounds are a separate compatibility
task; do not expose score mutation in a general host binding.

## First runnable target and gate

Start with the single pinned `how2play` path. A bounded evaluator for only its
verified block/control subset needs local variable storage, Scratch value
coercion, the original lifecycle order and limits on instructions, cycles
and emitted rows. It should submit commands to the existing mod renderer
boundary and a typed lens overlay. Do not include ScratchVM, run JavaScript,
or grant DOM, storage, network or user-script extension capabilities.

Existing `mod-renderer` handles validated line/3D-line/rectangle commands
(types 1/0/4), with clipping and stable layers. The tutorial specifically
emits types **1** (line), **2** (image), and **3** (text). Type 2 needs a small
allowlist of original main costumes: `arrow`
(`176eb89592d8f154b63a5e345772db85.png`) and `013chan`
(`ab263270492b1beaddf4869a123e161a.png`). Use original rotation centers,
bitmap resolution and clipping; no arbitrary URL or unverified costume.
Type 3 must use the original glyph data and port alignment/spacing/clipping.
Neither is currently rendered by `mod-renderer` as a live Mod. Existing
`play-mod-layer` renders bounded, precomputed test frames only.

Keep all Mod enablement off until the real pinned tutorial executes and its
first/middle/end frames match the original with meaningful clock, key-label,
lens, icon and text coverage. Then test HOW2 and STG independently. Passing
these three would still not imply general Scratch or extension compatibility.

## Status update (2026-12-21, P2)

The safe chart-local Mod runtime is now implemented and tested at the boundary described
above, still **not wired into play** (`web/mod-scratch-runtime.mjs`, `web/mod-api.mjs`,
`web/mod-hikkaku.mjs`, `web/mod-ts.mjs`, `web/mod-runtime.mjs`; see `docs/mod-runtime.md`).
`web/mod-host-state.mjs` remains read-only and unused by a loader. `compileScratchTarget`
rejects the pinned original sprites explicitly instead of half-executing them:

- `MOD-playtutorial` / `MOD-HOW2`: cross-sprite procedures such as `// %s` and the
  `easyRenderer.image` / `text` / `add` extensions are outside the supported subset
  (`未対応のプロシージャです` / `未対応の拡張APIです`).
- `MOD-STG`: `sensing_of` and score/state mutation opcodes are not in the runtime whitelist
  (`未対応のブロックです: sensing_of`).

Only the explicitly supported primitives (`easyRenderer.line`, `rect`, `line3D`) write rows
to `easyRenderer`; type 2 (image) and type 3 (text) renderer support is still absent.
Therefore the original tutorial frame-equality gate in this document is **not** satisfied;
enabling real Mod playback remains off until that gate is met. Synthetic fixture tests in
`tools/mod-block-runtime.test.mjs` and `tools/mod-ts-runtime.test.mjs` cover the runtime
subset and must not be read as real-chart playback compatibility.
