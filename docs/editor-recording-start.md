# D05 — editor recording zero is not chart beat zero

One source-backed fix against Ne:013 `1b7c77b`. Reference: the fixed
Re:LASER 2.17 Scratch project 388537072, pinned in `tools/original-pack.mjs`.
This is an editor audition command, not in-game playback or SKIP INTRO.

## Source and discrepancy

- `EDITOR.drawButtons()` calls `EDITOR.setupPlayer(0)` for PLAY FROM 0
  (main `btU`). Ordinary PLAY feeds the beat at the stopped viewport's
  zero line (`aqH→btS`, source `@EDITOR.Y2HAKU`).
- In `EDITOR.setupPlayer` (`axG`), the `nz/ax*` zero branch subtracts
  offsets from the **chart clock** (`#a`) but gives `MUSIC.play` only a
  sound name (`ax-`). The MUSIC sprite uses `sound_play` (`qQ`); no
  seek position is applied to the start of the recording. The nonzero
  branch prepares the source's separate fast/slow seek, a constraint of
  Scratch. Browser seeks continue to use the existing direct transport.
- The port previously passed only beat 0 to preview, then always added
  Map OFFSET. With +190 ms it omitted the first 190 ms of audio;
  with a negative OFFSET it waited needlessly. The button now conveys
  recording-zero intent to the one audio resolver. Re:013's ordinary
  PLAY at beat 0 also uses recording zero; at a later beat the existing
  BPM/Map position calculation remains. The other styles retain their
  ordinary cursor audition behavior, including at chart beat 0; their
  explicitly labeled “From start” also starts the recording from zero.

## Scope and verification

The regression uses the real fixed original chart “孤独≒エゴイズム” EASY
(+190 ms, 185 BPM, tempo changes at beats 28 and 28.666), real editor
controls and native AudioContext/AudioBufferSourceNode on Chromium and
WPE WebKit. The selected recording is replaced by a generated 13-second WAV and
the other startup downloads by short synthetic WAVs. No original
music, charts or assets are distributed by the regression.
After locating the offset and starting or stopping the preview, the
test also checks that the cursor did not move. A temporary edit of
OFFSET to −260 ms tests the no-extra-silence condition without saving.

This does not implement auto-follow during audition, retained position on
Pause→PLAY, the original underlay/flag actions, per-note audition cues,
unsnapped cursor parity or physical-device listening. Original Scratch
fast-forward is not introduced as a browser transport requirement. No
gameplay clock, timing options, judging, data formats or edited records
change.

Build normally, then run `node --test tools/editor-recording-start-browser.test.mjs`
with RELASER_REFERENCE, RELASER_BROWSER_DEPS and RELASER_WEBKIT_PATH. The
isolated comparison can reuse the fixed built server with
RELASER_EDITOR_AUDITION_PACKED and overlay just app/editor-stage. Set
RELASER_EDITOR_AUDITION_BASELINE=1 and RELASER_EDITOR_AUDITION_BASE to the
unchanged 1b7c77b web directory for the expected negative run.

At the exact controls Chromium and WPE agreed:
- 1b7c77b asks native WebAudio to start at **0.190 s** rather than at
  0 for Re:013 at beat 0 and for the explicit recording-start command.
  At −260 ms it sets offset 0 but requests a **310 ms** lead.
- The patch requests **0.000 s with the normal 50 ms transport lead**
  for both Re:013 zero commands and the explicit recording-start action
  in each style, with either sign of Map OFFSET.
- Position audition in the modern styles at beat zero still seeks to
  0.190 s. At stopped beat 29, the original chart's two BPM boundaries
  give 9.6217555116 s in both old and new builds. Every preview stopped
  exactly once, and the view beat was unchanged by the command and stop.
- This measures native source start/stop arguments using a synthetic
  waveform, not real-audio listening or sound-card timing.

For local repacks, do not use gate-contract's linked web-dist cache.
The audit was independently rebuilt in a new real directory from
the fixed comparison bundle, using only the two changed web modules;
it is byte-identical to the candidate browser-tested bundle.
The comparison bundle SHA-256 is
`ed615b6c241ff89702f282a35211a179f0966dad666bc9ed5336e07973f79830`;
the candidate bundle SHA-256 is
`ed6cdc6257b92a67d75b166086c2e35be0f57f827c8082ce7aa13c7ae29df923`.
No build artifacts with original materials go in the handoff.
