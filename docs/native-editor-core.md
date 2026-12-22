# EDIT: authoring slice (full P0 feature set)

Turn on EDIT in song, difficulty or ALL selection. Selecting a difficulty opens its four-lane editor instead of play. Clicking a grid cell toggles a full-width, zero-height note on the chosen beat division. Move drags notes (a multi-selection moves together). Scroll up/down, use W/S, or tap the right-hand arrows to move through the chart; on touch screens a vertical swipe over the chart scrolls the timeline smoothly (short taps still place/select notes). Keyboard users can focus the grid, use arrows to select a cell, and press Enter.

## Edit Styles

The style selector lives in the editor dock and its choice is stored per device in `localStorage` (`rustlaser-edit-style`); it never changes chart data. `web/style-preferences.mjs` validates and normalizes the value. Styles share the chart model, history, timing and save/export paths. The tool layout and editing gestures vary by style.

- **Re:013** — the classic Re:LASER dock: top tools and export, history row with undo/redo/select/copy/paste, timing sliders below, audio/Mod/style options along the bottom. 4:3 and Full use the same authored dock. Full changes the visible viewport aspect but does not rearrange the controls.
- **Ne:013** — the modern Ne:Laser dock, reflowed around four lanes on narrow screens. It draws BPM/Speed/Camera/Color event lanes across the chart and a persistent selection readout strip (`選択 n件 · #id 拍 L W H`) while a note is selected.
- **NODENOTE** — follows the NODENOTE 1.0.2 editor (`./local-evidence/nodenote_1_0_2`): `#262626` edit canvas, `#f7f9fa` window chrome, `#333333`/`#555555` grid, `#ff4d55` highlight, `#88ddff` accent, white note outlines, `START` on beat 0 and a bottom seek bar. Notes are drawn as horizontal **plates** (rounded bars sized by width/height) — never circle nodes — with link lines, guide diamonds/links, an X grid (lanes 1..4, finer divisions snap to fractional lanes), drag wiring in Link mode, free width presets (0.5/1/1.5/2/3) and precise numeric beats/lanes in the inspector.

## Tools and dialogs

- **Map情報 (`Map`)**: edits Map name, difficulty name, level, BPM and initial offset. Also opens blank drafts (`+ 難易度を追加`, `+ 曲を追加`), duplicates the current draft (`このMapを複製`) and removes every note (`全ノーツを削除`). Empty charts are valid drafts (`parseRows(..., {includeEmpty:true})`, native v2 manifests and Scratch rows accept zero notes).
- **ノーツ属性・リンク (`属性`)**: edits beat, lane, width and height of the selected note, shows link flags (リンク元 / リンク先), lists outgoing/incoming links with 解除, adds links to another note (branching from one head to many tails is allowed), deletes the note, applies width/height to a multi-selection, and on NODENOTE offers width presets. Linked notes are ordinary editable notes: move, delete, copy/paste, width/height and link edits all work while connections and `links` ids stay consistent (deleting a note also removes its connections and stale references).
- **イベント編集 (`イベ`)**: tabs for BPM (`tempo`), Speed (`speed`, with 0=stop / negative=reverse / 99999・999999=jump), Camera, Color and Guide rows. Rows can be added, updated and deleted; existing events are preserved on Save and export.
- **ガイドを置く・消す (Re:013)**: the original ADDLINE icon is separate from the four event tracks. Click or tap the score; the guide snaps to the beat subdivision and to eighths of a lane, including the outer half-lane coordinates. Set HEIGHT to place a point above the beat line (0–100 in steps of ten). The same beat and lane can hold several heights; tap again with the matching height selected to remove exactly that point. Hold Z while moving the mouse vertically to adjust without moving the guide cursor. Arrow keys + Enter work on the focused grid. Existing guides are drawn in yellow, and insertion/deletion shares the original row-link renumbering and undo history. Moving an existing guide directly on the score is not implemented in this style yet.
- **ノーツ・ガイドをつなぐ (Re:013)**: use the original ADDLINK icon, then select two notes or two guides. The first selection turns red. Tapping the pair again removes the connection; selecting the same object twice clears its outgoing links only. Different object kinds do not connect.
- **この位置から試聴 / 先頭から試聴**: plays from the current view beat (chart tempo map and offset) or the recording’s start (audio 0, independent of chart offset). Re:013 also uses audio 0 when its current view beat is 0, as in Re:LASER 2.17. Press again to stop and return to editing. Without a recording a message asks for an audio source.
- **保存**: the Save button opens a choice between 上書き保存 (updates this edited copy; the original source chart is never modified) and コピーを保存 (creates a new independent local Map named `<Map名> - cpy`, with `2`, `3`… suffixes when that name already exists). The unsaved-changes dialog's save button performs 上書き保存.

## History, selection and clipboard

`web/editor-model.mjs` records one history entry per edit (notes, links, Mod sources, metadata, events, selection). `canUndo`/`canRedo` drive the toolbar and `Ctrl+Z`, `Ctrl+Y` / `Ctrl+Shift+Z`. Save clears the history (a boundary), and Discard/new draft start without prior history. Undo never touches the source chart.

The Selection tool (`選択`) supports click/shift-click toggling and pointer drag rectangles. Selected notes can be moved together, copied with `Ctrl+C` / the copy button, pasted with `Ctrl+V` / the paste button, deleted with `Delete`/`Backspace`, and select-all is `Ctrl+A`. The editor keeps a local clipboard and also reads/writes the system clipboard using a small validated JSON format (`nlaser-editor-notes`). Copying/pasting preserves links whose both endpoints are copied: pasted notes get fresh stable IDs, internal link references are remapped, and the original notes keep their IDs, links and row order.

## Record separation for edited charts

`web/play-records.mjs` exports `noteLayoutHash(chart)`: a deterministic FNV-1a (2×32-bit, 16 hex chars) fingerprint of note layout only (beat/lane/width/height and link targets by note position; row order and note ids are canonicalised; BPM, offset, tempo, speed, camera, colour, guide events and metadata are excluded). Edited local packs (`edited:true`) key their scores/plays/Just% with `[packId,songId,chartId,title,difficulty,'edited',noteLayoutHash]`, so edited charts are rated separately from the source chart and from each other when the note layout changes. Unedited/original charts keep the existing v1 key formula with `playRecordRevision` (including its `recordRevision` catalogue field); lookups and recording for edited charts fall back to the legacy key so old records stay readable and are merged without rewriting the old entry.

## Limits still in place

Mod sources remain data-only (never executed), and none of this changes playback judgement. Reordering authored song rows inside a package is not provided by the editor (picker sorting covers Song/ALL/difficulty order).
