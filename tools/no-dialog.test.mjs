import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';

const root=join(dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>readFileSync(join(root,name),'utf8');

// Replay history/export/progress, the picker info panel and the result
// scoreboard must not use <dialog>/showModal: replay goes through the Canvas
// overlay (replay-overlay.mjs), the other two are non-modal panels toggled
// with hidden. The editor's own <details>-based menus are out of scope.
test('no <dialog> element remains in the served markup',()=>{
 const html=read('web/index.html');
 assert.equal((html.match(/<dialog\b/g)??[]).length,0,'index.html must not contain <dialog>');
 assert.doesNotMatch(html,/replay-history-dialog" class="replay-history-dialog"/);
 assert.doesNotMatch(html,/replay-export-dialog" class="replay-export-dialog"/);
 assert.doesNotMatch(html,/replay-export-progress" class="replay-export-progress"/);
 // Picker info is a Canvas panel now: the markup holds only a static
 // layer for the transparent field inputs, hidden until opened.
 assert.match(html,/<div id="picker-info-layer" role="dialog" aria-modal="false"[^>]*hidden>/);
 // The layer must be focusable (tabindex -1) so DOM focus can follow the
 // Canvas focus ring when an action (not an input) is focused.
 assert.match(html,/id="picker-info-layer"[^>]*tabindex="-1"/);
 assert.doesNotMatch(html,/picker-info-dialog/);
 assert.doesNotMatch(html,/picker-info-form/);
 assert.doesNotMatch(html,/picker-info-save/);
});

test('app wires the replay Canvas overlay instead of dialogs',()=>{
 const app=read('web/app.mjs');
 assert.match(app,/import \{mountReplayOverlay\} from '\.\/replay-overlay\.mjs'/);
 assert.match(app,/const replayOverlay=mountReplayOverlay\(\)/);
 assert.doesNotMatch(app,/showModal\(\)/);
 assert.doesNotMatch(app,/el\('replay-history-dialog'\)/);
 assert.doesNotMatch(app,/el\('replay-export-dialog'\)/);
 assert.doesNotMatch(app,/el\('replay-export-progress'\)/);
 assert.doesNotMatch(app,/el\('replay-export-progress-bar'\)/);
 assert.doesNotMatch(app,/renderExportChoices/);
 assert.doesNotMatch(app,/historyDialogMessage/);
 assert.match(app,/replayOverlay\.show\(\{kind:'history'/);
 assert.match(app,/replayOverlay\.show\(\{kind:'progress'/);
 assert.match(app,/exportOverlayModel\(\)/);
 // Picker info panel uses the hidden toggle, never showModal/close(),
 // and the panel itself is drawn on the picker Canvas (2026-12-23 voice
 // item 6): the stage owns the footer/close hit handling.
 assert.match(app,/pickerInfoLayer\.hidden=false/);
 assert.match(app,/function closePickerInfo\(restoreFocus=false\)/);
 assert.match(app,/pickerInfoModel=\{title,fields/);
 assert.match(app,/refreshInfo\?\.?\(\)/);
 assert.doesNotMatch(app,/pickerInfoDialog/);
 assert.doesNotMatch(app,/pickerInfoForm/);
 assert.doesNotMatch(app,/picker-info-save/);
});

test('result scoreboard is a non-modal panel',()=>{
 const board=read('web/scoreboard-result.mjs');
 assert.doesNotMatch(board,/mk\('dialog'/);
 assert.doesNotMatch(board,/showModal\(\)/);
 assert.doesNotMatch(board,/\.open\b/);
 assert.match(board,/mk\('div','result-scoreboard'\)/);
 assert.match(board,/get open\(\)\{return !dialog\.hidden;\}/);
 // The launcher and submit pills are drawn on the result Canvas and
 // hit-tested there, so no DOM button exists to carry aria-expanded:
 // the open state is conveyed by focus instead — opening the board moves
 // DOM focus to the panel heading, closing it returns focus via onClose.
 assert.doesNotMatch(board,/aria-expanded/);
 assert.match(board,/heading\.focus\(\)/);
 assert.match(board,/if\(focus&&wasOpen\)onClose\?\.?\(\)/);
});

test('replay overlay keeps the historic ids the browser tests use',()=>{
 const overlay=read('web/replay-overlay.mjs');
 assert.match(overlay,/replay-history-dialog-close/);
 assert.match(overlay,/replay-history-dialog-list/);
 assert.match(overlay,/replay-export-start/);
 assert.match(overlay,/replay-export-cancel/);
 assert.match(overlay,/replay-export-abort/);
 assert.match(overlay,/replay-export-detail/);
 // The overlay never creates a <dialog> element itself.
 assert.doesNotMatch(overlay,/createElement\('dialog'\)/);
 assert.doesNotMatch(overlay,/showModal\(\)/);
});
