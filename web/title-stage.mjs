import {drawScratchText,loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt} from './original-art.mjs';
import {glyph,uiStageViewport,titleWipeScale} from './picker-stage.mjs';
import {drawNButton,nodeText,NODE_CHROME} from './nodenote-style.mjs';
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
// PRESS START hit bounds, in stage coordinates: the same rect the
// keyboard focus ring draws (-114,29,228,42). Exported for tests.
export const PRESS_START_HIT=[-114,29,228,42];
export function pressStartHit(x,y){
 const [rx,ry,rw,rh]=PRESS_START_HIT;
 return x>=rx&&x<rx+rw&&y>=ry&&y<ry+rh;
}
export const titleIntroMs=2600;
// Canvas CSS-pixel point of the drawn PRESS START text, for the test fixture
// (same mapping paint uses: stage (0,50) through translate/scale).
export function titleCenterPoint(clientX,clientY,rect,view){
 return {x:(clientX-rect.left-view.w/2)/view.sx,y:(clientY-rect.top-view.h/2)/view.sy};
}
export function titleStartPoint(w,h,mode='scratch'){
 const {sy}=uiStageViewport(w,h,mode);
 return {x:w/2,y:h/2+50*sy};
}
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
export function mountTitleStage(root,canvas,wasm,onMusic=()=>{},onStart=()=>{},sfx={}){
 const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)return;
 const brand=root.querySelector('#game-title').textContent.trim();
 const metadata=root.querySelector('#title-version'),version=titleVersion(wasm);
 if(metadata)metadata.textContent=version;
 const showVersion=show=>{if(metadata&&metadata.hidden===show)metadata.hidden=!show;};
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
 let initial=null,pending=false,exiting=null,departed=false;
 // The title canvas owns every hit region now (no #start button, no
 // MUSIC/SFX DOM controls): a tap anywhere starts, except on the volume
 // pills/sliders. Keyboard: one tab stop on the canvas; Tab cycles the
 // virtual controls, Enter/Space activates, arrows step a focused slider.
 const focusTargets=()=>['start','music','sfx',
  ...(audioPanel.expanded==='music'?['music-slider']:[]),
  ...(audioPanel.expanded==='sfx'?['sfx-slider']:[])];
 let focusId=null,lastView=null,down=null,hoverStart=false;
 const focusLabel=()=>focusId==='music'?'MUSIC 音量':focusId==='sfx'?'SFX 音量':
  focusId==='music-slider'?'MUSIC 音量スライダー':focusId==='sfx-slider'?'SFX 音量スライダー':'PRESS START';
 const syncAria=()=>{const label=focusLabel();if(canvas.getAttribute('aria-label')!==label)canvas.setAttribute('aria-label',label);};
 function toStage(clientX,clientY){
  const r=canvas.getBoundingClientRect(),v=lastView??{w:r.width,h:r.height,sx:1,sy:1,cornerX:0,cornerY:0};
  return {x:(clientX-r.left-v.w/2)/v.sx+v.cornerX,y:(clientY-r.top-v.h/2)/v.sy-v.cornerY};
 }
 // PRESS START is drawn in the stage-centre frame (translate(w/2,h/2)),
 // not the 480-box frame the audio panel uses: toStage's corner offsets
 // displace the hit rect by cornerY in portrait and cornerX in landscape,
 // so hovering the visible PRESS START never lit it.
 function toCenter(clientX,clientY){
  const r=canvas.getBoundingClientRect(),v=lastView??{w:r.width,h:r.height,sx:1,sy:1,cornerX:0,cornerY:0};
  return titleCenterPoint(clientX,clientY,r,v);
 }
 const audioPanel=mountTitleAudio(queue,sfx);
 function queue(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;paint();});}}
 function paint(){
  if(document.body.dataset.phase!=='title'){
   showVersion(false);
   onMusic('stop',0);
   audioPanel.layout(false);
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
  lastView={w,h,sx,sy,cornerX:(width-480)/2,cornerY:(height-360)/2};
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
  audioPanel.layout(state.part==='title'&&!exiting);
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
   // The original draws its Re:013rogo bitmap statically: the settled title
   // is one easyRenderer.image call at fixed position, size 750, colour
   // #6666ff, ghost 0, with no per-frame offset, ghost copy, speckle or
   // colour shift (pinned project.json SHA 7eff6921…b2b68, verified
   // 2026-12-23). The bitmap's fragmented bottom rows are static art in the
   // costume itself, not animation. The per-frame glitch Ne:Laser used to
   // add was invented here, so it is gone: the wordmark is drawn plainly.
   // The icon/logo overlap is authored in the original and stays as placed.
   const wordmarkWidth=state.zoom*99/200;
   const wordmarkSize=wordmarkWidth/Array.from(brand).length;
   glyph(ctx,brand,20,state.logoY,wordmarkSize,wordmarkWidth,'center','#6666ff');
   // PRESS START pulses (state.press, the original's ghost) and brightens
   // with an underline on pointer hover, so it reads as the thing to press:
   // a tap anywhere starts, but nothing on the settled title said so.
   // No key hint is drawn: the original shows none (pinned project.json
   // SHA 7eff6921…b2b68 draws bare 'press start' at (0,-50), size 20).
   ctx.save();ctx.globalAlpha=state.press;
   glyph(ctx,'PRESS START',0,50,12,260,'center',hoverStart?'#6666ff':'#777');
   if(hoverStart){ctx.strokeStyle='#6666ff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-110,64);ctx.lineTo(110,64);ctx.stroke();}
   ctx.restore();
   // WS4: the NODENOTE title keeps its N button at the stage's top-right
   // corner (the version text owns the top-left). START still covers the
   // screen, so the button is the visual entry point to the songs.
   if(document.body.dataset.uiStyle==='nodenote'){
    const nx=240+cornerX-80,ny=-180+cornerY+8;
    drawNButton(ctx,nx,ny,72);
    nodeText(ctx,'NODENOTE',nx-8,ny+36,15,200,'right',NODE_CHROME.ink);
   }
   ctx.save();ctx.translate(-cornerX,cornerY);audioPanel.draw(ctx,canvas.matches(':focus-visible')?focusId:null);ctx.restore();
   if(canvas.matches(':focus-visible')&&focusId==='start'){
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
 // Canvas-owned input: a tap anywhere off the volume controls starts the
 // game; the pills/sliders keep the hover/touch/focus behaviour the DOM
 // controls had. Keyboard: one tab stop on the canvas, Tab cycles the
 // virtual controls, Enter/Space activates, arrows step a focused slider.
 const atTitle=()=>initial!==null&&titleTiming(wasm,performance.now()-initial).part==='title';
 const cycleFocus=dir=>{
  const targets=focusTargets();
  const at=focusId===null?-1:targets.indexOf(focusId);
  focusId=targets[(at+dir+targets.length)%targets.length];
  audioPanel.focus(focusId);syncAria();queue();
 };
 canvas.addEventListener('pointerdown',e=>{
  if(!atTitle()||exiting)return;
  try{canvas.setPointerCapture(e.pointerId);}catch{}
  const p=toStage(e.clientX,e.clientY);
  audioPanel.pointerMove(p.x,p.y,e.pointerType);
  const onAudio=audioPanel.pointerDown(p.x,p.y,e.pointerType);
  down={x:p.x,y:p.y,at:performance.now(),audio:onAudio,type:e.pointerType};
  queue();
 });
 canvas.addEventListener('pointermove',e=>{
  if(!atTitle()||exiting||!down&&e.pointerType!=='mouse'&&e.pointerType!=='pen')return;
  const p=toStage(e.clientX,e.clientY);
  audioPanel.pointerMove(p.x,p.y,e.pointerType);
  if(e.pointerType==='mouse'||e.pointerType==='pen'){
   const c=toCenter(e.clientX,e.clientY);
   hoverStart=pressStartHit(c.x,c.y);
  }
  queue();
 });
 canvas.addEventListener('pointerup',e=>{
  if(!down)return;
  const p=toStage(e.clientX,e.clientY),was=down;down=null;
  if(!atTitle()||exiting)return;
  if(was.audio){audioPanel.pointerUp(p.x,p.y,was.type);queue();return;}
  if(Math.hypot(p.x-was.x,p.y-was.y)<12&&performance.now()-was.at<600)onStart();
 });
 canvas.addEventListener('pointercancel',()=>{
  const was=down;down=null;
  if(was?.audio){audioPanel.pointerCancel();queue();}
 });
 canvas.addEventListener('pointerleave',()=>{if(hoverStart){hoverStart=false;queue();}if(!down)audioPanel.pointerLeave();});
 canvas.addEventListener('wheel',e=>{
  if(!atTitle()||exiting)return;
  const p=toStage(e.clientX,e.clientY);
  if(audioPanel.wheel(p.x,p.y,e.deltaY)){e.preventDefault();queue();}
 },{passive:false});
 canvas.addEventListener('keydown',e=>{
  if(!atTitle()||exiting)return;
  if(e.key==='Tab'){e.preventDefault();cycleFocus(e.shiftKey?-1:1);return;}
  if(e.key==='Enter'||e.key===' '){
   e.preventDefault();
   if(focusId==='start'||focusId===null)onStart();
   else audioPanel.activate(focusId);
   queue();return;
  }
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   if(audioPanel.adjust(focusId,e.key==='ArrowRight'?1:-1)){e.preventDefault();queue();}
  }
 });
 canvas.addEventListener('focusin',()=>{if(focusId===null){focusId='start';audioPanel.focus(focusId);syncAria();queue();}});
 canvas.addEventListener('focusout',()=>{focusId=null;audioPanel.blur();syncAria();queue();});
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
