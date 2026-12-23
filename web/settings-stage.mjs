import {mountProfileMigration} from './profile-migration-stage.mjs';
import {bindReplayHeight} from './replay-webm.mjs';
import {clearGameDownloadCache} from './download-cache.mjs';
import {loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt,loadOptionArt} from './original-art.mjs';
import {audioPreferences,sfxTiming,SFX_OFFSET_MIN,SFX_OFFSET_MAX,SFX_OFFSET_STEP,normalizeSfxOffset} from './audio-preferences.mjs';
import {MIN_SCROLL_SPEED,MAX_SCROLL_SPEED,SCROLL_SPEED_STEP,normalizeScrollSpeed} from './playfield.mjs';
// Source: Re:LASER 2.17 OPTION.draw / OPTION.bar. Convert centered,
// Cartesian Scratch coordinates to the shared Canvas stage's top-left.
import {PICK_COLORS,NODE_CHROME,nodeLabel,glyph,focus,plainText,uiStageViewport} from './picker-stage.mjs';
// 389 authored units including the seven gaps: the right edge tracks the mode row.
const TABS=[['settings-screen','画面',35],['settings-touch','タッチ',43],['settings-display','表示',35],['settings-system','システム',49],['settings-files','音源',35],['settings-ui-style','スタイル',48],['settings-account','アカウント',58],['settings-resources','リソース',58]];
const MODES=[['scratch','4:3'],['native','フル']];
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
export function settingsLayout(w,h,mode='scratch',{safeBottomPx=0,safeTopPx=0}={}){
 const L=uiStageViewport(w,h,mode),{width,height,sy}=L;
 const dx=width-480;
 // Full on a taller-than-4:3 viewport keeps the authored 480-unit width and
 // receives extra height rather than width. Leave safe-area room under the
 // tab row and trim the right ends that otherwise touch the edge; other
 // authored anchors (including SFX OFFSET relative to SFX) stay put.
 const tall=mode==='native'&&height>360.5;
 const safeUnits=tall?Math.max(0,Number(safeBottomPx)||0)/sy:0;
 const safeTop=tall?Math.max(0,Number(safeTopPx)||0)/sy:0;
 const tabsY=tall?Math.max(303,height-35-22-safeUnits):303;
 // Full portrait keeps the authored 4:3 content box (y 35..285) only when
 // there is no extra height. Otherwise the scrollable/clipped option area
 // grows from the heading down to just above the bottom tab row; the rows
 // themselves keep their authored positions and pack to the top of that
 // area instead of spreading down it, so tall Full shows the same compact
 // layout as 4:3 with blank space below the last row.
 const contentTop=35+safeTop;
 const contentBottom=tall?Math.max(285,Math.max(303,tabsY)-18):285;
 // Every slider track ends on one shared right edge: the authored 4:3
 // edge (460) plus Full's extra width. The old per-bar lengths left the
 // OFFSET/SPEED edge 80 units past MUSIC/SFX, and the SFX OFFSET spur
 // ran past both; the tall-mode trims that papered over this are gone.
 const rightEdge=460+dx;
 const placedBars=Object.fromEntries(Object.entries(bars).map(([id,bar])=>{
  if(id==='option-sfx-offset')return [id,{...bar,x:rightEdge-50,length:100,y:bar.y}];
  const length=rightEdge-230;
  return [id,{...bar,x:230+length/2,length,y:bar.y}];
 }));
 const controls={'settings-close':[0,0,50,height]};
 for(const [id,{x,y,length}] of Object.entries(placedBars))controls[id]=[x-length/2-10,y-15,length+20,28];
 for(let i=0;i<4;i++)controls['rebind-'+(i+1)]=[120+50*i,120,40,40];
 // The screen-mode row carries its own heading, so its buttons start past
 // the heading and still end at the shared 11-unit right margin.
 const modeX0=150,modeRight=width-11,modeW=(modeRight-modeX0-10)/2;
 MODES.forEach(([value],i)=>{controls['option-mode-'+value]=[modeX0+i*(modeW+10),271,modeW,30];});
 // Keep the authored labels intact at 4:3; Full distributes only extra width.
 let tabX=80;
 for(const [id,,base] of TABS){
  const tabWidth=base+dx/TABS.length;
  controls[id]=[tabX,tabsY,tabWidth,35];tabX+=tabWidth+4;
 }
 return {...L,mode,tall,safeTop,controls,bars:placedBars,options:[78,contentTop,width-90,contentBottom-contentTop],
  headings:{game:20,voice:180},captionY:tall?tabsY-12:345};
}
export function roundedStroke(ctx,x1,x2,y,size,color){
 // A zero-length round-capped stroke is not painted by Canvas, so a pill
 // whose two cap centres coincide (a square button such as the 35-unit
 // tabs) must be drawn as a closed path instead of a stroke.
 if(!(x2>x1))return;
 ctx.strokeStyle=color;ctx.lineWidth=size;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(x1,y);ctx.lineTo(x2,y);ctx.stroke();
}
function dot(ctx,x,y,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();}
export function drawOptionButton(ctx,x,y,w,h,color){
 // Closed pill/circle path: same silhouette as the authored round-capped
 // stroke, including the square 35×35 tabs where x1 and x2 coincide.
 const radius=Math.min(w,h)/2;
 ctx.fillStyle=color;
 ctx.beginPath();
 ctx.moveTo(x+radius,y);
 ctx.arcTo(x+w,y,x+w,y+h,radius);
 ctx.arcTo(x+w,y+h,x,y+h,radius);
 ctx.arcTo(x,y+h,x,y,radius);
 ctx.arcTo(x,y,x+w,y,radius);
 ctx.closePath();
 ctx.fill();
}
function drawSlider(ctx,{x,y,length,label},part,width,full,flat){
 const paintSpan=(x1,x2,y,size,color)=>{
  if(flat){ctx.fillStyle=color;ctx.fillRect(x1,y-size/2,x2-x1,size);}
  else roundedStroke(ctx,x1,x2,y,size,color);
 };
 const {blue,white,side,active,ink:foreground='#fff'}=flat?NODE_CHROME:PICK_COLORS;
 const text=flat?nodeLabel:glyph;
 const left=x-length/2,right=left+length,marker=left+length*(part?.ratio??0);
 let lineLeft=left,lineRight=right,lineY=y-5,valueY=y+6,valueSize=8;
 if(label){
  paintSpan(left-30,right,y,25,blue);
  paintSpan(left-115,left-30,y,25,side);
  text(ctx,label,left-116+(flat?5:0),y,12,88);
 }else{
  // OPTION.draw jv/jx/jy and its titleless jA bar: a small side spur.
  // Pill, marker line, dot and value all share the spur's own span, so
  // nothing runs past the sliders' common right edge; the pill is thin
  // and sits 2 units low, so it clears the SFX pill on the row above.
  const spurLeft=left,spurRight=left+length;
  paintSpan(spurLeft,spurRight,y+2,16,white);
  paintSpan(spurLeft,spurRight,y+2,12,blue);
  // This game-only caption must not cross the SFX rail on the preceding row.
  text(ctx,'SFX OFFSET',left-19,y+2,8.25,95,'right',flat?foreground:ink);
  lineLeft=spurLeft;lineRight=spurRight;lineY=y-3;valueY=y+5;valueSize=10;
 }
 paintSpan(lineLeft,lineRight,lineY,4,flat?foreground:active);
 dot(ctx,marker,lineY,6,flat?foreground:active);dot(ctx,marker,lineY,4,white);
 text(ctx,part?.text,x,valueY,valueSize,110,'center',foreground);
}
// Focus/hover explanations for the screen tab, shown on the hint line in
// place of the short WASM caption. Units are ms, and each offset says
// which way + moves it.
const SETTINGS_EXPLANATIONS={
 'option-offset':'OFFSET：タイミングをms単位で調整。＋で判定が遅く、−で早くなります',
 'option-speed':'SPEED：ノートの流れる速さを調整します',
 'option-music':'MUSIC：曲の音量を調整します',
 'option-sfx':'SFX：効果音の音量を調整します',
 'option-sfx-offset':'SFX OFFSET：効果音のタイミングをms単位で調整。＋で遅く、−で早く',
 'rebind-1':'レーン1のキー：タップしてから新しいキーを押すと変更できます',
 'rebind-2':'レーン2のキー：タップしてから新しいキーを押すと変更できます',
 'rebind-3':'レーン3のキー：タップしてから新しいキーを押すと変更できます',
 'rebind-4':'レーン4のキー：タップしてから新しいキーを押すと変更できます',
 'option-mode-scratch':'4:3：元の画面比率で表示します',
 'option-mode-native':'フル：画面いっぱいに表示します',
};
export function drawSettings(ctx,L,state,chrome){
 const {width,height,controls}=L;
 const flat=state.uiStyle==='nodenote';
 const lineEnd=L.tall?width-16:width;
 const {blue,white,side,active}=flat?NODE_CHROME:PICK_COLORS;
 const inkColor=flat?NODE_CHROME.ink:ink;
 const text=flat?nodeLabel:glyph;
 const control=(x,y,w,h,selected,disabled=false)=>{
  const c=disabled?side:selected?active:blue;
  if(flat){ctx.fillStyle=c;ctx.fillRect(x,y,w,h);}
  else drawOptionButton(ctx,x,y,w,h,c);
 };
 ctx.fillStyle=white;ctx.fillRect(0,0,width,height);
 ctx.fillStyle=chrome.backActive?active:side;
 ctx.fillRect(0,0,chrome.railWidth,height);
 // WS4: the NODENOTE settings header is a dark ink band across the top.
 if(flat){ctx.fillStyle=NODE_CHROME.ink;ctx.fillRect(0,0,width,34);}
 drawOriginalArt(ctx,'back',25,height/2,chrome.backSize,{color:flat?inkColor:'#fff'});
 if(state.tab==='settings-screen'){
  // OPTION.draw starts the game and audio groups with their own costumes.
  // The group headings keep their authored rows in every mode.
  const gameY=L.headings?.game??20,voiceY=L.headings?.voice??180;
  drawOriginalArt(ctx,'option-game',80,gameY,300,{color:side});
  const audioX=78,audioHeadingY=voiceY;
  drawOriginalArt(ctx,'option-voice',audioX+5,audioHeadingY,400,{color:side});
  roundedStroke(ctx,100,lineEnd,gameY,4,side);
  roundedStroke(ctx,audioX+22,lineEnd,audioHeadingY,4,side);
  for(const [id,bar] of Object.entries(L.bars))drawSlider(ctx,bar,state.timing.find(part=>part.id===id),width,L.mode==='native',flat);
  const keysY=controls['rebind-1'][1];
  ctx.fillStyle=blue;ctx.fillRect(105,keysY-17.5,220,55);
  text(ctx,'KEYBINDS',120,keysY-9,9,198);
  for(let i=0;i<4;i++){
   const id='rebind-'+(i+1),[x,y,w,h]=controls[id], selected=state.keys[i]?.selected;
   if(selected){ctx.fillStyle=active;ctx.fillRect(x,y,w,h);}
   const name=state.keys[i]?.name??'',focused=chrome.focusedLane===i+1;
   const size=Array.from(name).length===1?(focused?chrome.keySize:32):14;
   text(ctx,name,x+w/2,y+h/2,size,36,'center',flat?inkColor:selected||focused?white:active);
  }
  // The timing group and the keybinds each carry one short note: which
  // way OFFSET moves the judgment, and that a key can be changed by
  // tapping it first. Both sit in the gaps between the authored rows.
  text(ctx,'＋にすると判定が遅くなり、−にすると早くなります',L.bars['option-speed'].x,93,7.5,260,'center',inkColor);
  text(ctx,'タップしてから新しいキーを押すと変更できます',215,168,7.5,220,'center',inkColor);
  // Existing browser-only modes are below the originals, not in their place.
  text(ctx,'画面モード',80,controls['option-mode-scratch'][1]+15,9,60,'left',inkColor);
  for(const [value,label] of MODES){
   const [x,y,w,h]=controls['option-mode-'+value],selected=state.mode===value;
   control(x,y,w,h,selected);
   text(ctx,label,x+w/2,y+h/2,10,w-15,'center',flat?inkColor:selected?white:ink);
  }
 } else {
  const topShift=L.tall?(L.safeTop??0):0;
  roundedStroke(ctx,101,lineEnd,27+topShift,4,side);
  // The heading starts clear of the left return band: left-aligned at the
  // content edge, or past the band when the band runs wider than that.
  // Headings use the same Japanese as the tabs, never the English the
  // tabs used to mix in.
  const heading=({'settings-touch':'タッチ','settings-display':'表示','settings-system':'システム','settings-account':'アカウント','settings-resources':'リソース','settings-ui-style':'スタイル'})[state.tab]??'音源';
  const headingX=Math.max(78,(chrome.railWidth??0)+10);
  text(ctx,heading,headingX,12+topShift,8.5,156,'left',flat?NODE_CHROME.white:inkColor);
  const [x,y,w,h]=L.options;
  ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  for(const row of state.rows){
   if(row.box[1]+row.box[3]<=y||row.box[1]>=y+h)continue;
   const [rx,ry,rw,rh]=row.box;
   if(row.button)control(rx+2,ry+2,rw-4,rh-4,row.hover||row.selected,row.disabled);
   if(row.link){
    // External links read in the system font, not the pixel glyphs: in
    // the 6x6 atlas '6' and 'G' are near-identical, so 'ZVA6' read as
    // 'ZVAG'. The arrow and underline say it opens a page; the text
    // itself stays the original's attribution (原作 Re:LASER / ZVA6).
    const label=row.text+' ↗';
    const linkColor=flat?inkColor:row.hover||row.selected?white:active;
    plainText(ctx,label,rx+12,ry+rh/2+1,11,rw-23,'left',linkColor);
    ctx.save();ctx.strokeStyle=linkColor;ctx.lineWidth=1;
    ctx.font='700 11px system-ui,-apple-system,"Noto Sans JP",sans-serif';
    const w=Math.min(ctx.measureText(label).width,rw-23);
    ctx.beginPath();ctx.moveTo(rx+12,ry+rh/2+8);ctx.lineTo(rx+12+w,ry+rh/2+8);ctx.stroke();ctx.restore();
   }else text(ctx,row.text,rx+12,ry+rh/2+1,11,rw-23,'left',flat?inkColor:row.hover||row.selected?white:ink);
   if(row.focus)focus(ctx,rx,ry,rw,rh);
  }
  ctx.restore();
  // A panel taller than its viewport is scrollable; show it with a slim
  // scrollbar at the content's right edge, or the bottom rows read as cut
  // off with no way to reach them.
  const scroll=state.scroll;
  if(scroll&&scroll.client>0&&scroll.height>scroll.client+1){
   const trackX=x+w-6,trackW=4;
   ctx.save();ctx.globalAlpha=.3;ctx.fillStyle=side;ctx.fillRect(trackX,y,trackW,h);ctx.restore();
   const thumbH=Math.max(24,h*scroll.client/scroll.height);
   const thumbY=y+(h-thumbH)*(scroll.top/Math.max(1,scroll.height-scroll.client));
   ctx.save();ctx.fillStyle=flat?NODE_CHROME.active:active;ctx.fillRect(trackX,thumbY,trackW,thumbH);ctx.restore();
  }
 }
 for(const [id,label] of TABS){
  const [x,y,w,h]=controls[id];
  control(x,y,w,h,state.tab===id);
  // The flat skin's system font runs wider than the pixel glyphs; shrink the
  // label a little instead of showing an ellipsis inside a nav pill.
  let size=flat?10.5:11;
  if(flat){
   ctx.save();ctx.font='700 '+size+'px system-ui,sans-serif';
   while(size>8&&ctx.measureText(label).width>w-8){size=Math.max(8,Math.round((size-.25)*100)/100);ctx.font='700 '+size+'px system-ui,sans-serif';}
   ctx.restore();
  }
  text(ctx,label,x+w/2,y+h/2,size,w-8,'center',flat?inkColor:state.tab===id?white:ink);
 }
 const region=controls[state.focus];
 if(region)focus(ctx,...region);
 // The hint line sits below the content in 4:3; in tall Full it rides just
 // above the bottom tab row instead of floating mid-stage.
 const captionY=L.captionY??345;
 const explanation=state.captionId?SETTINGS_EXPLANATIONS[state.captionId]:null;
 if(state.status)text(ctx,state.status,276,captionY,10,396,'center',inkColor);
 else if(explanation)text(ctx,explanation,chrome.captionX??276,captionY,10,425,'center',flat?inkColor:active);
 else if(chrome.caption)text(ctx,chrome.caption,chrome.captionX,captionY,captionSize,425,'center',flat?inkColor:active);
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
  description.textContent=armed?'本体のキャッシュを削除して再起動します。':'キャッシュだけを削除します。譜面・記録・設定は消えません。';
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
export function mountSettingsStage(root,canvas,getWasm,{getProfileSources}={}){
 const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)return;
 const get=id=>root.querySelector('#'+id);
 const optionPanels=[...root.querySelectorAll('.settings-panel.options')];
 bindCacheRestart(get);
 if(getProfileSources)mountProfileMigration(get('settings-system-panel'),getProfileSources);
 bindReplayHeight(get('option-replay-video'));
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
  get('option-sfx-offset-readout').textContent=(value>0?'+'+value:String(value))+' ms';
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
 function queue(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;redraw();});}}
 function redraw(){
  if(root.hidden)return;
  const wasm=getWasm?.();if(!wasm?.settings_focus_frame)return;
  const w=root.clientWidth,h=root.clientHeight;if(!w||!h)return;
  const style=getComputedStyle(root);
  const safeBottom=parseFloat(style.getPropertyValue('--settings-safe-bottom'))||0;
  const safeTop=parseFloat(style.getPropertyValue('--settings-safe-top'))||0;
  const L=liveLayout=settingsLayout(w,h,document.body.dataset.screenMode,{safeBottomPx:safeBottom,safeTopPx:safeTop});
  const scale=Math.min(window.devicePixelRatio||1,2);
  const dw=Math.round(w*scale),dh=Math.round(h*scale);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const coarse=window.matchMedia('(pointer: coarse)').matches;
  if(L.mode==='native')root.style.setProperty('--settings-unit',L.sx+'px');
  else root.style.removeProperty('--settings-unit');
  const place=(el,[x,y,bw,bh])=>{if(!el)return;
   const minKeyTarget=coarse&&el.id.startsWith('rebind-')?(L.mode==='native'?66*L.sy:44):0;
   const height=Math.max(bh*L.sy,minKeyTarget);
   const top=L.py+y*L.sy-(height-bh*L.sy)/2;
   for(const [k,v] of Object.entries({left:L.px+x*L.sx,top,width:bw*L.sx,height})){
    const px=v+'px';if(el.style[k]!==px)el.style[k]=px;
   }
  };
  for(const [id,rect] of Object.entries(L.controls))place(buttons[id],rect);
  for(const panel of optionPanels)place(panel,L.options);
  const activeEl=document.activeElement?.matches(':focus-visible')?document.activeElement:null;
  const current=root.querySelector('button[aria-pressed="true"][aria-controls]')?.id??'settings-screen';
  if(current==='settings-screen'&&!optionArtRequested){optionArtRequested=true;loadOptionArt().then(redraw);}
  const b=root.getBoundingClientRect();
  const panel=optionPanels.find(e=>!e.hidden);
  const rows=panel?[...panel.querySelectorAll('button,label,a,#music-name,#music-context,.option-readout')]
   .filter(e=>e.getClientRects().length).map(e=>{
    const bb=e.getBoundingClientRect();
    return {text:e.textContent,box:[(bb.left-b.left-L.px)/L.sx,(bb.top-b.top-L.py)/L.sy,bb.width/L.sx,bb.height/L.sy],
     hover:e===hover,disabled:e.disabled===true,button:e.matches('button,label,a'),link:e.tagName==='A',
     selected:e.getAttribute('aria-pressed')==='true',
     focus:e===activeEl||(e.tagName==='LABEL'&&e.htmlFor&&e.htmlFor===activeEl?.id)};
   }):[];
  const checked=root.querySelector('input[name="screen-mode"]:checked');
  const focused=activeEl?.closest('label[id]')?.id??activeEl?.id;
  const focusPart=hover?.id??focused;
  const chrome=settingsFocusFrame(wasm,current==='settings-screen'||focusPart==='settings-close'?focusPart:'');
  setStageTextMode(ctx,document.body.dataset.screenMode);
  ctx.setTransform(dw/w,0,0,dh/h,0,0);
  ctx.fillStyle=white;ctx.fillRect(0,0,w,h);
  ctx.translate(L.px,L.py);ctx.scale(L.sx,L.sy);
  drawSettings(ctx,L,{tab:current,mode:checked?.value,rows,status:get('settings-status').textContent,
   focus:focused,captionId:focusPart,scroll:panel?{top:panel.scrollTop,height:panel.scrollHeight,client:panel.clientHeight}:null,uiStyle:document.body.dataset.uiStyle,
   keys:[1,2,3,4].map(i=>{const el=buttons['rebind-'+i];return {name:el.textContent,selected:el.getAttribute('aria-pressed')==='true'};}),
   timing:Object.keys(bars).map(id=>{const el=buttons[id];return {id,
    text:get(id+'-readout').textContent,ratio:Math.max(0,Math.min(1,(el.value-el.min)/(el.max-el.min)))};}),
  },chrome);
 }
 const obs=new MutationObserver(()=>{if(root.hidden)hover=null;else redraw();});
 obs.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,
  attributeFilter:['hidden','aria-pressed','disabled']});
 obs.observe(document.body,{attributes:true,attributeFilter:['data-phase','data-screen-mode','data-ui-style']});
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
