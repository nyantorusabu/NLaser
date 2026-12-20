# Re:LASER source trace: hit sounds

Reference: `388537072`, the pinned project revision in
`tools/original-pack.mjs`, by ZVA6 / こむぎ湖.

The following is readable pseudocode for the original blocks. The identifiers in
parentheses refer to `main.blocks` in the reference `project.json`; the
default SFX offset is stage variable `N7q`.

```text
fixed_sfx_offset = -90 + option.sfx_offset                 (T@, bkl, aVn)
chart_ms = round(raw_chart_ms - option.judgment_offset)     (T~, hD, bkE)

while note_cues remain:                                    (B?, Uf)
    cue = note_cues.front()                                 (bkY)
    threshold = cue - option.judgment_offset                (h@)
                    + fixed_sfx_offset - 0.5 * frame_ms      (h?, bkX, Ug)
    if chart_ms < threshold: break                          (h=)
    queue_hit_sound()                                      (h:)
    note_cues.remove_first()                               (bkZ)
```

In the original, every unique authored note time can sound even without a key
press; simultaneous notes share a cue. Judgment OFFSET is subtracted on both
sides of the test. It moves the judgment/display clock relative to the music,
not the cue relative to the recording. The sound adjustment is separate:
`jA → UR` configures −200 to +200 ms and snaps to 10 ms.

Scratch advances this test by frames and compensates with half a frame. In
RustLaser, the recording and hit sound use one Web Audio epoch instead:

```text
hit_source.start(music_start + (authored_note_time - 90 + sfx_adjustment) / 1000)
```

`authored_note_time` is WASM `note_time`, already including the chart’s
authored recording offset. The adjustment above is in milliseconds. There
is no rendering-frame correction, judgment OFFSET term, or key press in
this equation. This preserves the intended source timeline without copying
frame quantization into the audio clock. All cues in the original charts
are reserved together with the recording. Only oversized imports use a
bounded queue; their overdue cues are never replayed in a late burst.
