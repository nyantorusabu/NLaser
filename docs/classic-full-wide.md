# Re:013 Full, horizontal: grow the actual editable field

Isolated follow-up to `a7890ff2421f174c9e6af1a7af2a93e6325141ce`. Not a public release. No change to gameplay, picker, settings, UI Style, or the original worktree.

## Decision from same-fixture browser renders

All measurements below use the same synthetic chart, no physical inputs or licensed track, 1× display rendering. The sample is a single-lane note at beat 1. “Vertical beats” means editable height divided by pixels per beat, including the reserved pixels after beat zero.

| 844×390 Full, Chromium | Editable staff, px | Move center → lane 1 center | Vertical beats | Single-note ink |
|---|---:|---:|---:|---:|
| a7890ff | 216.66 × 390 | 491.92 px | 4.00 | 52 × 6 px |
| A: let the lane cells use the width | 448.58 × 390 | 254.31 px | 4.00 | 51 × 6 px |
| B: uniformly magnify notation and its beat scale | 448.58 × 390 | 254.31 px | 1.93 | 111 × 13 px |

**A**. The field actually edits 2.07× the horizontal area without reducing its time range. B already crops the two higher notes and the higher Guide endpoints at 844×390, so putting equal-scale graphics on a larger field does not make the editor more usable. At 1280×720, A makes the actual staff `550×720` (instead of `400×720`), and the tool reaches lane 1 in `434.75` px rather than `630`. B reduces available height from 4.00 to 2.91 beats. At 844×390, thresholding the actual purple note pixels finds three identical six-pixel Y bands in the base and A; only a single 13px band remains in B. The 51 vs 52 note scan is subpixel raster rounding of the same 48 logical units, not different widths. The renderer still uses one uniform scale.

The 844×390 field moves from x=584 to x≈317.41, not to a centred black-bar plane. The remaining gap from the tools panel’s right side to the staff is about 75px instead of ~341px. It contains the existing speed/BPM/camera edit tracks and the beat ruler, not decoration or a new panel. Right of the staff, color keeps an independent column and play / previous / next use a separate 44-unit hit lane; previous/next now measure 47.66 × 47.66px rather than 16.25 × 36.83px. In Note mode the inactive event controls are hidden but their reserved space remains so the grid never jumps. Width is assigned to those working gutters first; height and chart zoom are not adjusted merely because the display got wider.

One-lane note shape, strokes and text sizes stay authored; real spans for notes wider than one lane follow their occupied lanes. The guides are drawn from the same chart-coordinate transformation used by touch and keyboard, not from stretched artwork. Beat positions and Guide height retain the original vertical scale. Re:013 exact 4:3 and tall Full keep their previous composition; Ne:013 and NODENOTE still use their existing workspaces. Expanded layout is scoped to Re:013 Full at horizontal width beyond the 8-unit tolerance, not the entire application.

## Restore/check locally

Use a clean checkout at the above base, apply the one patch with `git apply --check Re013-Classic-Full-Wide.patch` then `git apply --index Re013-Classic-Full-Wide.patch`. The staged tree must match the candidate tree. Asset/rebuild environments and fixed .sb3 SHA are described in `docs/full-guide-integration.md`. No original resources, audio fixtures as files, templates, or access information are in the patch/ZIP. The rendered comparison uses an in-test chart and generated silent WAV; it does not redistribute them as game assets.

```sh
sh build.sh && node tools/package.mjs
node --test tools/editor-viewport.test.mjs
node --test tools/classic-full-wide-browser.test.mjs
node --test tools/editor-mobile-browser.test.mjs
RELASER_SCREEN_MODE=native node --test tools/editor-guide-move-browser.test.mjs
RELASER_SCREEN_MODE=scratch node --test tools/editor-guide-move-browser.test.mjs
```

Check results and local whole/detail captures before deployment. No physical-device playability, original frame-by-frame parity, all-Style visual acceptance, nor public-release approval is implied.
