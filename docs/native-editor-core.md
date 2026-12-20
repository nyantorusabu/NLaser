# EDIT: initial playable authoring slice

Turn on EDIT in song or difficulty selection. Selecting a difficulty opens its four-lane editor instead of play. Clicking a grid cell toggles an exact full-width, zero-height note on the chosen beat division. Move drags notes (a multi-selection moves together). Scroll up/down, use W/S, or tap the right-hand arrows to move through the chart. Keyboard users can focus the grid, use arrows to select a cell, and press Enter.

## Edit Styles

The style selector lives in the editor dock and its choice is stored per device in `localStorage` (`rustlaser-edit-style`); it never changes chart data. `web/style-preferences.mjs` validates and normalizes the value.

- **Re:013** — the classic Re:LASER dock: top tools and export, history row with undo/redo/select/copy/paste, timing sliders below, audio/Mod/style options along the bottom. On large native screens it keeps the fixed 480×360 stage; on phones/tablets it reflows with the responsive dock so it stays readable and touch-sized.
- **Ne:013** — the modern Ne:Laser dock, reflowed around four lanes on narrow screens.
- **NODENOTE** — graph-paper presentation (`#f7f8fa` paper, `#e6e9ee` panels, `#155677` ink, `#5e2ba5` selection) with circular nodes and link lines, a dashed ghost preview for placement/move/link, node-level link creation, and NODENOTE's distance multiplier. It adds an X-axis grid alongside the existing beat (Y) grid and a Link tool. The X grid defaults to lanes 1–4; finer divisions snap to fractional chart lanes inside the playable 1–4 range, which the chart format, export and playback already support. Existing integer lanes and links are untouched.

## History, selection and clipboard

`web/editor-model.mjs` records one history entry per edit (notes, links, Mod sources, selection). `canUndo`/`canRedo` drive the toolbar and `Ctrl+Z`, `Ctrl+Y` / `Ctrl+Shift+Z`. Save clears the history (a boundary), and Discard/new draft start without prior history. Undo never touches the source chart.

The Selection tool (`選択`) supports click/shift-click toggling and pointer drag rectangles. Selected notes can be moved together, copied with `Ctrl+C` / the copy button, pasted with `Ctrl+V` / the paste button, deleted with `Delete`/`Backspace`, and select-all is `Ctrl+A`. The editor keeps a local clipboard and also reads/writes the system clipboard using a small validated JSON format (`nlaser-editor-notes`). Copying/pasting preserves links whose both endpoints are copied: pasted notes get fresh stable IDs, internal link references are remapped, and the original notes keep their IDs, links and row order. Linked notes remain protected from toggle/move/delete; discarding a linked head or tail is refused with the existing message.

## Limits still in place

This is not the full native Re:LASER authoring suite: it does not yet edit guides, BPM/speed/camera/color events, note width/height properties, or create blank songs/difficulties from the picker. Mod sources remain data-only (never executed), and none of this changes playback judgement.
