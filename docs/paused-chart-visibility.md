# D04 — keep authored note visibility on the frozen chart

Reference: Re:LASER 2.17 Scratch project 388537072, pinned by
`tools/original-pack.mjs`. This is one case, not all visibility or
event compatibility. The original does not have the port's Pause UI;
the source requirement is the field at the same authored chart time.

- KILL THE NIGHT / HARD, original list row 1295 (0-based):
  `col/116/2/null/0/clear`. At 118 beats the note face becomes
  `clear`; the lane is **black** (numeric 0), not transparent. The
  next face event starts strictly after beat 126. In the original
  `@PLAYER.drawEvents.color` control `d#` sends clear faces through
  `bGZ` (zero alpha at `PLAYER.trueColors[12]`), then `nG/bG*`
  and `#^` publish the literal `clear` as `PLAYER.color.notes`.
  In `PLAYER.drawNotes` `R+`, `clear` disables face drawing.
  An independent shadow still uses lane color if height is positive.
- The previous Ne:013 playing frame observes `col`, but its Pause,
  resume count-in, and paused repaint omit the playing/ended-only
  default palette. Consequently they submit the real geometry in idle
  color; the authored hidden note is exposed by pausing. The gate is
  moved to the existing active-field predicate in the one Canvas
  renderer, not to the timing or note selection path. Repeated paused
  draws sample the same time. Explicit palette overrides, including
  null and the practice fade snapshot, are preserved.
- The browser test chooses the unmodified built-in chart, freezes beat
  119.5 using the existing deterministic test clock, observes real
  Canvas fills in the playing frame, the pause screen and the resume
  count-in, then tries the hidden authored long link 345→346 at beats
  120→121 using a held lane-four key. Audio is a placeholder, not a
  reproduction of the original recording. No original artwork, chart
  data or sound assets are added by this change.
- Test via the normal built artifact, with RELASER_REFERENCE and
  existing browser paths set:
  `node --test tools/paused-chart-visibility-browser.test.mjs`.
  To compare only the edited web module locally, set
  `RELASER_PALETTE_PACKED` to the a6cb604 built server, then set
  `RELASER_PALETTE_BASELINE=1` and `RELASER_PALETTE_BASE_APP` to
  the unchanged a6cb604 app module for the negative run. No network
  fetches, deploys or external media transfers in the test.

## Observation

At beat 119.5 Chromium and WPE WebKit agreed. The unmodified app painted
two note-face fills in the idle color `#ede7fb` during Pause and again
during the count-in; it also replaced the authored background `#a01a00`
with `#16132a` and the black strokes with `#a397ba`. The patch paints
zero idle-color note-face fills, keeps the original palette in both
states, and passes the hidden head-to-tail keyboard check (1 to 2 combo).
Only paint calls through the real browser Canvas and judge/input are
claimed, not physical-device timing or a visual audit of other maps.
The seven existing pinned color/event/directed-link regressions also pass.
