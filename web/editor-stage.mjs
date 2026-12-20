import {mountEditorExport} from './editor-export-ui.mjs';
import {mountEditorMods} from './editor-mod-stage.mjs';
import {openChartEdit,editorCell,EDIT_GRID,EDIT_DIVISIONS,snapBeat} from './editor-model.mjs';
import {drawOriginalArt,loadEditorArt,loadOptionArt} from './original-art.mjs';
import {glyph,stageViewport} from './picker-stage.mjs';

const blue='#6666ff',grey='#aaa',grid=EDIT_GRID;
const palette=Object.freeze({background:'#fff',panel:'#eee',accent:blue,soft:grey,subgrid:'#ddd'});
const MIN_ZOOM=10,MAX_ZOOM=1000;
const boundedDistance=value=>Number.isFinite(value)?Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,value)):grid.distance;
const originalDock={back:[10,10,40,40],save:[50,10,40,40],move:[90,10,40,40],recording:[132,10,34,40],mods:[168,10,30,40],
 zoom:[40,230,120,28],snap:[40,258,120,28],
 note:[10,315,40,40],earlier:[445,284,34,34],later:[445,322,34,34],
 grid:[240,0,200,360],outside:[0,0,480,360],discard:[160,145,70,70],confirm:[250,145,70,70]};
// One layout drives the canvas, its real controls and pointer coordinates.
export function editorViewport(w,h,screenMode,distance=grid.distance){
 const stage=stageViewport(w,h,screenMode),zoom=boundedDistance(distance);
 if(screenMode!=='native')return {
  width:480,height:360,px:(w-480*stage.sx)/2,py:(h-360*stage.sy)/2,
  sx:stage.sx,sy:stage.sy,dock:originalDock,
  grid:{...grid,top:0,height:360,distance:zoom},
  title:[14,79,212],difficulty:[14,102,212],status:[10,294,214],recordingLabel:[14,126,212],
  tools:[0,10,239,40],noteBox:[0,315,143,40],dialog:[115,105,250,150],exportBox:[200,10,40,40],
 };
 // Uniform scaling retains icon proportions. Native reflows the tools around
 // the expanded lanes instead of stretching the original 480×360 composition.
 const sx=Math.max(1,Math.min(1.6,stage.sx)),width=w/sx,height=h/sx;
 const portrait=w<h,pad=8,touch=44,rail=52;
 const left=portrait?34:Math.max(152,Math.min(width*.32,220));
 const columns=Math.max(1,Math.min(7,Math.floor((width-pad*2)/touch)));
 const extraToolbar=portrait?(Math.ceil(7/columns)-1)*touch:0;
 const toolbarSlot=n=>[pad+n%columns*touch,pad+Math.floor(n/columns)*touch,touch,touch];
 const top=portrait?174+extraToolbar:52,bottom=height;
 const pitch=Math.max(1,(width-left-rail)/4);
 const dock={
  back:portrait?toolbarSlot(0):[pad,pad,touch,touch],
  save:portrait?toolbarSlot(1):[pad+touch,pad,touch,touch],
  move:portrait?toolbarSlot(2):[pad+touch*2,pad,touch,touch],
  recording:portrait?toolbarSlot(4):[pad+touch,height-touch-pad,touch,touch],
  mods:portrait?toolbarSlot(5):[pad+touch*2,height-touch-pad,touch,touch],
  note:portrait?toolbarSlot(3):[pad,height-touch-pad,touch,touch],
  zoom:portrait?[pad,130+extraToolbar,(width-pad*3)/2,touch]:[left+pad,4,(width-left-rail-pad*3)/2,touch],
  snap:portrait?[(width+pad)/2,130+extraToolbar,(width-pad*3)/2,touch]:[left+(width-left-rail+pad)/2,4,(width-left-rail-pad*3)/2,touch],
  earlier:[width-touch-pad,height-touch*2-pad,touch,touch],
  later:[width-touch-pad,height-touch-pad,touch,touch],
  grid:[left,top,pitch*4,Math.max(1,bottom-top)],
  outside:[0,0,width,height],
 };
 const dialogW=Math.min(250,width-pad*2),dialogX=(width-dialogW)/2,dialogY=(height-150)/2;
 Object.assign(dock,{discard:[width/2-80,dialogY+40,70,70],confirm:[width/2+10,dialogY+40,70,70]});
 return {
  width,height,px:0,py:0,sx,sy:sx,dock,grid:{...grid,x:left,y:bottom-30,pitch,top,height:bottom-top,distance:zoom},
  title:portrait?[pad,74+extraToolbar,width-pad*2]:[pad,78,left-pad*2],
  difficulty:portrait?[pad,96+extraToolbar,width-pad*2]:[pad,100,left-pad*2],
  recordingLabel:portrait?[pad,113+extraToolbar,width-pad*2]:[pad,124,left-pad*2],
  status:portrait?[pad,126+extraToolbar,width-pad*2]:[pad,height-touch-pad-20,left-pad*2],
  tools:[0,pad,portrait?pad+touch*columns:left-8,touch+extraToolbar],
  noteBox:portrait?null:[0,height-touch-pad,Math.min(145,left-8),touch],
  dialog:[dialogX,dialogY,dialogW,150],exportBox:portrait?toolbarSlot(6):[pad,148,72,touch],
 };
}
export function editorViewportCell(layout,x,y,base=0,divide=grid.divide){
 const [left,top,width,height]=layout.dock.grid;
 if(x<left||x>=left+width||y<top||y>=top+height)return null;
 const {y:line,pitch,distance}=layout.grid;
 // Keep the authored beat scale; only the field occupies a different space.
 return editorCell(grid.x+(x-left)/pitch*grid.pitch,grid.y+(y-line)*grid.distance/distance,base,divide);
}
const color=(ctx,text,x,y,size,max,fill='#fff',align='left')=>glyph(ctx,text,x,y,size,max,align,fill);
export function mountChartEditor(root){
 const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false});
 const heading=root.querySelector('h2'),live=root.querySelector('[role=status]'),modal=root.querySelector('[role=dialog]');
 const exportDetails=root.querySelector('[data-editor-export]'),exportTrigger=exportDetails.querySelector('summary');
 const recordingInput=root.querySelector('#chart-editor-recording-file'),recordingName=root.querySelector('#chart-editor-recording-name');
 const buttons=Object.fromEntries([...root.querySelectorAll('[data-tool]')].map(el=>[el.dataset.tool,el]));
 let working=null,settings=null,geometry=null,view=null,dragging=null,keyboardMove=null,current=null;
 let base=0,divide=grid.divide,distance=grid.distance,mode='note',confirming=false,saving=false,changed=false;
 const snap=buttons.snap,zoom=buttons.zoom;
 zoom.min=String(Math.sqrt(MIN_ZOOM));zoom.max=String(Math.sqrt(MAX_ZOOM));
 let selectedRecording=null,activeRecordingName='',recordingJob=null;
 const dirty=()=>Boolean(working?.dirty||selectedRecording);
 const setStatus=text=>{if(live.textContent!==text)live.textContent=text;};
 const modPanel=mountEditorMods(root.querySelector('.editor-mods'),{
  getChart:()=>working,changed(){changed=true;setStatus('');paint();},onClose(){paint();buttons.mods.focus({preventScroll:true});},
 });
 const exportUi=mountEditorExport(root,{
  run(format,options){
   if(!working||confirming||saving||recordingJob||modPanel.visible||!settings?.export)
    throw Error('いまは譜面を書き出せません。');
   return settings.export(format,working.value(),{...options,recording:selectedRecording});
  },
  report(text){setStatus(text);paint();}
 });
 const position=(el,[x,y,w,h])=>{
  const {px,py,sx,sy}=geometry;
  Object.assign(el.style,{left:px+x*sx+'px',top:py+y*sy+'px',width:w*sx+'px',height:h*sy+'px'});
 };
 const limit=()=>Math.min(9998,working.notes.reduce((peak,n)=>Math.max(peak,n.beat),0)+16);
 function shift(beats){
  if(!working||confirming||saving)return;
  base=Math.min(limit(),Math.max(0,snapBeat(base+beats,divide)));current=null;paint();
 }
 function edit(action){
  if(!working||saving||confirming)return;
  try{if(action()){changed=true;setStatus('');}}
  catch(e){setStatus(e.message);}
  paint();
 }
 function ico(key,name,active=false){
  const [x,y,w,h]=geometry.dock[key];
  drawOriginalArt(ctx,name,x+w/2,y+h/2,400,{color:active||buttons[key].matches(':focus-visible')?blue:grey});
 }
 function layout(){
  const w=root.clientWidth,h=root.clientHeight;
  if(!w||!h)return;
  const screenMode=document.body.dataset.screenMode;
  const dpr=Math.min(devicePixelRatio||1,2),dw=Math.round(w*dpr),dh=Math.round(h*dpr);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  geometry=editorViewport(w,h,screenMode,distance);
  const {px,py,sx,sy,dock}=geometry;
  ctx.setTransform(dw/w,0,0,dh/h,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
  ctx.translate(px,py);ctx.scale(sx,sy);
  for(const [tool,r] of Object.entries(dock))position(buttons[tool],r);
  for(const range of [snap,zoom])range.style.setProperty('--range-handle',14*sx+'px');
  position(exportDetails,geometry.exportBox);
  exportDetails.style.setProperty('--export-right-space',w-px-geometry.exportBox[0]*sx-4+'px');
  exportDetails.style.setProperty('--export-below-space',Math.max(44,h-py-(geometry.exportBox[1]+geometry.exportBox[3])*sy-4)+'px');
 }
 function paint(){
  if(!working||root.hidden||!ctx)return;
  layout();if(!geometry)return;
  modal.hidden=!confirming;
  const hideExport=confirming||saving||Boolean(recordingJob)||modPanel.visible||!settings.export;
  if(hideExport&&!exportDetails.hidden)exportDetails.open=false;
  exportDetails.hidden=hideExport;
  const exportOpen=exportDetails.open;
  exportUi.paint(palette);
  for(const id of ['back','save','move','note','earlier','later','grid','mods'])buttons[id].disabled=confirming||saving||modPanel.visible||exportOpen;
  buttons.recording.disabled=confirming||saving||modPanel.visible||exportOpen||!settings.validateRecording;
  buttons.save.disabled||=Boolean(recordingJob);
  snap.disabled=zoom.disabled=confirming||saving||modPanel.visible||exportOpen;
  for(const id of ['outside','discard','confirm'])buttons[id].disabled=saving;
  buttons.confirm.disabled||=Boolean(recordingJob);
  buttons.note.setAttribute('aria-pressed',String(mode==='note'));
  buttons.move.setAttribute('aria-pressed',String(mode==='move'));
  const {width,height,grid:fieldGrid,dock,title,difficulty,status,tools,noteBox,dialog}=geometry;
  const {x:left,top,pitch,distance:spacing}=fieldGrid;
  ctx.save();
  ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
  const yAt=beat=>fieldGrid.y-(beat-base)*spacing;
  ctx.fillStyle='#eee';ctx.fillRect(...tools);if(noteBox)ctx.fillRect(...noteBox);
  for(let i=0;i<=4;i++){
   ctx.fillStyle=grey;ctx.fillRect(left+i*pitch-1,top,2,fieldGrid.height);
  }
  const first=Math.floor((base+(fieldGrid.y-height)/spacing)*divide),last=Math.ceil((base+(fieldGrid.y-top)/spacing)*divide);
  for(let tick=first;tick<=last;tick++){
   const y=yAt(tick/divide),measure=tick%divide===0;
   if(y<top||y>=height)continue;
   ctx.fillStyle=measure?grey:'#ddd';ctx.fillRect(left-(measure?10:5),y,measure?10:5,measure?2:1);
   if(measure)color(ctx,String(tick/divide),left-12,y,8,39,grey,'right');
  }
  ctx.fillStyle='#0001';ctx.fillRect(left,fieldGrid.y,pitch*4,3);
  const xAt=n=>left+(n.lane-.5)*pitch;
  ctx.save();ctx.beginPath();ctx.rect(...dock.grid);ctx.clip();
  ctx.strokeStyle=blue;ctx.lineWidth=2;
  for(const [a,b] of working.connections){
   const y1=yAt(a.beat),y2=yAt(b.beat);
   if(Math.min(y1,y2)>height||Math.max(y1,y2)<top)continue;
   ctx.beginPath();ctx.moveTo(xAt(a),y1);ctx.lineTo(xAt(b),y2);ctx.stroke();
  }
  for(const n of working.notes){
   const y=yAt(n.beat);if(y<top-12||y>height+12)continue;
   const half=Math.max(2,n.width*pitch/2-1);
   ctx.fillStyle=n===keyboardMove?'#2222aa':working.protectedNote(n)?'#8888dd':blue;
   ctx.fillRect(xAt(n)-half,y-(n===keyboardMove?3:2),half*2,n===keyboardMove?6:4);
  }
  if(buttons.grid.matches(':focus-visible')){
   ctx.strokeStyle=blue;ctx.lineWidth=2;ctx.strokeRect(left+1,top+1,pitch*4-2,fieldGrid.height-2);
  }
  if(current){
   ctx.globalAlpha=.45;ctx.fillStyle=blue;ctx.fillRect(xAt(current)-pitch/2+1,yAt(current.beat)-2,pitch-2,4);ctx.globalAlpha=1;
  }
  ctx.restore();
  ico('back','back');ico('save','editor-save');ico('move','editor-move',mode==='move');ico('note','editor-note',mode==='note');
  if(!buttons.recording.hidden){
   const [x,y,w,h]=dock.recording;
   drawOriginalArt(ctx,'option-voice',x+w/2,y+h/2,300,{color:selectedRecording||buttons.recording.matches(':focus-visible')?blue:grey});
   color(ctx,selectedRecording?.name||activeRecordingName,geometry.recordingLabel[0],geometry.recordingLabel[1],9,geometry.recordingLabel[2],grey);
  }
  {
   const [x,y,w,h]=dock.mods;
   color(ctx,'Mod',x+w/2,y+h/2,10,w,buttons.mods.matches(':focus-visible')?blue:grey,'center');
  }
  if(!hideExport){
   const [x,y,w,h]=geometry.exportBox,cx=x+w/2,cy=y+h/2;
   const active=exportOpen||exportTrigger.matches(':hover,:focus-visible');
   ctx.fillStyle=active?blue:palette.panel;ctx.fillRect(x+1,y+1,w-2,h-2);
   ctx.strokeStyle=active?'#fff':blue;ctx.lineWidth=1.7;ctx.lineJoin='round';ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(cx-7,cy+2);ctx.lineTo(cx-7,cy+6);ctx.lineTo(cx+7,cy+6);
   ctx.lineTo(cx+7,cy+2);ctx.moveTo(cx,cy+2);ctx.lineTo(cx,cy-7);ctx.moveTo(cx-3.5,cy-3.5);
   ctx.lineTo(cx,cy-7);ctx.lineTo(cx+3.5,cy-3.5);ctx.stroke();
   if(exportTrigger.matches(':focus-visible')){ctx.strokeStyle=blue;ctx.strokeRect(x+.5,y+.5,w-1,h-1);}
  }
  for(const [id,label] of [['zoom','Zoom ×'+Number((distance/grid.distance).toFixed(3))],['snap','Grid 1/'+divide]]){
   const [x,y,w,h]=dock[id],el=buttons[id],tint=el.disabled?grey:blue;
   const fraction=(+el.value-(+el.min))/(+el.max-(+el.min)),left=x+7,right=x+w-7,cy=y+h*.68;
   color(ctx,label,x+2,y+h*.20,9,w-4,tint);
   ctx.fillStyle=grey;ctx.fillRect(left,cy-1,right-left,2);
   ctx.fillStyle=tint;ctx.beginPath();ctx.arc(left+fraction*(right-left),cy,4,0,Math.PI*2);ctx.fill();
   if(el.matches(':focus-visible')){ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  color(ctx,view.title,title[0],title[1],12,title[2],blue);
  color(ctx,view.difficulty,difficulty[0],difficulty[1],10,difficulty[2],grey);
  for(const [id,char] of [['earlier','▲'],['later','▼']]){
   const [x,y,w,h]=dock[id];color(ctx,char,x+w/2,y+h/2,11,20,blue,'center');
  }
  const [saveX,saveY,saveW,saveH]=dock.save;
  if(changed||saving)color(ctx,saving?'…':dirty()?'not saved':'saved!',saveX+saveW/2,saveY+saveH+5,8,60,blue,'center');
  if(live.textContent)color(ctx,live.textContent,status[0],status[1],10,status[2],blue);
  if(confirming){
   ctx.fillStyle='#0003';ctx.fillRect(0,0,width,height);
   ctx.fillStyle='#eee';ctx.fillRect(...dialog);
   ctx.strokeStyle=grey;ctx.lineWidth=2;ctx.strokeRect(dialog[0]+1,dialog[1]+1,dialog[2]-2,dialog[3]-2);
   ico('discard','editor-home');ico('confirm','editor-save');
  }
  ctx.restore();
 }
 function xy(e){
  if(!geometry)return null;
  const r=root.getBoundingClientRect(),{px,py,sx,sy}=geometry;
  const x=(e.clientX-r.left-px)/sx,y=(e.clientY-r.top-py)/sy;
  return editorViewportCell(geometry,x,y,base,divide);
 }
 function selectMode(value){
  mode=value;dragging=null;keyboardMove=null;setStatus('');paint();
 }
 function askBack(){
  if(!working||saving)return;
  if(confirming){confirming=false;paint();buttons.back.focus({preventScroll:true});return;}
  if(!dirty()){settings.close();return;}
  confirming=true;paint();buttons.confirm.focus({preventScroll:true});
 }
 async function save(){
  if(!working||saving||recordingJob||!dirty())return;
  saving=true;setStatus('');paint();
  try{
   await settings.save(working.value(),{recording:selectedRecording});
   if(selectedRecording){activeRecordingName=selectedRecording.name;selectedRecording=null;}
   working.saved();confirming=false;
   setStatus('');
  }catch(err){setStatus(err.message||'Mapを保存できませんでした。');}
  finally{saving=false;paint();(confirming?buttons.confirm:buttons.save).focus({preventScroll:true});}
 }
 Object.assign(buttons.back,{onclick:askBack});
 buttons.save.onclick=save;buttons.confirm.onclick=save;
 buttons.recording.onclick=()=>recordingInput.click();
 recordingInput.addEventListener('change',async()=>{
  const file=recordingInput.files?.[0];recordingInput.value='';
  if(!file||!settings?.validateRecording||confirming||saving)return;
  const job={};recordingJob=job;setStatus('音源を読み込み中…');paint();
  try{
   await settings.validateRecording(file);
   if(recordingJob!==job)return;
   selectedRecording=file;changed=true;
   recordingName.textContent=file.name;setStatus('');
  }catch(error){if(recordingJob===job)setStatus(error.message||'音源を読み込めませんでした。');}
  finally{if(recordingJob===job){recordingJob=null;paint();}}
 });
 buttons.discard.onclick=()=>{if(!saving)settings.close();};buttons.outside.onclick=askBack;
 buttons.move.onclick=()=>selectMode('move');buttons.note.onclick=()=>selectMode('note');
 buttons.mods.onclick=()=>{modPanel.show();paint();};
 buttons.earlier.onclick=()=>shift(-1);buttons.later.onclick=()=>shift(1);
 snap.oninput=()=>{
  const next=+snap.value;if(!EDIT_DIVISIONS.includes(next))return;
  divide=next;snap.setAttribute('aria-valuetext','1/'+divide+' 拍');
  if(current)current={...current,beat:snapBeat(current.beat,divide)};dragging=null;paint();
 };
 zoom.oninput=()=>{
  distance=boundedDistance(Number(zoom.value)**2);zoom.setAttribute('aria-valuetext',Number((distance/grid.distance).toFixed(3))+' 倍');dragging=null;paint();
 };
 // Native AT can activate the focused grid without synthesizing a pointer.
 const field=buttons.grid;
 function editAtCursor(){
  const cell=current??{beat:base,lane:1};current=cell;
  edit(()=>{
   if(mode!=='move')return working.toggle(cell.beat,cell.lane);
   if(keyboardMove){const selected=keyboardMove;keyboardMove=null;return working.move(selected,cell.beat,cell.lane);}
   keyboardMove=working.at(cell.beat,cell.lane);return false;
  });
 }
 field.addEventListener('click',e=>{if(e.detail===0&&working)editAtCursor();});

 field.addEventListener('pointerdown',e=>{
  if(!working||!e.isPrimary||e.button!==0||saving||confirming)return;
  const cell=xy(e);if(!cell)return;
  current=cell;
  dragging={id:e.pointerId,note:mode==='move'?working.at(cell.beat,cell.lane):null};
  field.focus({preventScroll:true});field.setPointerCapture(e.pointerId);paint();
 });
 field.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'||dragging?.id===e.pointerId){current=xy(e);paint();}});
 field.addEventListener('pointerleave',()=>{if(!dragging){current=null;paint();}});
 field.addEventListener('pointerup',e=>{
  if(dragging?.id!==e.pointerId)return;
  const event=dragging,cell=xy(e);dragging=null;current=cell;
  if(!cell){paint();return;}
  edit(()=>{
   if(mode!=='move')return working.toggle(cell.beat,cell.lane);
   if(e.pointerType==='touch'){
    if(event.note&&(event.note.beat!==cell.beat||event.note.lane!==cell.lane)){
     keyboardMove=null;return working.move(event.note,cell.beat,cell.lane);
    }
    if(keyboardMove){
     const selected=keyboardMove;keyboardMove=null;return working.move(selected,cell.beat,cell.lane);
    }
    keyboardMove=event.note;return false;
   }
   return working.move(event.note,cell.beat,cell.lane);
  });
 });
 for(const type of ['pointercancel','lostpointercapture'])field.addEventListener(type,e=>{if(dragging?.id===e.pointerId){dragging=null;current=null;paint();}});
 root.addEventListener('wheel',e=>{
  if(working&&!confirming&&!modPanel.visible&&!exportDetails.open&&!exportDetails.contains(e.target)&&!e.target.closest('input[type=range]')){e.preventDefault();shift(Math.sign(e.deltaY));}
 },{passive:false});
 root.addEventListener('keydown',e=>{
  if(!working||e.isComposing||modPanel.visible||exportDetails.contains(e.target)||e.target.closest('input[type=range]'))return;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(exportDetails.open)exportUi.close();else askBack();return;}
  if(confirming&&e.key==='Tab'){
   e.preventDefault();
   if(!saving)(document.activeElement===buttons.confirm?buttons.discard:buttons.confirm).focus({preventScroll:true});
   return;
  }
  if(confirming||saving)return;
  if(e.key==='w'||e.key==='s'){e.preventDefault();shift(e.key==='w'?1:-1);return;}
  if(e.target!==field)return;
  const cell=current??{beat:base,lane:1};
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){
   const beat=Math.min(10000,Math.max(0,snapBeat(cell.beat+(e.key==='ArrowUp'?1/divide:-1/divide),divide)));current={...cell,beat};
   if(beat>base+Math.max(0,(geometry.grid.y-geometry.grid.top)/geometry.grid.distance-.5/divide))base=Math.min(limit(),base+1);
   else if(beat<base)base=Math.max(0,base-1);
  }else if(e.key==='ArrowLeft'||e.key==='ArrowRight')current={...cell,lane:Math.min(4,Math.max(1,cell.lane+(e.key==='ArrowRight'?1:-1)))};
  else if(e.key==='Enter'||e.key===' '){
   if(!e.repeat)editAtCursor();
  }else return;
  e.preventDefault();
  if(current)field.setAttribute('aria-label','4レーンのMapグリッド · '+current.lane+'レーン · '+current.beat+'拍');
  paint();
 });
 exportDetails.addEventListener('toggle',paint);
 for(const e of ['focus','blur','pointerenter','pointerleave'])exportTrigger.addEventListener(e,()=>queueMicrotask(paint));
 for(const event of ['focusin','focusout'])root.addEventListener(event,paint);
 new ResizeObserver(paint).observe(root);
 return {
  open(chart,callbacks){
   exportUi.reset();working=openChartEdit(chart);view=chart;settings=callbacks;changed=false;base=0;divide=grid.divide;distance=grid.distance;mode='note';
   snap.value=String(divide);snap.setAttribute('aria-valuetext','1/'+divide+' 拍');
   zoom.value=String(Math.sqrt(distance));zoom.setAttribute('aria-valuetext','1 倍');
   confirming=false;saving=false;current=null;dragging=null;keyboardMove=null;setStatus('');
   field.setAttribute('aria-label','4レーンのMapグリッド');
   selectedRecording=null;recordingJob=null;activeRecordingName=settings.recordingName??'';
   recordingName.textContent=activeRecordingName;buttons.recording.hidden=!settings.validateRecording;
   heading.textContent=chart.title+' / '+chart.difficulty;root.hidden=false;
   loadEditorArt().then(paint);
   if(!buttons.recording.hidden)loadOptionArt().then(paint);
   paint();heading.focus({preventScroll:true});
  },
  hide(){modPanel.hide();exportUi.reset();working=null;settings=null;selectedRecording=null;recordingJob=null;root.hidden=true;},
 };
}
