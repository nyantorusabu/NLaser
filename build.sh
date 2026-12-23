#!/bin/sh
set -eu
cd "$(dirname "$0")"
cargo build --locked --release --target wasm32-unknown-unknown
mkdir -p web-dist
cp web/index.html web/style.css web/nyaddon.css web/nyaddon-stage.mjs web/app.mjs web/play-records.mjs web/replay.mjs web/replay-library.mjs web/main.mjs web/play-mod-layer.mjs web/mod-renderer.mjs web/mod-host-state.mjs web/mod-errors.mjs web/mod-interpreter.mjs web/mod-ts.mjs web/mod-tsmod.mjs web/mod-scratch-runtime.mjs web/mod-api.mjs web/mod-runtime.mjs web/mod-variable-api.mjs web/mod-tutorial-target.mjs web/mod-how2-target.mjs web/mod-play.mjs web/plugin-parser.mjs web/plugin-permissions.mjs web/plugin-api.mjs web/plugin-runtime.mjs web/charts.mjs web/studio.mjs web/original-audio.mjs web/download-cache.mjs web/prepared-assets.mjs web/camera-events.mjs web/color-events.mjs web/chart-guides.mjs web/guide-links.mjs web/playfield.mjs web/pause-stage.mjs web/style-preferences.mjs web/result-stage.mjs web/picker-stage.mjs web/original-art.mjs web/title-stage.mjs web/title-audio.mjs web/title-music.mjs web/menu-preview.mjs web/audio-preferences.mjs web/sfx.mjs web/original-glyphs.mjs web/glyph-stage.mjs web/settings-stage.mjs web/account-stage.mjs web/nyaitter-account.mjs web/playback-clock.mjs web/just-percent.mjs web/practice-mode.mjs web/pack-library.mjs web/editor-model.mjs web/editor-stage.mjs web/editor-panels.mjs web/mod-sources.mjs web/beatmap-archive.mjs web/package-zip.mjs web/package-formats.mjs web/native-map.mjs web/beatmap-export.mjs web/filter-model.mjs web/nodenote-craft.mjs web/nodenote-style.mjs web/ranked-score-settings.mjs web/replay-overlay.mjs web/editor-autosave.mjs web/editor-metronome.mjs web/editor-waveform.mjs web/editor-checks.mjs web/menu-pixel.woff2 web/menu-pixel-OFL.txt web/misaki-gothic.woff2 web/misaki-license.txt web-dist/
cp web/note-touch.mjs web/replay-webm.mjs web/replay-webcodecs.mjs web/replay-audio-render.mjs web/replay-webm-container.mjs web/replay-export.mjs web/judge-display.mjs web-dist/
cp web/cloud-settings.mjs web/ne-settings-schema.mjs web/ne-settings-wire.mjs web/profile-migration.mjs web/profile-migration-stage.mjs web-dist/
cp web/package-migration.mjs web-dist/
cp web/score-submission.mjs web/map-score-submission.mjs web/scoreboard-client.mjs web/scoreboard-result.mjs web/ranked-score-policy.mjs web-dist/
cp web/ne-api-origin.mjs web/scratch-relay.mjs web/map-relay.mjs web/map-release-proof.mjs web/hub-map-release.mjs web/rank-source.mjs web/song-audio-grouping.mjs web-dist/
cp web/ndnt-launch.mjs web/ndnt-game.mjs web/ndnt-playable.mjs web/nodenote-data-preview.mjs web-dist/
node tools/ranked-score-build.mjs
cp target/wasm32-unknown-unknown/release/rustlaser.wasm web-dist/

mkdir -p web-dist/original-art
cp web/original-art/* web-dist/original-art/
node tools/original-pack.mjs

node tools/pack-sfx.mjs

# Add only the pinned e84 read-only local-backup page; gameplay stays unchanged.
mkdir -p web-dist/migration
cp -R legacy-migration/. web-dist/migration/
