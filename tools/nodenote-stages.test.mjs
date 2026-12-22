import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawPauseStage,PAUSE_COLORS} from '../web/pause-stage.mjs';
import {drawResultStage} from '../web/result-stage.mjs';
import {NODE_CHROME} from '../web/nodenote-style.mjs';

// WS4: title, play, pause and result all gain NODENOTE branches. The play
// window frame and the reset button are wired in app.mjs (browser only);
// pause and result draw on Canvas, so their flat chrome is unit-tested
// here with a recording context.
function recordingCtx(){
 const rects=[],texts=[],strokes=[];
 const ctx={
  fillStyle:'',strokeStyle:'',lineWidth:0,lineCap:'',lineJoin:'',globalAlpha:1,
  textAlign:'',textBaseline:'',font:'',
  fillRect(...a){rects.push({fill:this.fillStyle,a});},
  strokeRect(...a){rects.push({stroke:this.strokeStyle,width:this.lineWidth,a});},
  beginPath(){},arc(){},arcTo(){},moveTo(){},lineTo(){},roundRect(){},
  stroke(){strokes.push({stroke:this.strokeStyle,width:this.lineWidth});},
  fill(){rects.push({fill:this.fillStyle,path:true});},
  closePath(){},fillText(t){texts.push(String(t));},
  measureText(text){return {width:String(text).length*8};},
  save(){},restore(){},scale(){},translate(){},setTransform(){},
 };
 return {ctx,rects,texts,strokes};
}

test('pause keeps RESUME/RETRY/EXIT (B4) in flat NODENOTE chrome',()=>{
 const {ctx,rects,texts}=recordingCtx();
 drawPauseStage(ctx,480,360,{mode:'scratch',chart:{title:'Pause Test',difficulty:'NORMAL'},focus:1,uiStyle:'nodenote'});
 assert.ok(rects.some(r=>r.fill===NODE_CHROME.ink&&r.a[2]===300&&r.a[3]===42),'ink header band');
 assert.ok(rects.some(r=>r.fill===NODE_CHROME.active),'focused row uses #88ddff');
 assert.ok(rects.some(r=>r.fill===NODE_CHROME.blue),'idle rows use the grey plate');
 assert.ok(rects.some(r=>r.stroke===NODE_CHROME.ink),'ink window frame');
 assert.ok(texts.join('').includes('PAUSED'));
 assert.ok(texts.join('').includes('RESUME'));
 assert.ok(texts.join('').includes('RETRY'));
 assert.ok(texts.join('').includes('EXIT'));
 const classic=recordingCtx();
 drawPauseStage(classic.ctx,480,360,{mode:'scratch',chart:{title:'Pause Test',difficulty:'NORMAL'},focus:1});
 assert.ok(classic.rects.some(r=>r.fill===PAUSE_COLORS.blue),'classic header stays blue');
 assert.equal(classic.rects.some(r=>r.fill===NODE_CHROME.active),false,'classic rows never use #88ddff');
});

test('result keeps the character art and counts in flat NODENOTE chrome',()=>{
 const {ctx,rects,texts}=recordingCtx();
 const frame=[0,0,0,0,0,0,0,0,0,0,0,120];
 drawResultStage(ctx,480,360,{title:'Song',difficulty:'HARD',rank:'S',score:'970000',counts:[10,2,0]},frame,{uiStyle:'nodenote'});
 assert.ok(rects.some(r=>r.fill===NODE_CHROME.ink&&r.a[2]===480&&r.a[3]===57),'ink header band');
 assert.ok(rects.some(r=>r.stroke===NODE_CHROME.ink),'ink window frame');
 assert.ok(rects.some(r=>r.fill===NODE_CHROME.active&&r.path),'#88ddff rank disc');
 assert.ok(texts.join('').includes('Song'));
 assert.ok(texts.join('').includes('S'));
 assert.ok(texts.join('').includes('JUST'));
 const classic=recordingCtx();
 drawResultStage(classic.ctx,480,360,{title:'Song',difficulty:'HARD',rank:'S',score:'970000',counts:[10,2,0]},frame,{});
 assert.ok(classic.rects.some(r=>r.fill==='#6666ff'&&r.a[2]===480&&r.a[3]===57),'classic header stays blue');
 assert.equal(classic.rects.some(r=>r.fill===NODE_CHROME.active),false,'classic rank disc never uses #88ddff');
});
