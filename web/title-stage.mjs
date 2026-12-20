import {loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt} from './original-art.mjs';
import {glyph,stageViewport} from './picker-stage.mjs';
import {mountTitleAudio} from './title-audio.mjs';

export const titleIntroMs=2600;
export function titleTiming(wasm,elapsedMs,exit=false){
 const ptr=wasm.title_frame(elapsedMs,Number(exit));
 const [tag,a,b,c,d,e]=new Float64Array(wasm.memory.buffer,ptr,6);
 switch(tag){
 case 0:return {part:'creator',alpha:a};
 case 1:return {part:'icon',trail:[a,b,c],center:false};
 case 2:return {part:'icon',trail:[],center:true};
 case 3:return {part:'icon',trail:[],center:false};
 case 4:return {part:'title',logoY:a,iconSize:b,angle:c,zoom:d,press:e};
 case 5:return {part:'exit',x:a,y:b,size:c,angle:d};
 case 6:return {part:'departed'};
 default:throw Error('Unknown title frame');
 }
}
export function mountTitleStage(root,canvas,wasm,onMusic=()=>{}){
 const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)return;
 const start=root.querySelector('#start');
 const brand=root.querySelector('#game-title').textContent.trim();
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
 let initial=null,pending=false,exiting=null,departed=false;
 function queue(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;paint();});}}
 const audioPanel=mountTitleAudio(root,queue);
 function paint(){
  if(departed||document.body.dataset.phase!=='title'){
   onMusic('stop',0);
   audioPanel.layout(0,0,0,0,false);
   if(exiting){exiting.resolve(false);exiting=null;}
   return;
  }
  const w=root.clientWidth,h=root.clientHeight;if(!w||!h)return;
  const mode=document.body.dataset.screenMode;
  const {width,height,sx,sy}=stageViewport(w,h,mode),dpr=Math.min(devicePixelRatio||1,2);
  const dw=Math.round(w*dpr),dh=Math.round(h*dpr);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const x=w/2,y=h/2;
  const now=performance.now();
  const state=exiting?titleTiming(wasm,now-exiting.at,true):
   titleTiming(wasm,reduce.matches?titleIntroMs+1000:initial===null?0:now-initial);
  if(state.part==='departed'){
   // A resize, font repaint or queued frame must not revive rogo2 between
   // completing rogo3 and switching to the next view.
   departed=true;onMusic('stop',0);
   const done=exiting;exiting=null;done.resolve(true);return;
  }
  if(state.part==='title')onMusic('title',1);
  root.classList.toggle('title-intro',state.part!=='title'||Boolean(exiting));
  const place=(el,left,top,width,height)=>{
    Object.assign(el.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
  };
  place(start,0,0,w,h);
  const ax=mode==='native'?(480-width)/2:0,ay=mode==='native'?(height-360)/2:0;
  audioPanel.layout(x+ax*sx,y+ay*sy,sx,sy,state.part==='title'&&!exiting);
  setStageTextMode(ctx,mode);
  ctx.setTransform(dw/w,0,0,dh/h,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
  ctx.save();ctx.translate(x,y);ctx.scale(sx,sy);
  if(exiting){
   drawOriginalArt(ctx,'icon',state.x,state.y,state.size,{color:'#aaccff',angle:state.angle});
  }else if(state.part==='creator')drawOriginalArt(ctx,'creator',0,0,800,{alpha:state.alpha});
  else if(state.part==='icon'){
   for(const offset of state.trail)drawOriginalArt(ctx,'icon',offset,-50,50,{color:'#aaccff',alpha:.5});
   if(state.center)drawOriginalArt(ctx,'icon',-150,-50,50,{color:'#aaccff'});
  }else{
   drawOriginalArt(ctx,'icon',-150,-50,state.iconSize,{color:'#aaccff',angle:state.angle});
   // Same authored zoom, baseline and palette; the original logo bitmap is
   // retained as original artwork, not turned into an apparent new brand.
   const wordmarkWidth=state.zoom*99/200;
   glyph(ctx,brand,20,state.logoY,wordmarkWidth/Array.from(brand).length,wordmarkWidth,'center','#6666ff');
   ctx.save();ctx.globalAlpha=state.press;glyph(ctx,'PRESS START',0,50,12,260,'center','#777');ctx.restore();
   ctx.save();ctx.translate(ax,ay);audioPanel.draw(ctx);ctx.restore();
   if(document.activeElement===start && start.matches(':focus-visible')){
    ctx.strokeStyle='#4a48ae';ctx.lineWidth=2;ctx.strokeRect(-114,29,228,42);
   }
  }
  ctx.restore();
  if(!reduce.matches&&initial!==null)queue();
 }
 const observer=new MutationObserver(paint);
 observer.observe(document.body,{attributes:true,attributeFilter:['data-phase','data-screen-mode']});
 const resize=new ResizeObserver(paint);resize.observe(root);
 for(const e of ['focusin','focusout'])root.addEventListener(e,queue);
 loadOriginalArt().then(()=>{initial??=performance.now();paint();});
 onGlyphAssets(queue);loadGlyphAssets();
 document.fonts.load('16px MenuPixel').then(paint,paint);
 paint();
 return ()=>{
  if(exiting||departed)return Promise.resolve(false);
  if(reduce.matches){departed=true;onMusic('stop',0);return Promise.resolve(true);}
  if(initial===null||titleTiming(wasm,performance.now()-initial).part!=='title')return Promise.resolve(false);
  return new Promise(resolve=>{
   exiting={at:performance.now(),resolve};
   const duration=wasm.title_exit_duration_ms();
   const curve=Float32Array.from({length:33},(_,i)=>wasm.title_exit_music_scale(duration*i/32));
   onMusic('exit',{curve,seconds:duration/1000});paint();
  });
 };
}
