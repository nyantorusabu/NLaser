import {drawStageText,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt} from './original-art.mjs';
import {stageViewport} from './picker-stage.mjs';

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
function drawRecommendedOffset(ctx,offset,gameMs,reduced){
 // a;-..LN: strict >20 ms, alternates every .2 seconds of TIME.game.main.
 const color=offset&&Math.abs(offset.delta)>20&&!reduced&&gameMs%400<200?'#ff6666':'#eeaa00';
 for(const [x,text] of [[8,'OFFSET'],[18,'オススメ']])
  Array.from(text).forEach((char,i)=>drawStageText(ctx,char,x,241+i*8,9,10,'center',color));
 drawStageText(ctx,offset?String(offset.value):'-',65,264,18,76,'center',color);
 if(offset)drawStageText(ctx,`(${offset.delta>=0?'+':''}${offset.delta})`,65,279,7.5,76,'center',color);
}
export function drawResultStage(ctx,w,h,state,frame,{gameMs=0,reduced=false,mode='scratch',showJustPercent=false,justPercent=''}={}){

 const [characterY,angle,wingY,ax,ay,bx,by,cx,cy,dx,dy,scoreDiameter]=frame;
 const {width,height,sx,sy}=stageViewport(w,h,mode);
 setStageTextMode(ctx,mode);
 const extraX=mode==='native'?width-480:0,extraY=mode==='native'?height-360:0;
 ctx.save();
 ctx.fillStyle='#00000088';ctx.fillRect(0,0,w,h);
 ctx.scale(sx,sy);
 // Keep the original lower result composition by the window's bottom edge.
 // The header and Back remain viewport-anchored, independent of the scene.
 ctx.save();ctx.translate(extraX/2,extraY);
 dot(ctx,240,360,230,WHITE);
 roundStroke(ctx,120,370,-120-extraX/2,wingY,200,WHITE);
 roundStroke(ctx,360,370,600+extraX/2,wingY,200,WHITE);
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
 ctx.fillStyle=BLUE;ctx.fillRect(0,0,width,57);
 drawOriginalArt(ctx,'back',30,30,400,{color:WHITE});
 drawStageText(ctx,state.title,64,20,24,width-84,'left',WHITE);
 drawStageText(ctx,state.difficulty,63,45,16,width-83,'left',WHITE);
 ctx.save();ctx.translate(0,extraY);
 ['JUST','FAR','MISS'].forEach((name,i)=>{
  drawStageText(ctx,name,[20,15,10][i],306+i*20,12,60,'left',BLUE);
  drawStageText(ctx,String(state.counts[i]),[125,120,115][i],306+i*20,12,61,'right',GRAY);
 });
 drawRecommendedOffset(ctx,state.recommendedOffset,gameMs,reduced);
 if(showJustPercent){
  drawStageText(ctx,'Just%',10,293,10,52,'left',BLUE);
  drawStageText(ctx,String(justPercent||'--'),125,293,10,61,'right',GRAY);
 }
 ctx.translate(extraX/2,0);
 dot(ctx,240,360,scoreDiameter,BLUE);
 drawStageText(ctx,state.rank,240,300,60,180,'center',WHITE);
 drawStageText(ctx,state.score,240,342,18,145,'center',WHITE);
 ctx.restore();
 ctx.restore();
}
