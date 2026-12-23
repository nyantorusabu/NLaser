import assert from 'node:assert/strict';
import {test} from 'node:test';
import {resultBackLayout,resultActionLayout,hitResultButton,normalizeResultAction,resultLowerFit} from '../web/result-stage.mjs';
import {uiStageViewport} from '../web/picker-stage.mjs';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);

test('result back button sits on the drawn back art with a 44px hit floor',()=>{
  // 480x360 scratch, ratio 1: scale 1, half 22, centre (30,30) — the same
  // spot the back art is drawn (drawOriginalArt 'back' at 30,30).
  const back=resultBackLayout(480,360,'scratch',{pixelRatio:1});
  assert.equal(back.id,'back');
  close(back.cx,30);close(back.cy,30);assert.equal(back.halfX,22);assert.equal(back.halfY,22);
  assert.equal(hitResultButton(30,30,back),true);
  assert.equal(hitResultButton(30+22,30,back),true);
  assert.equal(hitResultButton(30+23,30,back),false);
  assert.equal(hitResultButton(30,30-23,back),false);
  // Native Full stretches the stage uniformly, so the button stays 30 stage
  // units from the corner: 1920x900, unit 2.5, half 50, centre (75,75).
  const full=resultBackLayout(1920,900,'native',{pixelRatio:1});
  close(full.cx,75);close(full.cy,75);assert.equal(full.halfX,50);
  // Coarse pointers get the wider 33-unit hit box in native mode only.
  assert.equal(resultBackLayout(480,360,'native',{pixelRatio:1,coarse:true}).halfX,33);
  assert.equal(resultBackLayout(480,360,'scratch',{pixelRatio:1,coarse:true}).halfX,22);
  // A small stage still gets the 44px touch floor.
  assert.equal(resultBackLayout(320,240,'scratch',{pixelRatio:1}).halfX,22);
});

test('result action pills lay out right-aligned in order with a 6-unit gap',()=>{
  const actions=[{id:'history'},{id:'replay'},{id:'download'}];
  const laid=resultActionLayout(480,360,'scratch',actions,{pixelRatio:1});
  assert.deepEqual(laid.map(a=>a.id),['history','replay','download']);
  // 64-wide pills, 70-unit step, right edge at width-9: centres 299/369/439.
  assert.deepEqual(laid.map(a=>a.cx),[299,369,439]);
  assert.ok(laid.every(a=>a.cy===28.5));
  assert.ok(laid.every(a=>a.halfX===32&&a.halfY===18.5));
  for(const [i,L] of laid.entries()){
    assert.equal(hitResultButton(L.cx,L.cy,L),true);
    assert.equal(hitResultButton(L.cx+L.halfX+1,L.cy,L),false);
    if(i)assert.equal(laid[i].cx-laid[i-1].cx,70,'6-unit gap between pills');
  }
  // No actions, no pills.
  assert.deepEqual(resultActionLayout(480,360,'scratch',[],{pixelRatio:1}),[]);
  // Native Full: the row stretches with the stage width.
  const full=resultActionLayout(960,360,'native',actions,{pixelRatio:1});
  assert.deepEqual(full.map(a=>a.cx),[779,849,919]);
  assert.ok(full.every(a=>a.cy===28.5));
  // Coarse pointers raise the pill height to the 44px floor.
  const coarse=resultActionLayout(480,360,'scratch',actions,{pixelRatio:1,coarse:true});
  assert.ok(coarse.every(a=>a.halfX===32&&a.halfY===22));
  // Legacy string actions normalise to ids.
  assert.equal(normalizeResultAction('WEBM').id,'download');
  assert.equal(normalizeResultAction('リプレイ').id,'replay');
  assert.equal(normalizeResultAction('history').id,'label');
  assert.deepEqual(normalizeResultAction({id:'history'}),{id:'history'});
});

test('result lower composition fits the native landscape stage and leaves scratch untouched',()=>{
  // Scratch keeps the original exactly: the rank disc bleeds past 360.
  assert.equal(resultLowerFit(360,206,'scratch'),1);
  // Native landscape 1920x959: the stage is 720.7x360, so the composition
  // authored down to y=475 must shrink to fit.
  const land=uiStageViewport(1920,959,'native');
  assert.equal(land.height,360);
  const s=resultLowerFit(land.height,206,'native');
  assert.ok(s<1&&s>0.7,`landscape fit ${s} should shrink but stay near full size`);
  assert.ok(57+(475-57)*s<=360+1e-9,'scaled disc bottom lands on the stage bottom');
  // Native portrait 540x1170: the stage is 480x1040, tall enough already.
  const port=uiStageViewport(540,1170,'native');
  assert.equal(port.height,1040);
  assert.equal(resultLowerFit(port.height,206,'native'),1);
  // A larger rank disc pulls the scale down further.
  assert.ok(resultLowerFit(360,300,'native')<resultLowerFit(360,206,'native'));
});
