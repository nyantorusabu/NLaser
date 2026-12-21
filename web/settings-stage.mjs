import {clearGameDownloadCache} from './download-cache.mjs';
import {loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt,loadOptionArt} from './original-art.mjs';
import {audioPreferences,sfxTiming,SFX_OFFSET_MIN,SFX_OFFSET_MAX,SFX_OFFSET_STEP,normalizeSfxOffset} from './audio-preferences.mjs';
import {MIN_SCROLL_SPEED,MAX_SCROLL_SPEED,SCROLL_SPEED_STEP,normalizeScrollSpeed} from './playfield.mjs';
// Source: Re:LASER 2.17 OPTION.draw / OPTION.bar. Convert centered,
// Cartesian Scratch coordinates to the shared Canvas stage's top-left.
import {PICK_COLORS,glyph,focus,stageViewport,easeOut} from './picker-stage.mjs';

// The Account tab opens the separate Nyaitter account stage; it is never the
// current settings panel (no aria-pressed/aria-controls), so it is drawn as an
// idle tab while the Canvas and navigation stay in this module's layout.
const TABS=[['settings-screen','画面'],['settings-touch','タッチ'],['settings-display','表示'],['settings-system','システム'],['settings-files','音源'],['settings-account','アカウント']];
const MODES=[['scratch','Scratch 4:3'],['native','ネイティブフル'],['full','フル']];
const {blue,white,side,active}=PICK_COLORS;
const ink='#25324d';
// OPTION.draw's focus captions. Only expose controls the browser actually has.
const captions=[
 ['', ''],
 ['settings-close','save and quit/せっていを セーブして もどる'],
 ['option-offset','adjust timing/タイミングを ちょうせいする'],
 ['option-speed','adjust scroll speed/スクロールそくどを ちょうせいする'],
 ['rebind-1','press the key for lane 1/レーン1の キーをおしてね'],
 ['rebind-2','press the key for lane 2/レーン2の キーをおしてね'],
 ['rebind-3','press the key for lane 3/レーン3の キーをおしてね'],
 ['rebind-4','press the key for lane 4/レーン4の キーをおしてね'],
 ['option-music','adjust music volume/おんがくの おおきさを ちょうせいする'],
 ['option-sfx','adjust sfx volume/こうかおんの おおきさを ちょうせいする'],
 ['option-sfx-offset','adjust sfx timing/こうかおんの タイミングを ちょうせいする'],
];
export function settingsFocusFrame(wasm,id=''){
 const index=Math.max(0,captions.findIndex(([key])=>key===id));
 const ptr=wasm.settings_focus_frame(index);
 const [part,backSize,railWidth,captionX,captionY,captionSize,focusedLane,keySize]=new Float64Array(wasm.memory.buffer,ptr,8);
 return {backSize,railWidth,backActive:part===1,caption:captions[part][1],captionX,captionY,captionSize,focusedLane,keySize};
}
// The centers and track lengths are direct translations of OPTION.bar.
// Original Scratch X/Y use a center origin with positive Y pointing up.
const bars={
 'option-offset':{label:'OFFSET',x:345,y:45,length:230},
 'option-speed':{label:'SPEED',x:345,y:75,length:230},
 'option-music':{label:'MUSIC',x:305,y:205,length:150},
 'option-sfx':{label:'SFX',x:305,y:235,length:150},
 'option-sfx-offset':{label:'',x:420,y:255,length:100},
};
export function settingsLayout(w,h,mode){
 const L=stageViewport(w,h,mode),{width,height}=L;
 const extraX=mode==='native'?width-480:0;
 const extraY=mode==='native'?height-360:0;
 const landscape=mode==='native'&&width>=760;
 const audioY=extraY*.45;
 const split=landscape?78+(width-78)/2:0;
 const gameRight=landscape?split-12:width;
 const keyX=mode==='native'?100:120,keyW=mode==='native'?66:40;
 const keyStep=mode==='native'?(gameRight-26-keyX-keyW)/3:50;
 // Scratch/Full keep the authored OPTION.bar anchors exactly. Native reflows
 // around the viewport: the SFX OFFSET spur sits near the right edge with its
 // rounded halo inside the stage and the audio bars stop short of it.
 const authoredStage=mode!=='native';
 const spurLength=Math.min(bars['option-sfx-offset'].length,width-80);
 const spurX=width-32-spurLength/2;
 const placedBars=Object.fromEntries(Object.entries(bars).map(([id,bar])=>{
  const game=bar.y<100,spur=id==='option-sfx-offset';
  if(authoredStage)return [id,{...bar,x:bar.x+extraX,y:bar.y+(game?0:audioY),length:bar.length}];
  if(landscape&&!game){
   const length=spur?spurLength:width-split-150;
   return [id,{...bar,length,x:spur?spurX:split+128+length/2,
    y:spur?112:id==='option-music'?45:75}];
  }
  if(spur)return [id,{...bar,length:spurLength,x:spurX,y:bar.y+audioY}];
  const growth=game?gameRight-480:extraX*.55;
  let length=bar.length+growth,x=bar.x+growth/2;
  if(!game){
   const left=bar.x-bar.length/2,maxRight=width-79-spurLength;
   if(left+length>maxRight){length=Math.max(40,maxRight-left);x=left+length/2;}
  }
  return [id,{...bar,x,y:bar.y+(game?0:audioY),length}];
 }));
 const controls={'settings-close':[0,0,50,height]};
 for(const [id,{x,y,length}] of Object.entries(placedBars))controls[id]=[x-length/2-10,y-15,length+20,20];
 for(let i=0;i<4;i++)controls['rebind-'+(i+1)]=[keyX+keyStep*i,120+extraY*.17,keyW,40];
 for(let i=0;i<3;i++){
  const col=133+extraX/3;
  controls['option-mode-'+MODES[i][0]]=[80+col*i,271+extraY,col-10,30];
 }
 for(const [i,[id]] of TABS.entries()){
  const col=(width-81)/TABS.length;
  controls[id]=[80+col*i,303+extraY,col-10,35];
 }
 return {...L,controls,bars:placedBars,options:[78,35,mode==='native'?width-90:404,250+extraY],extraX,extraY,audioY,landscape,split,gameRight,authoredStage};
}
export function roundedStroke(ctx,x1,x2,y,size,color){
 ctx.strokeStyle=color;ctx.lineWidth=size;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(x1,y);ctx.lineTo(x2,y);ctx.stroke();
}
function dot(ctx,x,y,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();}
function band(ctx,x,y,w,h,color){
 const radius=Math.min(w/2,h/2);
 roundedStroke(ctx,x+radius,x+w-radius,y+h/2,2*radius,color);
}
function drawSlider(ctx,extraX,{x,y,length,label},part,authored=false,width=480){
 const left=x-length/2,right=left+length,marker=left+length*(part?.ratio??0);
 if(label){
  roundedStroke(ctx,left-30,right,y,25,blue);
  roundedStroke(ctx,left-115,left-30,y,25,side);
  glyph(ctx,label,left-116,y,12,88);
 }else{
  // OPTION.draw jv/jx/jy and its titleless jA bar: a small side spur.
  const spurLeft=left,spurRight=authored?Math.min(width,left+110):right+16;
  roundedStroke(ctx,authored?spurLeft:left-16,spurRight,y,30,white);
  roundedStroke(ctx,authored?spurLeft:left-16,spurRight,y,25,blue);
  glyph(ctx,'SFX OFFSET',x,y-18,8.25,length+16,'center',blue);
 }
 roundedStroke(ctx,left,right,y-5,4,active);
 dot(ctx,marker,y-5,6,active);dot(ctx,marker,y-5,4,white);
 glyph(ctx,part?.text,x,y+6,label?8:11.25,110,'center',white);
}
export function drawSettings(ctx,L,state,chrome){
 const {width,height,extraX,extraY,audioY,gameRight,landscape,split,controls}=L;
 const reveal=Math.max(0,Math.min(1,state.reveal??1));
 ctx.fillStyle=white;ctx.fillRect(0,0,width,height);
 ctx.fillStyle=chrome.backActive?active:side;
 ctx.fillRect(0,0,chrome.railWidth,height);
 drawOriginalArt(ctx,'back',25,height/2,chrome.backSize,{color:'#fff'});
 if(reveal<=0)return;
 ctx.save();ctx.globalAlpha=reveal;
 if(state.tab==='settings-screen'){
  // OPTION.draw starts the game and audio groups with their own costumes.
  drawOriginalArt(ctx,'option-game',80,20,300,{color:side});
  const audioX=landscape?split:78,audioHeadingY=landscape?20:180+audioY;
  drawOriginalArt(ctx,'option-voice',audioX+5,audioHeadingY,400,{color:side});
  roundedStroke(ctx,100,gameRight,20,4,side);
  roundedStroke(ctx,audioX+22,width,audioHeadingY,4,side);
  for(const [id,bar] of Object.entries(L.bars))drawSlider(ctx,extraX,bar,state.timing.find(part=>part.id===id),L.authoredStage,width);
  const keysY=controls['rebind-1'][1];
  const nativeKeys=controls['rebind-1'][2]>40;
  const keysLeft=nativeKeys?90:105,keysRight=nativeKeys?gameRight-15:325;
  ctx.fillStyle=blue;ctx.fillRect(keysLeft,keysY-17.5,keysRight-keysLeft,55);
  glyph(ctx,'KEYBINDS',120,keysY-9,9,198);
  for(let i=0;i<4;i++){
   const id='rebind-'+(i+1),[x,y,w,h]=controls[id], selected=state.keys[i]?.selected;
   if(selected){ctx.fillStyle=active;ctx.fillRect(x,y,w,h);}
   const name=state.keys[i]?.name??'',focused=chrome.focusedLane===i+1;
   const size=Array.from(name).length===1?(focused?chrome.keySize:32):14;
   glyph(ctx,name,x+w/2,y+h/2,size,36,'center',selected||focused?white:active);
  }
  // Existing browser-only modes are below the originals, not in their place.
  for(const [value,label] of MODES){
   const [x,y,w,h]=controls['option-mode-'+value],selected=state.mode===value;
   band(ctx,x,y,w,h,selected?active:blue);
   glyph(ctx,label,x+w/2,y+h/2,10,w-15,'center',selected?white:ink);
  }
 } else {
  roundedStroke(ctx,101,width,27,4,side);
  glyph(ctx,state.tab==='settings-touch'?'TOUCH':state.tab==='settings-display'?'DISPLAY':state.tab==='settings-system'?'SYSTEM':'AUDIO',78,12,8.5,78,'center',ink);
  const [x,y,w,h]=L.options;
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  for(const row of state.rows){
   if(row.box[1]+row.box[3]<=y||row.box[1]>=y+h)continue;
   const [rx,ry,rw,rh]=row.box;
   if(row.button)band(ctx,rx+2,ry+2,rw-4,rh-4,row.hover||row.selected?active:blue);
   glyph(ctx,row.text,rx+12,ry+rh/2+1,11,rw-23,'left',row.hover||row.selected?white:ink);
   if(row.focus)focus(ctx,rx,ry,rw,rh);
  }
  ctx.restore();
 }
 for(const [id,label] of TABS){
  const [x,y,w,h]=controls[id];
  band(ctx,x,y,w,h,state.tab===id?active:blue);
  glyph(ctx,label,x+w/2,y+h/2,11,w-11,'center',state.tab===id?white:ink);
 }
 const region=controls[state.focus];
 if(region)focus(ctx,...region);
 if(state.status)glyph(ctx,state.status,276+extraX/2,345+extraY,10,396+extraX,'center',ink);
 else if(chrome.caption)glyph(ctx,chrome.caption,chrome.captionX+extraX/2,chrome.captionY+extraY,chrome.captionSize,425+extraX,'center',active);
 ctx.restore();
}
// UI.slider (am/an): drag speed or SFX offset along its authored inner
// stroke; the 10-unit padding on either side clamps to that edge.
function bindInnerTrack(input,{length,min,max,step,normalize}){
 if(!input)return;
 let pointer=null;
 const update=value=>{
  const next=String(normalize(value));
  if(input.value===next)return;
  input.value=next;
  input.dispatchEvent(new Event('input',{bubbles:true}));
 };
 const at=clientX=>{
  const {left,width}=input.getBoundingClientRect();
  if(!width)return;
  const trackLength=length();
  const ratio=((clientX-left)/width*(trackLength+20)-10)/trackLength;
  update(min+ratio*(max-min));
 };
 input.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||pointer!==null)return;
  e.preventDefault();
  input.focus({preventScroll:true});
  pointer=e.pointerId;input.setPointerCapture(pointer);at(e.clientX);
 });
 input.addEventListener('pointermove',e=>{if(e.pointerId===pointer)at(e.clientX);});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])input.addEventListener(type,e=>{
  if(e.pointerId!==pointer)return;
  if(type==='pointerup')at(e.clientX);
  pointer=null;
 });
 input.addEventListener('wheel',e=>{
  if(!e.deltaY)return;
  e.preventDefault();
  update(Number(input.value)-Math.sign(e.deltaY)*step);
 },{passive:false});
}
function bindCacheRestart(get){
 const start=get('option-clear-cache'),confirm=get('confirm-clear-cache'),cancel=get('cancel-clear-cache');
 const panel=get('settings-system-panel'),status=get('cache-status'),description=get('cache-description');
 if(!start||!confirm||!cancel||!panel||!status||!description)return;
 let busy=false;
 const setStatus=text=>{status.textContent=text;status.hidden=!text;};
 const showConfirm=armed=>{
  start.hidden=armed;
  confirm.hidden=cancel.hidden=!armed;
  description.textContent=armed?'本体のキャッシュを削除して再起動します。':'譜面・記録・設定は消えません。';
 };
 start.addEventListener('click',()=>{
  if(busy)return;
  setStatus('');showConfirm(true);cancel.focus({preventScroll:true});
 });
 cancel.addEventListener('click',()=>{
  if(busy)return;
  showConfirm(false);setStatus('');start.focus({preventScroll:true});
 });
 new MutationObserver(()=>{
  if(panel.hidden&&!busy){showConfirm(false);setStatus('');}
 }).observe(panel,{attributes:true,attributeFilter:['hidden']});
 confirm.addEventListener('click',async()=>{
  if(busy)return;
  busy=true;confirm.disabled=cancel.disabled=true;setStatus('キャッシュを削除中…');
  try{
   await clearGameDownloadCache();
   location.reload();
  }catch{
   busy=false;confirm.disabled=cancel.disabled=false;setStatus('削除できませんでした。もう一度お試しください。');
   if(!panel.hidden)confirm.focus({preventScroll:true});
  }
 });
}
export function mountSettingsStage(root,canvas,getWasm){
 const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)return;
 const get=id=>root.querySelector('#'+id);
 const optionPanels=[get('settings-touch-panel'),get('settings-display-panel'),get('settings-files-panel'),get('settings-system-panel')].filter(Boolean);
 bindCacheRestart(get);
 const buttons=Object.fromEntries([...root.querySelectorAll('button[id], input[type="range"][id], label[id]')].map(el=>[el.id,el]));
 let liveLayout;
 bindInnerTrack(buttons['option-speed'],{
  length:()=>liveLayout?.bars['option-speed'].length??bars['option-speed'].length,min:MIN_SCROLL_SPEED,max:MAX_SCROLL_SPEED,step:SCROLL_SPEED_STEP,normalize:normalizeScrollSpeed,
 });
 const timingControl=buttons['option-sfx-offset'];
 bindInnerTrack(timingControl,{
  length:()=>liveLayout?.bars['option-sfx-offset'].length??bars['option-sfx-offset'].length,min:SFX_OFFSET_MIN,max:SFX_OFFSET_MAX,step:SFX_OFFSET_STEP,normalize:normalizeSfxOffset,
 });
 function refreshSfxTiming(value){
  timingControl.value=String(value);
  get('option-sfx-offset-readout').textContent=value>0?'+'+value:String(value);
 }
 if(timingControl){
  refreshSfxTiming(sfxTiming.get());
  timingControl.addEventListener('input',()=>sfxTiming.set(Number(timingControl.value)));
  sfxTiming.subscribe(refreshSfxTiming);
 }
 const volumeControls={music:buttons['option-music'],sfx:buttons['option-sfx']};
 function refreshVolume(channel){
  const input=volumeControls[channel];
  if(!input)return;
  input.value=String(audioPreferences.get(channel));
  get(input.id+'-readout').textContent=input.value;
 }
 for(const [channel,input] of Object.entries(volumeControls)){
  if(!input)continue;
  refreshVolume(channel);
  input.addEventListener('input',()=>audioPreferences.set(channel,Number(input.value)));
  input.addEventListener('wheel',event=>{
   if(!event.deltaY)return;
   event.preventDefault();
   audioPreferences.set(channel,audioPreferences.get(channel)-Math.sign(event.deltaY));
  },{passive:false});
 }
 audioPreferences.subscribe(refreshVolume);
 let hover=null,pending=false,optionArtRequested=false;
 let lastTab=null,reveal=1,revealAt=0;
 const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');
 function queue(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;redraw();});}}
 function redraw(){
  if(root.hidden)return;
  const wasm=getWasm?.();if(!wasm?.settings_focus_frame)return;
  const w=root.clientWidth,h=root.clientHeight;if(!w||!h)return;
  const L=liveLayout=settingsLayout(w,h,document.body.dataset.screenMode);
  const scale=Math.min(window.devicePixelRatio||1,2);
  const dw=Math.round(w*scale),dh=Math.round(h*scale);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const coarse=window.matchMedia('(pointer: coarse)').matches;
  const place=(el,[x,y,bw,bh])=>{if(!el)return;
   const minKeyTarget=coarse&&el.id.startsWith('rebind-')?44:0;
   const height=Math.max(bh*L.sy,minKeyTarget);
   const top=y*L.sy-(height-bh*L.sy)/2;
   for(const [k,v] of Object.entries({left:x*L.sx,top,width:bw*L.sx,height})){
    const px=v+'px';if(el.style[k]!==px)el.style[k]=px;
   }
  };
  for(const [id,rect] of Object.entries(L.controls))place(buttons[id],rect);
  for(const panel of optionPanels)place(panel,L.options);
  const activeEl=document.activeElement?.matches(':focus-visible')?document.activeElement:null;
  const current=root.querySelector('button[aria-pressed="true"][aria-controls]')?.id??'settings-screen';
  if(lastTab!==null&&current!==lastTab&&!reduce.matches){
   reveal=0;revealAt=performance.now();
  }
  lastTab=current;
  if(revealAt){
   const t=(performance.now()-revealAt)/180;
   if(t>=1){reveal=1;revealAt=0;}else reveal=easeOut(t);
  }
  if(current==='settings-screen'&&!optionArtRequested){optionArtRequested=true;loadOptionArt().then(redraw);}
  const b=root.getBoundingClientRect();
  const panel=optionPanels.find(e=>!e.hidden);
  const rows=panel?[...panel.querySelectorAll('button,label,a,#music-name,#music-context,.option-readout')]
   .filter(e=>e.getClientRects().length).map(e=>{
    const bb=e.getBoundingClientRect();
    return {text:e.textContent,box:[(bb.left-b.left)/L.sx,(bb.top-b.top)/L.sy,bb.width/L.sx,bb.height/L.sy],
     hover:e===hover,button:e.matches('button,label,a'),selected:e.getAttribute('aria-pressed')==='true',
     focus:e===activeEl||(e.tagName==='LABEL'&&e.htmlFor&&e.htmlFor===activeEl?.id)};
   }):[];
  const checked=root.querySelector('input[name="screen-mode"]:checked');
  const focused=activeEl?.closest('label[id]')?.id??activeEl?.id;
  const focusPart=hover?.id??focused;
  const chrome=settingsFocusFrame(wasm,current==='settings-screen'||focusPart==='settings-close'?focusPart:'');
  setStageTextMode(ctx,document.body.dataset.screenMode);
  ctx.setTransform(dw/w*L.sx,0,0,dh/h*L.sy,0,0);
  drawSettings(ctx,L,{tab:current,mode:checked?.value,rows,status:get('settings-status').textContent,
   focus:focused,reveal,
   keys:[1,2,3,4].map(i=>{const el=buttons['rebind-'+i];return {name:el.textContent,selected:el.getAttribute('aria-pressed')==='true'};}),
   timing:Object.keys(bars).map(id=>{const el=buttons[id];return {id,
    text:get(id+'-readout').textContent,ratio:Math.max(0,Math.min(1,(el.value-el.min)/(el.max-el.min)))};}),
  },chrome);
  if(revealAt)queue();
 }
 const obs=new MutationObserver(()=>{if(root.hidden)hover=null;else redraw();});
 obs.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,
  attributeFilter:['hidden','aria-pressed','disabled']});
 obs.observe(document.body,{attributes:true,attributeFilter:['data-phase','data-screen-mode']});
 const size=new ResizeObserver(redraw);size.observe(root);
 for(const panel of optionPanels)panel.addEventListener('scroll',queue,{passive:true});
 for(const type of ['focusin','focusout','input','change'])root.addEventListener(type,queue);
 root.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse')return;
  const next=e.target.closest('button,label,a,input[type=range]');if(next!==hover){hover=next;queue();}
 });
 root.addEventListener('pointerleave',()=>{hover=null;queue();});
 loadOriginalArt().then(redraw);
 onGlyphAssets(queue);loadGlyphAssets();
 Promise.all([document.fonts.load('16px MenuPixel'),document.fonts.load('16px MenuJapanese','画面')]).then(redraw,redraw);
 redraw();
}
