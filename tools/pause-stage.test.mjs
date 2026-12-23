import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pauseButtonLayout,hitPauseButton,pauseStageLayout,pauseOptionAt,pauseOptionCenter,countInState,drawPauseButton,drawPauseStage,drawResumeCountIn,PAUSE_OPTIONS,PAUSE_COLORS,backButtonLayout,hitBackButton,drawBackButton,resetButtonLayout,hitResetButton,drawResetButton} from '../web/pause-stage.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);

test('in-Canvas Pause button layout sits below the top-left back button with a 44 CSS px hit target',()=>{
  // Pause mirrors #stop (web/style.css): 4:3 centres it at (50%-210u,
  // 50%-150u), Full anchors it 30 units from the safe-area left/top edges.
  // The Pause button sits directly under it with the same 6-unit gap.
  const native=pauseButtonLayout(1920,900,'native',{pixelRatio:1});
  close(native.cx,Math.max(50,75));
  close(native.cy,75+50+15+50);
  assert.equal(native.halfX>=20*2.5,true);
  assert.equal(hitPauseButton(native.cx,native.cy,native),true);
  assert.equal(hitPauseButton(native.cx-native.halfX-1,native.cy,native),false);
  // Safe-area insets move the same left-column button inward (safe.left is
  // 0 here, so only the top inset shifts it: stopCy=max(24+22,24+24.5625)).
  const safe=pauseButtonLayout(393,851,'native',{pixelRatio:1,safe:{top:24,right:12}});
  close(safe.cx,Math.max(22,30*393/480));
  close(safe.cy,Math.max(24+22,24+30*393/480)+22+6*393/480+22);
  assert.equal(hitPauseButton(safe.cx,safe.cy,safe),true);
  // Small 480x360 canvas at CSS scale 1 still gets a 44x44 touch box.
  const small=pauseButtonLayout(480,360,'scratch',{pixelRatio:1});
  assert.equal(small.halfX,22);
  close(small.cx,30);
  close(small.cy,80);
  assert.equal(hitPauseButton(30,80,small),true);
  assert.equal(hitPauseButton(7,80,small),false);
  assert.equal(hitPauseButton(450,30,small),false,'no longer in the top-right corner');
  const portrait=pauseButtonLayout(320,720,'native');
  assert.ok(portrait.cy-portrait.halfY>=0&&portrait.cx+portrait.halfX<=320);
  const full=pauseButtonLayout(2048,945,'native',{pixelRatio:1});
  // scale 2.625: half 52.5, stop centre max(52.5,78.75)=78.75.
  close(full.cx,78.75);
  close(full.cy,78.75+52.5+6*945/360+52.5);
});

test('Canvas back and reset buttons reuse the old #stop geometry with a 44px hit floor',()=>{
  // 480x360 scratch, ratio 1: scale 1, half 22, back centre (30,30).
  const back=backButtonLayout(480,360,'scratch',{pixelRatio:1});
  close(back.cx,30);close(back.cy,30);assert.equal(back.halfX,22);assert.equal(back.halfY,22);
  assert.equal(hitBackButton(30,30,back),true);
  assert.equal(hitBackButton(30+22,30,back),true);
  assert.equal(hitBackButton(30+23,30,back),false);
  assert.equal(hitBackButton(30,30-23,back),false);
  // Reset sits one hit box + 6 units right of back, on the same row.
  const reset=resetButtonLayout(480,360,'scratch',{pixelRatio:1});
  close(reset.cx,30+44+6);close(reset.cy,30);assert.equal(reset.halfX,22);
  assert.equal(hitResetButton(80,30,reset),true);
  assert.equal(hitResetButton(30,30,reset),false,'reset does not steal the back button');
  // Native Full: 1920x900, scale 2.5, half 50, back centre (75,75).
  const full=backButtonLayout(1920,900,'native',{pixelRatio:1});
  close(full.cx,75);close(full.cy,75);assert.equal(full.halfX,50);
  // Safe-area insets push the native button inward.
  const safe=backButtonLayout(393,851,'native',{pixelRatio:1,safe:{top:24}});
  close(safe.cx,Math.max(22,30*393/480));
  close(safe.cy,Math.max(24+22,24+30*393/480));
  // drawBackButton records the old #stop SVG path: 30x30 units centred on
  // the button, alpha .3 idle and .5 hovered.
  const points=[],fills=[],strokes=[],texts=[];
  const ctx={
    fillStyle:'',strokeStyle:'',lineWidth:0,globalAlpha:1,textAlign:'',textBaseline:'',font:'',
    save(){},restore(){},beginPath(){},closePath(){},
    moveTo(x,y){points.push([x,y]);},lineTo(x,y){points.push([x,y]);},
    fill(){fills.push({style:this.fillStyle,alpha:this.globalAlpha});},
    strokeRect(x,y,w,h){strokes.push({style:this.strokeStyle,width:this.lineWidth,x,y,w,h});},
    fillText(t,x,y){texts.push({text:String(t),x,y});},
    measureText(){return {width:10};},
  };
  drawBackButton(ctx,480,360,{mode:'scratch',color:'#ffffff',hovered:false,pixelRatio:1});
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  assert.equal(Math.min(...xs),15);assert.equal(Math.max(...xs),45);
  assert.equal(Math.min(...ys),15);assert.equal(Math.max(...ys),45);
  assert.equal(fills.at(-1).alpha,.3);assert.equal(fills.at(-1).style,'#ffffff');
  drawBackButton(ctx,480,360,{mode:'scratch',color:'#ffffff',hovered:true,pixelRatio:1});
  assert.equal(fills.at(-1).alpha,.5);
  // Focus ring: 2px #a8c9fa, 3px outside the hit box.
  drawBackButton(ctx,480,360,{mode:'scratch',color:'#ffffff',focused:true,pixelRatio:1});
  assert.deepEqual(strokes.at(-1),{style:'#a8c9fa',width:2,x:5,y:5,w:50,h:50});
  // Reset draws the ↻ glyph at 28 units, alpha .3, centred on its button.
  drawResetButton(ctx,480,360,{mode:'scratch',hovered:false,pixelRatio:1});
  assert.ok(texts.some(t=>t.text==='↻'&&t.x===80&&t.y===30),'reset glyph sits on the reset button');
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
  // The only stroke is the #a8c9fa focus ring around the focused RETRY row
  // (row rect x=110,y=190,w=260,h=44, ring 3 units outside it).
  const rings=rects.filter(r=>r.stroke);
  assert.equal(rings.length,1,'only the focused-row ring is a stroke');
  assert.equal(rings[0].stroke,'#a8c9fa');
  assert.deepEqual(rings[0].a,[107,187,266,50]);
  assert.ok(texts.join('').includes('PAUSED'));
  assert.ok(texts.join('').includes('RETRY'));
  rects.length=0;texts.length=0;
  drawResumeCountIn(ctx,480,360,{mode:'scratch',remainingMs:1000,totalMs:2000,beats:4});
  assert.ok(texts.join('').includes('READY'));
  assert.ok(texts.join('').includes('RESUME IN 2'));
  assert.ok(rects.some(r=>r.style===PAUSE_COLORS.light)&&rects.some(r=>r.style===PAUSE_COLORS.passed));
});

test('Pause button and menu rows paint the #a8c9fa focus ring on the keyboard target',()=>{
  const strokes=[];
  const ctx={
    fillStyle:'',strokeStyle:'',lineWidth:0,globalAlpha:1,textAlign:'',textBaseline:'',font:'',
    save(){},restore(){},beginPath(){},closePath(){},
    moveTo(){},lineTo(){},fill(){},stroke(){},
    fillRect(){},fillText(){},measureText(){return {width:10};},
    strokeRect(x,y,w,h){strokes.push({style:this.strokeStyle,width:this.lineWidth,x,y,w,h});},
    scale(){},translate(){},arc(){},arcTo(){},roundRect(){},
  };
  // Pause button: no ring unfocused, 2px #a8c9fa ring 3px outside the
  // 44-unit hit box when it is the Tab/arrow target (centre 30,80).
  drawPauseButton(ctx,480,360,{mode:'scratch',color:'#ffffff',focused:false,pixelRatio:1});
  assert.equal(strokes.length,0);
  drawPauseButton(ctx,480,360,{mode:'scratch',color:'#ffffff',focused:true,pixelRatio:1});
  assert.deepEqual(strokes.at(-1),{style:'#a8c9fa',width:2,x:5,y:55,w:50,h:50});
  // Pause menu: the ring follows the focused row (RESUME y=164, RETRY
  // y=212, EXIT y=260; each row rect x=110,w=260,h=44).
  for(const [focus,y] of [[0,164],[1,212],[2,260]]){
    strokes.length=0;
    drawPauseStage(ctx,480,360,{mode:'scratch',chart:{title:'Pause Test',difficulty:'NORMAL'},focus});
    assert.equal(strokes.length,1,`one ring for focus ${focus}`);
    assert.deepEqual(strokes[0],{style:'#a8c9fa',width:2,x:107,y:y-25,w:266,h:50});
  }
});
