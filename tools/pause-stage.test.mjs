import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pauseButtonLayout,hitPauseButton,pauseStageLayout,pauseOptionAt,pauseOptionCenter,countInState,drawPauseButton,drawPauseStage,drawResumeCountIn,PAUSE_OPTIONS,PAUSE_COLORS} from '../web/pause-stage.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);

test('in-Canvas Pause button layout stays in the top-right HUD gutter with a 44 CSS px hit target',()=>{
  // Full anchors Pause to the real viewport corner (safe-area aware), not the
  // centered 4:3 stage; 4:3 keeps the authored centered gutter.
  const native=pauseButtonLayout(1920,900,'native',{pixelRatio:1});
  close(native.cx,1920-Math.max(30*2.5,Math.max(20*2.5,22)+4));
  close(native.cy,Math.max(30*2.5,Math.max(20*2.5,22)+4));
  assert.equal(native.halfX>=20*2.5,true);
  assert.equal(hitPauseButton(native.cx,native.cy,native),true);
  assert.equal(hitPauseButton(native.cx-native.halfX-1,native.cy,native),false);
  // Safe-area insets move the same corner button inward.
  const safe=pauseButtonLayout(393,851,'native',{pixelRatio:1,safe:{top:24,right:12}});
  close(safe.cx,393-12-26);
  close(safe.cy,24+26);
  assert.equal(hitPauseButton(safe.cx,safe.cy,safe),true);
  // Small 480x360 canvas at CSS scale 1 still gets a 44x44 touch box.
  const small=pauseButtonLayout(480,360,'scratch',{pixelRatio:1});
  assert.equal(small.halfX,22);
  close(small.cx,240+210);
  close(small.cy,30);
  assert.equal(hitPauseButton(450,30,small),true);
  assert.equal(hitPauseButton(420,30,small),false);
  const portrait=pauseButtonLayout(320,720,'native');
  assert.ok(portrait.cy-portrait.halfY>=0&&portrait.cx+portrait.halfX<=320);
  const full=pauseButtonLayout(2048,945,'native',{pixelRatio:1});
  close(full.cx,2048-Math.max(30*945/360,Math.max(20*945/360,22)+4));
  close(full.cy,Math.max(30*945/360,Math.max(20*945/360,22)+4));
});

test('Pause menu option hit testing follows the drawn 480x360 capsules in every screen mode',()=>{
  for(const mode of ['scratch','native']){
    const w=480,h=360;
    const L=pauseStageLayout(w,h,mode);
    assert.deepEqual(L.rows.map(row=>row.id),PAUSE_OPTIONS.map(option=>option.id));
    for(const [index,option] of PAUSE_OPTIONS.entries()){
      const center=pauseOptionCenter(L,option.id);
      assert.equal(pauseOptionAt(L,center.x,center.y),option.id);
      // Both states keep the same horizontal hit region.
      assert.equal(pauseOptionAt(L,center.x-20,center.y),option.id);
      // The row pitch is 48 units (44px cap + 4px gap) and the hit boxes meet.
      const edge=PAUSE_OPTIONS[index+1]?pauseOptionCenter(L,PAUSE_OPTIONS[index+1].id).y-24:null;
      if(edge!==null)assert.equal(pauseOptionAt(L,center.x,edge),option.id);
    }
    assert.equal(pauseOptionAt(L,240,80),null,'the PAUSED header is not an option');
    assert.equal(pauseOptionAt(L,40,160),null,'outside the panel is not an option');
    assert.equal(pauseOptionAt(L,420,160),null);
  }
});

test('resume count-in remaining beats round up from four to one and fade out',()=>{
  assert.deepEqual(countInState(2000,2000,4).remainingBeats,4);
  assert.equal(countInState(1501,2000,4).remainingBeats,4);
  assert.equal(countInState(1500,2000,4).remainingBeats,3);
  assert.equal(countInState(501,2000,4).remainingBeats,2);
  assert.equal(countInState(500,2000,4).remainingBeats,1);
  assert.equal(countInState(1,2000,4).remainingBeats,1);
  assert.equal(countInState(0,2000,4).remainingBeats,0);
  assert.equal(countInState(0,2000,4).ready,true);
  assert.equal(countInState(500,2000,4).progress,.75);
  assert.deepEqual(countInState(-50,2000,4).remainingMs,0);
  assert.deepEqual(countInState(5000,2000,4).remainingMs,2000);
  // Total duration from another BPM (60 BPM -> 4000 ms).
  assert.equal(countInState(2001,4000,4).remainingBeats,3);
});

test('Pause button and menu draw the original blue/white/ink palette without HTML panels',()=>{
  const rects=[],texts=[],buttonStrokes=[],ctx={
    fillStyle:'',strokeStyle:'',lineWidth:0,lineCap:'',globalAlpha:1,textAlign:'',textBaseline:'',font:'',
    fillRect(...a){rects.push({style:this.fillStyle,alpha:this.globalAlpha,a});},
    strokeRect(...a){rects.push({stroke:this.strokeStyle,a});},
    beginPath(){},arc(){},arcTo(){},moveTo(){},lineTo(){},stroke(){buttonStrokes.push({fill:this.strokeStyle,cap:this.lineCap});},fill(){rects.push({style:this.fillStyle,alpha:this.globalAlpha,a:[]});},closePath(){},
    fillText(t,x,y){texts.push(String(t));},save(){},restore(){},scale(){},translate(){},
  };
  drawPauseButton(ctx,480,360,{mode:'scratch',color:'#ffffff',hovered:false,pixelRatio:1});
  const bars=rects.filter(r=>!r.stroke&&r.style==='#ffffff');
  assert.equal(bars.length,2,'two sharp pause bars');
  assert.ok(bars.every(r=>r.alpha===.3));
  rects.length=0;
  drawPauseButton(ctx,480,360,{mode:'scratch',color:'#ffffff',hovered:true,pixelRatio:1});
  assert.ok(rects.every(r=>r.alpha===.55));
  rects.length=0;texts.length=0;
  drawPauseStage(ctx,480,360,{mode:'scratch',chart:{title:'Pause Test',difficulty:'NORMAL'},focus:1});
  const styles=[...rects.map(r=>r.style||r.stroke),...buttonStrokes.map(b=>b.fill)];
  assert.ok(buttonStrokes.every(b=>b.cap==='round'),'Both button ends are round');
  assert.ok(styles.includes(PAUSE_COLORS.blue),'PAUSED header and focused capsule use active blue');
  assert.ok(styles.includes(PAUSE_COLORS.light),'idle capsules use light blue');
  assert.equal(rects.some(r=>r.stroke),false,'no rectangular HTML-like focus box around the pill');
  assert.ok(texts.join('').includes('PAUSED'));
  assert.ok(texts.join('').includes('RETRY'));
  rects.length=0;texts.length=0;
  drawResumeCountIn(ctx,480,360,{mode:'scratch',remainingMs:1000,totalMs:2000,beats:4});
  assert.ok(texts.join('').includes('READY'));
  assert.ok(texts.join('').includes('RESUME IN 2'));
  assert.ok(rects.some(r=>r.style===PAUSE_COLORS.light)&&rects.some(r=>r.style===PAUSE_COLORS.passed));
});
