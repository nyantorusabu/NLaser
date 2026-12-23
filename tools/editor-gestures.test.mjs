import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyEditorDrag} from '../web/editor-stage.mjs';

// Handover section 2 rule 7, refined by deltas 2/3/9 and the operation
// lock (InferHub §5): the four touch gestures on the chart are
// separated by the touch TARGET first and the movement direction
// second (resize handle > selected body > unselected body > empty
// space, doc §A4; direction lock from the first ~10 px, doc §A3).
// The target decides the operation; the drag never re-decides
// mid-gesture. These cases pin the grammar itself; the browser tests
// (editor-mobile-scroll-browser, editor-guide-move-browser) exercise
// the real pointer path.
test('two fingers always pan/zoom, whatever the mode',()=>{
 for(const mode of ['note','move','select','link','guide'])
  assert.equal(classifyEditorDrag({pointerType:'touch',mode,fingers:2,dx:0,dy:40}),'pinch-pan');
});
test('three fingers are still a pinch, never a redo gesture',()=>{
 // Refined delta 9 drops 3-finger Redo entirely (no reliable phone
 // behaviour, doc §M4); three fingers pan/zoom like two. There is no
 // redo path in the grammar at any finger count.
 for(const mode of ['note','move','select'])
  assert.equal(classifyEditorDrag({pointerType:'touch',mode,fingers:3,dx:0,dy:40}),'pinch-pan');
});
test('select mode always drags a rectangle, except on a selected body',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'select',dx:30,dy:30}),'range-select');
 assert.equal(classifyEditorDrag({pointerType:'mouse',mode:'select',dx:30,dy:5}),'range-select');
 // A drag starting on a selected body moves the selection (§A4), not a box.
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'select',dx:30,dy:30,target:'selected-note'}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'mouse',mode:'select',dx:30,dy:5,target:'selected-note'}),'pointer-drag');
});
test('a short touch that barely moves is a tap, not a drag',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:3,dy:4}),'tap');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'move',dx:0,dy:7,onNote:true}),'tap');
 // Even on the edge strip and on a resize handle, a tap is a tap: the
 // pan/resize only starts past the movement threshold.
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:2,dy:3,target:'edge'}),'tap');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:0,dy:5,target:'resize'}),'tap');
});
test('the left edge strip always pans, in any tool, at any density',()=>{
 // Refined delta 3: the invisible 48 dp edge region is a pan in every
 // mode, whatever is under it and whichever way the finger moves.
 for(const mode of ['note','move','select','erase','link','guide'])
  assert.equal(classifyEditorDrag({pointerType:'touch',mode,dx:0,dy:40,target:'edge'}),'timeline-pan');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:40,dy:5,target:'edge'}),'timeline-pan');
 assert.equal(classifyEditorDrag({pointerType:'mouse',mode:'note',dx:0,dy:40,target:'edge'}),'timeline-pan');
});
test('a hold tail never pans: it resizes, in any mode that grabs it',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:0,dy:40,target:'resize'}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'move',dx:0,dy:40,target:'resize'}),'pointer-drag');
});
test('a vertical touch drag scrolls the timeline in guide and link modes, but creates in note mode',()=>{
 // Refined delta 2: in Note mode a vertical drag is a hold, not a
 // scroll — scrolling in Note mode is the edge strip or two fingers.
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:2,dy:-40}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'guide',dx:-3,dy:60}),'timeline-pan');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'link',dx:0,dy:40,onNote:true}),'timeline-pan');
});
test('empty-space pan in move and erase modes, never in note mode',()=>{
 // Refined delta 3: a 1-finger drag on empty lane space pans in Move
 // mode (and in Erase, where there is nothing to erase); in Note mode
 // the same drag creates.
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'move',dx:0,dy:40}),'timeline-pan');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'erase',dx:0,dy:40}),'timeline-pan');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:0,dy:40}),'pointer-drag');
 // A mostly horizontal drag in Move mode still pans (the timeline is
 // vertical; the pan follows the finger's vertical travel).
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'move',dx:40,dy:10}),'timeline-pan');
});
test('a mostly horizontal touch drag never scrolls the timeline',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:40,dy:10}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'note',dx:20,dy:14}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'guide',dx:40,dy:10}),'pointer-drag');
});
test('a drag that starts on a note moves it instead of scrolling',()=>{
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'move',dx:0,dy:40,onNote:true}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'link',dx:0,dy:40,onNote:true,graph:true}),'pointer-drag');
 // The legacy onNote flag means target 'note'; the explicit target
 // wins when both are given.
 assert.equal(classifyEditorDrag({pointerType:'touch',mode:'move',dx:0,dy:40,onNote:true,target:'empty'}),'timeline-pan');
});
test('mouse drags never scroll the timeline',()=>{
 assert.equal(classifyEditorDrag({pointerType:'mouse',mode:'note',dx:0,dy:40}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'mouse',mode:'move',dx:0,dy:40}),'pointer-drag');
 // Pen scrolls like touch in the modes that pan on empty space; in
 // Note mode a pen drag creates, like a touch drag.
 assert.equal(classifyEditorDrag({pointerType:'pen',mode:'move',dx:0,dy:40}),'timeline-pan');
 assert.equal(classifyEditorDrag({pointerType:'pen',mode:'note',dx:0,dy:40}),'pointer-drag');
 assert.equal(classifyEditorDrag({pointerType:'pen',mode:'guide',dx:0,dy:40}),'timeline-pan');
});
