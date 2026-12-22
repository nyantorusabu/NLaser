import {drawScratchText,loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt} from './original-art.mjs';
import {glyph,uiStageViewport,titleWipeScale} from './picker-stage.mjs';
import {drawNButton,nodeText,NODE_CHROME} from './nodenote-style.mjs';
import {titleGlitchFrame} from './title-glitch.mjs';
import {mountTitleAudio} from './title-audio.mjs';

const versionPattern=/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const labelPattern=/^[A-Za-z0-9][A-Za-z0-9._-]{0,23}$/;
function readBuildText(wasm,key,sizeLimit){
 try{
  const len=wasm['nelaser_'+key+'_len'](),ptr=wasm['nelaser_'+key+'_ptr']();
  if(!Number.isInteger(len)||len<1||len>sizeLimit||!Number.isInteger(ptr)||ptr<0)return '';
  return new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(wasm.memory.buffer,ptr,len));
 }catch{return '';}
}
export function titleVersion(wasm){
 const version=readBuildText(wasm,'version',64);
 if(!versionPattern.test(version))return '';
 const label=readBuildText(wasm,'build_label',24);
 return 'VER '+version+(labelPattern.test(label)?' · '+label:'');
}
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
 const metadata=root.querySelector('#title-version'),version=titleVersion(wasm);
 if(metadata)metadata.textContent=version;
 const showVersion=show=>{if(metadata&&metadata.hidden===show)metadata.hidden=!show;};
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
 let initial=null,pending=false,exiting=null,departed=false;
 function queue(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;paint();});}}
 const audioPanel=mountTitleAudio(root,queue);
 function paint(){
  if(document.body.dataset.phase!=='title'){
   showVersion(false);
   onMusic('stop',0);
   audioPanel.layout(0,0,0,0,false);
   if(exiting){exiting.resolve(false);exiting=null;}
   return;
  }
  // Returning from the picker after an earlier START shows the ready title
  // again (no replay of the splash introduction).
  if(departed){departed=false;exiting=null;initial=performance.now()-titleIntroMs-400;}
  if(exiting?.terminalPainted)return;
  const w=root.clientWidth,h=root.clientHeight;if(!w||!h)return;
  const mode=document.body.dataset.screenMode;
  const {width,height,sx,sy,px,py}=uiStageViewport(w,h,mode),dpr=Math.min(devicePixelRatio||1,2);
  const dw=Math.round(w*dpr),dh=Math.round(h*dpr);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const x=w/2,y=h/2,cornerX=(width-480)/2,cornerY=(height-360)/2;
  const now=performance.now();
  const elapsed=exiting?now-exiting.at:0,end=exiting?wasm.title_exit_duration_ms():0;
  const terminal=Boolean(exiting)&&elapsed>=end;
  const state=exiting?titleTiming(wasm,Math.min(elapsed,end),true):
   titleTiming(wasm,reduce.matches?titleIntroMs+1000:initial===null?0:now-initial);
  showVersion(Boolean(version));
  if(state.part==='title')onMusic('title',1);
  root.classList.toggle('title-intro',state.part!=='title'||Boolean(exiting));
  const place=(el,left,top,width,height)=>{
    Object.assign(el.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
  };
  place(start,0,0,w,h);
  audioPanel.layout(px+240*sx,py+(height-180)*sy,sx,sy,state.part==='title'&&!exiting);
  setStageTextMode(ctx,mode);
  ctx.setTransform(dw/w,0,0,dh/h,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
  ctx.save();ctx.translate(x,y);ctx.scale(sx,sy);
  // 2.17 TITLE.draw/aJ registers the version at (-230,170), layer 0,
  // before later layer-0 art. Draw once per title frame, below the wipe.
  // The displayed version is the actual Ne build, never a borrowed upstream version.
  if(version)drawScratchText(ctx,version,-230-cornerX,-170-cornerY,75,width-20,'left','#aaaaaa');
  if(exiting){
   const scale=titleWipeScale(width,height,mode);
   drawOriginalArt(ctx,'icon',state.x,state.y,50+(state.size-50)*scale,{color:'#aaccff',angle:state.angle});
  }else if(state.part==='creator')drawOriginalArt(ctx,'creator',0,0,800,{alpha:state.alpha});
  else if(state.part==='icon'){
   for(const offset of state.trail)drawOriginalArt(ctx,'icon',offset,-50,50,{color:'#aaccff',alpha:.5});
   if(state.center)drawOriginalArt(ctx,'icon',-150,-50,50,{color:'#aaccff'});
  }else{
   drawOriginalArt(ctx,'icon',-150,-50,state.iconSize,{color:'#aaccff',angle:state.angle});
   // Same authored zoom, baseline and palette; the original logo bitmap is
   // retained as original artwork, not turned into an apparent new brand.
   // The wordmark itself glitches like the original costume's broken bottom
   // rows: frame-varying offset, colour shift, ghost copy and speckles.
   // The icon/logo overlap is authored in the original and stays as placed.
   const glitch=titleGlitchFrame(reduce.matches?0:now-initial,{reducedMotion:reduce.matches});
   const wordmarkWidth=state.zoom*99/200;
   const wordmarkSize=wordmarkWidth/Array.from(brand).length;
   if(glitch.ghostAlpha>0){
    ctx.save();ctx.globalAlpha=glitch.ghostAlpha;
    glyph(ctx,brand,20+glitch.ghostDx,state.logoY,wordmarkSize,wordmarkWidth,'center',glitch.ghostColor);
    ctx.restore();
   }
   ctx.save();ctx.translate(glitch.dx,glitch.dy);
   glyph(ctx,brand,20,state.logoY,wordmarkSize,wordmarkWidth,'center',glitch.color);
   ctx.restore();
   for(const speckle of glitch.speckles){
    ctx.fillStyle=speckle.color;
    ctx.fillRect(20+speckle.x,state.logoY+speckle.y,speckle.w,speckle.h);
   }
   ctx.save();ctx.globalAlpha=state.press;glyph(ctx,'PRESS START',0,50,12,260,'center','#777');ctx.restore();
   // WS4: the NODENOTE title keeps its N button at the stage's top-right
   // corner (the version text owns the top-left). START still covers the
   // screen, so the button is the visual entry point to the songs.
   if(document.body.dataset.uiStyle==='nodenote'){
    const nx=240+cornerX-80,ny=-180+cornerY+8;
    drawNButton(ctx,nx,ny,72);
    nodeText(ctx,'NODENOTE',nx-8,ny+36,15,200,'right',NODE_CHROME.ink);
   }
   ctx.save();ctx.translate(-cornerX,cornerY);audioPanel.draw(ctx);ctx.restore();
   if(document.activeElement===start && start.matches(':focus-visible')){
    ctx.strokeStyle='#4a48ae';ctx.lineWidth=2;ctx.strokeRect(-114,29,228,42);
   }
  }
  ctx.restore();
  if(terminal){
   // A late RAF must draw the authored endpoint before changing the scene.
   const done=exiting;done.terminalPainted=true;
   requestAnimationFrame(()=>{
    if(exiting!==done||departed||document.body.dataset.phase!=='title')return;
    departed=true;onMusic('stop',0);exiting=null;done.resolve(true);
   });
   return;
  }
  if(!reduce.matches&&initial!==null)queue();
 }
 const observer=new MutationObserver(paint);
 observer.observe(document.body,{attributes:true,attributeFilter:['data-phase','data-screen-mode','data-ui-style']});
 const resize=new ResizeObserver(paint);resize.observe(root);
 for(const e of ['focusin','focusout','pointerover','pointerout'])root.addEventListener(e,queue);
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
