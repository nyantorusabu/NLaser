import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountTitleAudio,titleVolumeLayout,titleVolumeValueAt} from '../web/title-audio.mjs';
import {titleStartPoint} from '../web/title-stage.mjs';
import {audioPreferences} from '../web/audio-preferences.mjs';

test('title volume value maps the track ends and clamps',()=>{
 assert.equal(titleVolumeValueAt(-90),0);
 assert.equal(titleVolumeValueAt(60),100);
 assert.equal(titleVolumeValueAt(-15),50);
 assert.equal(titleVolumeValueAt(-200),0);
 assert.equal(titleVolumeValueAt(200),100);
});

test('title volume layout matches the painted pills and sliders',()=>{
 const layout=titleVolumeLayout(540,1170);
 // 540x1170, default 'scratch' mode: 480x360 stage, unit 1.125, centred.
 assert.deepEqual(layout.music.pill,{x:0,y:709.875,w:360,h:33.75});
 assert.deepEqual(layout.music.slider,{x:157.5,y:711,w:191.25,h:22.5});
 assert.equal(layout.sfx.pill.y>layout.music.pill.y,true);
 assert.equal(layout.sfx.slider.x,layout.music.slider.x);
 for(const channel of ['music','sfx']){
  const {pill,slider}=layout[channel];
  assert.ok(slider.x>=pill.x&&slider.x+slider.w<=pill.x+pill.w);
  assert.ok(slider.y>=pill.y&&slider.y+slider.h<=pill.y+pill.h);
  assert.ok(pill.w>0&&pill.h>0&&slider.w>0&&slider.h>0);
 }
});

test('title start point is the painted PRESS START centre',()=>{
 assert.deepEqual(titleStartPoint(540,1170),{x:270,y:641.25});
});

test('title audio panel reports SFX activations like the DOM controls did',()=>{
 const calls=[];const hooks={prepare:()=>calls.push('prepare'),push:()=>calls.push('push'),over:()=>calls.push('over')};
 const panel=mountTitleAudio(()=>{},hooks);
 panel.layout(true);
 // Mouse hover entry plays the hover sound once; moving within does not.
 panel.pointerMove(0,126,'mouse');
 assert.deepEqual(calls,['over']);
 panel.pointerMove(10,126,'mouse');
 assert.deepEqual(calls,['over']);
 // A mouse tap on the pill's label area prepares on down, pushes on up.
 panel.pointerDown(-200,126,'mouse');
 assert.deepEqual(calls,['over','prepare']);
 panel.pointerUp(-200,126,'mouse');
 assert.deepEqual(calls,['over','prepare','push']);
 // A slider drag prepares but does not push; a slider tap pushes.
 panel.pointerDown(-90,126,'mouse');
 panel.pointerMove(60,126,'mouse');
 panel.pointerUp(60,126,'mouse');
 assert.deepEqual(calls,['over','prepare','push','prepare']);
 panel.pointerDown(-15,126,'mouse');
 panel.pointerUp(-15,126,'mouse');
 assert.deepEqual(calls,['over','prepare','push','prepare','prepare','push']);
 // A touch tap on the other pill toggles it open and pushes.
 panel.pointerDown(0,160,'touch');
 panel.pointerUp(0,160,'touch');
 assert.equal(panel.expanded,'sfx');
 assert.deepEqual(calls,['over','prepare','push','prepare','prepare','push','prepare','push']);
 // The wheel steps the open slider silently; keyboard activation prepares and pushes.
 panel.wheel(-15,160,1);
 assert.deepEqual(calls,['over','prepare','push','prepare','prepare','push','prepare','push']);
 panel.activate('sfx');
 assert.equal(panel.expanded,null);
 assert.deepEqual(calls,['over','prepare','push','prepare','prepare','push','prepare','push','prepare','push']);
 // Leave the shared preferences as found for the other tests.
 audioPreferences.set('music',20);audioPreferences.set('sfx',20);
});

test('title audio panel keeps the DOM hover/touch/focus behaviour without DOM',()=>{
 const seen=[];const panel=mountTitleAudio(()=>seen.push(panel.expanded));
 assert.equal(panel.hit(0,126),null);
 panel.layout(true);
 assert.deepEqual(panel.hit(0,126),{channel:'music',part:'pill'});
 assert.deepEqual(panel.hit(0,160),{channel:'sfx',part:'pill'});
 assert.equal(panel.hit(200,126),null);
 // Mouse hover opens the pill, and the slider hit appears inside it.
 panel.pointerMove(0,126,'mouse');
 assert.equal(panel.expanded,'music');
 assert.deepEqual(panel.hit(-15,126),{channel:'music',part:'slider'});
 // Dragging the slider sets the value from the stage position.
 audioPreferences.set('music',20);
 assert.equal(panel.pointerDown(-90,126,'mouse'),true);
 assert.equal(audioPreferences.get('music'),0);
 panel.pointerMove(60,126,'mouse');
 assert.equal(audioPreferences.get('music'),100);
 panel.pointerUp(60,126,'mouse');
 assert.equal(panel.expanded,'music');
 // Wheel steps the open slider by one.
 panel.wheel(-15,126,1);
 assert.equal(audioPreferences.get('music'),99);
 panel.wheel(-15,126,-1);
 assert.equal(audioPreferences.get('music'),100);
 // Leaving with no focus and no touch toggle collapses the panel.
 panel.pointerMove(0,0,'mouse');
 panel.pointerLeave();
 assert.equal(panel.expanded,null);
 // A touch tap on the pill's label area toggles it open, a second tap closes it.
 assert.equal(panel.pointerDown(-200,126,'touch'),true);
 panel.pointerUp(-200,126,'touch');
 assert.equal(panel.expanded,'music');
 assert.equal(panel.pointerDown(-200,126,'touch'),true);
 panel.pointerUp(-200,126,'touch');
 assert.equal(panel.expanded,null);
 // Keyboard: focus alone does not open, Enter toggles, arrows step.
 panel.focus('sfx');
 assert.equal(panel.expanded,null);
 assert.equal(panel.activate('sfx'),true);
 assert.equal(panel.expanded,'sfx');
 panel.focus('sfx-slider');
 assert.equal(panel.adjust('sfx-slider',1),true);
 assert.equal(audioPreferences.get('sfx'),21);
 assert.equal(panel.adjust('sfx-slider',-2),true);
 assert.equal(audioPreferences.get('sfx'),19);
 // Enter on the open pill closes it even while it stays focused.
 assert.equal(panel.activate('sfx'),true);
 assert.equal(panel.expanded,null);
 // Focus holds the open panel on pointer-leave; blur then collapses it.
 panel.pointerMove(0,126,'mouse');
 assert.equal(panel.expanded,'music');
 panel.focus('music');
 panel.pointerMove(0,0,'mouse');
 panel.pointerLeave();
 assert.equal(panel.expanded,'music');
 panel.blur();
 assert.equal(panel.expanded,null);
 // Disabling the panel (leaving the title) closes and resets it.
 panel.layout(false);
 assert.equal(panel.expanded,null);
 assert.equal(panel.hit(0,126),null);
});
