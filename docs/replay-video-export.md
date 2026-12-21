# Replay WebM export

This is an on-demand export of a recorded judged attempt, not screen recording.
Choose the download action in the result (or a saved replay). Settings →
System → リプレイ動画の画質 cycles through 360p (default), 720p and 1080p;
it affects only future video downloads, not history retention or score.

## Source of truth and format

- The replay viewer consumes the same input trace/score engine as a normal
  replay. Only the game Canvas is sampled: gameplay, its painted HUD and any
  rendered map effects. Browser controls, DOM affordances, camera, microphone,
  device audio and other tabs are never captured. No capture prompt, login,
  server or network upload is needed for this export. Local map/audio must
  still be available. There is **no** score submission from a replay.
- Every captured frame receives its *presented song time*, not the late RAF
  arrival or encode-completion time. Fixed-height, square-pixel video preserves
  source aspect with negligible padding where even output dimensions require
  rounding. The game's capture-only high-resolution backing store leaves CSS
  bounds and touch coordinates unchanged.
- Music and hit sounds are reconstructed from the **actual scheduled sources**
  (AudioBuffer, start time, seek offset and post-volume gain), not inferred from
  judged taps or events parsed a second time. Gameplay continues to own those
  decisions. Muted music or SFX stays muted. One music start must exist.
- OfflineAudioContext mixes short 2-second slices to 48 kHz stereo; only
  overlapping sounds are scheduled for each slice. Opus and VP8 are encoded
  locally via WebCodecs. The WebM has track metadata, explicit duration and
  keyframe seek cues. The header is verified before handing off a download.
- Video is variable frame rate (up to 30 fps). If the phone or loaded browser
  displays few game frames there are no synthetic intermediate frames. This
  is not a guaranteed offline 30-fps renderer. Temporary stress does not add
  invented frames or move the authored hit sounds. Closing the tab, hiding it
  or cancelling aborts without saving a half movie or mutating scores/history.
- No “.webm” wrapper around MP4, no silent video-only substitute. A missing
  supported encoder explicitly fails. A native captureStream + MediaRecorder
  prototype was rejected: onstop/format alone looked successful but the final
  play frame was sometimes absent in decoded VP9. A tested WPE build has no
  MediaRecorder, yet supports VP8/Opus through WebCodecs.
- Resource bounds: video encoder queue limited by estimated frame memory; 12
  pending Opus packets before waiting; 512 MiB coded bytes, 400k packets, 200k
  scheduled sounds, max 4096 overlapping sounds per slice; cancellation
  during encoding releases the encoders and drops the partial file. Offline
  render and codec waits time out rather than silently producing incomplete
  output. No full-song PCM render or video archive is saved to IndexedDB.

## Integration contract

Game-side bridge (d693ae8 plus the presentation-clock change): result/history
call the same `replayExporter(record,{startReplay,signal})`. Wait for
`beforeStart({canvas,audioContext,audioOutputs,effectsBus,hasAudio})` before
starting replay; pass the actual scheduled music via `onSound({buffer,when,
epoch,offset,gain})`. The effects bus reports scheduled hitnotes only. Provide
the authored presentation position in AudioContext seconds via `onFrame`
**after drawing**; final frame and onEnd occur before the result replaces it.
Use `captureHeight` to increase the backing resolution only during export.
When no export hooks are supplied, the normal play/draw/score path is unchanged.
No author assets, actual user trace, credential or original soundtrack are
included in the handoff. Geometric colour frames and generated sine tones
in the QA fixtures are synthetic.

## Reproduce

Build **from the integrated source** into a real directory (no symlink to a
different build). Set RELASER_BROWSER_DEPS to the Playwright/Chromium modules,
RELASER_WEBKIT_PATH to a supported MiniBrowser and
NELASER_INTEGRATED_WEBM_BUILD to the packed worker's absolute index.js.
Have ffmpeg and ffprobe on PATH.

```sh
node --test tools/replay-webm.test.mjs
node --test --test-concurrency=1 tools/replay-quality-settings-browser.test.mjs tools/replay-webm-browser.test.mjs tools/replay-webm-result-browser.test.mjs
```

The synthetic recording test checks actual downloaded files: container, video
dimensions, two tracks, decoded soundtrack and hit timings, colour change
relative to the *source's* display time, green last game frame (not subsequent
magenta “menu”), and cancellation. Do not present a missed source frame as
perfect rendering or a headless result as Android/iOS device verification.
The actual result test uses real Web Audio and WASM, not a fake clock, checks
that the exported length matches the saved replay's last judged time, and that
the same score and single history record remain afterwards.
