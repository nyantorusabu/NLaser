import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openChartEdit,snapMagnetRadiusMs,magnetSnapBeat,snapResidualMs,magnetResidualMs,dragReadoutBeatText} from '../web/editor-model.mjs';
import {tapTempoBpm} from '../web/editor-panels.mjs';
import {createGestureAutosave,autosaveJournalKey} from '../web/editor-autosave.mjs';
import {createAudioLoadState,nextAudioLoadState,audioLoadLabel,clampWaveformOpacity,waveformAlpha,waveformZoomWindow} from '../web/editor-waveform.mjs';
import {createAudioPreferences} from '../web/audio-preferences.mjs';

const chart=()=>({title:'Song',difficulty:'EASY',bpm:120,offset:0,notes:[],edges:[]});

// ---- Delta 5: grid-relative snap magnet min(45 ms, 0.35 × interval) ----
test('snap magnet radius is grid-relative: 120/180 BPM at 1/4 and 1/16',()=>{
 // 120 BPM, 1/4: interval 125 ms -> 0.35 x 125 = 43.75 ms.
 assert.equal(snapMagnetRadiusMs(120,4),43.75);
 // 180 BPM, 1/4: interval 83.33 ms -> 0.35 x 83.33 = 29.17 ms, under
 // the 41.7 ms half-gap, so the window cannot reach the neighbour.
 assert.ok(Math.abs(snapMagnetRadiusMs(180,4)-29.166666666666668)<1e-9);
 // 180 BPM, 1/16: interval 20.83 ms -> 7.29 ms.
 assert.ok(Math.abs(snapMagnetRadiusMs(180,16)-7.291666666666667)<1e-9);
 // 120 BPM, 1/16: interval 31.25 ms -> 10.94 ms.
 assert.ok(Math.abs(snapMagnetRadiusMs(120,16)-10.9375)<1e-9);
 // The 45 ms cap binds on slow grids: 60 BPM 1/4 is 250 ms apart.
 assert.equal(snapMagnetRadiusMs(60,4),45);
});

test('magnet snap only pulls inside the radius; outside it the beat stays off-grid',()=>{
 // 180 BPM 1/4: 0.10 beat is 33.3 ms from grid 0 — outside 29.17 ms.
 assert.equal(magnetSnapBeat(0.1,180,4),0.1);
 // 0.20 beat is 16.7 ms from grid 0.25 — inside, so it snaps.
 assert.equal(magnetSnapBeat(0.2,180,4),0.25);
 // 120 BPM 1/4: 0.10 beat is 50 ms from grid 0 — outside 43.75 ms.
 assert.equal(magnetSnapBeat(0.1,120,4),0.1);
 // 0.05 beat is 25 ms from grid 0 — inside, so it snaps.
 assert.equal(magnetSnapBeat(0.05,120,4),0);
});

test('snap residual and drag readout show the offset from the grid in ms',()=>{
 assert.equal(snapResidualMs(0.2,180,4),-16.7);
 assert.equal(snapResidualMs(0.25,180,4),0);
 // Outside the radius the magnet lands on the raw beat: residual 0.
 assert.equal(magnetResidualMs(0.1,180,4),0);
 assert.equal(magnetResidualMs(0.2,180,4),-16.7);
 assert.equal(dragReadoutBeatText(2.5,3,0),'2.50拍 · 3レーン');
 assert.equal(dragReadoutBeatText(2.5,3,12),'2.50拍 · 3レーン · +12ms');
 assert.equal(dragReadoutBeatText(2.5,3,-16.7),'2.50拍 · 3レーン · -17ms');
});

// ---- Delta 6: outlier-rejected tap tempo ----
test('tap tempo rejects one stray tap instead of averaging it in',()=>{
 // Seven 500 ms intervals and one 1500 ms hesitation: median 500.
 assert.equal(tapTempoBpm([0,500,1000,1500,3000,3500,4000,4500]),120);
 // A slow first tap (2000 ms) then steady 500 ms taps.
 assert.equal(tapTempoBpm([0,2000,2500,3000,3500]),120);
 // Steady taps still read exactly.
 assert.equal(tapTempoBpm([0,500,1000,1500]),120);
 assert.equal(tapTempoBpm([0,5000,5500,6000,6500,7000,7500,8000,8500]),120);
 assert.equal(tapTempoBpm([0,4000]),null);
});

// ---- New P0: autosave lands at gesture end, journal during the gesture ----
test('gesture autosave journals at gesture start and backs up at gesture end, not per edit',()=>{
 const backups=[],journals=[];
 let timerFn=null;
 const timers=new Set();
 const autosave=createGestureAutosave({
  writeBackup:json=>{backups.push(json);return true;},
  writeJournal:json=>{journals.push(json);return true;},
  setTimeout:fn=>{timerFn=fn;const id=Symbol();timers.add(id);return id;},
  clearTimeout:id=>{timers.delete(id);},
  now:()=>1000,
 });
 autosave.beginGesture('{"notes":[]}');
 assert.deepEqual(journals,['{"notes":[]}']);
 assert.deepEqual(backups,[]);
 autosave.noteEdit('{"notes":[{"beat":0}]}',1000);
 autosave.noteEdit('{"notes":[{"beat":0},{"beat":1}]}',2000);
 // Repeated edits inside one gesture coalesce: nothing written yet.
 assert.deepEqual(backups,[]);
 assert.equal(autosave.lastCommittedAt(),2000);
 assert.equal(autosave.state().pending,true);
 // The debounced write would land later — but gesture end flushes now, once.
 assert.equal(autosave.endGesture(),true);
 assert.deepEqual(backups,['{"notes":[{"beat":0},{"beat":1}]}']);
 assert.equal(autosave.state().pending,false);
 // A second endGesture with nothing pending writes nothing.
 assert.equal(autosave.endGesture(),false);
 assert.equal(backups.length,1);
});

test('gesture autosave debounced write lands the latest chart',()=>{
 const backups=[];
 let timerFn=null;
 const autosave=createGestureAutosave({
  writeBackup:json=>{backups.push(json);return true;},
  writeJournal:()=>true,
  setTimeout:fn=>{timerFn=fn;return 1;},
  clearTimeout:()=>{},
  now:()=>500,
 });
 autosave.noteEdit('{"v":1}');
 autosave.noteEdit('{"v":2}');
 assert.deepEqual(backups,[]);
 timerFn();
 assert.deepEqual(backups,['{"v":2}']);
});

test('autosave journal key is per chart like the backup key',()=>{
 const a=autosaveJournalKey({title:'Song',difficulty:'EASY',songRow:0});
 const b=autosaveJournalKey({title:'Song',difficulty:'HARD',songRow:0});
 assert.notEqual(a,b);
 assert.ok(a.endsWith(':journal'));
});

// ---- New P0: audio loading / failure states, chart stays editable ----
test('audio load state machine: idle -> loading -> ready/unavailable -> retry',()=>{
 let s=createAudioLoadState();
 assert.equal(s.status,'idle');
 assert.equal(audioLoadLabel(s),'音源なし');
 s=nextAudioLoadState(s,{type:'start'});
 assert.equal(s.status,'loading');
 assert.equal(audioLoadLabel(s),'音源を読み込み中…');
 s=nextAudioLoadState(s,{type:'progress',progress:0.5});
 assert.equal(audioLoadLabel(s),'音源を読み込み中… 50%');
 s=nextAudioLoadState(s,{type:'fail',error:'decode error'});
 assert.equal(s.status,'unavailable');
 assert.equal(s.error,'decode error');
 assert.equal(audioLoadLabel(s),'decode error');
 s=nextAudioLoadState(s,{type:'retry'});
 assert.equal(s.status,'loading');
 assert.equal(s.error,null);
 s=nextAudioLoadState(s,{type:'ready'});
 assert.equal(s.status,'ready');
 assert.equal(audioLoadLabel(s),'音源あり');
});

// ---- Delta 6: waveform zoom window for offset drag ----
test('waveform zoom window narrows around the first-beat marker',()=>{
 assert.deepEqual(waveformZoomWindow({durationSec:120,centerSec:10,zoom:2}),{startSec:0,endSec:60});
 assert.deepEqual(waveformZoomWindow({durationSec:120,centerSec:60,zoom:4}),{startSec:45,endSec:75});
 assert.deepEqual(waveformZoomWindow({durationSec:120,centerSec:110,zoom:2}),{startSec:60,endSec:120});
 assert.deepEqual(waveformZoomWindow({durationSec:120,centerSec:60,zoom:1}),{startSec:0,endSec:120});
 assert.deepEqual(waveformZoomWindow({durationSec:0,centerSec:0,zoom:2}),{startSec:0,endSec:0});
});

// ---- Delta 12: waveform opacity ----
test('waveform opacity clamps to 0..1 and maps to the faint strip alpha',()=>{
 assert.equal(clampWaveformOpacity(1),1);
 assert.equal(clampWaveformOpacity(0),0);
 assert.equal(clampWaveformOpacity(2),1);
 assert.equal(clampWaveformOpacity(-1),0);
 assert.equal(waveformAlpha(1),0.15);
 assert.equal(waveformAlpha(0),0);
 assert.equal(waveformAlpha(0.5),0.075);
});

// ---- Delta 12: separate BGM / hitsound / metronome volumes ----
test('audio preferences carry a metronome channel beside music and sfx',()=>{
 const map=new Map();
 const store={getItem:k=>map.has(k)?map.get(k):null,setItem:(k,v)=>{map.set(k,v);},removeItem:k=>{map.delete(k);}};
 const prefs=createAudioPreferences(store);
 assert.equal(prefs.get('metronome'),20);
 assert.equal(prefs.get('music'),20);
 assert.equal(prefs.get('sfx'),20);
 prefs.set('metronome',80);
 assert.equal(prefs.get('metronome'),80);
 assert.equal(prefs.gain('metronome'),0.8);
 prefs.set('bgm',50);
 assert.equal(prefs.get('bgm'),undefined); // unknown channel is ignored
});

// ---- Delta 10: labelled undo + scroll-to focus ----
test('undo is labelled per action and undo/redo swap the labels',()=>{
 const edit=openChartEdit(chart());
 assert.equal(edit.undoLabel(),null);
 edit.toggle(0,2);
 assert.equal(edit.undoLabel(),'place note');
 edit.toggle(0,2);
 assert.equal(edit.undoLabel(),'delete note');
 assert.equal(edit.undo(),true);
 assert.equal(edit.lastActionLabel(),'delete note');
 assert.equal(edit.redoLabel(),'delete note');
 assert.equal(edit.undoLabel(),'place note');
 assert.equal(edit.redo(),true);
 assert.equal(edit.lastActionLabel(),'delete note');
});

test('group move, quantize and mirror carry their own undo labels',()=>{
 const edit=openChartEdit({...chart(),notes:[
  {beat:0.3,lane:1,width:1,height:0,id:1,links:[]},
  {beat:1.3,lane:2,width:1,height:0,id:2,links:[]},
 ]});
 edit.selectAll();
 edit.moveMany(edit.notes,1,0);
 assert.equal(edit.undoLabel(),'move notes');
 edit.quantizeSelected(4);
 assert.equal(edit.undoLabel(),'quantize notes');
 edit.mirrorSelected();
 assert.equal(edit.undoLabel(),'mirror notes');
});

test('focusNote returns the restored selection for scroll-to after undo',()=>{
 const edit=openChartEdit({...chart(),notes:[
  {beat:8,lane:2,width:1,height:0,id:1,links:[]},
 ]});
 const note=edit.notes[0];
 edit.select(note);
 edit.removeSelected();
 assert.equal(edit.notes.length,0);
 assert.equal(edit.undo(),true);
 assert.deepEqual(edit.focusNote(),{beat:8,lane:2,id:1});
});
