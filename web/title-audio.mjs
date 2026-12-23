import {audioPreferences} from './audio-preferences.mjs';
import {drawStageText} from './glyph-stage.mjs';
import {uiStageViewport} from './picker-stage.mjs';

// TITLE.draw.sub and UI.slider. Canvas has positive Y down; Scratch has it up.
const rows={music:126,sfx:160};
const track={left:-90,right:60,pad:10};
const trackWidth=track.right-track.left, hitWidth=trackWidth+track.pad*2;
// Hit rects in the stage coordinates audioPanel.draw uses. The pill is the
// whole UI.easyButton(-80,Y,320,30) rectangle; the slider hit region is 20
// units high and wider than its track.
const pillRect=channel=>{const y=rows[channel];return [-240,y-15,320,30];};
const sliderRect=channel=>{const y=rows[channel];return [-100,y-14,170,20];};
// The close mark at the open slider's right end: a 20-unit square the
// pointer can land on. It sits past the pill's right edge (x=70) so it
// never overlaps the track or the knob.
const closeRect=channel=>{const y=rows[channel];return [74,y-14,20,28];};
const inRect=([x,y,w,h],px,py)=>px>=x&&px<=x+w&&py>=y&&py<=y+h;
export function titleVolumeValueAt(stageX){
 return Math.min(100,Math.max(0,Math.round((stageX-track.left)/trackWidth*100)));
}
// Canvas CSS-pixel rects for the volume pills and sliders, for the test
// fixture (same mapping the title stage uses to paint them).
export function titleVolumeLayout(w,h,mode='scratch'){
 const {width,height,sx,sy}=uiStageViewport(w,h,mode);
 const cornerX=(width-480)/2,cornerY=(height-360)/2;
 const toCss=(x,y)=>({x:w/2+(x-cornerX)*sx,y:h/2+(y+cornerY)*sy});
 const out={};
 for(const channel of Object.keys(rows)){
  const [px,py,pw,ph]=pillRect(channel),[sx_,sy_,sw,sh]=sliderRect(channel);
  const p0=toCss(px,py),p1=toCss(px+pw,py+ph),s0=toCss(sx_,sy_),s1=toCss(sx_+sw,sy_+sh);
  const [cx,cy,cw,ch]=closeRect(channel),c0=toCss(cx,cy),c1=toCss(cx+cw,cy+ch);
  out[channel]={pill:{x:p0.x,y:p0.y,w:p1.x-p0.x,h:p1.y-p0.y},
   slider:{x:s0.x,y:s0.y,w:s1.x-s0.x,h:s1.y-s0.y},
   close:{x:c0.x,y:c0.y,w:c1.x-c0.x,h:c1.y-c0.y}};
 }
 return out;
}

// hooks: {prepare, push, over} — the Canvas pills/sliders have no DOM node
// for bindSfxControls to match, so the stage reports activations here
// (pointerdown prepares, a completed tap or keyboard activation pushes,
// mouse entry hovers), exactly as the DOM controls did.
export function mountTitleAudio(queue,hooks={}){
 let enabled=false,expanded=null,grasp=null,touch=null,hover=null,focused=null,downAt=null,downPart=null;
 const tapSlop=8;
 function show(channel){expanded=channel;queue();}
 // The DOM version had no focusin handler: focusing a pill never opens it.
 // Focus only blocks the collapse on pointer-leave, and Enter toggles the
 // touch state and shows it outright, focus or not.
 const focusHolds=()=>focused!==null;
 return {
  get expanded(){return expanded;},
  layout(showControls){
   if(enabled!==showControls){enabled=showControls;touch=null;hover=null;grasp=null;focused=null;show(null);}
  },
  // Stage-coordinate hit test: the close mark first (it sits inside the
  // pill's rectangle), then the slider (it sits inside the pill's
  // rectangle), then the pill.
  hit(x,y){
   if(!enabled)return null;
   for(const channel of Object.keys(rows)){
    if(expanded===channel&&inRect(closeRect(channel),x,y))return {channel,part:'close'};
    if(expanded===channel&&inRect(sliderRect(channel),x,y))return {channel,part:'slider'};
    if(inRect(pillRect(channel),x,y))return {channel,part:'pill'};
   }
   return null;
  },
  pointerMove(x,y,pointerType){
   if(grasp){audioPreferences.set(grasp,titleVolumeValueAt(x));queue();return;}
   if(pointerType!=='mouse')return;
   const hit=this.hit(x,y),next=hit?.channel??null;
   if(next===hover)return;
   hover=next;
   if(hover){show(hover);hooks.over?.();}
   else if(!focusHolds())show(touch);
  },
  pointerDown(x,y,pointerType){
   const hit=this.hit(x,y);
   if(!hit)return false;
   downAt={x,y};downPart=hit.part;
   hooks.prepare?.();
   if(hit.part==='close')return true;
   if(hit.part==='slider'){
    grasp=hit.channel;
    audioPreferences.set(hit.channel,titleVolumeValueAt(x));
    queue();
    return true;
   }
   // A touch tap toggles the pill (the DOM button's pointerdown + click);
   // a mouse tap is already open through hover, so it needs no toggle.
   if(pointerType==='touch')touch=expanded===hit.channel?null:hit.channel;
   return true;
  },
  pointerUp(x,y,pointerType){
   const tapped=downAt&&Math.hypot(x-downAt.x,y-downAt.y)<=tapSlop;
   const part=downPart;downAt=null;downPart=null;
   // A tap on the close mark collapses the open slider outright.
   if(part==='close'){if(tapped){touch=null;show(null);hooks.push?.();}return;}
   if(grasp){
    grasp=null;
    if(tapped)hooks.push?.();
    if(pointerType==='mouse'||pointerType==='pen'){
     const hit=this.hit(x,y);hover=hit?.channel??null;show(hover);
    }else queue();
    return;
   }
   if(pointerType==='touch'){
    const hit=this.hit(x,y);
    if(hit?.part==='pill'){show(touch);if(tapped)hooks.push?.();}
   }else if(tapped){
    const hit=this.hit(x,y);
    if(hit?.part==='pill')hooks.push?.();
   }
  },
  pointerCancel(){grasp=null;downAt=null;downPart=null;queue();},
  pointerLeave(){
   if(hover===null)return;
   hover=null;
   if(!focusHolds())show(touch);
  },
  wheel(x,y,deltaY){
   const hit=this.hit(x,y);
   if(!hit||hit.part!=='slider'||!deltaY)return false;
   audioPreferences.set(hit.channel,audioPreferences.get(hit.channel)-Math.sign(deltaY));
   return true;
  },
  // Keyboard focus on the title canvas: focusing a pill keeps its channel
  // open on pointer-leave (the DOM version's focusout guard); Enter/Space
  // on a pill toggles it, arrows on a slider step it by one.
  focus(focusId){
   // Moving keyboard focus off a channel collapses it, exactly like the
   // DOM slider's focusout — unless hover or the touch toggle holds it.
   const prev=focused;
   focused=focusId==='music'||focusId==='music-slider'?'music':
    focusId==='sfx'||focusId==='sfx-slider'?'sfx':null;
   if(prev&&prev!==focused&&expanded===prev&&hover!==prev&&touch!==prev)show(null);
  },
  blur(){
   const channel=focused;focused=null;
   if(channel&&expanded===channel&&hover!==channel&&touch!==channel)show(null);
  },
  activate(focusId){
   if(focusId!=='music'&&focusId!=='sfx')return false;
   touch=expanded===focusId?null:focusId;
   show(touch);
   hooks.prepare?.();hooks.push?.();
   return true;
  },
  adjust(focusId,delta){
   const channel=focusId==='music-slider'?'music':focusId==='sfx-slider'?'sfx':null;
   if(!channel||expanded!==channel)return false;
   audioPreferences.set(channel,audioPreferences.get(channel)+delta);
   return true;
  },
  draw(ctx,focusId){
   for(const channel of Object.keys(rows)){
    const y=rows[channel],open=expanded===channel;
    ctx.save();
    ctx.lineCap='round';ctx.lineWidth=30;ctx.strokeStyle='#aaccff';
    ctx.beginPath();ctx.moveTo(-220,y);ctx.lineTo(open?70:-120,y);ctx.stroke();
    drawStageText(ctx,channel.toUpperCase(),-140,y,14,105,'right');
    if(focusId===channel){
     ctx.strokeStyle='#4a48ae';ctx.lineWidth=1.5;ctx.strokeRect(-234,y-14,108,28);
    }
    if(open){
     const value=audioPreferences.get(channel),sliderX=track.left+trackWidth*value/100;
     ctx.strokeStyle='#6666ff';ctx.lineWidth=4;
     ctx.beginPath();ctx.moveTo(track.left,y-4);ctx.lineTo(track.right,y-4);ctx.stroke();
     ctx.fillStyle='#6666ff';ctx.beginPath();ctx.arc(sliderX,y-4,6,0,Math.PI*2);ctx.fill();
     ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(sliderX,y-4,4,0,Math.PI*2);ctx.fill();
     drawStageText(ctx,String(value),-15,y+6,8,40,'center');
     // The close mark at the open row's right end: the only explicit way
     // to collapse the slider (hover-leave and the pill toggle are not
     // discoverable on their own).
     ctx.strokeStyle='#777';ctx.lineWidth=2.5;ctx.lineCap='round';
     ctx.beginPath();ctx.moveTo(78,y-6);ctx.lineTo(90,y+6);ctx.moveTo(90,y-6);ctx.lineTo(78,y+6);ctx.stroke();
     if(focusId===channel+'-slider'){
      ctx.strokeStyle='#4a48ae';ctx.lineWidth=1.5;ctx.strokeRect(-100,y-14,170,20);
     }
    }else{
     // The current volume stays visible while the slider is closed, so
     // the pill reads as a volume control instead of a bare label.
     drawStageText(ctx,String(audioPreferences.get(channel)),-112,y,10,30,'left','#777');
    }
    ctx.restore();
   }
  },
 };
}
