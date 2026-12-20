# Re:Laser reference: SKIP INTRO and PRACTICE
Source: Scratch project 388537072, pinned project.json SHA-256
`7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68`, sprite `main`.

This is a source trace for missing behavior, not a feature claim. The generated
RustLaser practice chart is not Re:Laser's PRACTICE mode.

## Menu
- `MENU.draw.leftBar` at (-230, 0) in the settled song and difficulty lists
  (calls `aW@`, `aYB`); the transition calls pass disabled=true.
- `Jh → pm → =K → =M` renders SKIP INTRO and its keyboard field. The
  50×15 field is centered at Scratch (-210,-29), i.e. (30,209) in 480×360.
  On accept, clamp seconds to 0..9999, Scratch-round, then store as
  milliseconds in OPTION.skipMs (`=N → =O`). Display seconds (`b]R/b]S`).
- `Jl → Jm → =L → po` renders the 75×15 PRACTICE control, centered at
  (42.5,254) in the same frame. `Jr → a%p/a%q/a%r → =R`: `- → FC → AJ → -`.

## Start and restart
- `b,X` initializes PLAYER.skipMs from OPTION.skipMs.
- `mO`: zero keeps the normal wait_start path. Nonzero enters quick,
  plays music muted at pitch +360, and mutes SFX. `mP → hz → T~` computes
  Scratch-round(elapsed * gamespeed + skipMs * .875 - judgeOffset), distinct
  from ordinary elapsed-minus-preroll. No naïve direct seek equivalence.
- `IM → IR → IS` waits until music exceeds chart time plus judge offset
  plus chart offset plus TIME.deltaMs; then enters slow at pitch -120.
  `;P → IU → IV` waits until music falls below the same chart anchor
  plus .375×TIME.deltaMs, enters playing and restores pitch and gains.
- `[Z` accepts a non-JUST judgement for AJ or a MISS for FC, when the
  judged chart position is at/after the progress marker and the fade is
  waiting (`[%,a/v,cdK`). `TY → TZ → T#`: advance fade by frame delta / 500;
  use a white veil mapping fade 0..0.75 to alpha 0..255; restart when fade
  exceeds 1 with skipMs = max(progress - 1500, 0). Verify rewind edge
  cases and original score/state reset separately before implementation.

The start and rewind clocks should be compared to an actual original run
before changing the Rust/WASM audio epoch or judgement state. Neither an
instant seek nor a difficulty-wide leniency setting implements this behavior.

## Observed in the author's browser build
Headless Chromium operated the author-distributed NYADDON mobile build.
At 480×360, click (30,209), press `5` and Enter: OPTION.skipMs = 5000.
Three clicks at (42.5,254) gave FC, AJ, then "-". A fourth set FC.
Liar Dancer / Easy, then with no gameplay input:

| Observed state | CHART.ms | PLAYER.skipMs | Practice progress |
|---|---:|---:|---:|
| initial quick | 4375 | 5000 | 5000 |
| initial slow | 5172 | 5000 | 5000 |
| slow, first rewind fade seen | 5497 | 5000 | 5294.117647 |
| first restarted quick | 3320 | 3794.117647 | 5294.117647 |
| first restarted slow | 4002 | 3794.117647 | 5294.117647 |

Here the first eligible miss was logged during slow, **before** playing
was observed. A rewind was observed, then the same miss loop repeated.
Do not start checking PRACTICE failures only after the stable playing state.
These are sparse samples, not proof that adjacent frames are identical or
that the wall-clock gap is fixed. Android was not tested. No audio or other
author assets are in this record.
