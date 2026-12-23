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
 // The settings-panel inline HTML history list is gone too: the settings
 // entry opens the Canvas overlay dialog, so no list or more button remains.
 assert.doesNotMatch(html,/id="replay-history-list"/);
 assert.doesNotMatch(html,/id="replay-history-more"/);
 // Picker info is a plain panel now, hidden until opened.
 assert.match(html,/<div id="picker-info-dialog" role="dialog"[^>]*hidden>/);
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
 // The inline list's builder, renderer and open-state helpers are gone;
 // the settings toggle only launches the overlay dialog now.
 assert.doesNotMatch(app,/renderReplayHistory\(/);
 assert.doesNotMatch(app,/replayHistoryRow\(/);
 assert.doesNotMatch(app,/\bhistoryOpen\(\)/);
 assert.doesNotMatch(app,/\bclearReplayHistory\(\)/);
 assert.match(app,/el\('replay-history-toggle'\)\.addEventListener\('click',\(\)=>\{void openReplayHistoryDialog\(\);\}\)/);
 assert.match(app,/exportOverlayModel\(\)/);
 // Picker info panel uses the hidden toggle, never showModal/close().
 assert.match(app,/pickerInfoDialog\.hidden=false/);
 assert.match(app,/function closePickerInfo\(\)/);
 assert.doesNotMatch(app,/pickerInfoDialog\.(showModal|close)\(/);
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

test('replay overlay keeps the historic ids and Canvas keys the browser tests use',()=>{
 const overlay=read('web/replay-overlay.mjs');
 // The scroll lane and the sr-only export detail keep their DOM ids.
 assert.match(overlay,/replay-history-dialog-list/);
 assert.match(overlay,/replay-export-detail/);
 // The controls themselves are Canvas items now, addressed by overlay key:
 // 'close', 'play|<row>', 'download|<row>', '<group>|<option>', 'footer|<id>'.
 assert.match(overlay,/'close'/);
 assert.match(overlay,/'play\|'/);
 assert.match(overlay,/'download\|'/);
 assert.match(overlay,/'footer\|'/);
 // The overlay never creates a <dialog> element itself.
 assert.doesNotMatch(overlay,/createElement\('dialog'\)/);
 assert.doesNotMatch(overlay,/showModal\(\)/);
});
