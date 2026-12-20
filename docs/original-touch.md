# Re:LASER / NYADDON touch reference

The original judgment receives lane bitmasks, not coordinates. In upstream
`main`, normal notes `p%` and link heads `p(` both call `p!` (definition
`a,?`), which uses `@/` and `a,@` to test positive overlap of the note
width (at least 0.12) and a lane of width 1. Adding touch compatibility does
not widen a scoring window or change that predicate.

The author’s NYADDON mobile build uses full-height fixed costumes. In a
480×360 browser stage, the Type 1 SVG dividers are x=151.84212, 240 and
328.15788. Type 2 uses 120, 240 and 360. Integer native alpha probes at
y=198 revealed these simultaneous-hit columns:

| Costume mode | D/F | F/J | J/K |
|---|---|---|---|
| Type 1 | 151–153 | 239–242 | 328–330 |
| Type 2 | 119–122 | 239–242 | 359–362 |

Coordinates are floored only after mapping back to the original 480px
stage. The RustLaser field intentionally clamps all input to the visible
canvas; SVG fringes beyond the original boundary are not tappable in a
letterbox. Default fixed uses Type 1, equal fixed uses Type 2, and the
optional dynamic mode follows the displayed camera projection.

```text
for each lane at a sampled step:                     (NYADDON PR → hH → jg/l;)
    count = number of current contacts in its hit region
    if previous_count > 0 and count > previous_count:
        withhold this lane for one step
    otherwise if count > 0:
        request this lane again
```

In the original browser, adding a second contact while the first is held
produced a release then a fresh press on the same lane. A captured finger
that moves outside the field drops its lane(s), and the same contact can
press again on reentry. A contact between adjacent costumes counts toward
both. Short ordinary taps still use RustLaser’s input latch, and a real
keyboard hold is not artificially released by touch rearming.
