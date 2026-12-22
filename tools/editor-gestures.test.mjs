import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyEditorDrag} from '../web/editor-stage.mjs';

// Handover section 2 rule 7: the four touch gestures on the chart must not
// interfere with each other — timeline vertical drag, range-select drag,
// note-move drag, and two-finger pan/zoom are separated by how the drag
// starts and moves. These cases pin the separation rule itself; the browser
// tests (editor-mobile-scroll-browser, editor-guide-move-browser) exercise
// the real pointer path.
test('two fingers always pan/zoom, whatever the mode',()=>{
 for(const mode of ['note','move','select','link','guide'])
  assert.equal(classifyEditorDrag({pointerType:'touch',mode,fingers:2,dx:0,dy:40}),'pinch-pan');
});
test('select mode always drags a rectangle',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'select',dx:30,dy:30}),'range-select');
 assert.equal(classifyEditorDrag({pointerType:'mouse',mode:'select',dx:30,dy:5}),'range-select');
});
test('a short touch that barely moves is a tap, not a drag',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:3,dy:4}),'tap');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'move',dx:0,dy:7,onNote:true}),'tap');
});
test('a vertical touch drag scrolls the timeline in note and guide modes',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:2,dy:-40}),'timeline-pan');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'guide',dx:-3,dy:60}),'timeline-pan');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'link',dx:0,dy:40,onNote:true}),'timeline-pan');
});
test('a mostly horizontal touch drag never scrolls the timeline',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:40,dy:10}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:20,dy:14}),'pointer-drag');
});
test('a drag that starts on a note moves it instead of scrolling',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'move',dx:0,dy:40,onNote:true}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'link',dx:0,dy:40,onNote:true,graph:true}),'pointer-drag');
});
test('mouse drags never scroll the timeline',()=>{
 assert.equal(classifyEditorDrag({pointerType:'mouse',mode:'note',dx:0,dy:40}),'pointer-drag');
 // Pen scrolls like touch: the handler treats every non-mouse pointer as touch.
 assert.equal(classifyEditorDrag({pointerType:'pen',mode:'note',dx:0,dy:40}),'timeline-pan');
});
