import {audioPreferences} from './audio-preferences.mjs';
import {drawStageText} from './glyph-stage.mjs';

// TITLE.draw.sub and UI.slider. Canvas has positive Y down; Scratch has it up.
const rows={music:126,sfx:160};
const track={left:-90,right:60,pad:10};
const trackWidth=track.right-track.left, hitWidth=trackWidth+track.pad*2;
export function mountTitleAudio(root,queue){
 const controls=[...root.querySelectorAll('[data-title-volume]')].map(area=>({
  area,channel:area.dataset.titleVolume,
  button:area.querySelector('button'),slider:area.querySelector('input'),
 }));
 let enabled=false,expanded=null,grasp=null,touch=null,hover=null;
 function show(channel){
  expanded=channel;
  for(const {channel:kind,button,slider} of controls){
   const open=enabled&&channel===kind;
   button.setAttribute('aria-expanded',String(open));
   slider.hidden=!open;
  }
  queue();
 }
 function pointSlider(slider,event){
  const {left,width}=slider.getBoundingClientRect();
  if(width)audioPreferences.set(slider.dataset.channel,(((event.clientX-left)/width)*hitWidth-track.pad)/trackWidth*100);
 }
 for(const {channel,area,button,slider} of controls){
  slider.value=audioPreferences.get(channel);
  area.addEventListener('pointerenter',event=>{
   if((event.pointerType==='mouse'||event.pointerType==='pen')&&!grasp){touch=null;hover=channel;show(channel);}
  });
  area.addEventListener('pointerleave',event=>{
   if((event.pointerType==='mouse'||event.pointerType==='pen')&&!grasp){
    hover=null;
    if(!area.contains(document.activeElement)||!document.activeElement.matches(':focus-visible'))show(touch);
   }
  });
  button.addEventListener('pointerdown',event=>{
   if(event.pointerType==='touch')touch=expanded===channel?null:channel;
  });
  button.addEventListener('click',event=>{
   if(event.detail===0){touch=expanded===channel?null:channel;show(touch);}
   else if(event.pointerType==='touch'||!hover)show(touch);
  });
  area.addEventListener('focusout',event=>{
   if(!area.contains(event.relatedTarget)&&expanded===channel&&hover!==channel&&touch!==channel)show(null);
  });
  slider.addEventListener('pointerdown',event=>{
   if(event.button!==0||grasp)return;
   event.preventDefault();
   grasp={id:event.pointerId,slider};
   slider.setPointerCapture(event.pointerId);
   pointSlider(slider,event);
  });
  slider.addEventListener('pointermove',event=>{
   if(grasp?.id===event.pointerId&&grasp.slider===slider)pointSlider(slider,event);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])slider.addEventListener(type,event=>{
   if(grasp?.id!==event.pointerId||grasp.slider!==slider)return;
   grasp=null;
   if(event.pointerType==='mouse'||event.pointerType==='pen'){
    const over=controls.find(({area:element})=>element.contains(document.elementFromPoint(event.clientX,event.clientY)));
    hover=over?.channel??null;show(hover);
   }
  });
  slider.addEventListener('wheel',event=>{
   if(expanded!==channel||!event.deltaY)return;
   event.preventDefault();
   audioPreferences.set(channel,audioPreferences.get(channel)-Math.sign(event.deltaY));
  },{passive:false});
  slider.addEventListener('input',()=>audioPreferences.set(channel,Number(slider.value)));
  audioPreferences.subscribe((kind,value)=>{if(kind===channel){slider.value=value;queue();}});
 }
 const position=(el,left,top,width,height)=>{
  for(const [name,value] of Object.entries({left,top,width,height})){
   const px=value+'px';if(el.style[name]!==px)el.style[name]=px;
  }
 };
 return {
  layout(x,y,sx,sy,showControls){
   if(enabled!==showControls){enabled=showControls;touch=null;hover=null;grasp=null;show(null);}
   for(const {channel,area,button,slider} of controls){
    area.hidden=!enabled;
    if(!enabled)continue;
    // UI.easyButton(-80,Y,320,30): original whole rectangle, even when collapsed.
    position(area,x-240*sx,y+(rows[channel]-15)*sy,320*sx,30*sy);
    position(button,0,0,320*sx,30*sy);
    // UI.slider's hit region is 20 units high and wider than its track.
    position(slider,(240+track.left-track.pad)*sx,sy,hitWidth*sx,20*sy);
   }
  },
  draw(ctx){
   for(const {channel,button,slider} of controls){
    const y=rows[channel],open=expanded===channel;
    ctx.save();
    ctx.lineCap='round';ctx.lineWidth=30;ctx.strokeStyle='#aaccff';
    ctx.beginPath();ctx.moveTo(-220,y);ctx.lineTo(open?70:-120,y);ctx.stroke();
    drawStageText(ctx,channel.toUpperCase(),-140,y,14,105,'right');
    const focus=element=>document.activeElement===element&&element.matches(':focus-visible');
    if(focus(button)){
     ctx.strokeStyle='#4a48ae';ctx.lineWidth=1.5;ctx.strokeRect(-234,y-14,108,28);
    }
    if(open){
     const value=audioPreferences.get(channel),sliderX=track.left+trackWidth*value/100;
     ctx.strokeStyle='#6666ff';ctx.lineWidth=4;
     ctx.beginPath();ctx.moveTo(track.left,y-4);ctx.lineTo(track.right,y-4);ctx.stroke();
     ctx.fillStyle='#6666ff';ctx.beginPath();ctx.arc(sliderX,y-4,6,0,Math.PI*2);ctx.fill();
     ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(sliderX,y-4,4,0,Math.PI*2);ctx.fill();
     drawStageText(ctx,String(value),-15,y+6,8,40,'center');
     if(focus(slider)){
      ctx.strokeStyle='#4a48ae';ctx.lineWidth=1.5;ctx.strokeRect(-100,y-14,170,20);
     }
    }
    ctx.restore();
   }
  },
 };
}
