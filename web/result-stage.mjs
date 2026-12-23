import {drawStageText,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt} from './original-art.mjs';
import {uiStageViewport} from './picker-stage.mjs';
import {JUDGE_COLORS} from './judge-display.mjs';
import {NODE_CHROME,nodeText,drawNodeWindowFrame} from './nodenote-style.mjs';

const BLUE='#6666ff', WHITE='#ffffff', GRAY='#aaaaaa';
// The source-derived coordinates and scene clock are sampled in Rust.
export function resultMotion(wasm,chartMs,reduced=false){
 const ptr=wasm.result_draw_frame(chartMs,Number(reduced));
 return new Float64Array(wasm.memory.buffer,ptr,12);
}
function roundStroke(ctx,x,y,endX,endY,width,color){
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(endX,endY);ctx.stroke();
}
function dot(ctx,x,y,diameter,color){
 ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,diameter/2,0,2*Math.PI);ctx.fill();
}
// Result actions are icon-only pills: play, download (replay export) and
// history. Canvas paths keep the game's flat pixel/blue tone at every size.
function drawPlayIcon(ctx,x,y,color){
 ctx.fillStyle=color;ctx.beginPath();
 ctx.moveTo(x-4.5,y-7);ctx.lineTo(x+7,y);ctx.lineTo(x-4.5,y+7);ctx.closePath();ctx.fill();
}
function drawDownloadIcon(ctx,x,y,color){
 ctx.fillStyle=color;
 ctx.fillRect(x-1.7,y-8.5,3.4,9.5);
 ctx.beginPath();ctx.moveTo(x-6.2,y-1.5);ctx.lineTo(x+6.2,y-1.5);ctx.lineTo(x,y+5.2);ctx.closePath();ctx.fill();
 ctx.strokeStyle=color;ctx.lineWidth=2.6;ctx.lineCap='butt';ctx.lineJoin='miter';
 ctx.beginPath();ctx.moveTo(x-8,y+4.2);ctx.lineTo(x-8,y+8.8);ctx.lineTo(x+8,y+8.8);ctx.lineTo(x+8,y+4.2);ctx.stroke();
}
function drawHistoryIcon(ctx,x,y,color){
 ctx.strokeStyle=color;ctx.lineWidth=2.4;ctx.lineCap='round';
 ctx.beginPath();ctx.arc(x,y-.5,7,0,2*Math.PI);ctx.stroke();
 ctx.lineWidth=2.2;
 ctx.beginPath();ctx.moveTo(x,y-.5);ctx.lineTo(x,y-4.5);ctx.moveTo(x,y-.5);ctx.lineTo(x+3.4,y+1.2);ctx.stroke();
}
function drawRecommendedOffset(ctx,offset,gameMs,reduced){
 // a;-..LN: strict >20 ms, alternates every .2 seconds of TIME.game.main.
 const color=offset&&Math.abs(offset.delta)>20&&!reduced&&gameMs%400<200?'#ff6666':'#eeaa00';
 for(const [x,text] of [[8,'OFFSET'],[18,'オススメ']])
  Array.from(text).forEach((char,i)=>drawStageText(ctx,char,x,241+i*8,9,10,'center',color));
 drawStageText(ctx,offset?String(offset.value):'-',65,264,18,76,'center',color);
 if(offset)drawStageText(ctx,`(${offset.delta>=0?'+':''}${offset.delta})`,65,279,7.5,76,'center',color);
}
// Result count rows in stage units. The default (Just) layout keeps the
// original three rows; E/LJust inserts an NJUST row and shows pure Just.
export function resultCountRows(counts=[0,0,0],{judgeMode='just',njust=0}={}){
 if(judgeMode==='eljust'){
  const pure=Math.max(0,(counts[0]??0)-njust);
  return [
   {id:'just',label:'JUST',value:pure,labelX:20,x:125,y:300,group:'just'},
   {id:'njust',label:'NJUST',value:njust,labelX:8,x:125,y:316,group:'njust'},
   {id:'far',label:'FAR',value:counts[1]??0,labelX:15,x:120,y:332,group:'far'},
   {id:'miss',label:'MISS',value:counts[2]??0,labelX:10,x:115,y:348,group:'miss'},
  ];
 }
 return [
  {id:'just',label:'JUST',value:counts[0]??0,labelX:20,x:125,y:306,group:'just'},
  {id:'far',label:'FAR',value:counts[1]??0,labelX:15,x:120,y:326,group:'far'},
  {id:'miss',label:'MISS',value:counts[2]??0,labelX:10,x:115,y:346,group:'miss'},
 ];
}
// Canvas-space hit boxes for the result screen's own buttons, in canvas
// pixels. The back arrow is drawn at stage (30,30) in a 32-unit box; the
// action pills are drawn at y=28 as 64x36 capsules. Hit boxes follow the
// drawn art: in Full on a notched phone the old HTML hit areas sat one
// safe-area inset away from the drawn icons, while the Canvas hit sits on
// the art itself. Coarse pointers keep the CSS 44 CSS px minimum; the back
// button is 66 units in Full on coarse pointers (web/style.css).
export function resultBackLayout(w,h,mode='native',{pixelRatio=1,coarse=false}={}){
 const {sx,sy,px,py}=uiStageViewport(w,h,mode);
 const ratio=Number.isFinite(pixelRatio)&&pixelRatio>0?pixelRatio:1;
 const scale=Math.min(sx,sy);
 const half=mode==='native'&&coarse?33*scale:Math.max(20*scale,22*ratio);
 return {id:'back',cx:px+30*sx,cy:py+30*sy,halfX:half,halfY:half};
}
export function normalizeResultAction(a){
 return typeof a==='string'?{id:a==='WEBM'?'download':a==='リプレイ'?'replay':'label',label:a}:a;
}
export function resultActionLayout(w,h,mode,actions=[],{pixelRatio=1,coarse=false}={}){
 const {width,sx,sy,px,py}=uiStageViewport(w,h,mode);
 const ratio=Number.isFinite(pixelRatio)&&pixelRatio>0?pixelRatio:1;
 const scale=Math.min(sx,sy);
 const step=70,pillWidth=64;
 const list=actions.map(normalizeResultAction);
 const reserved=list.length?list.length*step-6:0;
 return list.map((action,i)=>{
  const x=width-9-reserved+i*step+pillWidth/2;
  return {id:action.id,cx:px+x*sx,cy:py+28.5*sy,
   halfX:Math.max(32*scale,coarse?22*ratio:0),
   halfY:coarse?Math.max(18.5*scale,22*ratio):18.5*scale};
 });
}
export function hitResultButton(x,y,layout){
 return Math.abs(x-layout.cx)<=layout.halfX&&Math.abs(y-layout.cy)<=layout.halfY;
}
// Native Full stages are wider than tall, so the result's lower composition
// (character art + counts + rank disc, authored down to y=475) runs past the
// stage bottom in landscape. The header (y 0..57) stays full size; the lower
// blocks scale vertically about y=57 just enough to fit. Scratch keeps the
// original exactly, and tall native stages need no scaling.
export function resultLowerFit(height, scoreDiameter, mode = 'native') {
  if (mode !== 'native') return 1;
  const bottom = Math.max(475, 360 + (Number.isFinite(scoreDiameter) ? scoreDiameter : 0) / 2);
  return Math.min(1, (height - 57) / (bottom - 57));
}
export function drawResultStage(ctx,w,h,state,frame,{gameMs=0,reduced=false,mode='scratch',showJustPercent=false,justPercent='',replayActions=[],replayNotice='',uiStyle='nelaser',hudHover=null,hudFocus=null,pixelRatio=1,coarse=false}={}){

 const [characterY,angle,wingY,ax,ay,bx,by,cx,cy,dx,dy,scoreDiameter]=frame;
 const {width,height,sx,sy,px,py}=uiStageViewport(w,h,mode);
 const extraCenter=(width-480)/2,extraBottom=height-360;
 const fit=resultLowerFit(height,scoreDiameter,mode);
 const flat=uiStyle==='nodenote';
 const text=flat?nodeText:drawStageText;
 setStageTextMode(ctx,mode);
 ctx.save();
 ctx.fillStyle='#00000088';ctx.fillRect(0,0,w,h);
 ctx.translate(px,py);ctx.scale(sx,sy);
 // WS4: the NODENOTE result is the same character art and counts in flat
 // chrome: ink header band, ink window frame, #88ddff rank disc, system
 // font. The frame goes first so the art draws over its edges.
 if(flat)drawNodeWindowFrame(ctx,0,0,width,height);
 ctx.save();ctx.translate(0,57);ctx.scale(1,fit);ctx.translate(0,-57);ctx.translate(extraCenter,extraBottom);
 dot(ctx,240,360,230,WHITE);
 roundStroke(ctx,120,370,-120-extraCenter,wingY,200,WHITE);
 roundStroke(ctx,360,370,600+extraCenter,wingY,200,WHITE);
 const ribbon=[[ax,ay,0],[bx,by,15],[cx,cy,20],[dx,dy,35]];
 for(let i=1;i<ribbon.length;i++){
  const [ax,ay,aw]=ribbon[i-1],[bx,by,bw]=ribbon[i];
  const k=Math.hypot(bx-ax,by-ay);
  const dx=(by-ay)/k/2,dy=(ax-bx)/k/2;
  ctx.fillStyle=WHITE;ctx.beginPath();ctx.moveTo(ax+aw*dx,ay+aw*dy);
  ctx.lineTo(bx+bw*dx,by+bw*dy);ctx.lineTo(bx-bw*dx,by-bw*dy);
  ctx.lineTo(ax-aw*dx,ay-aw*dy);ctx.closePath();ctx.fill();
  if(aw)dot(ctx,ax,ay,aw,WHITE);
  dot(ctx,bx,by,bw,WHITE);
 }
 drawOriginalArt(ctx,'resultCharacter',240,characterY,90,{angle});
 ctx.restore();
 ctx.fillStyle=flat?NODE_CHROME.ink:BLUE;ctx.fillRect(0,0,width,57);
 drawOriginalArt(ctx,'back',30,30,400,{color:WHITE});
 const actions=replayActions.map(normalizeResultAction);
 const backL=resultBackLayout(w,h,mode,{pixelRatio,coarse});
 const actionL=resultActionLayout(w,h,mode,actions,{pixelRatio,coarse});
 // Hover and focus ride on the drawn art: hover is the old
 // #result-replay-actions button:hover #ffffff22 wash, focus is the old
 // :focus-visible 2px white outline. Layouts are converted back to stage
 // units here; the caller hit-tests the same layouts in canvas pixels.
 if(hudFocus==='back'){
  ctx.strokeStyle=WHITE;ctx.lineWidth=2;
  ctx.strokeRect(30-backL.halfX/sx-1,30-backL.halfY/sy-1,2*backL.halfX/sx+2,2*backL.halfY/sy+2);
 }
 const step=70,pillWidth=64,pillHeight=36;
 const reserved=actions.length?actions.length*step-6:0;
 text(ctx,state.title,64,20,24,width-84-reserved,'left',WHITE);
 text(ctx,state.difficulty,63,45,16,width-83-reserved,'left',WHITE);
 actions.forEach((action,i)=>{
  const x=width-9-reserved+i*step+pillWidth/2;
  if(hudHover===action.id){ctx.fillStyle='#ffffff22';ctx.beginPath();ctx.roundRect(x-pillWidth/2,28-pillHeight/2,pillWidth,pillHeight,5);ctx.fill();}
  roundStroke(ctx,x-(pillWidth-pillHeight)/2,28,x+(pillWidth-pillHeight)/2,28,pillHeight,WHITE);
  const iconColor=flat?NODE_CHROME.ink:BLUE;
  if(action.id==='download')drawDownloadIcon(ctx,x,28,iconColor);
  else if(action.id==='replay')drawPlayIcon(ctx,x,28,iconColor);
  else if(action.id==='history')drawHistoryIcon(ctx,x,28,iconColor);
  else text(ctx,action.label??'?',x,28,11,80,'center',iconColor);
  if(hudFocus===action.id){
   const L=actionL[i];
   ctx.strokeStyle=WHITE;ctx.lineWidth=2;
   ctx.strokeRect(x-L.halfX/sx-1,28.5-L.halfY/sy-1,2*L.halfX/sx+2,2*L.halfY/sy+2);
  }
 });
 const sourceHeight=state.sourceLabel?18:0;
 if(sourceHeight){
  ctx.fillStyle=flat?NODE_CHROME.ink:BLUE;ctx.fillRect(0,57,width,sourceHeight);
  text(ctx,state.sourceLabel,64,64,10,width-84,'left',WHITE);
 }
 if(replayNotice){
  ctx.fillStyle=WHITE;ctx.fillRect(0,57+sourceHeight,width,22);
  text(ctx,replayNotice,width/2,68+sourceHeight,10,width-15,'center',flat?NODE_CHROME.ink:BLUE);
 }
 ctx.save();ctx.translate(0,57);ctx.scale(1,fit);ctx.translate(0,-57);ctx.translate(0,extraBottom);
 const judgeMode=state.judgeMode??'just',judgeColor=Boolean(state.judgeColor);
 const rows=resultCountRows(state.counts??[0,0,0],{judgeMode,njust:state.njust??0});
 for(const row of rows){
  const tone=judgeColor?JUDGE_COLORS[row.group]:null;
  text(ctx,row.label,row.labelX,row.y,12,60,'left',tone??(flat?NODE_CHROME.ink:BLUE));
  text(ctx,String(row.value),row.x,row.y,12,61,'right',tone??(flat?NODE_CHROME.subtle:GRAY));
 }
 drawRecommendedOffset(ctx,state.recommendedOffset,gameMs,reduced);
 if(showJustPercent){
  const justY=judgeMode==='eljust'?283:293;
  text(ctx,'Just%',10,justY,10,52,'left',flat?NODE_CHROME.ink:BLUE);
  text(ctx,String(justPercent||'--'),125,justY,10,61,'right',flat?NODE_CHROME.subtle:GRAY);
 }
 ctx.translate(extraCenter,0);
 dot(ctx,240,360,scoreDiameter,flat?NODE_CHROME.active:BLUE);
 text(ctx,state.rank,240,300,60,180,'center',flat?NODE_CHROME.ink:WHITE);
 text(ctx,state.score,240,342,18,145,'center',flat?NODE_CHROME.ink:WHITE);
 ctx.restore();
 ctx.restore();
}
