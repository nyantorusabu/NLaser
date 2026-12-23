import {setStageTextMode} from './glyph-stage.mjs';
import {mountEditorPanels,detectBpmFromPeaks,sheetHeightForDetent} from './editor-panels.mjs';
import {readModSource} from './mod-sources.mjs';
import {openChartEdit,editorCell,EDIT_GRID,EDIT_DIVISIONS,snapBeat,magnetSnapBeat,magnetResidualMs,dragReadoutBeatText,parseNoteClipboard,serializeNoteClipboard,classicEventTracks,parseEventRow} from './editor-model.mjs';
import {createStylePreferences} from './style-preferences.mjs';
import {drawOriginalArt,loadEditorArt,loadOptionArt} from './original-art.mjs';
import {glyph,uiStageViewport} from './picker-stage.mjs';
import {drawNodeThumbnail} from './nodenote-style.mjs';
import {craftPanelPresetForTool} from './nodenote-craft.mjs';
import {guideLinkIndex,guideLinkTokens} from './guide-links.mjs';
import {createBeatClock} from './playback-clock.mjs';
import {beatToMs,waveformBucketAt,createAudioLoadState,nextAudioLoadState,clampWaveformOpacity,waveformAlpha} from './editor-waveform.mjs';
import {saveIndicatorLabel,autosaveBackupKey,autosaveJournalKey,createGestureAutosave,writeAutosaveBackup,readAutosaveBackup,parseAutosaveBackup} from './editor-autosave.mjs';
import {checkChart} from './editor-checks.mjs';
import {audioPreferences} from './audio-preferences.mjs';

const grid=EDIT_GRID;
// Original left panel (main/apF): distance slider m@ is sqrt(10)..sqrt(1000),
// stores its square (bs,), and shows distance / 90 (bs#). div (ap@) is integer 1..16.
const MIN_ZOOM=10,MAX_ZOOM=1000;
const boundedDistance=value=>Number.isFinite(value)?Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,value)):grid.distance;
const authored=Object.freeze({background:'#fff',panel:'#eee',accent:'#6666ff',soft:'#aaa',subgrid:'#ddd',head:'#8888dd',chosen:'#2222aa',ghost:'#6666ff25',graph:false,ink:'#232064',line:'#c8c8d8'});
// NODENOTE 1.0.2 editor palette: #262626 edit area, #f7f9fa window chrome,
// #333/#555 grid, #ff4d55 highlight, #88ddff accent and white outlines.
const node=Object.freeze({background:'#262626',panel:'#f7f9fa',accent:'#88ddff',soft:'#a3a3a1',subgrid:'#333333',head:'#ffdd88',chosen:'#ff4d55',ghost:'#88ddff33',graph:true,ink:'#262626',line:'#555555'});
export const stylePalette=style=>style==='nodenote'?node:authored;
// The inspector dock sits beside the chart and reserves its own strip; it is
// never a screen-covering modal. Portrait phones get a bottom dock, wider
// screens a right-hand dock.
export function editorDockBounds(w,h){
 if(!(w>0&&h>0))return null;
 if(h>=w){
  const dh=Math.round(Math.max(240,Math.min(h*.36,400)));
  return {x:0,y:h-dh,w,h:dh,side:'bottom'};
 }
 const dw=Math.round(Math.max(280,Math.min(w*.34,400)));
 return {x:w-dw,y:0,w:dw,h,side:'right'};
}
const originalDock={back:[10,10,40,40],save:[50,10,40,40],move:[90,10,40,40],recording:[132,10,34,40],mods:[168,10,30,40],
 undo:[10,145,40,40],redo:[50,145,40,40],guide:[92,145,40,40],guideHeight:[14,111,158,30],selectNotes:[10,190,44,40],copyNotes:[54,190,48,40],pasteNotes:[102,190,48,40],link:[150,190,42,40],
 zoom:[40,230,120,28],snap:[40,258,120,28],editStyle:[165,234,68,40],
 note:[10,315,40,40],meta:[54,315,40,40],inspect:[96,315,40,40],events:[138,315,40,40],playHere:[180,315,40,40],
 preview:[196,190,40,40],
 playStart:[445,246,34,34],earlier:[445,284,34,34],later:[445,322,34,34],
 grid:[240,0,200,360],outside:[0,0,480,360],discard:[160,145,70,70],confirm:[250,145,70,70]};
// NODENOTE keeps the same authored dock but has its own distance multiplier
// and a second axis grid (X grid in lane units) under the Y beat grid.
const nodenoteDock={...originalDock,zoom:[40,233,120,24],snap:[40,257,120,24],xGrid:[40,281,120,24],
 editStyle:[165,228,68,40],link:[58,315,40,40],meta:[98,315,32,40],inspect:[132,315,32,40],events:[166,315,32,40],
 playHere:[200,315,32,40],more:[98,315,32,40]};
// Re:013 keeps the original Re:LASER classic dock with the history row beside
// undo/redo, timing sliders below it and style/audio options along the bottom.
const classicDock={...originalDock,recording:[10,275,40,40],mods:[54,275,40,40],editStyle:[98,275,76,40],meta:[174,275,56,40],link:[176,145,42,40],events:[130,315,40,40],guide:[90,315,40,40],guideHeight:[14,111,158,30],inspect:[130,10,40,40],playHere:[170,315,40,40],
 playStart:[465,246,15,34],earlier:[465,284,15,34],later:[465,322,15,34],
 undo:[8,145,30,40],redo:[38,145,30,40],selectNotes:[68,145,34,40],copyNotes:[102,145,36,40],pasteNotes:[138,145,36,40],zoom:[40,205,120,28],snap:[40,233,120,28]};

// NODENOTE X grid: grid points are distributed from lane 1 to lane 4 (outer
// lane centres), so the default 4 divisions are exactly lanes 1,2,3,4. Other
// divisions safely snap to fractional chart lanes inside the playable 1..4
// range, which NLaser's chart format, export and playback already carry.
export function graphLaneGrid(division=4){
 const count=Math.max(1,Math.min(16,Math.round(Number(division)||4)));
 if(count===1)return [2.5];
 return Array.from({length:count},(_,i)=>Math.round((1+i*3/(count-1))*1e6)/1e6);
}
export function snapGraphLane(lane,division=4){
 const points=graphLaneGrid(division);let best=points[0];
 for(const point of points)if(Math.abs(point-lane)<Math.abs(best-lane))best=point;
 return best;
}

// The non-classic editors use their own wider workspace in Full. Use a reference
// short side, never CSS-pixel breakpoints: doubling a display cannot move a tool.
function fullWorkspace(stage,zoom,graph,mode='note'){
 const unit=Math.min(stage.width,stage.height)/390;
 const width=stage.width/unit,height=stage.height/unit,sx=stage.sx*unit;
 const portrait=stage.height>360+1e-6,pad=8,touch=44,rail=52;
 // The guide-height slider only exists while placing guides; it shares the
 // slider row with zoom/snap (and the X grid in the graph style).
 const guideMode=mode==='guide';
 const primaryCount=16,sliderCount=(graph?3:2)+(guideMode?1:0);
 const usableColumns=Math.max(1,Math.floor((width-pad*2)/touch));
 const dialogW=Math.min(260,width-pad*2),dialogX=(width-dialogW)/2,dialogY=(height-160)/2;
 const commonDock=(slot,slider,left,top,pitch)=>({
  back:slot(0),save:slot(1),move:slot(2),note:slot(3),link:slot(4),recording:slot(5),mods:slot(6),guide:slot(14),
  preview:slot(15),editStyle:slot(8),meta:slot(9),inspect:slot(10),events:slot(11),playHere:slot(12),playStart:slot(13),
  ...(graph?{xGrid:slider(2)}:{}),...(guideMode?{guideHeight:slider(sliderCount-1)}:{}),zoom:slider(0),snap:slider(1),
  earlier:[width-touch-pad,height-touch*2-pad,touch,touch],later:[width-touch-pad,height-touch-pad,touch,touch],
  grid:[left,top,pitch*4,Math.max(1,height-top)],outside:[0,0,width,height],
  discard:[width/2-80,dialogY+52,70,70],confirm:[width/2+10,dialogY+52,70,70],
 });
 if(!portrait){
  // Landscape: one or two full-width tool rows above the grid, then a clean
  // left stack of cards (sliders, history, clipboard) with the map title and
  // status below them so nothing overlaps the lanes or the stage labels.
  const columns=Math.min(16,usableColumns);
  const primaryRows=Math.ceil(primaryCount/columns);
  const dockWidth=Math.max(152,Math.min(width*.3,220));
  const rulerWidth=18;
  const left=dockWidth+rulerWidth,pitch=Math.max(1,(width-left-rail)/4);
  const gap=6,top=pad+primaryRows*touch+pad;
  const toolbarSlot=n=>[pad+n%columns*touch,pad+Math.floor(n/columns)*touch,touch,touch];
  const panelTop=top+pad,cardH=Math.max(24,Math.min(touch,(height-panelTop-pad-2*gap)/3));
  const sliderWidth=Math.floor((dockWidth-pad*2-(sliderCount-1)*gap)/sliderCount);
  const sliderRect=i=>[pad+i*(sliderWidth+gap),panelTop,sliderWidth,cardH];
  const slidersPanel=[pad,panelTop,dockWidth-pad*2,cardH];
  const notebookW=Math.min(touch,(dockWidth-pad*2-4)/3);
  const historyButtonW=Math.min(touch,(dockWidth-pad*2-4)/2);
  const historyY=panelTop+cardH+gap;
  const clipboardY=historyY+cardH+gap;
  const infoY=clipboardY+cardH+gap+10;
  const showInfo=infoY+34<=height-pad;
  const dock={...commonDock(toolbarSlot,sliderRect,left,top,pitch),
   undo:[pad,historyY,historyButtonW,cardH],redo:[pad+historyButtonW+4,historyY,historyButtonW,cardH],
   selectNotes:[pad,clipboardY,notebookW,cardH],copyNotes:[pad+notebookW+2,clipboardY,notebookW,cardH],pasteNotes:[pad+2*(notebookW+2),clipboardY,notebookW,cardH],
  };
  return {
   width,height,px:0,py:0,native:true,sx,sy:sx,dock,
   grid:{...grid,x:left,y:height-30,pitch,top,height:height-top,
    distance:graph?Math.min(pitch*4*180/350,Math.max(48,(height-top)/3.5))*zoom/grid.distance:zoom},
   title:[pad+4,infoY,dockWidth-pad*2-86],difficulty:[pad+4,infoY+18,dockWidth-pad*2-40],
   recordingLabel:[pad+4,infoY+34,dockWidth-pad*2-8],
   status:[pad+4,Math.min(height-pad-12,infoY+52),dockWidth-pad*2],showInfo,
   tools:[0,0,width,top],
   slidersPanel,slidersOnPanel:true,
   history:[pad,historyY,dockWidth-pad*2,cardH],clipboard:[pad,clipboardY,dockWidth-pad*2,cardH],timingPanel:null,
   noteBox:null,
   dialog:[dialogX,dialogY,dialogW,160],
   exportBox:toolbarSlot(7),
  };
 }
 const left=34;
 const columns=Math.max(1,Math.min(8,usableColumns));
 const primaryRows=Math.ceil(primaryCount/columns),secondaryRows=Math.ceil(5/columns);
 const toolbarExtra=(primaryRows+secondaryRows-1)*touch+4;
 const toolbarSlot=n=>[pad+n%columns*touch,pad+Math.floor(n/columns)*touch,touch,touch];
 const secondarySlot=n=>[pad+n%columns*touch,pad+primaryRows*touch+4+Math.floor(n/columns)*touch,touch,touch];
 const toolbarBottom=pad+primaryRows*touch+4+secondaryRows*touch+2;
 // Compress the title/difficulty block right under the tool rows so the
 // chart starts immediately below its sliders (no dead gap).
 const titleY=toolbarBottom+5,difficultyY=titleY+17,slidersY=difficultyY+20;
 const top=slidersY+touch+4,bottom=height;
 const pitch=Math.max(1,(width-left-rail)/4);
 const portraitSliderWidth=(width-pad*(sliderCount+1))/sliderCount;
 const sliderRect=i=>[pad+i*(portraitSliderWidth+pad),slidersY,portraitSliderWidth,touch];
 const dock={...commonDock(toolbarSlot,sliderRect,left,top,pitch),
  undo:secondarySlot(0),redo:secondarySlot(1),
  selectNotes:secondarySlot(2),copyNotes:secondarySlot(3),pasteNotes:secondarySlot(4),
 };
 return {
  width,height,px:0,py:0,native:true,
  sx,sy:sx,dock,grid:{...grid,x:left,y:bottom-30,pitch,top,height:bottom-top,
   distance:graph?Math.min(pitch*4*180/350,Math.max(48,(bottom-top)/3.5))*zoom/grid.distance:zoom},
  title:[pad,titleY,width-pad*2],
  difficulty:[pad,difficultyY,width-pad*2],
  recordingLabel:[pad,difficultyY,width-pad*2],
  status:[pad,difficultyY,width-pad*2],
  tools:[0,0,width,toolbarBottom],
  slidersPanel:[pad,slidersY,width-pad*2,touch],slidersOnPanel:true,
  history:null,clipboard:null,timingPanel:null,noteBox:null,
  dialog:[dialogX,dialogY,dialogW,160],
  exportBox:toolbarSlot(7),
 };
}

// NODENOTE 1.0.2 structure: ink header, X/Y grid rows, left BPM gradient band +
// thin Speed/Camera/Color/Guide bands, ink edit area, 7 slots, craft
// panel and the operation diagram. Coordinates are stage units; the layout is
// computed on a 390-unit short side so the structure is identical at any scale.
function nodenoteLayout(stage,zoom){
 const u=Math.min(stage.width,stage.height)/390;
 const W=stage.width/u,H=stage.height/u,portrait=H>=W;
 const S=u;
 const rx=(x,y,w,h)=>[x*S,y*S,w*S,h*S];
 const dock={};
 const headerH=44;
 for(const [i,id] of ['back','undo','redo','playHere','playStart'].entries())dock[id]=rx(W-220+i*44,0,44,44);
 // X / Y grid rows
 const xRow=50,yRow=84,rowH=26;
 dock.xMinus=rx(18,xRow,20,rowH);
 dock.xGrid=rx(42,xRow,86,rowH);
 dock.xPlus=rx(132,xRow,20,rowH);
 dock.yMinus=rx(18,yRow,20,rowH);
 dock.snap=rx(42,yRow,86,rowH);
 dock.yPlus=rx(132,yRow,20,rowH);
 let editTop=118,editBottom,toolsTop,craftTop,slotsTop,infoTop,invTop;
 const toolsH=44,infoH=0,slotsH=44,craftRowH=32,craftGap=4,invH=26;
 let rightCol=0;
 if(portrait){
  const craftH=craftRowH*2+craftGap;
  toolsTop=H-4-toolsH;
  craftTop=toolsTop-6-craftH;
  slotsTop=craftTop-6-slotsH;
  // WS4: the inventory row [save/load/reset + craft settings] sits above
  // the slots; the edit area shrinks by its height.
  invTop=slotsTop-6-invH;
  infoTop=invTop-6-infoH;
  editBottom=infoTop-6;
 }else{
  rightCol=158;
  toolsTop=H-4-toolsH;
  infoTop=toolsTop-6-infoH;
  editBottom=infoTop-6;
 }
 const editX=44,editW=W-editX-6-rightCol,editH=editBottom-editTop;
 const gridH=editH-22;
 dock.bandTempo=rx(0,editTop,16,gridH);
 dock.bandSpeed=rx(16,editTop,4,gridH);
 dock.bandCamera=rx(20,editTop,4,gridH);
 dock.bandColors=rx(24,editTop,4,gridH);
 dock.bandGuides=rx(28,editTop,4,gridH);
 // Grid setting row right side: offset / fit / reset / zoom / guide height.
 dock.gridFit=rx(editX+editW-112,xRow,54,rowH);
 dock.gridReset=rx(editX+editW-54,xRow,50,rowH);
 dock.zoom=rx(editX+editW-96,yRow,92,rowH);
 dock.guideHeight=rx(editX+editW-196,yRow,96,rowH);
 dock.seek=rx(editX,editTop+gridH+14,editW,16);
 // Edit field grid
 const pitch=editW/4;
 const fieldGrid={...grid,y:(editTop+gridH-2)*S,x:editX*S,top:editTop*S,height:gridH*S,pitch:pitch*S,
  distance:(gridH/4*(zoom/grid.distance))*S};
 dock.grid=[fieldGrid.x,fieldGrid.top,fieldGrid.pitch*4,fieldGrid.height];
 // 7 slots: brush / tools, mirroring NODENOTE's inventory column on wide screens.
 const slotIds=['note','move','link','selectNotes','copyNotes','pasteNotes','guide'];
 if(portrait){
  const gap=4,cell=Math.min(44,(editW-gap*6)/7);
  slotIds.forEach((id,i)=>{dock[id]=rx(4+i*(cell+gap),slotsTop,cell,slotsH);});
  // craft 4 x 2
  const craftIds=['craftResizeMinus','craftResizePlus','craftRotate','craftBend','craftSubdivide','craftIntersect','craftRandom','craftFlip'];
  const cw=(editW-craftGap*3)/4;
  craftIds.forEach((id,i)=>{const col=i%4,row=Math.floor(i/4);dock[id]=rx(4+col*(cw+craftGap),craftTop+row*(craftRowH+craftGap),cw,craftRowH);});
 }else{
  const cw=(rightCol-16)/3,ch=44,gap=4;
  slotIds.forEach((id,i)=>{
   const col=i%3,row=Math.floor(i/3);
   // The seventh slot fills the last row instead of leaving two empty cells.
   if(i===slotIds.length-1)dock[id]=rx(W-rightCol+4,52+row*(ch+gap),rightCol-8,ch);
   else dock[id]=rx(W-rightCol+4+col*(cw+gap),52+row*(ch+gap),cw,ch);
  });
  const craftIds=['craftResizeMinus','craftResizePlus','craftRotate','craftBend','craftSubdivide','craftIntersect','craftRandom','craftFlip'];
  const cw2=(rightCol-12)/2,ch2=31;
  craftIds.forEach((id,i)=>{const col=i%2,row=Math.floor(i/2);dock[id]=rx(W-rightCol+4+col*(cw2+3),52+3*48+8+row*(ch2+4),cw2,ch2);});
 }
 // WS4: inventory [save/load/reset] + craft settings, and the floating
 // chart thumbnail at the edit area's top-right corner.
 if(portrait){
  const invIds=['invSave','invLoad','invReset','craftParams'],gap=4;
  const cell=(editW-gap*(invIds.length-1))/invIds.length;
  invIds.forEach((id,i)=>{dock[id]=rx(4+i*(cell+gap),invTop,cell,invH);});
 }else{
  // Landscape keeps the row in the header band's free middle, sized to
  // the gap between the title text and the header buttons.
  const invIds=['invSave','invLoad','invReset','craftParams'],gap=4;
  const avail=Math.max(0,W-220-160),bw=Math.min(64,(avail-gap*(invIds.length-1))/invIds.length);
  invIds.forEach((id,i)=>{dock[id]=rx(160+i*(bw+gap),9,bw,26);});
 }
 {
  const t={x:editX+editW-96,y:editTop,w:96,h:96};
  dock.thumbnail=rx(t.x,t.y,t.w,t.h);
 }
 // Bottom tool row
 const toolY=toolsTop;
 if(portrait){
  // Even touch targets across the full width; the icon export keeps its slot.
  const order=['meta','inspect','events','save','export','mods','editStyle','recording'];
  const gapT=2,cell=(W-8-gapT*(order.length-1))/order.length;
  order.forEach((id,i)=>{
   const rect=rx(4+i*(cell+gapT),toolY,cell,44);
   if(id==='export')dock.exportBox=rect;else dock[id]=rect;
  });
 }else{
  const toolSpan=(W-rightCol-8)/386;
  const placeTool=(x,w)=>[4+(x-4)*toolSpan,w*toolSpan];
  const items=[['meta',4,54],['inspect',60,54],['events',116,54],['save',172,40],['mods',252,36],['editStyle',290,58],['recording',350,36]];
  for(const [id,x,w] of items){const [tx,tw]=placeTool(x,w);dock[id]=rx(tx,toolY,tw,44);}
  {const [ex,ew]=placeTool(214,36);dock.exportBox=rx(ex,toolY,ew,44);}
 }
 // Icon-only keys that belong to other styles.
 dock.preview=rx(editX+editW-160,xRow,40,rowH);
 dock.earlier=rx(W-220,0,0,0);dock.later=rx(W-176,0,0,0);
 // Confirm dialog
 dock.discard=rx(W/2-84,(H-150)/2+50,70,70);dock.confirm=rx(W/2+14,(H-150)/2+50,70,70);
 dock.outside=rx(0,0,W,H);
 return {...stage,dock,grid:fieldGrid,node:true,portrait,unit:u,
  title:[6*S,10*S,150*S],difficulty:[6*S,26*S,150*S],status:[editX*S,(editTop+gridH+2)*S,editW*S],
  recordingLabel:[0,0,0],tools:[0,0,W*S,headerH*S+36*S],slidersPanel:null,history:null,clipboard:null,timingPanel:null,noteBox:null,
  dialog:[(W-250)/2*S,((H-150)/2)*S,250*S,150*S],exportBox:dock.exportBox,showInfo:true,editTop,editBottom,editX,editW,editH,lw:W,lh:H,
  infoTop,slotsTop,craftTop,toolsTop,invTop,rightCol,portrait};
}

// WS4: the NODENOTE inventory is one saved selection, serialised exactly
// like the copy clipboard, in a localStorage slot the load action pastes
// back. Exported for tests; the mount keeps its own working state.
export const EDITOR_INVENTORY_KEY='rustlaser-editor-inventory';
export function readEditorInventory(){
 try{
  const raw=globalThis.localStorage?.getItem(EDITOR_INVENTORY_KEY);
  if(!raw)return null;
  return parseNoteClipboard(raw);
 }catch{return null;}
}

// How many selected notes a tool needs before it can act: every craft
// transform needs at least one, Intersect joins two notes, and Fit needs
// one note to fit to. Anything else needs none.
export function selectionNeeded(id){
 return id==='craftIntersect'?2:['craftResizeMinus','craftResizePlus','craftRotate','craftBend',
  'craftSubdivide','craftRandom','craftFlip','gridFit'].includes(id)?1:0;
}

// ---- First-open sample chart + crash recovery (Stance A P0 5/10) --------
// A blank chart opens with a built-in playable pattern (two bars, so the
// first note is one tap away) — but only once per chart identity, and
// never over a non-blank chart. A crash backup, when it differs from the
// chart being opened, is restored automatically with no dialog.
export const EDITOR_SAMPLE_SEEN_PREFIX='rustlaser-editor-sample-seen:';
export function buildSampleNotes(){
 return [
  {beat:0,lane:2,width:1,height:0,id:1,links:[]},
  {beat:1,lane:1,width:1,height:0,id:2,links:[]},
  {beat:2,lane:3,width:1,height:0,id:3,links:[]},
  {beat:3,lane:2,width:1,height:0,id:4,links:[]},
  {beat:4,lane:4,width:1,height:0,id:5,links:[]},
  {beat:5,lane:3,width:1,height:0,id:6,links:[]},
  {beat:6,lane:2,width:1,height:90,id:7,links:[]},
  {beat:7,lane:1,width:1,height:0,id:8,links:[]},
 ];
}
const chartDiffers=(a,b)=>{
 if(JSON.stringify(a.notes??[])!==JSON.stringify(b.notes??[]))return true;
 for(const key of ['title','difficulty','level','bpm','offset'])
  if(String(a[key]??'')!==String(b[key]??''))return true;
 for(const type of ['tempo','speed','camera','colors','guides'])
  if(JSON.stringify(a[type]??[])!==JSON.stringify(b[type]??[]))return true;
 return false;
};
export function resolveOpenedChart(chart,storage){
 const key=autosaveBackupKey(chart);
 const backup=parseAutosaveBackup(readAutosaveBackup(storage,key));
 if(backup&&chartDiffers(backup,chart))return {chart:backup,restored:true,sampled:false};
 if(!Array.isArray(chart.notes)||!chart.notes.length){
  const seenKey=EDITOR_SAMPLE_SEEN_PREFIX+key;
  let seen=false;
  try{seen=Boolean(storage?.getItem(seenKey));}catch{}
  if(!seen){
   try{storage?.setItem(seenKey,'1');}catch{}
   return {chart:{...chart,bpm:Number.isFinite(Number(chart.bpm))?chart.bpm:120,
    offset:Number.isFinite(Number(chart.offset))?chart.offset:0,
    notes:buildSampleNotes(),edges:[]},restored:false,sampled:true};
  }
 }
 return {chart,restored:false,sampled:false};
}

// The editor canvas is the one transparent hit layer: every pointer lands
// on it, and the rects below — the same rects the canvas draws — decide
// what was hit. No HTML button sits on top of a drawn control anymore.
// The only DOM controls left in the editor are the browser-required file
// input and the dock's numeric text inputs (a canvas cannot take IME text).
export const EDIT_STYLE_ORDER=Object.freeze(['re013','ne013','nodenote']);
export const EDIT_STYLE_LABEL=Object.freeze({re013:'Re:013',ne013:'Ne:013',nodenote:'NODENOTE'});
export function nextEditStyle(style){
 const index=EDIT_STYLE_ORDER.indexOf(style);
 return EDIT_STYLE_ORDER[(index<0?1:index+1)%EDIT_STYLE_ORDER.length];
}
export const EDITOR_TOOL_LABELS=Object.freeze({
 grid:'4レーンのMapグリッド',back:'エディターから戻る',save:'Mapを保存',recording:'音源を追加・変更',
 move:'ノーツを移動',note:'ノーツを置く',noteTap:'タップノーツ',noteHold:'ホールドノーツ',noteSlide:'スライドを作成（新規）',earlier:'前の拍へ',later:'次の拍へ',
 undo:'元に戻す',redo:'やり直す',selectNotes:'選択',copyNotes:'コピー',pasteNotes:'貼付',
 link:'ノードをリンク',meta:'Map情報',more:'その他',inspect:'ノーツ属性・リンク',guide:'ガイドを置く・消す',
 events:'イベント編集',playHere:'この位置から試聴',playStart:'先頭から試聴',mods:'MapのModを管理',
 export:'書き出し',preview:'試聴とメトロノーム',erase:'消す',metronome:'メトロノーム',loop:'ループ',
 transportExpand:'試聴コントロールを開く',timingBadge:'タイミング確認',snapMode:'スナップ / ファイン',
 rate05:'0.5倍速',rate075:'0.75倍速',rate1:'等倍速',rate:'再生速度',bpm:'BPM',minimap:'ミニマップ',ruler:'小節ルーラー',
 editStyle:'Edit Style',zoom:'拍の表示間隔',snap:'拍の分割',guideHeight:'ガイドの高さ',
 xGrid:'横方向のグリッド分割',seek:'シーク',bandTempo:'BPM帯',bandSpeed:'Speed帯',bandCamera:'Camera帯',
 bandColors:'Color帯',bandGuides:'Guide帯',xMinus:'横グリッドを粗く',xPlus:'横グリッドを細かく',
 yMinus:'縦グリッドを粗く',yPlus:'縦グリッドを細かく',gridFit:'選択に合わせる',gridReset:'グリッドをリセット',
 craftResizeMinus:'リサイズ ÷',craftResizePlus:'リサイズ ×',craftRotate:'回転（左右反転）',craftBend:'曲げる',
 craftSubdivide:'細分化',craftIntersect:'交点',craftRandom:'ランダム',craftFlip:'左右反転',
 invSave:'選択を保存',invLoad:'保存した選択を貼付',invReset:'保存した選択を消す',craftParams:'クラフト設定',thumbnail:'サムネイルをコピー',
});
// Slider geometry in layout units: the drawn track runs 7 units inside the
// rect on each side (see paint), so a pointer maps to a value across that
// track, not across the whole rect.
// Colour notes by snap division (research §C2, Cascade: 1/2 red, 1/4
// blue, 1/3 purple, off-grid dark grey). The colour comes from the
// note's own finest subdivision, not from the current divisor: a stray
// note is visible at a glance. Only the Stance A layout uses it.
export function snapNoteColour(beat,divide=4){
 const scaled=beat*divide;
 if(Math.abs(scaled-Math.round(scaled))>1e-6)return '#9a9a9a';
 if(Number.isInteger(beat))return '#ff4d55';
 if(Math.abs(beat*2-Math.round(beat*2))<1e-6)return '#ff8c1a';
 if(Math.abs(beat*4-Math.round(beat*4))<1e-6)return '#6666ff';
 if(Math.abs(beat*3-Math.round(beat*3))<1e-6)return '#a600cc';
 return '#12a594';
}
export function sliderFractionAt(rect,x){
 const [rx,,rw]=rect;
 return Math.max(0,Math.min(1,(x-(rx+7))/Math.max(1,rw-14)));
}
export function sliderValueAt(rect,x,min,max,step=0){
 const fraction=sliderFractionAt(rect,x);
 let value=min+fraction*(max-min);
 if(step)value=Math.round(value/step)*step;
 return Math.max(min,Math.min(max,value));
}
// The classic event tracks sit just outside the grid, in authored
// coordinates; the same formula positions them for drawing and for hits.
export function eventTrackRect(layout,track){
 const {grid:fieldGrid}=layout,{x:left,top,pitch}=fieldGrid;
 const originalRight=grid.x+4*grid.pitch;
 const x=track.x>originalRight?left+4*pitch+(track.x-originalRight):left+(track.x-grid.x);
 return [x-10,top,20,fieldGrid.height];
}
// Hit targets for one layout + live state, in pointer priority order:
// tools and sliders first, event tracks next, the chart grid last (the
// grid rect overlaps the edge tools, so it must lose to them). A target
// with a zero-size rect is not added. `state` carries the live model:
// {style, mode, guideActive, previewing, confirming, saving,
//  exportHidden, recordingBusy, canUndo, canRedo, selectedCount,
//  recordingAvailable, eventCounts, layerMode}. Sheets (meta, Mods,
//  export, ...) are docks beside the chart, not modals, so an open
//  sheet does not disable the toolbar. The export tool lives on
//  layout.exportBox and is omitted while no export callback is
//  available (exportHidden).
export function editorHitTargets(layout,state={}){
 const {dock}=layout;
 const style=state.style??'ne013',classic=style==='re013',graph=style==='nodenote';
 const busy=Boolean(state.confirming||state.saving);
 const selected=state.selectedCount??0;
 const targets=[];
 const add=(id,kind,rect,disabled=false)=>{
  if(Array.isArray(rect)&&rect[2]>0&&rect[3]>0)targets.push({id,kind,rect:[...rect],disabled:Boolean(disabled)});
 };
 const tool=(id,disabled=false)=>add(id,'tool',dock[id],disabled||busy);
 const slider=(id,disabled=false)=>add(id,'slider',dock[id],disabled||busy);
 if(layout.stanceA){
  // Stance A (refined deltas 1/7/8): one compact top bar (back, title,
  // BPM, timing badge slot, snap, Fine/Snap slot, save status, more),
  // the ruler row (bar ruler + guide), full-width lanes with a fixed
  // judgement line, the 48 dp minimap interaction column, the vertical
  // event column beside Lane 1 and the four-tool bottom bar. Transport
  // is a compact strip above the toolbar, collapsed by default: only
  // the slim expand affordance is a hit target until it is opened.
  // Meta / inspect / Mods / export / recording live in the More sheet,
  // not on the canvas. Note tools stay visibly disabled (not hidden)
  // until timing is confirmed; Move always works.
  const locked=Boolean(state.timingLocked);
  tool('back');tool('save',state.recordingBusy);tool('more');
  tool('bpm');slider('snap');tool('guide');
  // The timing badge is a layout slot the top bar reserves and paints
  // (delta 6 owns the badge behaviour), not a hit target. The Fine/Snap
  // mode (delta 9) IS a hit target: tap toggles Snap/Fine, press-and-
  // hold is temporary Free for the current gesture.
  tool('snapMode');
  // The column head (refined deltas 4/12): the Notes/Events layer
  // lock and the Lock Notes toggle are always hit targets — they sit
  // over the lanes, never under the grid.
  tool('layerMode');tool('lockNotes');
  add('transportExpand','tool',dock.transportExpand);
  if(state.transportExpanded){
   tool('playHere');tool('playStart');tool('rate');
   tool('metronome');tool('loop');
  }
  // Note sub-selector (refined delta 2): Tap | Hold | Slide pills
  // above the Note tool while it is active. They overlay the lanes
  // bottom (as the expanded transport does) and win over the grid
  // below them, so they are added before it.
  if(state.mode==='note'&&!locked){
   const pills=editorNotePillRects(layout,state.transportExpanded);
   if(pills){
    add('noteTap','tool',pills.tap);
    add('noteHold','tool',pills.hold);
    add('noteSlide','tool',pills.slide);
   }
  }
  if(layout.ruler)add('ruler','ruler',layout.ruler);
  if(layout.minimapColumn)add('minimap','minimap',layout.minimapColumn);
  // The event column (refined deltas 4/8) is a hit target ONLY in
  // Events mode: in Notes mode taps in its strip fall through to the
  // grid, so Lane 1 notes stay tappable there. In Events mode it wins
  // over the grid, and notes lock against touch instead.
  if(layout.eventColumn&&(state.layerMode??'notes')==='events')
   add('eventColumn','event-column',layout.eventColumn);
  tool('undo',!state.canUndo);tool('redo',!state.canRedo);
  tool('move');tool('note',locked);tool('selectNotes',locked);tool('erase',locked);
  if(state.guideActive)slider('guideHeight',state.previewing);
  // Pan edge (refined delta 3): an invisible 48 dp strip at the
  // screen's left edge, over the lanes only. It sits above the grid
  // but below the guide-height slider, so the slider keeps its left
  // end; a tap here still falls through to the grid at pointerup.
  const panEdge=editorPanEdgeRect(layout);
  if(panEdge)add('panEdge','pan-edge',panEdge);
  add('grid','grid',dock.grid,busy);
  // 44 pt hit areas: visuals stay small, but every hit rect is inflated
  // to at least 44 CSS px (44 / sx layout units), centred on the drawn
  // rect. The grid keeps its drawn rect, and the transport expand strip
  // keeps its slim 24-unit height: it is a full-width affordance, and
  // inflating it would swallow the lanes above and the toolbar below.
  const minU=44/Math.max(layout.sx||1,0.01);
  for(const target of targets){
   if(target.kind==='grid'||target.id==='transportExpand')continue;
   const [x,y,w,h]=target.rect;
   const nw=Math.max(w,minU),nh=Math.max(h,minU);
   const nx=Math.max(0,Math.min(layout.width-nw,x-(nw-w)/2));
   const ny=Math.max(0,Math.min(layout.height-nh,y-(nh-h)/2));
   target.rect=[nx,ny,nw,nh];
  }
  return targets;
 }
 tool('back');tool('save',state.recordingBusy);tool('move');tool('note');
 if(!graph){tool('earlier');tool('later');}
 tool('undo',!state.canUndo);tool('redo',!state.canRedo);
 tool('selectNotes');tool('copyNotes',!selected);tool('pasteNotes');tool('link');
 tool('meta');tool('inspect');tool('guide');tool('events');
 tool('playHere');tool('playStart');
 if(state.recordingAvailable)tool('recording');
 tool('mods');tool('editStyle');
 if(!state.exportHidden)add('export','tool',layout.exportBox,busy);
 tool('preview');
 if(graph){
  tool('xMinus');tool('xPlus');tool('yMinus');tool('yPlus');tool('gridFit',selected<1);tool('gridReset');
  tool('craftResizeMinus',selected<1);tool('craftResizePlus',selected<1);tool('craftRotate',selected<1);
  tool('craftBend',selected<1);tool('craftSubdivide',selected<1);tool('craftIntersect',selected<2);
  tool('craftRandom',selected<1);tool('craftFlip',selected<1);
  tool('invSave',selected<1);tool('invLoad',state.inventoryEmpty);tool('invReset',state.inventoryEmpty);
  tool('craftParams',selected<1);
  tool('thumbnail');
  tool('bandTempo');tool('bandSpeed');tool('bandCamera');tool('bandColors');tool('bandGuides');
  slider('seek');
 }
 slider('zoom');slider('snap');
 if(graph)slider('xGrid');
 if(state.guideActive)slider('guideHeight',state.previewing);
 if(classic){
  const placing=state.mode==='addevent',editing=state.mode==='event-edit'||state.mode==='move';
  if((placing||editing)&&!state.previewing){
   for(const track of classicEventTracks){
    if(state.mode==='move'&&!(state.eventCounts?.[track.type]>0))continue;
    add(track.type,'event-track',eventTrackRect(layout,track));
   }
  }
 }
 add('grid','grid',dock.grid,busy);
 return targets;
}
export function hitEditorTarget(targets,x,y){
 for(const target of targets){
  const [rx,ry,rw,rh]=target.rect;
  if(x>=rx&&x<rx+rw&&y>=ry&&y<ry+rh)return target;
 }
 return null;
}
// Keyboard (Tab) order through the canvas widget: the grid first, then the
// tools in the order they used to appear in the document, then the sliders.
// Disabled targets are skipped; the list is rebuilt from the live targets
// on every key press, so it never goes stale.
export const EDITOR_FOCUS_ORDER=Object.freeze(['grid','back','save','more','meta','bpm','snapMode','guide','layerMode','lockNotes','editStyle','mods','export','recording','move','note','noteTap','noteHold','noteSlide','selectNotes','erase','earlier','later','undo','redo','copyNotes','pasteNotes','link','inspect','events','playHere','playStart','rate','metronome','loop','transportExpand','preview','zoom','snap','guideHeight','xGrid','seek','ruler','minimap','eventColumn','bandTempo','bandSpeed','bandCamera','bandColors','bandGuides','xMinus','xPlus','yMinus','yPlus','gridFit','gridReset','craftResizeMinus','craftResizePlus','craftRotate','craftBend','craftSubdivide','craftIntersect','craftRandom','craftFlip','invSave','invLoad','invReset','craftParams','thumbnail']);
export function editorFocusList(targets){
 const byId=new Map(targets.map(t=>[t.id,t]));
 return EDITOR_FOCUS_ORDER.filter(id=>{const t=byId.get(id);return t&&!t.disabled;}).map(id=>byId.get(id));
}

// Pan edge (refined delta 3): the invisible 48 dp strip at the
// screen's left edge, over the lanes only. A 1-finger drag starting
// here ALWAYS pans, in any tool, at any density; a tap here still
// falls through to the grid. The future event column sits beside
// Lane 1 INSIDE the lanes (see remediation-plan.md D05/WS3) and must
// not occupy this strip as a tap target — the strip is the pan
// region's exact rect. Non-Stance-A layouts have no such region.
export function editorPanEdgeRect(layout){
 if(!layout?.stanceA)return null;
 return [0,layout.lanesTop,48,layout.lanesH];
}

// Event column (refined deltas 4/8): the vertical event column beside
// Lane 1, inside the lanes. Its hit rect starts right of the 48 dp
// pan edge strip and ends far left of the minimap column, so the
// three regions abut at x=48 but never overlap. The marks area starts
// below the column-head controls (Notes/Events lock + Lock Notes).
export function editorEventColumnRect(layout){
 if(!layout?.stanceA)return null;
 return layout.eventColumn??null;
}

// Stacked events (refined delta 8, stacked-count resolution): marks
// carry one position (`pos` — a layout y for paint, a beat for
// hit-testing). Marks closer than `gap` to the first mark of a
// cluster join it; the cluster keeps the first mark's position and
// shows its count (×N). The gap is 48 dp in layout units, or
// 48/spacing in beats.
export function clusterEventMarks(marks,gap=48){
 if(!Array.isArray(marks)||!marks.length)return [];
 const sorted=[...marks].sort((a,b)=>a.pos-b.pos);
 const clusters=[];let current=null;
 for(const mark of sorted){
  if(!current||mark.pos-current.pos>=gap){current={pos:mark.pos,count:0,items:[]};clusters.push(current);}
  current.items.push(mark);current.count++;
 }
 return clusters;
}

// Event-column hit test (refined delta 8): every event hit region is
// ≥48×48 dp — the column is 48 wide and each cluster's hit window is
// 48 tall, centred on the cluster's first mark. Returns the nearest
// event in the nearest cluster ({type,index,count}) or null for empty
// time (the caller opens the new-event form there).
export function eventColumnHitAt(events,beat,spacing){
 if(!Array.isArray(events)||!events.length||!Number.isFinite(beat)||!(spacing>0))return null;
 const gap=48/spacing,half=24/spacing;
 const clusters=clusterEventMarks(events.map(e=>({...e,pos:e.beat})),gap);
 let best=null,bestD=Infinity;
 for(const cluster of clusters){
  const d=Math.abs(beat-cluster.pos);
  if(d<=half&&d<bestD){bestD=d;best=cluster;}
 }
 if(!best)return null;
 let item=best.items[0],itemD=Math.abs(beat-item.beat);
 for(const candidate of best.items){
  const d=Math.abs(beat-candidate.beat);
  if(d<itemD){itemD=d;item=candidate;}
 }
 return {type:item.type,index:item.index,count:best.count};
}

// Event colours (doc §G2: BPM red, speed green, camera purple, colour
// amber — the osu! red/green convention; guides amber like the guide
// marks on the lanes).
export const EVENT_COLUMN_COLORS=Object.freeze({tempo:'#e5484d',speed:'#2f9e44',camera:'#a600cc',colors:'#f08c00',guides:'#eeaa00'});

// Note sub-selector pills (refined delta 2): three 56x42 pills above
// the Note tool while it is active, centred on the tool. Collapsed,
// their bottom sits on the collapsed transport strip. Expanded, they
// sit just above the judgement line (8 dp clear): the rail removal
// (refined delta 4) moved the line down 28, so the 16 dp gap between
// the line and the expanded transport controls no longer fits a
// 42-tall pill below the line — the invariant kept is that the pills
// never cover the judgement line. They overlay the lanes (as the
// expanded transport does) and never move the layout. Returns null
// outside Stance A.
export function editorNotePillRects(layout,transportExpanded=false){
 if(!layout?.stanceA)return null;
 const w=56,h=42,gap=4,total=3*w+2*gap;
 const note=layout.dock.note??[119,0,75,56];
 const cx=note[0]+note[2]/2,x0=cx-total/2;
 const y=(transportExpanded?layout.grid.y-8:layout.toolbarY-layout.transportStripH)-h;
 return {tap:[x0,y,w,h],hold:[x0+w+gap,y,w,h],slide:[x0+2*(w+gap),y,w,h]};
}

// Hold-tail hit test (operation lock, InferHub §5 / doc §A4): the
// resize handle is the tail END of a hold, within ~18 layout units
// (about one finger's half-width); the body below it moves the whole
// hold. `height` is stored in layout units, so the tail sits
// height/spacing beats above the head.
export function editorHoldTailHit(note,pointBeat,spacing){
 if(!note||!(note.height>0)||!Number.isFinite(pointBeat)||!Number.isFinite(spacing)||spacing<=0)return false;
 const tail=note.beat+note.height/spacing;
 return Math.abs(pointBeat-tail)<=Math.max(0.125,18/spacing);
}

// Slide-bar hit test: a tap on a link bar selects the slide. noteNearPoint
// only tests note heads and working.at only exact cells, so a bar tap
// mid-span hit nothing in any tool. The bar is the segment between the
// linked notes (working.connections, drawn in paint()); the nearer
// endpoint is the tap's note, within the same reach as a head.
export function editorSlideBarHit(connections,point,pitch,spacing){
 if(!Array.isArray(connections)||!point||!(pitch>0)||!(spacing>0))return null;
 const reach=Math.max(10,Math.min(18,pitch*.45));
 let best=null,bestDistance=Infinity;
 for(const [a,b] of connections){
  if(!a||!b)continue;
  const ax=(a.lane-point.lane)*pitch,ay=(a.beat-point.beat)*spacing;
  const bx=(b.lane-point.lane)*pitch,by=(b.beat-point.beat)*spacing;
  const vx=(b.lane-a.lane)*pitch,vy=(b.beat-a.beat)*spacing;
  const len2=vx*vx+vy*vy;
  const t=len2>0?Math.min(1,Math.max(0,-(ax*vx+ay*vy)/len2)):0;
  const d=Math.hypot(ax+t*vx,ay+t*vy);
  if(d<reach&&d<bestDistance){bestDistance=d;best=Math.hypot(ax,ay)<=Math.hypot(bx,by)?a:b;}
 }
 return best;
}

// A raw pointer point ({lane, beat} as floats) snapped to a cell.
// Free keeps the raw touched beat (no magnet); otherwise the beat
// snaps to the divisor, exactly as editorViewportCell does.
export function editorCellFromPoint(point,divide=4,free=false){
 if(!point?.inField)return null;
 const lane=Math.min(4,Math.max(1,Math.floor(point.lane+0.5)));
 const beat=free?point.beat:snapBeat(point.beat,divide);
 return Number.isFinite(beat)&&Math.abs(beat)<=10000?{beat,lane}:null;
}

// Fine drag (refined delta 9, doc §L2): the pointer moves the note at
// 1:3 from the drag start — three lanes of finger travel move the
// note one lane, three beats of travel move it one beat.
export function editorFinePoint(point,start,ratio=3){
 if(!point||!start)return point;
 return {...point,lane:start.lane+(point.lane-start.lane)/ratio,beat:start.beat+(point.beat-start.beat)/ratio};
}

// The four touch gestures on the chart, decided from the touch TARGET
// first and the movement direction second (operation lock, InferHub
// §5 / doc §A4 mode + proximity hierarchy: resize handle > selected
// body > unselected body > empty space; doc §A3 direction lock from
// the first ~10 px). `target` is 'resize' | 'note' | 'selected-note' |
// 'edge' | 'empty'; the legacy `onNote` flag means target 'note'.
// Returns 'pinch-pan' | 'range-select' | 'timeline-pan' |
// 'pointer-drag' | 'tap'.
export function classifyEditorDrag({pointerType='mouse',mode='note',dx=0,dy=0,fingers=1,onNote=false,graph=false,target=null,selected=false}={}){
 if(fingers>=2)return 'pinch-pan';
 if(Math.hypot(dx,dy)<8)return 'tap';
 // The edge strip always pans, in any tool, at any density.
 const touchTarget=target??(onNote?'note':'empty');
 if(touchTarget==='edge')return 'timeline-pan';
 // A hold tail never pans: it resizes.
 if(touchTarget==='resize')return 'pointer-drag';
 if(mode==='select'){
  // A drag starting on a selected body moves the selection (§A4);
  // empty space (or an unselected note) drags a box.
  if(touchTarget==='selected-note')return 'pointer-drag';
  return 'range-select';
 }
 const vertical=pointerType!=='mouse'&&Math.abs(dy)>=Math.abs(dx)*.75;
 if(touchTarget==='note'||touchTarget==='selected-note'){
  // A note body never scrolls in a tool that grabs it; in the other
  // modes a vertical touch drag still scrolls past it.
  if(mode==='move'||mode==='note'||(mode==='link'&&graph))return 'pointer-drag';
  return vertical?'timeline-pan':'pointer-drag';
 }
 // Empty space: the mode decides. Move pans on empty space (1-finger
 // drag, touch only — a mouse keeps its wheel); Note creates (a
 // vertical drag is a hold, refined delta 2), so it never scrolls;
 // Erase, Guide and Link have nothing to create there, so a vertical
 // touch drag scrolls.
 if(mode==='move')return pointerType==='mouse'?'pointer-drag':'timeline-pan';
 if(mode==='note')return 'pointer-drag';
 return vertical?'timeline-pan':'pointer-drag';
}

// Ruler labels (delta 7): bar numbers read `m.42` and the second line
// is a timecode `mm:ss.ms` for the bar's start, so a position can be
// named and jumped to without counting grid lines.
export function formatRulerTimecode(ms){
 const total=Math.max(0,Math.round(Number(ms)||0));
 const m=Math.floor(total/60000),s=Math.floor(total%60000/1000),rest=total%1000;
 return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+String(rest).padStart(3,'0');
}
export const rulerBarLabel=bar=>'m.'+bar;

// Timing badge text (refined delta 1; the badge itself is delta 6's):
// the top bar reserves the slot and renders this text from the timing
// state — Verified once BPM + offset are confirmed, Timing Unverified
// while the chart is unconfirmed or the timing step was skipped.
export function timingBadgeText(verified){
 return verified?'Verified':'Timing Unverified';
}

// Save status text for the top-bar slot (refined delta 1; the failure
// form with its Retry action is delta 10's): Saving… while a save is in
// flight, Could not save while the last save failed, Saved otherwise.
export function editorSaveStatusText({saving=false,saveFailed=false}={}){
 if(saving)return 'Saving…';
 if(saveFailed)return 'Could not save';
 return 'Saved';
}

// The visible sheet height in CSS px for a bottom inspector dock: the
// sheet's current detent (peek by default), never the whole dock.
// During a handle drag the provisional override is the height. A
// right-hand dock is not a sheet height at all (its detent is always
// full). In Stance A the stage never reserves sheet space (see
// layout()): the judgement line stays fixed when the sheet opens,
// closes or changes detent, and the sheet overlays above the toolbar
// instead of moving the layout.
// Sheet overlay anchor (Stance A): the sheet host sits directly above
// the persistent bottom toolbar — its bottom edge is the toolbar top
// in screen px — so opening, closing or dragging the sheet never moves
// the judgement line or any note. The stage keeps its full height at
// every detent; only the sheet's own height changes. Returns null
// outside Stance A (those layouts keep the reserved layout instead).
export function editorSheetOverlayBounds(layout,w,sheetH){
 if(!layout?.stanceA||!(sheetH>0)||!(w>0))return null;
 const toolbarTopPx=(layout.py??0)+layout.toolbarY*layout.sy;
 return {x:0,y:Math.max(0,toolbarTopPx-sheetH),w,h:sheetH};
}

export function editorSheetHeight(w,h,detent,override){
 const dock=editorDockBounds(w,h);
 if(!dock||dock.side!=='bottom')return 0;
 const ref=dock.h;
 if(override!=null)return Math.max(80,Math.min(ref,Number(override)||0));
 return sheetHeightForDetent(detent??'peek',ref,'bottom');
}

// ---- Stance A "Cascade-faithful" layout (ne013, portrait phones) --------
// Top → bottom: one compact top bar (back, song — difficulty on one
// line, BPM, timing badge slot, snap divisor, Fine/Snap slot, save
// status, more — the More sheet holds Map info, note attributes, Mods,
// export and audio), the bar-number ruler row (bar numbers with
// timecode, guide at the right end), full-width vertical lanes with
// the judgement line fixed near the bottom, a vertical event column
// beside Lane 1 (with its Notes/Events layer lock and Lock Notes
// toggle at the column head), ONE persistent bottom control band (the
// four-tool toolbar: Move / Note / Select / Erase with undo/redo
// flanking) and, above it, the transport strip — a slim expand
// affordance while collapsed, the playtest controls above it while
// expanded. The minimap visual strip sits 28 dp in from the right
// edge inside a 48 dp interaction column, and the toolbar keeps the
// safe-area inset plus 16 dp of dead margin below it.
// Computed in the same 390-unit short-side system as fullWorkspace,
// so the dock and grid are identical at 2× scale. The dock keeps every
// legacy key (zero rects for tools the More sheet now owns) so paint()
// and the hit layer never dereference a missing rect.
// The judgement line is fixed: judgeY = lanesBottom − 72 (the
// pre-4704c4e offset), with lanesBottom set by the bottom band (the
// collapsed transport strip, toolbar, safe margin) — never by the
// sheet. The stage always keeps its full height (see layout()), so
// the line never moves when the sheet opens, closes or changes
// detent; the inspector overlays above the toolbar instead. At peek
// its top stays below the line; a drag to half/full is a deliberate
// overlay that may cover the line.
// dock.grid spans to the bottom of the layout (the uniform-scaling test
// pins that); the lanes themselves are geometry.lanesClip, which paint()
// uses to clip notes so nothing draws over the toolbar.
// The event column (refined deltas 4/8) sits beside Lane 1 on the
// LEFT, right of the invisible 48 dp pan edge strip; the minimap
// column on the RIGHT must not steal its space, so the lanes shrink
// from the right only. The old horizontal event rail under the lanes
// is gone: the lanes use its height now (lanesBottom no longer
// subtracts a rail), and event selection/placement goes through the
// column instead.
// options.safeBottomPx is the env(safe-area-inset-bottom) value in CSS
// px, read by the mount from the --editor-safe-bottom custom property
// (the settings stage's pattern); the layout adds 16 dp dead margin
// under the toolbar on top of it.
function stanceALayout(stage,zoom,mode='note',options={}){
 const unit=Math.min(stage.width,stage.height)/390;
 const width=stage.width/unit,height=stage.height/unit,sx=stage.sx*unit;
 const W=width,H=height;
 const topH=44,rulerH=44,toolbarH=56,transportStripH=24,transportExpandedH=80;
 const safeBottomUnits=Math.max(0,Number(options.safeBottomPx)||0)/unit;
 const safeMargin=16+safeBottomUnits;
 const toolbarY=H-safeMargin-toolbarH,transportY=toolbarY-transportExpandedH;
 const lanesTop=topH+rulerH,lanesBottom=toolbarY-transportStripH,lanesH=lanesBottom-lanesTop;
 // Minimap (refined delta 8): the visual strip stays 16 dp wide, 28 dp
 // in from the right edge (safe-area padding inside the column); the
 // interaction column is 48 dp wide and is the hit target. Lanes end
 // at the column's left edge.
 const minimapInset=28,minimapW=16,minimapColumnW=48,lanesW=W-minimapColumnW,pitch=lanesW/4,judgeY=lanesBottom-72;
 // Every tool/slider segment is at least 42 layout units wide, so at
 // the 412 px portrait width (sx≈1.056) each is a real 44 CSS px hit
 // area with no inflation — inflated neighbours would overlap and the
 // pinned hit-layer test forbids overlapping tool rects. The three
 // rates share one 'rate' target with three tap zones inside it.
 const dock={
  back:[0,0,42,topH],meta:[42,0,66,topH],bpm:[108,0,44,topH],timingBadge:[152,0,66,topH],
  snap:[218,0,44,topH],snapMode:[262,0,42,topH],save:[304,0,44,topH],more:[348,0,42,topH],
  guide:[W-48,topH,48,rulerH],
  playHere:[0,transportY,66,56],playStart:[66,transportY,66,56],
  rate:[132,transportY,126,56],
  metronome:[258,transportY,66,56],loop:[324,transportY,66,56],
  transportExpand:[0,toolbarY-transportStripH,W,transportStripH],
  undo:[0,toolbarY,44,toolbarH],move:[44,toolbarY,75,toolbarH],note:[119,toolbarY,75,toolbarH],
  selectNotes:[194,toolbarY,75,toolbarH],erase:[269,toolbarY,76,toolbarH],redo:[345,toolbarY,45,toolbarH],
  // The guide-height slider sits just above the judgement line (8 dp
  // clear): it used to sit 56 above the old lanes bottom, but the
  // rail removal moved the lanes bottom down 28, and that old anchor
  // now overlaps the expanded transport controls.
  guideHeight:[0,judgeY-36,lanesW,28],
  // Event column head (refined deltas 4/12): the Notes/Events layer
  // lock and the Lock Notes toggle sit at the top of the column, at
  // x=48 — right of the pan edge strip, inside the lanes. Each is a
  // real 48×44 hit target; the marks area starts below them.
  layerMode:[48,lanesTop,48,44],lockNotes:[48,lanesTop+44,48,44],
  // Copy/paste live in the Select tool's action sheet in Stance A, so
  // their dock anchor is the Select tool's rect (no separate canvas
  // button); xGrid stays absent, as in the other ne013 layouts.
  // Meta / inspect / Mods / export / recording live in the More sheet.
  copyNotes:[194,toolbarY,75,toolbarH],pasteNotes:[194,toolbarY,75,toolbarH],
  mods:[0,0,0,0],export:[0,0,0,0],inspect:[0,0,0,0],recording:[0,0,0,0],
  link:[0,0,0,0],preview:[0,0,0,0],
  zoom:[0,0,0,0],earlier:[0,0,0,0],later:[0,0,0,0],seek:[0,0,0,0],
  grid:[0,lanesTop,W,H-lanesTop],outside:[0,0,W,H],
  dialog:[W/2-125,H/2-80,250,160],discard:[W/2-84,H/2+52,70,70],confirm:[W/2+14,H/2+52,70,70],
 };
 return {
  width,height,px:0,py:0,native:true,sx,sy:sx,dock,stanceA:true,portrait:true,unit,
  grid:{...grid,x:0,y:judgeY,pitch,top:lanesTop,height:lanesH,distance:zoom},
  title:[42,2,66,topH],difficulty:[42,2,66,topH],status:[304,2,44,topH],
  timingBadge:[152,0,66,topH],snapMode:[262,0,42,topH],
  recordingLabel:[0,0,0,0],
  tools:[0,0,W,topH],slidersPanel:null,history:null,clipboard:null,
  timingPanel:null,noteBox:null,dialog:dock.dialog,exportBox:dock.export,showInfo:true,
  ruler:[0,topH,W-48,rulerH],
  minimap:[W-minimapInset-minimapW,lanesTop,minimapW,lanesH],
  minimapColumn:[W-minimapColumnW,lanesTop,minimapColumnW,lanesH],
  // Vertical event column (refined deltas 4/8): the hit rect is 48
  // wide at x=48 (right of the pan edge, far left of the minimap
  // column); the visual strip is 20 wide inside it. Marks start
  // below the 88-unit column head.
  eventColumn:[48,lanesTop+88,48,lanesH-88],
  eventColumnVisual:[48,lanesTop,20,lanesH],
  lanesClip:[0,lanesTop,lanesW,lanesH],
  lanesTop,lanesBottom,lanesH,judgeY,minimapW,minimapInset,minimapColumnW,topH,rulerH,toolbarH,
  toolbarY,transportY,transportStripH,transportExpandedH,safeMargin,
 };
}

// One layout drives the canvas, its real controls and pointer coordinates.
export function editorViewport(w,h,screenMode,editStyle='ne013',distance=grid.distance,mode='note',options={}){
 // The recovered v22 call site passed the distance as the fourth argument.
 if(typeof editStyle==='number'){distance=editStyle;editStyle='ne013';}
 const stage=uiStageViewport(w,h,screenMode),zoom=boundedDistance(distance),graph=editStyle==='nodenote',classic=editStyle==='re013';
 if(graph)return nodenoteLayout(stage,zoom);
 // Stance A: the portrait-phone layout for the default style. Landscape
 // and the other styles keep their existing layouts.
 if(screenMode==='native'&&!classic&&stage.height>stage.width)return stanceALayout(stage,zoom,mode,options);
 // One extra CSS pixel (or a scrollbar) must not replace the whole toolbar.
 // Change composition only when the aspect supplies a useful new column
 // (two authored lanes) or one full beat; otherwise extend the source plane.
 const extraColumn=stage.width-480>=2*grid.pitch-1e-6,extraBeat=stage.height-360>=grid.distance-1e-6;
 if(screenMode==='native'&&!classic&&(extraColumn||extraBeat))return fullWorkspace(stage,zoom,graph,mode);
 const dx=stage.width-480,dy=stage.height-360;
 // Start in the authored lane and beat coordinates. A tall Full stage
 // exposes more real beats; the classic wide budget below only alters X.
 // Dock/control and grid pointer geometry come from this same plane.
 const field={...grid,x:grid.x+dx,y:grid.y+dy,top:0,height:stage.height,distance:graph?grid.pitch*4*180/350*zoom/grid.distance:zoom};
 const dock={...(classic?classicDock:graph?nodenoteDock:originalDock)};
 // Re:013 Full keeps the authored tools and time axis. Give the existing
 // event columns a real gutter first; use the remaining width for lane
 // separation and touch input, not for scaling the UI or shifting it right.
 const classicExtra=classic?Math.max(0,dx-8):0;
 const eventGutter=Math.min(45,classicExtra),edgeGrowth=Math.min(32,classicExtra-eventGutter);
 if(classicExtra){
  const extra=classicExtra-eventGutter-edgeGrowth;
  field.x-=edgeGrowth+extra;field.pitch+=extra/4;
 }
 for(const id of ['note','meta','inspect','events','guide','link','playHere']){
  if(dock[id]?.[1]===315){const [x,y,bw,bh]=dock[id];dock[id]=[x,y+dy,bw,bh];}
 }
 for(const [i,id] of ['playStart','earlier','later'].entries()){
  const [x,y,bw,bh]=dock[id],f=edgeGrowth/32;
  // Expand just these three hit areas at the edge, keeping the color event
  // track between the staff and the controls. Icons keep their own size.
  const fit=(old,target)=>old+(target-old)*f;
  dock[id]=[fit(x+dx,stage.width-46),fit(y+dy,stage.height-132+44*i),fit(bw,44),fit(bh,44)];
 }
 for(const id of ['discard','confirm']){
  const [x,y,bw,bh]=dock[id];dock[id]=[x+dx/2,y+dy/2,bw,bh];
 }
 dock.grid=[field.x,field.top,field.pitch*4,field.height];
 dock.outside=[0,0,stage.width,stage.height];
 return {
  ...stage,dock,grid:field,
  title:[14,79,classic?158:212],difficulty:[14,102,classic?158:212],status:graph?[10,303+dy,214]:[10,300+dy,214],recordingLabel:[14,126,classic?158:212],
  tools:[0,10,classic?224:240,40],history:classic?[0,145,174,40]:[0,145,94,40],clipboard:classic?null:[0,190,158,40],
  timingPanel:classic?[24,193,176,74]:null,noteBox:[0,315+dy,classic?210:232,40],dialog:[115+dx/2,105+dy/2,250,150],
  exportBox:classic?[180,10,40,40]:[200,10,40,40],
 };
}
export function editorViewportCell(layout,x,y,base=0,divide=grid.divide){
 const [left,top,width,height]=layout.dock.grid;
 if(x<left||x>=left+width||y<top||y>=top+height)return null;
 const {y:line,pitch,distance}=layout.grid;
 // Keep the authored beat scale; only the field occupies a different space.
 return editorCell(grid.x+(x-left)/pitch*grid.pitch,grid.y+(y-line)*grid.distance/distance,base,divide);
}
export function editorViewportPoint(layout,x,y,base=0){
 const [left,top,width,height]=layout.dock.grid;
 const {y:line,pitch,distance}=layout.grid;
 return {lane:(x-left)/pitch+0.5,beat:base+(line-y)/distance,inField:x>=left&&x<left+width&&y>=top&&y<top+height};
}
export function editorGraphCell(layout,x,y,base=0,divide=grid.divide,xDivision=4){
 const [left,top,width,height]=layout.dock.grid;
 if(x<left||x>=left+width||y<top||y>=top+height)return null;
 const {y:line,pitch,distance}=layout.grid;
 const lane=snapGraphLane(Math.max(0.5,Math.min(4.5,(x-left)/pitch+0.5)),xDivision);
 if(!(lane>=1&&lane<=4))return null;
 const beat=snapBeat(base+(line-y)/distance,divide);
 return Number.isFinite(beat)&&Math.abs(beat)<=10000?{beat,lane}:null;
}
const editorHeight=value=>Number.isFinite(Number(value))?Number(value):0;
// Original main/j@: Guide heights are stored unscaled; main/clc uses HEI ×0.75.
const guideLift=height=>height*.75;
const editorGuidePoint=row=>{
 const beat=Number(row[0]),lane=Number(row[1]);
 return Number.isFinite(beat)&&Number.isFinite(lane)?{
  beat,lane:Math.max(.5,Math.min(4.5,lane)),height:editorHeight(row[2]),
 }:null;
};
// main/bn* and bH truncate to three decimals after beat snapping.
function guideBeat(beat,divide){
 const snapped=snapBeat(beat,divide);
 return Math.sign(snapped)*Math.floor(Math.abs(snapped)*1000+1e-8)/1000||0;
}
// Original main/bn*: Guide mode uses eighth-lane positions, not note lanes.
export function classicGuideCell(point,divide,origin=0){
 if(!point?.inField||!Number.isFinite(point.lane)||!Number.isFinite(point.beat))return null;
 // MOVE snaps relative to the original lane (e.g. 3.6 → 3.725).
 const relative=origin+Math.round((point.lane-origin)*8)/8;
 const lane=Math.min(4.5,Math.max(.5,Math.round(relative*1000)/1000));
 const beat=guideBeat(point.beat,divide);
 return Number.isFinite(lane)&&Math.abs(beat)<=10000?{beat,lane}:null;
}
const color=(ctx,text,x,y,size,max,fill='#fff',align='left')=>glyph(ctx,text,x,y,size,max,align,fill);
const uiText=(ctx,text,x,y,size,max,fill,align='left',weight=700)=>{
 if(text==null||max<=0)return;
 ctx.save();ctx.fillStyle=fill;ctx.font=`${weight} ${size}px system-ui,-apple-system,"Noto Sans JP",sans-serif`;
 ctx.textAlign=align;ctx.textBaseline='middle';
 let copy=String(text);
 if(ctx.measureText(copy).width>max){const chars=Array.from(copy);while(chars.length&&ctx.measureText(chars.join('')+'…').width>max)chars.pop();copy=chars.length?chars.join('')+'…':'';}
 if(copy)ctx.fillText(copy,x,y);ctx.restore();
};
const uiFitSize=(ctx,text,size,max,weight=700,min=4)=>{
 if(!ctx||max<=0)return size;
 let s=size;ctx.save();ctx.font=`${weight} ${s}px system-ui,-apple-system,"Noto Sans JP",sans-serif`;
 while(s>min&&ctx.measureText(String(text)).width>max){
  s=Math.max(min,Math.round((s-.2)*100)/100);
  ctx.font=`${weight} ${s}px system-ui,-apple-system,"Noto Sans JP",sans-serif`;
 }
 ctx.restore();return s;
};
const roundRectPath=(ctx,x,y,w,h,r=4)=>{
 const radius=Math.max(0,Math.min(r,w/2,h/2));
 ctx.beginPath();ctx.moveTo(x+radius,y);ctx.arcTo(x+w,y,x+w,y+h,radius);ctx.arcTo(x+w,y+h,x,y+h,radius);
 ctx.arcTo(x,y+h,x,y,radius);ctx.arcTo(x,y,x+w,y,radius);ctx.closePath();
};

export function mountChartEditor(root){
 const canvas=root.querySelector(':scope > canvas'),ctx=canvas.getContext('2d',{alpha:false});
 const heading=root.querySelector('h2'),live=root.querySelector(':scope > p[role=status]')??root.querySelector('[role=status]');
 // The Scratch template file input is browser-required UI (a canvas
 // cannot open a file picker); it stays hidden and is only ever clicked
 // from the export panel. Export itself is a dock panel now.
 const templateInput=root.querySelector('#chart-editor-export-template');
 const recordingInput=root.querySelector('#chart-editor-recording-file'),recordingName=root.querySelector('#chart-editor-recording-name');
 // The Mod file input is browser-required UI (a canvas cannot open a
 // file picker); it stays hidden and is only ever clicked from the Mod
 // panel's add buttons. The Mod screen itself is a dock panel now.
 const modInput=root.querySelector('#chart-editor-mod-file');
 let modBusy=false,modGeneration=0,pendingModLanguage=null;
 const prefs=createStylePreferences(globalThis.localStorage);
 let working=null,settings=null,geometry=null,view=null,dragging=null,keyboardMove=null,current=null;
 let base=0,divide=grid.divide,distance=grid.distance,xDivision=4,mode='note',confirming=false,saving=false,changed=false;
 let palette=stylePalette(prefs.edit),blue=palette.accent,grey=palette.soft,disabledInk=palette.graph?'#a8b2bc':'#aaa';
 // The canvas is the one transparent hit layer. hoverId / focusId /
 // pressedId replace the :hover / :focus-visible / :active states the
 // removed HTML buttons used to carry; hitTargets is rebuilt from the
 // live state on every paint, so drawing and hitting share one source.
 let hitTargets=[],hoverId=null,focusId='grid',pressedId=null,sliderDrag=null,eventDrag=null,keyboardFocus=false;
 let recordingHidden=true,lastCanvasLabel='';
 const hitDisabled=id=>hitTargets.find(t=>t.id===id)?.disabled??true;
 const hitHovered=id=>hoverId===id||pressedId===id;
 const hitFocused=id=>focusId===id&&keyboardFocus&&document.activeElement===canvas;
 let guideMove=null,guideHover=null,guideHeight=0,guideHeightGesture=null,lastGuidePointerY=null;
 let selectedRecording=null,activeRecordingName='',recordingJob=null;
 // Waveform peaks for the current recording ({peaks,duration} or null),
 // the metronome switch (per device, persisted), and the save/autosave
 // timestamps the indicator shows.
 let waveform=null,lastSavedAt=null,autosavedAt=null,autosaveTimer=0;
 // Delta 10 (refined): the last real save failed — persistent until a
 // save succeeds or the user dismisses it from the save sheet.
 let saveFailed=false;
 // Delta 6: the timing step was explicitly skipped — tools unlock,
 // the badge stays "Timing Unverified".
 let timingSkipped=false;
 // Delta 12: audio load state (chart stays editable when it fails),
 // Linear grid toggle (delta 5) and waveform opacity (§H4), persisted.
 let audioLoad=createAudioLoadState();
 let linearGrid=true,waveformOpacity=1;
 try{linearGrid=globalThis.localStorage?.getItem('rustlaser-editor-linear-grid')!=='0';}catch{}
 try{waveformOpacity=clampWaveformOpacity(Number(globalThis.localStorage?.getItem('rustlaser-editor-waveform-opacity')),1);}catch{}
 // New P0 (InferHub §9): the backup lands at gesture end, with a
 // crash journal written during the gesture.
 const gestureAutosave=createGestureAutosave({
  writeBackup:json=>{
   if(!working)return false;
   const ok=writeAutosaveBackup(globalThis.localStorage,autosaveBackupKey(working.value()),json);
   if(ok){autosavedAt=Date.now();if(panels?.kind()==='save')panels.refresh();paint();}
   return ok;
  },
  writeJournal:json=>{
   if(!working)return false;
   return writeAutosaveBackup(globalThis.localStorage,autosaveJournalKey(working.value()),json);
  },
 });
 let metronomeOn=false;
 try{metronomeOn=globalThis.localStorage?.getItem('rustlaser-editor-metronome')==='1';}catch{}
 let localClipboard=null,selectionDrag=null,selectionRect=null,touchMove=null,linkStart=null,classicLinkStart=null,pan=null,panFrame=0;
 // Stance A state: timing lock, transport rates/loop, the collapsed
 // transport strip, drag readout and the minimap / event-column /
 // ruler gestures. snapFine is the Fine/Snap mode the top bar renders (delta
 // 9: tap toggles it, press-and-hold the Snap control is temporary
 // Free while held); notePill is the Note sub-selector (delta 2:
 // tap/hold/slide-stamp); operationLock is the touch-target lock
 // (InferHub §5) painted from touch-down until release; edgePanPending
 // is a touch that started in the left 48 dp pan strip (delta 3).
 // layerMode is the Notes/Events layer lock (delta 4, §G2): in Events
 // mode notes dim to 30% and lock against touch, and the event column
 // takes taps; notesLocked is the Lock Notes toggle (refined delta 12,
 // §J5, notes-only) with its on-canvas indicator (notesLockedFlash).
 let timingConfirmed=false,playRate=1,loopPreview=false,transportExpanded=false,snapFine=false,snapHeldFree=false,snapHoldTimer=0,notePill='tap',operationLock=null,edgePanPending=null,pressedPointerId=null,dragReadout=null,minimapDrag=null,eventColumnTap=null,rulerTap=null,noteDrag=null,audioCtx=null;
 let layerMode='notes',notesLocked=false,notesLockedFlash=false,notesLockedTimer=0,eventTab='tempo';
 const fieldPointerTrack=new Map();let pinchGesture=null,longPressTimer=0,suppressTap=false;
 function setGuideHeight(raw,origin=0){
  const height=Math.max(0,Math.min(100,origin+Math.round((raw-origin)/10)*10))||0;
  if(guideMove)guideMove.height=height;
  else guideHeight=height;
 }
 function cancelGuideMove(){
  guideHover=null;
  if(!guideMove)return;
  guideMove=null;guideHeightGesture=null;lastGuidePointerY=null;
  dragging=null;current=null;
 }
 const dirty=()=>Boolean(working?.dirty||selectedRecording);
 const setStatus=text=>{if(live.textContent!==text)live.textContent=text;};
 // ---- Export transport state (the old editor-export-ui.mjs state
 // machine, now owned by the editor; the export panel only shows it).
 // generation drops a stale transport when the chart is re-opened.
 let exportGeneration=0,exportBusy=false,exportUpload=null,exportDraft=null;
 let exportTemplateApproved=false,exportHubRights=false,exportReceiptUrl=null;
 const exportOpen=()=>sheetOpen()&&panels?.kind()==='export';
 const refreshExport=()=>{if(panels?.kind()==='export')panels.refresh();};
 function exportClearUpload(){
  if(exportUpload){if(exportBusy)exportBusy=false;exportUpload.abort();exportUpload=null;}
  exportDraft=null;exportHubRights=false;exportReceiptUrl=null;
  panels?.setExportState?.({draft:null,receipt:null,status:''});
 }
 async function exportSave(format){
  if(exportBusy)return;
  if(!working||confirming||saving||recordingJob||modsOpen()||!settings?.export){
   setStatus('いまは譜面を書き出せません。');return;
  }
  const token=exportGeneration;
  try{
   exportBusy=true;refreshExport();setStatus('書き出し中…');paint();
   await settings.export(format,working.value(),{template:templateInput.files?.[0],approveTemplateArt:exportTemplateApproved,recording:selectedRecording});
   if(token===exportGeneration){setStatus('');closeSheet();}
  }catch(error){
   if(token===exportGeneration){const message=error.message||'書き出せませんでした。';setStatus(message);panels?.setExportState?.({status:message});}
  }finally{if(token===exportGeneration){exportBusy=false;refreshExport();paint();}}
 }
 async function exportStartHub(){
  if(exportBusy||typeof settings?.prepareUpload!=='function')return;
  if(!working||confirming||saving||recordingJob||modsOpen()){setStatus('いまは譜面を投稿できません。');return;}
  exportClearUpload();const ctrl=new AbortController();exportUpload=ctrl;
  exportBusy=true;refreshExport();panels?.setExportState?.({status:'アカウントと同梱ファイルを確認しています…'});
  try{
   const prepared=await settings.prepareUpload(working.value(),{recording:selectedRecording,signal:ctrl.signal});
   if(exportUpload!==ctrl||!exportOpen())return;
   exportDraft=prepared;
   panels?.setExportState?.({draft:{user:prepared.user,fileBytes:prepared.fileBytes,title:prepared.title},
    status:'この譜面と音源を審査に送ります。',
    form:{title:prepared.title,version:'1.0',description:'',license:''}});
  }catch(error){if(exportUpload===ctrl)panels?.setExportState?.({status:error.message||'投稿を開始できません。'});}
  finally{if(exportUpload===ctrl){exportBusy=false;refreshExport();}}
 }
 async function exportSubmit(form){
  if(exportBusy||!exportDraft||!exportUpload)return;
  const ctrl=exportUpload,current=exportDraft;
  exportBusy=true;refreshExport();panels?.setExportState?.({status:'審査に送信しています…'});
  try{
   const item=await current.submit({...form,rightsConfirmed:exportHubRights},ctrl.signal);
   if(exportUpload!==ctrl)return;
   exportDraft=null;
   exportReceiptUrl='https://game.nyaitter.jp/#/maps/item/'+encodeURIComponent(item.id)+'/v/'+encodeURIComponent(item.version);
   panels?.setExportState?.({draft:null,receipt:exportReceiptUrl,
    status:'審査待ちです。まだ公開されていません。'});
  }catch(error){
   if(exportUpload!==ctrl)return;
   panels?.setExportState?.({status:error.message||'提出結果を確認できません。Ne:Hubを確認してください。'});
   if(['ACCOUNT_CHANGED','RECEIPT_UNCONFIRMED'].includes(error.code)){
    exportDraft=null;panels?.setExportState?.({draft:null});
   }
  }finally{if(exportUpload===ctrl){exportBusy=false;refreshExport();}}
 }
 templateInput.addEventListener('change',()=>{refreshExport();paint();});
 let preview=null,previewing=false,eventHover=null;
 let panels=null;
 // The classic event tracks used to be invisible HTML buttons over the
 // chart; they are hit targets on the canvas now (see editorHitTargets),
 // and their pointer drag / click lives in the canvas handlers below.
 function eventBeatAt(clientY){
  const local=(clientY-root.getBoundingClientRect().top-geometry.py)/geometry.sy;
  return snapBeat(base+(geometry.grid.y-local)/geometry.grid.distance,divide);
 }
 function useEventTrack(type,beat){
  if(!working||confirming||saving||previewing||modsOpen()||exportOpen()||!Number.isFinite(beat)||Math.abs(beat)>10000)return;
  if(mode==='addevent'){edit(()=>working.toggleClassicEvent(type,beat,divide));return;}
  if(mode!=='event-edit'&&mode!=='move')return;
  const tolerance=20/geometry.grid.distance;
  let nearest=-1,best=tolerance;
  for(const [index,row] of working.events()[type].entries()){
   const d=Math.abs(Number(row[0])-beat);
   if(d<=best){nearest=index;best=d;}
  }
  if(nearest>=0)openSheet('events',{type,index:nearest});
 }
 const openSheet=(kind,details={})=>{
  if(!working||saving||exportOpen())return;
  if(confirming&&kind!=='confirm')return;
  cancelGuideMove();classicLinkStart=null;guideHeightGesture=null;
  if(kind==='inspect'){
   const note=details.note??inspectTarget();
   if(!note){setStatus('ノーツを選んでください。');paint();return;}
   panels.open('note',{note});
   return;
  }
  panels.open(kind,details);
  paint();
 };
 // Tap-to-select opens the inspector at peek (Stance A + refined delta 4):
 // selecting a note by tapping it shows its attributes; a selection
 // change while the note sheet is open swaps contents and keeps the
 // detent (openPanel); clearing the selection closes a note/selection
 // sheet. `toggle` is the Select tool's tap-toggle: toggling the last
 // note off closes the sheet, toggling one off while others remain
 // shows the remaining selection.
 function inspectTappedNote(note,{toggle=false}={}){
  if(!note||!working)return false;
  if(toggle)working.select(note,{toggle:true});
  else working.selectOnly(note);
  if(!working.selected.size){
   if(panels?.kind()==='note'||panels?.kind()==='selection')closeSheet();
   return false;
  }
  openSheet('inspect',working.selected.has(note)?{note}:{});
  return true;
 }
 const closeSheet=()=>{if(panels?.isOpen())panels.close();};
 const sheetOpen=()=>Boolean(panels?.isOpen());
 // The Mod screen is a dock panel now, not a modal: whether it is open
 // is just the open sheet's kind.
 const modsOpen=()=>sheetOpen()&&panels?.kind()==='mods';
 const previewOpen=()=>sheetOpen()&&panels?.kind()==='preview';
 // The More sheet's entries call back into the stage: opening another
 // sheet replaces it (sheets never stack), and the audio entry opens
 // the browser-required file picker.
 const openMoreSheet=(kind,details)=>{openSheet(kind,details);};
 const pickRecordingFile=()=>{if(!recordingHidden)recordingInput.click();};
 function syncConfirming(){confirming=sheetOpen()&&panels?.kind()==='confirm';}
 function inspectTarget(){
  if(!working)return null;
  if(working.selected.size)return [...working.selected][0];
  const cell=current??{beat:base,lane:1};
  return working.at(cell.beat,cell.lane)??null;
 }
 panels=mountEditorPanels(root,{
  getModel:()=>working,
  getStyle:()=>prefs.edit,
  getCurrent:()=>({beat:current?.beat??base,lane:current?.lane??1}),
  getDivide:()=>divide,
  getGuideHeight:()=>guideMove?.height??guideHeight,
  // Lock Notes (refined delta 12): the sheets ask the stage whether
  // note mutations are locked; event edits never check this.
  notesLocked:()=>notesLocked,
  edit:(action)=>edit(action),
  status:()=>live.textContent,
  save:(asCopy)=>{void save(asCopy);},
  openSongInfo:()=>{if(typeof settings?.openSongInfo==='function')settings.openSongInfo();},
  // The More sheet's entries: opening another sheet replaces it, and
  // the audio entry opens the browser-required file picker.
  openSheet:(kind,details)=>{openMoreSheet(kind,details);},
  pickRecording(){pickRecordingFile();},
  isRecordingAvailable:()=>!recordingHidden,
  changed:()=>{changed=true;setStatus('');},
  repaint:()=>{if(panels?.isOpen())panels.refresh();},
  panelsChanged:()=>{if(panels?.isOpen())panels.refresh();},
  dockChanged:()=>{syncConfirming();paint();},
  confirmSave:()=>{void save(false);},
  discardAndClose:()=>{if(!saving)settings.close();},
  cancelConfirm:()=>{closeSheet();canvas.focus({preventScroll:true});},
  focusAfterClose:(closedKind)=>{
   // Closing the export panel aborts an in-flight Hub upload, like the
   // old menu's toggle handler did.
   if(closedKind==='export')exportClearUpload();
   try{canvas.focus({preventScroll:true});}catch{}
  },
  // Mod add/remove stays in the editor screen: the panel's add buttons
  // open the browser-required file picker, remove goes through the
  // model's undoable history. The bytes stay data-only, never executed.
  pickModFile(language){pickModFile(language);},
  removeMod(id){if(!working)return;if(edit(()=>working.removeMod(id)))panels?.refresh();},
  isModBusy:()=>modBusy,
  // Export: the panel shows the transport state owned above and calls
  // back into it.
  getExportState:()=>({busy:exportBusy,
   canUpload:typeof settings?.prepareUpload==='function',
   hasTemplate:!!templateInput.files?.length,
   templateName:templateInput.files?.[0]?.name??'',
   templateApproved:exportTemplateApproved,hubRights:exportHubRights}),
  exportSave(format){void exportSave(format);},
  exportPickTemplate(){if(!exportBusy)templateInput.click();},
  exportSetTemplateApproval(checked){exportTemplateApproved=checked;refreshExport();},
  exportSetHubRights(checked){exportHubRights=checked;refreshExport();},
  exportStartHub(){void exportStartHub();},
  exportSubmit(form){void exportSubmit(form);},
  exportOpenReceipt(){if(exportReceiptUrl)globalThis.open?.(exportReceiptUrl,'_blank','noopener');},
  // Preview panel: jump-to-beat and the metronome switch.
  getBase:()=>base,
  jumpToBeat(value){jumpToBeat(value);},
  isMetronomeOn:()=>metronomeOn,
  toggleMetronome(){toggleMetronome();},
  // Stance A sheet contract: timing-first lock, waveform/BPM detect,
  // checker jump + resnap, selection copy/paste/quantize/mirror.
  timingState(){return timingState();},
  confirmTiming(payload){return confirmTiming(payload);},
  getWaveform(){return getWaveform();},
  skipTiming(){skipTiming();},
  getAudioState(){return {...audioLoad};},
  retryAudioLoad(){retryAudioLoad();},
  getWaveformOpacity(){return waveformOpacity;},
  setWaveformOpacity(value){
   waveformOpacity=clampWaveformOpacity(value,1);
   try{globalThis.localStorage?.setItem('rustlaser-editor-waveform-opacity',String(waveformOpacity));}catch{}
   paint();
  },
  getLinearGrid(){return linearGrid;},
  setLinearGrid(value){
   linearGrid=Boolean(value);
   try{globalThis.localStorage?.setItem('rustlaser-editor-linear-grid',linearGrid?'1':'0');}catch{}
   paint();
  },
  getVolumes(){return {bgm:audioPreferences.get('music'),hitsound:audioPreferences.get('sfx'),metronome:audioPreferences.get('metronome')};},
  setVolume(channel,value){
   audioPreferences.set(channel==='bgm'?'music':channel==='hitsound'?'sfx':'metronome',Number(value));
   paint();
  },
  getSaveState(){return {saveFailed,saving};},
  dismissSaveFailure(){saveFailed=false;paint();},
  detectBpm(){return detectBpm();},
  copySelection(){return copySelectionSync();},
  pasteSelection(clip){return pasteSelectionSync(clip);},
  resnapNote(finding){return resnapNote(finding);},
  quantizeSelection(){return quantizeSelection();},
  mirrorSelection(){return mirrorSelection();},
  deleteSelection(){deleteSelection();},
  runChecks(){return runChecks();},
  // Save panel: the autosave backup, for restore.
  getAutosaveState(){
   if(!working)return {hasBackup:false};
   const chart=working.value(),key=autosaveBackupKey(chart);
   const raw=readAutosaveBackup(globalThis.localStorage,key);
   if(!raw)return {hasBackup:false};
   return {hasBackup:true,differs:raw!==JSON.stringify(chart)};
  },
  restoreAutosave(){
   if(!working||!settings)return;
   const chart=parseAutosaveBackup(readAutosaveBackup(globalThis.localStorage,autosaveBackupKey(working.value())));
   if(!chart){setStatus('バックアップを復元できませんでした。');return;}
   editor.open(chart,settings);
  },
 });
 // The Mod panel's add buttons open this file picker; the read runs
 // through the same validation as the old dialog (readModSource), and a
 // stale read (editor closed or another chart opened meanwhile) is
 // dropped by the generation check.
 function pickModFile(language){
  if(!working||modBusy||saving||confirming)return;
  pendingModLanguage=language;modInput.accept=language==='sprite3'?'.sprite3':'.ts';modInput.click();
 }
 modInput.addEventListener('change',async()=>{
  const file=modInput.files?.[0],language=pendingModLanguage;modInput.value='';pendingModLanguage=null;
  const chart=working;
  if(!file||!language||!chart||modBusy)return;
  const ticket=modGeneration;modBusy=true;setStatus('読み込み中…');paint();
  try{
   // ID only identifies the entry inside this one chart draft.
   const id=globalThis.crypto?.randomUUID?.()??'mod-'+Date.now()+'-'+Math.random().toString(36).slice(2);
   const source=await readModSource(language,file,id);
   if(modGeneration!==ticket||chart!==working)return;
   const added=edit(()=>working.addMod(source));
   if(added===true){panels?.setMessage('');setStatus('');}
   else if(panels?.isOpen())panels.setMessage(live.textContent||'Modを追加できませんでした。');
  }catch(error){
   if(modGeneration===ticket){const message=error.message||'Modを読み込めませんでした。';panels?.setMessage(message);setStatus(message);}
  }finally{
   if(modGeneration===ticket){modBusy=false;if(panels?.isOpen())panels.refresh();paint();}
  }
 });
 function syncPreview(ticket){
  if(!ticket.control?.getTime)return;
  const beat=ticket.clock(ticket.control.getTime()*1000-ticket.offset);
  ticket.beat=beat;
  base=Math.max(0,beat);
  canvas.dataset.previewBeat=String(Number(beat.toFixed(5)));
 }
 function stopPreview(restore=false){
  if(!preview)return;
  cancelAnimationFrame(preview.frame);
  const control=preview.control,startBeat=preview.startBeat;preview=null;previewing=false;
  // A finished playtest returns to the spot it started from; a manual
  // stop keeps the playhead where it is, so the user can edit there.
  if(restore&&Number.isFinite(startBeat))base=Math.min(limit(),Math.max(0,startBeat));
  try{control?.stop?.();}catch{}
  setStatus('');paint();
 }
 async function startPreview(fromStart){
  if(!working||!settings?.preview)return;
  cancelGuideMove();stopPreview();guideHeightGesture=null;
  stopPanMomentum();
  const chart=working.value();
  const ticket={clock:createBeatClock(chart.bpm,chart.tempo),offset:Number(chart.offset)||0};
  preview=ticket;previewing=true;
  const beat=fromStart?0:snapBeat(Math.min(limit(),Math.max(0,base)),divide);
  ticket.startBeat=beat;
  // Re:LASER's EDITOR.setupPlayer starts the recording at zero for either
  // PLAY control when its selected beat is zero, independently of Map offset.
  const fromRecordingStart=fromStart||(prefs.edit==='re013'&&beat===0);
  setStatus(fromStart?'先頭から試聴を準備中…':'この位置から試聴を準備中…');paint();
  try{
   const control=await settings.preview({beat,fromRecordingStart,chart,recording:selectedRecording,metronome:metronomeOn,rate:playRate},{
    onEnd(){
     if(preview!==ticket)return;
     if(loopPreview){stopPreview(true);void startPreview(false);}
     else stopPreview(true);
    },
   });
   if(preview!==ticket){try{control?.stop?.();}catch{}
    return;}
   ticket.control=control;
   setStatus('');
   const follow=()=>{
    if(preview!==ticket)return;
    syncPreview(ticket);paint();
    ticket.frame=requestAnimationFrame(follow);
   };
   follow();
  }catch(error){if(preview===ticket){preview=null;previewing=false;setStatus(error.message||'試聴できません。');paint();}}
 }
 function togglePreview(fromStart){
  if(previewing){stopPreview();return;}
  void startPreview(fromStart);
 }
 function toggleMetronome(){
  metronomeOn=!metronomeOn;
  try{globalThis.localStorage?.setItem('rustlaser-editor-metronome',metronomeOn?'1':'0');}catch{}
  // A running preview restarts from its current position with the new
  // setting; otherwise the toggle applies to the next preview.
  if(previewing){stopPreview();void startPreview(false);}
  if(panels?.kind()==='preview')panels.refresh();
  paint();
 }
 function jumpToBeat(value){
  if(!working)return;
  const parsed=Number(value);
  if(!Number.isFinite(parsed))return;
  base=Math.min(limit(),Math.max(0,snapBeat(parsed,divide)));
  current=null;
  // The checker jumps to an issue: select the notes on that beat so the
  // sheet and the playfield agree on what is being fixed.
  working.clearSelection();
  for(const note of working.notes)
   if(Math.abs(note.beat-parsed)<0.5/divide)working.select(note,{additive:true});
  paint();
 }
 // Placing a note plays a short click (Stance A P0 6).
 function placementClick(){
  try{
   const AC=globalThis.AudioContext??globalThis.webkitAudioContext;
   if(!AC)return;
   audioCtx??=new AC();
   if(audioCtx.state==='suspended')void audioCtx.resume();
   const t=audioCtx.currentTime,osc=audioCtx.createOscillator(),gain=audioCtx.createGain();
   osc.frequency.value=880;gain.gain.setValueAtTime(0.5*audioPreferences.gain('sfx'),t);
   gain.gain.exponentialRampToValueAtTime(0.001,t+0.07);
   osc.connect(gain);gain.connect(audioCtx.destination);
   osc.start(t);osc.stop(t+0.08);
  }catch{}
 }
 // ---- Sheet api: timing, checker, selection (the sheet agent's contract)
 function timingState(){
  const meta=working?.meta()??{};
  return {confirmed:timingConfirmed,skipped:timingSkipped,bpm:Number(meta.bpm)||120,offset:Number(meta.offset)||0};
 }
 // Delta 6: note tools lock only while timing is neither confirmed
 // nor explicitly skipped — the skip is a real path, not a wall.
 const timingLocked=()=>!timingConfirmed&&!timingSkipped;
 function skipTiming(){
  if(!working)return;
  timingSkipped=true;
  if(panels?.kind()==='timing')closeSheet();
  paint();
 }
 function confirmTiming(payload){
  if(!working)throw Error('編集できるMapがありません。');
  const result=edit(()=>working.updateMeta({bpm:Number(payload?.bpm),offset:Number(payload?.offset)}));
  timingConfirmed=true;
  if(panels?.kind()==='timing')closeSheet();
  paint();
  return result;
 }
 function getWaveform(){return waveform;}
 function detectBpm(){
  if(!waveform?.peaks?.length||!(waveform.duration>0))return null;
  const found=detectBpmFromPeaks(waveform.peaks,waveform.duration);
  return found?{bpm:found.bpm,confidence:found.confidence}:null;
 }
 function copySelectionSync(){
  if(!working||!working.selected.size)return null;
  const copy=working.copyNotes();if(!copy)return null;
  localClipboard=copy;return copy;
 }
 function pasteSelectionSync(clip){
  const notes=pasteClip(clip);
  return notes||false;
 }
 // Resnap the note a checker finding points at, to the current divisor.
 function resnapNote(finding){
  if(!working||!finding)return false;
  if(notesLocked){flashNotesLocked();return false;}
  const note=working.at(finding.beat,finding.lane)??working.notes.find(n=>Math.abs(n.beat-finding.beat)<1e-9&&n.lane===finding.lane);
  if(!note)return false;
  return edit(()=>working.updateNote(note,{beat:snapBeat(note.beat,divide)}))??false;
 }
 function quantizeSelection(){
  if(!working)return false;
  return edit(()=>working.quantizeSelected(divide))??false;
 }
 function mirrorSelection(){
  if(!working)return false;
  return edit(()=>working.mirrorSelected())??false;
 }
 function runChecks(){
  if(!working)return [];
  const findings=checkChart(working.value(),{durationSec:waveform?.duration??null},divide);
  openSheet('check',{findings});
  return findings;
 }
 async function refreshWaveform(){
  if(typeof settings?.waveform!=='function'){waveform=null;audioLoad=nextAudioLoadState(audioLoad,{type:'clear'});paint();return;}
  if(!selectedRecording){waveform=null;audioLoad=nextAudioLoadState(audioLoad,{type:'clear'});paint();return;}
  // Audio loading state (new P0, InferHub missing #6): decoding
  // progress while it runs, an unavailable state with Retry on
  // failure — and the chart stays editable either way (a null
  // waveform only falls back to no-waveform lanes).
  audioLoad=nextAudioLoadState(audioLoad,{type:'start'});paint();
  try{waveform=await settings.waveform(selectedRecording);}
  catch(error){waveform=null;audioLoad=nextAudioLoadState(audioLoad,{type:'fail',error:error?.message});paint();return;}
  audioLoad=nextAudioLoadState(audioLoad,waveform?{type:'ready'}:{type:'fail',error:'波形を作れませんでした。'});
  paint();
 }
 // Retry after an audio failure: re-decode the loaded recording, or
 // reopen the file picker when no recording survived validation.
 function retryAudioLoad(){
  if(!selectedRecording){pickRecordingFile();return;}
  void refreshWaveform();
 }
 // The recording's waveform as a faint vertical strip down the grid:
 // time runs along the beat axis, amplitude across the lanes.
 function drawWaveform(){
  if(!waveform||!geometry||!working)return;
  const {peaks,duration}=waveform;
  if(!peaks?.length||!(duration>0))return;
  const meta=working.meta(),bpm=Number(meta.bpm)||120,offset=Number(meta.offset)||0;
  const tempo=working.events().tempo??[];
  const {grid:fieldGrid}=geometry;
  const left=fieldGrid.x,top=fieldGrid.top,height=fieldGrid.height,pitch=fieldGrid.pitch,spacing=fieldGrid.distance;
  const cx=left+pitch*2,maxHalf=pitch*2*0.9;
  ctx.save();
  ctx.beginPath();ctx.rect(left,top,pitch*4,height);ctx.clip();
  ctx.strokeStyle=palette.soft;ctx.globalAlpha=waveformAlpha(waveformOpacity);ctx.lineWidth=1;
  ctx.beginPath();
  for(let y=top;y<=top+height;y+=2){
   const beat=base+(fieldGrid.y-y)/spacing;
   const bucket=waveformBucketAt(peaks,duration,(beatToMs(bpm,tempo,beat)+offset)/1000);
   const amp=bucket<0?0:peaks[bucket];
   const half=amp>0?Math.max(1,amp*maxHalf):0;
   if(half>0){ctx.moveTo(cx-half,y);ctx.lineTo(cx+half,y);}
  }
  ctx.stroke();ctx.restore();
 }
 // Autosave backup of the working chart, so an interrupted edit can
 // be restored from the save panel. Edits apply immediately in memory;
 // the backup is debounced while a gesture runs and flushed when the
 // gesture ends (new P0, InferHub §9) — never per pointer move.
 function scheduleAutosaveBackup(){
  if(!working)return;
  gestureAutosave.noteEdit(JSON.stringify(working.value()));
 }
 function beginAutosaveGesture(){
  if(!working)return;
  gestureAutosave.beginGesture(JSON.stringify(working.value()));
 }
 function flushAutosaveAtGestureEnd(){
  gestureAutosave.endGesture();
 }
 const limit=()=>Math.min(9998,working.notes.reduce((peak,n)=>Math.max(peak,n.beat),0)+16);
 function shift(beats){
  if(!working||confirming||saving)return;
  base=Math.min(limit(),Math.max(0,snapBeat(base+beats,divide)));current=null;paint();
 }
 // Lock Notes (refined delta 12, §J5, notes-only): refuse a note
 // mutation with the on-canvas indicator. Returns true when the edit
 // was blocked. Event edits never pass through here.
 function flashNotesLocked(){
  notesLockedFlash=true;paint();
  clearTimeout(notesLockedTimer);
  notesLockedTimer=setTimeout(()=>{notesLockedFlash=false;paint();},1200);
 }
 function blockedByNoteLock(){
  if(!notesLocked)return false;
  flashNotesLocked();
  return true;
 }
 function edit(action){
  if(!working||saving||confirming)return undefined;
  try{
   const result=action();
   if(result){changed=true;classicLinkStart=null;setStatus('');scheduleAutosaveBackup();}
   return result;
  }catch(e){setStatus(e.message||'編集できませんでした。');return undefined;}
  finally{paint();}
 }
 function chip(rect,kind){
  const [x,y,w,h]=rect;
  ctx.fillStyle=kind==='active'?(palette.graph?'#ff4d5526':'#dde'):(palette.graph?'#88ddff26':'#ecebf6');
  roundRectPath(ctx,x+3,y+3,w-6,h-6,7);ctx.fill();
 }
 function ico(key,name,active=false){
  const rect=geometry.dock[key];if(!rect)return;
  const [x,y,w,h]=rect,focused=hitFocused(key),hovered=!hitDisabled(key)&&(hitHovered(key));
  if(active||hovered)chip(rect,active?'active':'hover');
  const tint=active||focused?palette.chosen:hovered?(palette.graph?palette.ink:blue):(palette.graph?'#8a8a8a':grey);
  drawOriginalArt(ctx,name,x+w/2,y+h/2,400,{color:tint});
 }
 function fillPanel(rect,r=4){
  if(!rect)return;
  ctx.fillStyle=palette.panel;roundRectPath(ctx,rect[0],rect[1],rect[2],rect[3],r);ctx.fill();
 }
 function drawGraphPaper(width,height){
  const step=16,offset=(base*0)%step;
  ctx.save();ctx.strokeStyle='rgba(21,86,119,.06)';ctx.lineWidth=.75;ctx.beginPath();
  for(let x=offset+.5;x<=width;x+=step){ctx.moveTo(x,0);ctx.lineTo(x,height);}
  for(let y=.5;y<=height;y+=step){ctx.moveTo(0,y);ctx.lineTo(width,y);}
  ctx.stroke();ctx.restore();
 }
 // Safe-area bottom inset in CSS px, read from the --editor-safe-bottom
 // custom property (env(safe-area-inset-bottom), the settings stage's
 // pattern); 0 when the browser reports none.
 function safeAreaBottomPx(){
  try{
   const v=parseFloat(getComputedStyle(root).getPropertyValue('--editor-safe-bottom'))||0;
   return Number.isFinite(v)?Math.max(0,v):0;
  }catch{return 0;}
 }
 function layout(){
  const w=root.clientWidth,h=root.clientHeight;
  if(!w||!h)return;
  const screenMode=document.body.dataset.screenMode;
  setStageTextMode(ctx,screenMode);
  const dpr=Math.min(devicePixelRatio||1,2),dw=Math.round(w*dpr),dh=Math.round(h*dpr);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const dockBounds=sheetOpen()?editorDockBounds(w,h):null;
  // The sheet overlays the lanes in Stance A: the stage always keeps
  // the full height, so the judgement line and every note stay exactly
  // where they are whether the sheet is open or closed, at any detent.
  // The sheet host sits directly above the persistent bottom toolbar
  // (see editorSheetOverlayBounds), so the toolbar stays usable while
  // the sheet is open; at peek the sheet top stays below the judgement
  // line, and only a deliberate drag to half/full covers the line.
  // Other layouts keep the reserved layout: their stage shrinks by the
  // peek height while a bottom sheet is open, so their bottom controls
  // stay above the sheet. Detent fractions keep the full dock height
  // (dockH) as their reference. A right-hand dock keeps its full width.
  let sheetH=0,peekH=0;
  if(dockBounds?.side==='bottom'){
   sheetH=editorSheetHeight(w,h,panels.state()?.detent,panels.state()?.sheetHOverride);
   peekH=editorSheetHeight(w,h,'peek');
  }
  const chartW=dockBounds&&dockBounds.side==='right'?Math.max(200,w-dockBounds.w):w;
  geometry=editorViewport(chartW,h,screenMode,prefs.edit,distance,mode,{safeBottomPx:safeAreaBottomPx()});
  if(dockBounds?.side==='bottom'){
   if(geometry?.stanceA){
    const anchor=editorSheetOverlayBounds(geometry,w,sheetH);
    panels.setBounds({x:0,y:anchor.y,w,h:sheetH,side:'bottom',dockH:dockBounds.h});
   }else{
    geometry=editorViewport(chartW,Math.max(180,h-peekH),screenMode,prefs.edit,distance,mode,{safeBottomPx:safeAreaBottomPx()});
    panels.setBounds({x:0,y:h-sheetH,w,h:sheetH,side:'bottom',dockH:dockBounds.h});
   }
  }else if(dockBounds)panels.setBounds(dockBounds);
  else panels.setBounds(null);
  const {px,py,sx,sy,dock}=geometry;
  ctx.setTransform(dw/w,0,0,dh/h,0,0);ctx.fillStyle=palette.graph&&geometry.node?'#f7f9fa':palette.background;ctx.fillRect(0,0,w,h);
  ctx.translate(px,py);ctx.scale(sx,sy);
 }
 function drawNodeBands(ctx,yAt){
  if(!geometry?.node||!working)return;
  const S=geometry.unit,left=geometry.dock.grid[0],top=geometry.dock.grid[1],width=geometry.dock.grid[2],height=geometry.dock.grid[3];
  const lw=geometry.lw;
  // Ink edit area + band gutter
  ctx.fillStyle='#262626';ctx.fillRect(0,top,left+width,height);
  const events=working.events();
  const bandTop=top,bandH=height;
  const clipY=(y)=>Math.max(bandTop,Math.min(bandTop+bandH,y));
  // BPM gradient band (16 logical units wide)
  const bx=0,bw=16*S;
  ctx.fillStyle='#1b1b1b';ctx.fillRect(bx,bandTop,bw,bw?bandH:0);
  let tempo=[];try{tempo=events.tempo.map(row=>parseEventRow('tempo',row));}catch{}
  const baseBpm=Number(working.meta().bpm)||120;
  const values=[baseBpm,...tempo.map(t=>t.bpm)];
  const minB=Math.min(...values),maxB=Math.max(...values);
  const bandColor=bpm=>{
   const r=(maxB-minB)<1e-9?0.5:Math.max(0,Math.min(1,(bpm-minB)/(maxB-minB)));
   const mix=(a,b)=>Math.round(a+(b-a)*r);
   return `rgb(${mix(159,236)},${mix(195,163)},${mix(232,166)})`;
  };
  const segments=[{start:-1e9,end:tempo[0]?.beat??Infinity,bpm:baseBpm}];
  tempo.forEach((t,i)=>segments.push({start:t.beat,end:tempo[i+1]?.beat??Infinity,bpm:t.bpm}));
  ctx.save();ctx.beginPath();ctx.rect(bx,bandTop,bw,bandH);ctx.clip();
  for(const seg of segments){
   const yTop=seg.end===Infinity?bandTop:clipY(yAt(seg.end));
   const yBottom=seg.start===-1e9?bandTop+bandH:clipY(yAt(seg.start));
   if(yBottom<=bandTop||yTop>=bandTop+bandH||yBottom<=yTop)continue;
   const a=Math.max(bandTop,yTop),b=Math.min(bandTop+bandH,yBottom);
   ctx.fillStyle=bandColor(seg.bpm);ctx.fillRect(bx,a,bw,b-a);
  }
  for(const t of tempo){const y=yAt(t.beat);if(y>=bandTop&&y<=bandTop+bandH){ctx.fillStyle='#262626';ctx.fillRect(bx,y-1,bw,2);}}
  ctx.restore();
  // vertical BPM caption
  ctx.save();ctx.translate(bx+bw/2,bandTop+26*S);ctx.rotate(-Math.PI/2);
  uiText(ctx,'BPM',0,0,9*S,60*S,'#262626','center',800);ctx.restore();
  ctx.strokeStyle='#3a3a3a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(bx+bw+.5,bandTop);ctx.lineTo(bx+bw+.5,bandTop+bandH);ctx.stroke();
  // Four thin event bands: Speed / Camera / Color / Guide
  const thin=[['speed','#0000ff',16],['camera','#ff0000',20],['colors','#a600cc',24],['guides','#eeaa00',28]];
  const typeKey={speed:'speed',camera:'camera',colors:'colors',guides:'guides'};
  for(const [type,color,x0] of thin){
   const rx=x0*S,rw=4*S;
   ctx.fillStyle='#2c2c2c';ctx.fillRect(rx,bandTop,rw,bandH);
   ctx.save();ctx.beginPath();ctx.rect(rx,bandTop,rw,bandH);ctx.clip();
   ctx.globalAlpha=.85;ctx.fillStyle=color;
   for(const row of events[typeKey[type]]??[]){
    const beat=Number(row[0]),y=yAt(beat);if(!Number.isFinite(y))continue;
    ctx.fillRect(rx+0.5*S,y-3*S,rw-1*S,6*S);
   }
   ctx.restore();
   ctx.strokeStyle='#3a3a3a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(rx+rw+.5,bandTop);ctx.lineTo(rx+rw+.5,bandTop+bandH);ctx.stroke();
  }
  ctx.strokeStyle='#3a3a3a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(34*S+.5,bandTop);ctx.lineTo(34*S+.5,bandTop+bandH);ctx.stroke();
 }

 function paintNodeControls(){
  if(!geometry?.node||!working)return;
  const S=geometry.unit,lw=geometry.lw,lh=geometry.lh;
  const dock=geometry.dock;
  const editTop=geometry.editTop,editX=geometry.editX,editW=geometry.editW,editBottom=geometry.editBottom;
  const gridH=editBottom-editTop-22;
  // ---- Ink header
  ctx.fillStyle='#262626';ctx.fillRect(0,0,lw*S,44*S);
  ctx.fillStyle='#3a3a3a';ctx.fillRect(0,44*S-1,lw*S,1);
  const title=view?.title??working.meta().title??'';
  const diff=view?.difficulty??working.meta().difficulty??'';
  const level=working.meta().level??'';
  uiText(ctx,title,8*S,15*S,13*S,158*S,'#ffffff','left',800);
  uiText(ctx,`${diff}  Lv.${level}`,8*S,31*S,10*S,112*S,'#cfcfcf','left',600);
  for(const id of ['back','undo','redo','playHere','playStart']){
   const [x,y,w,h]=dock[id];if(!w)continue;
   const cx=x+w/2,cy=y+h/2,disabled=(id==='undo'&&!working.canUndo)||(id==='redo'&&!working.canRedo);
   const tint=disabled?'#666':(hitHovered(id)||hitFocused(id))?'#ff4d55':'#ffffff';
   if(id==='back'){
    ctx.strokeStyle=tint;ctx.lineWidth=2.2*S;ctx.lineCap='round';const r=7*S;
    ctx.beginPath();ctx.moveTo(cx-r,cy-r);ctx.lineTo(cx+r,cy+r);ctx.moveTo(cx+r,cy-r);ctx.lineTo(cx-r,cy+r);ctx.stroke();
   }else if(id==='undo'||id==='redo'){
    ctx.save();ctx.translate(cx,cy);if(id==='redo')ctx.scale(-1,1);
    ctx.strokeStyle=tint;ctx.lineWidth=2*S;ctx.beginPath();
    ctx.moveTo(-9*S,0);ctx.lineTo(-3*S,-6*S);ctx.moveTo(-9*S,0);ctx.lineTo(-3*S,6*S);
    ctx.moveTo(-8*S,0);ctx.lineTo(1*S,0);ctx.quadraticCurveTo(9*S,0,9*S,8*S);ctx.stroke();ctx.restore();
   }else{
    ctx.save();ctx.fillStyle=tint;ctx.strokeStyle=tint;ctx.lineWidth=2*S;ctx.lineCap='round';
    if(id==='playHere'&&previewing){ctx.fillRect(cx-5*S,cy-5*S,10*S,10*S);}
    else{
     if(id==='playStart'){ctx.beginPath();ctx.moveTo(cx-8*S,cy-6*S);ctx.lineTo(cx-8*S,cy+6*S);ctx.stroke();}
     ctx.beginPath();ctx.moveTo(cx-3*S,cy-6*S);ctx.lineTo(cx+6*S,cy);ctx.lineTo(cx-3*S,cy+6*S);ctx.closePath();ctx.fill();
    }
    ctx.restore();
    // Metronome on: a small accent dot on the play-here button.
    if(id==='playHere'&&metronomeOn){ctx.fillStyle='#ff4d55';ctx.beginPath();ctx.arc(x+w-6*S,y+6*S,3*S,0,Math.PI*2);ctx.fill();}
   }
  }
  // ---- Grid setting rows (X grid / Y grid)
  const rowLabel=(txt,x,y,max)=>uiText(ctx,txt,x,y,8.5*S,max,'#5a6064','left',700);
  const drawSmallBtn=(rect,label,active=false,disabled=false)=>{
   const [x,y,w,h]=rect;const r=2*S;
   ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=active?'#262626':'#e6ebee';ctx.fill();
   ctx.strokeStyle=disabled?'#d5d9dc':active?'#262626':'#b9bfc3';ctx.lineWidth=1*S;ctx.stroke();
   uiText(ctx,label,x+w/2,y+h/2,9*S,w-4*S,disabled?'#b0b0b0':active?'#ffffff':'#262626','center',700);
  };
  const drawSlider=(rect,fraction,label)=>{
   const [x,y,w,h]=rect;
   uiText(ctx,label,x,y+7*S,8.5*S,w,'#262626','left',700);
   const cy=y+h-8*S,trackL=x+2*S,trackR=x+w-2*S;
   ctx.fillStyle='#a3a3a1';ctx.fillRect(trackL,cy-1*S,trackR-trackL,2*S);
   ctx.fillStyle='#262626';ctx.beginPath();ctx.arc(trackL+Math.max(0,Math.min(1,fraction))*(trackR-trackL),cy,3.2*S,0,Math.PI*2);ctx.fill();
  };
  const xRow=50,yRow=84,xr=60,yrow=94;
  ctx.strokeStyle='#dcdfe1';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,48*S);ctx.lineTo(lw*S,48*S);ctx.moveTo(0,82*S);ctx.lineTo(lw*S,82*S);ctx.moveTo(0,116*S);ctx.lineTo(lw*S,116*S);ctx.stroke();
  rowLabel('X',4*S,(xRow+18)*S,12*S);
  drawSmallBtn(dock.xMinus,'÷');
  drawSlider(dock.xGrid,(xDivision-1)/15,`X grid  ${xDivision}`);
  drawSmallBtn(dock.xPlus,'×');
  uiText(ctx,'offset +0.000',158*S,xr+6*S,8.5*S,70*S,'#5a6064','left',600);
  drawSmallBtn(dock.preview,'試聴',previewOpen()||hitFocused('preview'),hitDisabled('preview'));
  drawSmallBtn(dock.gridFit,'合わせる',false,hitDisabled('gridFit'));
  drawSmallBtn(dock.gridReset,'リセット');
  rowLabel('Y',4*S,(yRow+18)*S,12*S);
  drawSmallBtn(dock.yMinus,'÷');
  drawSlider(dock.snap,(divide-1)/15,`Y grid  1/${divide}`);
  drawSmallBtn(dock.yPlus,'×');
  if(mode==='guide'||guideMove)drawSlider(dock.guideHeight,Number(guideMove?.height??guideHeight)/100,`HEIGHT ${guideMove?.height??guideHeight}`);
  drawSlider(dock.zoom,Math.sqrt(Math.max(0,Math.min(1,(distance-10)/990))),`Zoom ×${Number((distance/grid.distance).toFixed(2))}`);
  // ---- Edit area extras: judge line, zero line START, OFFSET spin box, seekbar
  const left=editX*S,top=editTop*S,width=editW*S,height=gridH*S;
  const judgeY=top+height*0.9;
  ctx.fillStyle='#ffffff';ctx.fillRect(left,judgeY,width,1.5*S);
  for(const lane of graphLaneGrid(xDivision)){
   const x=left+(lane-.5)*(width/4);
   ctx.beginPath();ctx.arc(x,judgeY,2.2*S,0,Math.PI*2);ctx.fill();
  }
  const zeroY=geometry.grid.y;
  if(zeroY>=top&&zeroY<=top+height){
   ctx.fillStyle='#555';ctx.fillRect(left,zeroY-1,width,2*S);
   uiText(ctx,'START',left+width/2,zeroY+10*S,8.5*S,width,'#a3a3a1','center',700);
  }
  // OFFSET spin box row (below edit area)
  const offY=(editTop+gridH+2)*S;
  ctx.fillStyle='#1f1f1f';ctx.fillRect(left,offY,width,20*S);
  const offset= Number(working.meta().offset)||0;
  uiText(ctx,'OFFSET',left+4*S,offY+10*S,8.5*S,44*S,'#a3a3a1','left',700);
  ctx.strokeStyle='#5a5a5a';ctx.lineWidth=1*S;ctx.strokeRect(left+50*S,offY+2*S,72*S,16*S);
  uiText(ctx,`${offset} ms`,left+56*S,offY+10*S,10*S,52*S,'#ffffff','left',700);
  uiText(ctx,'▲▼',left+104*S,offY+10*S,8*S,28*S,'#a3a3a1','center',600);
  // seekbar
  {
   const [sx,sy,sw,sh]=dock.seek,cy=sy+sh/2;
   ctx.fillStyle='#3a3a3a';ctx.fillRect(sx,cy-1.5*S,sw,3*S);
   const maxBeat=Math.max(1,limit()),frac=Math.max(0,Math.min(1,base/maxBeat));
   ctx.fillStyle='#ff4d55';ctx.fillRect(sx,cy-1.5*S,sw*frac,3*S);
   ctx.beginPath();ctx.arc(sx+sw*frac,cy,4.5*S,0,Math.PI*2);ctx.fill();
  }
  // Save indicator: the ink header is too narrow for the autosave time,
  // so it lives on the status line under the grid instead.
  uiText(ctx,saveIndicatorLabel({dirty:dirty(),saving,lastSavedAt,autosavedAt}),
   left,(editTop+gridH+8)*S,9*S,editW*S,dirty()||changed?'#ffdd88':'#88ddff','left',700);
  // ---- 7 slots
  const slotDefs=[['note','●','単発'],['move','✥','移動'],['selectNotes','▢','選択'],['copyNotes','CP','コピー'],['pasteNotes','PS','貼付'],['link','∞','リンク'],['guide','◆','ガイド']];
  for(const [id,symbol,label] of slotDefs){
   const rect=dock[id];if(!rect)continue;
   const [x,y,w,h]=rect,active=(id==='note'&&mode==='note')||(id==='move'&&mode==='move')||(id==='selectNotes'&&mode==='select')||(id==='link'&&(mode==='link'||mode==='classic-link'))||(id==='guide'&&mode==='guide');
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle=active?'#ffffff':'#ffffff';ctx.fill();
   ctx.strokeStyle=active?'#ff4d55':'#262626';ctx.lineWidth=(active?2.4:1.2)*S;ctx.stroke();
   const disabled=(id==='copyNotes'&&!working.selected.size)||hitDisabled(id);
   uiText(ctx,symbol,x+w/2,y+h*0.40,12*S,w-4*S,disabled?'#b0b0b0':active?'#ff4d55':'#262626','center',800);
   uiText(ctx,label,x+w/2,y+h*0.73,7.5*S,w-2*S,disabled?'#b0b0b0':active?'#ff4d55':'#5a6064','center',700);
  }
  // ---- craft panel
  const crafts=[['craftResizeMinus','リサイズ ÷'],['craftResizePlus','リサイズ ×'],['craftRotate','回転'],['craftBend','曲げる'],['craftSubdivide','細分化'],['craftIntersect','交点'],['craftRandom','ランダム'],['craftFlip','左右反転']];
  for(const [id,label] of crafts){
   const rect=dock[id];if(!rect)continue;
   const [x,y,w,h]=rect,disabled=hitDisabled(id);
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle='#ffffff';ctx.fill();
   ctx.strokeStyle=disabled?'#a3a3a1':'#262626';ctx.lineWidth=1.2*S;ctx.stroke();
   uiText(ctx,label,x+w/2,y+h/2,Math.min(9.5*S,w/4.6),w-4*S,disabled?'#b0b0b0':'#262626','center',700);
  }
  // ---- inventory [save/load/reset] + craft settings
  const invDefs=[['invSave','保存'],['invLoad','読込'],['invReset','初期化'],['craftParams','クラフト設定']];
  for(const [id,label] of invDefs){
   const rect=dock[id];if(!rect)continue;
   const [x,y,w,h]=rect,disabled=hitDisabled(id);
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle=disabled?'#e6ebee':'#ffffff';ctx.fill();
   ctx.strokeStyle=disabled?'#a3a3a1':'#262626';ctx.lineWidth=1.2*S;ctx.stroke();
   uiText(ctx,label,x+w/2,y+h/2,Math.min(9.5*S,w/4.6),w-4*S,disabled?'#b0b0b0':'#262626','center',700);
  }
  // ---- floating chart thumbnail (top-right of the edit area)
  {
   const [tx,ty,tw,th]=dock.thumbnail;
   const [beatMin,beatMax]=thumbnailBeatRange();
   drawNodeThumbnail(ctx,tx,ty,tw,th,working.notes,beatMin,beatMax);
  }
  // ---- bottom tool row
  const tools=[['meta','Map情報'],['inspect','属性'],['events','イベ'],['save','保存'],['mods','Mod'],['recording','音源']];
  for(const [id,label] of tools){
   const rect=dock[id];if(!rect||(id==='recording'&&recordingHidden))continue;
   const [x,y,w,h]=rect;
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle=id==='save'&&dirty()?'#ff4d55':'#e6ebee';ctx.fill();
   ctx.strokeStyle='#a3a3a1';ctx.lineWidth=1*S;ctx.stroke();
   uiText(ctx,label,x+w/2,y+h/2,id==='recording'?8*S:9.5*S,w-4*S,id==='save'&&dirty()?'#ffffff':'#262626','center',700);
  }
  // export glyph button (only while an export callback is available;
  // the tool itself is omitted from the hit targets otherwise).
  if(settings?.export){
   const [x,y,w,h]=geometry.exportBox,cx=x+w/2,cy=y+h/2;
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle='#e6ebee';ctx.fill();ctx.strokeStyle='#a3a3a1';ctx.lineWidth=1*S;ctx.stroke();
   ctx.strokeStyle='#262626';ctx.lineWidth=1.6*S;ctx.lineJoin='round';ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(cx-6*S,cy+1*S);ctx.lineTo(cx-6*S,cy+5*S);ctx.lineTo(cx+6*S,cy+5*S);ctx.lineTo(cx+6*S,cy+1*S);
   ctx.moveTo(cx,cy+1*S);ctx.lineTo(cx,cy-6*S);ctx.moveTo(cx-3*S,cy-3*S);ctx.lineTo(cx,cy-6*S);ctx.lineTo(cx+3*S,cy-3*S);ctx.stroke();
  }
  // edit style box
  {
   const [x,y,w,h]=dock.editStyle;
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle='#ffffff';ctx.fill();ctx.strokeStyle='#262626';ctx.lineWidth=1.2*S;ctx.stroke();
   uiText(ctx,'Style',x+w/2,y+h*0.32,uiFitSize(ctx,'Style',7.5*S,w-4*S,700),w-4*S,'#5a6064','center',700);
   uiText(ctx,'NODENOTE',x+w/2,y+h*0.68,uiFitSize(ctx,'NODENOTE',8*S,w-4*S,800),w-4*S,'#262626','center',800);
  }
 }

 // ---- Stance A chrome -----------------------------------------------------
 const stanceTotalBeats=()=>Math.max(16,limit());
 const stanceVisibleBeats=()=>geometry?Math.max(1,geometry.lanesH/geometry.grid.distance):8;
 function minimapBeatAt(clientY){
  if(!geometry?.minimap)return null;
  const r=root.getBoundingClientRect(),y=(clientY-r.top-geometry.py)/geometry.sy;
  const [mx,my,mw,mh]=geometry.minimap;
  const frac=Math.max(0,Math.min(1,(y-my)/mh));
  return Math.min(limit(),Math.max(0,frac*stanceTotalBeats()-stanceVisibleBeats()/2));
 }
 // Event-column hit (refined deltas 4/8): the column maps beats to y
 // like the lanes, so the tap's y gives the beat and the 48 dp
 // window around it picks the nearest event (stacked events count as
 // one hit region). Returns {type,index,count} or null for empty time.
 function eventColumnTickAt(clientX,clientY){
  if(!geometry?.eventColumn||!working)return null;
  const p=layoutXY(clientX,clientY);if(!p)return null;
  const [cx,cy,cw,ch]=geometry.eventColumn;
  if(p.x<cx||p.x>=cx+cw||p.y<cy||p.y>=cy+ch)return null;
  const spacing=geometry.grid.distance;
  const beat=base+(geometry.grid.y-p.y)/spacing;
  const events=[];
  for(const type of ['tempo','speed','camera','colors','guides']){
   for(const [index,row] of (working.events()[type]??[]).entries()){
    const b=Number(row[0]);
    if(Number.isFinite(b))events.push({type,index,beat:b});
   }
  }
  return eventColumnHitAt(events,beat,spacing);
 }
 // The snapped beat at a column y, for the new-event form: tapping
 // the column selects/places an event at the snapped grid line.
 function eventColumnBeatAt(clientY){
  if(!geometry?.eventColumn||!working)return null;
  const r=root.getBoundingClientRect(),y=(clientY-r.top-geometry.py)/geometry.sy;
  const [cx,cy,cw,ch]=geometry.eventColumn;
  if(y<cy||y>=cy+ch)return null;
  const beat=snapBeat(base+(geometry.grid.y-y)/geometry.grid.distance,divide);
  return Number.isFinite(beat)&&Math.abs(beat)<=10000?beat:null;
 }
 function rulerBarAt(clientX){
  if(!geometry?.ruler)return null;
  const r=root.getBoundingClientRect(),x=(clientX-r.left-geometry.px)/geometry.sx;
  const [rx,,rw]=geometry.ruler;
  if(x<rx||x>=rx+rw)return null;
  const firstBar=Math.floor(base/4),lastBar=Math.floor((base+stanceVisibleBeats())/4);
  const i=Math.floor((x-rx-8)/48);
  if(i<0||i>=8)return null;
  const bar=firstBar+i;
  return bar<=lastBar?bar:null;
 }
 function paintStanceA(){
  if(!geometry?.stanceA||!working)return;
  const {dock,width,height,grid:fieldGrid}=geometry;
  const {x:left,top,pitch}=fieldGrid;
  const meta=working.meta(),bpm=Number(meta.bpm)||120,offset=Number(meta.offset)||0;
  const tempo=working.events().tempo??[];
  const ink='#232064',locked=timingLocked();
  const seg=(id,label,active=false,disabled=false)=>{
   const rect=dock[id];if(!rect||!rect[2])return;
   const [x,y,w,h]=rect;
   if(active||(!disabled&&hitHovered(id))){ctx.fillStyle=active?'#dde':'#ecebf6';roundRectPath(ctx,x+2,y+2,w-4,h-4,6);ctx.fill();}
   const tint=disabled?disabledInk:active||hitFocused(id)?palette.chosen:ink;
   uiText(ctx,label,x+w/2,y+h/2,Math.min(11,w/4.4),w-4,tint,'center',700);
  };
  const glyph=(id,draw,active=false,disabled=false)=>{
   const rect=dock[id];if(!rect||!rect[2])return;
   const [x,y,w,h]=rect;
   if(active||(!disabled&&hitHovered(id))){ctx.fillStyle=active?'#dde':'#ecebf6';roundRectPath(ctx,x+2,y+2,w-4,h-4,6);ctx.fill();}
   draw(x+w/2,y+h/2,disabled?disabledInk:active||hitFocused(id)?palette.chosen:ink);
  };
  // ---- compact top bar: back, title on one line, BPM, timing badge,
  // snap divisor, Fine/Snap mode, save status, more. No second row.
  ctx.fillStyle=palette.panel;ctx.fillRect(0,0,width,geometry.topH);
  ctx.fillStyle='#d8d8e0';ctx.fillRect(0,geometry.topH-1,width,1);
  glyph('back',(cx,cy,tint)=>{ctx.strokeStyle=tint;ctx.lineWidth=2.4;ctx.lineCap='round';ctx.lineJoin='round';
   ctx.beginPath();ctx.moveTo(cx+5,cy-7);ctx.lineTo(cx-5,cy);ctx.lineTo(cx+5,cy+7);ctx.stroke();});
  uiText(ctx,(meta.title??'')+' — '+(meta.difficulty??''),dock.meta[0]+4,dock.meta[1]+dock.meta[3]/2,11,dock.meta[2]-8,ink,'left',700);
  {
   const [x,y,w,h]=dock.bpm;
   uiText(ctx,'BPM',x+w/2,y+12,7,w-4,'#666','center',700);
   uiText(ctx,String(bpm),x+w/2,y+30,12,w-4,ink,'center',700);
  }
  {
   // Timing badge slot (refined delta 1): the text comes from the
   // timing state; delta 6 owns the badge itself.
   const [x,y,w,h]=dock.timingBadge,badgeText=timingBadgeText(timingConfirmed),verified=timingConfirmed;
   roundRectPath(ctx,x+2,y+8,w-4,h-16,8);
   ctx.fillStyle=verified?'#e6f4ea':'#fdf0e6';ctx.fill();
   ctx.strokeStyle=verified?'#2f9e44':'#e8590c';ctx.lineWidth=1;ctx.stroke();
   uiText(ctx,badgeText,x+w/2,y+h/2,uiFitSize(ctx,badgeText,9,w-10,700),w-10,verified?'#2f9e44':'#e8590c','center',700);
  }
  seg('snap','1/'+divide);
  // Snap / Fine / Free (delta 9): tap toggles Snap and Fine (1:3);
  // press-and-hold the control shows Free while it is held.
  seg('snapMode',snapHeldFree?'Free':snapFine?'Fine':'Snap',snapFine||snapHeldFree);
  {
   const [x,y,w,h]=dock.save;
   if(saveFailed){
    // Delta 10 (refined): high-contrast persistent failure state in
    // the top bar — red slot, Retry label. It stays until a save
    // succeeds or the user dismisses it from the save sheet; tapping
    // the slot opens that sheet, whose Retry button re-saves.
    ctx.fillStyle='#c92a2a';roundRectPath(ctx,x+2,y+8,w-4,h-16,8);ctx.fill();
    uiText(ctx,'Retry',x+w/2,y+h/2,uiFitSize(ctx,'Retry',9,w-10,700),w-10,'#ffffff','center',700);
   }else{
    uiText(ctx,editorSaveStatusText({saving,saveFailed}),x+w/2,y+h/2,10,w-4,dirty()?palette.accent:ink,'center',700);
    if(dirty()){ctx.fillStyle=palette.accent;ctx.beginPath();ctx.arc(x+w-5,y+7,2.5,0,Math.PI*2);ctx.fill();}
   }
  }
  glyph('more',(cx,cy,tint)=>{
   ctx.fillStyle=tint;
   for(const dx of [-7,0,7]){ctx.beginPath();ctx.arc(cx+dx,cy,2.2,0,Math.PI*2);ctx.fill();}
  });
  // ---- ruler row: bar-number ruler + guide
  ctx.fillStyle='#f7f9fa';ctx.fillRect(0,geometry.topH,width,geometry.rulerH);
  ctx.fillStyle='#d8d8e0';ctx.fillRect(0,geometry.topH+geometry.rulerH-1,width,1);
  seg('guide','ガイド',mode==='guide');
  // ---- bar-number ruler: bar m.42 big, timecode mm:ss.ms small
  {
   const [rx,ry,rw,rh]=geometry.ruler;
   const firstBar=Math.floor(base/4),lastBar=Math.floor((base+stanceVisibleBeats())/4),currentBar=Math.floor(base/4);
   for(let i=0;i<8&&firstBar+i<=lastBar;i++){
    const bar=firstBar+i,x=rx+8+i*48;
    if(x+48>rx+rw)break;
    const ms=Math.round(beatToMs(bpm,tempo,bar*4)+offset);
    if(bar===currentBar){ctx.fillStyle=palette.accent;ctx.fillRect(x,ry+rh-3,44,3);}
    uiText(ctx,rulerBarLabel(bar),x+22,ry+13,12,44,ink,'center',800);
    uiText(ctx,formatRulerTimecode(ms),x+22,ry+30,7,44,'#666','center',600);
   }
  }
  // ---- transport: one slim expand strip above the toolbar, always
  // visible; the playtest controls sit above it only while expanded,
  // overlaying the bottom of the lanes — the judgement line never
  // moves for it. Collapsed, the strip steals no lane space.
  if(transportExpanded){
  ctx.fillStyle=palette.panel;ctx.fillRect(0,geometry.transportY,width,56);
  ctx.fillStyle='#d8d8e0';ctx.fillRect(0,geometry.transportY,width,1);
  glyph('playHere',(cx,cy,tint)=>{
   ctx.fillStyle=tint;ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.lineCap='round';
   if(previewing){ctx.fillRect(cx-5,cy-5,10,10);}
   else{ctx.beginPath();ctx.moveTo(cx-4,cy-6);ctx.lineTo(cx+6,cy);ctx.lineTo(cx-4,cy+6);ctx.closePath();ctx.fill();}
  },previewing);
  glyph('playStart',(cx,cy,tint)=>{
   ctx.fillStyle=tint;ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(cx-7,cy-5);ctx.lineTo(cx-7,cy+5);ctx.stroke();
   ctx.beginPath();ctx.moveTo(cx-2,cy-6);ctx.lineTo(cx+6,cy);ctx.lineTo(cx-2,cy+6);ctx.closePath();ctx.fill();
  },previewing);
  // The three rates share one 'rate' hit target; the tap's x position
  // picks the zone (pointerdown resolves it, keyboard cycles it).
  {
   const [x,y,w,h]=dock.rate,zone=w/3,rates=[0.5,0.75,1],labels=['0.5×','0.75×','1×'];
   rates.forEach((rate,i)=>{
    if(playRate===rate){ctx.fillStyle='#dde';roundRectPath(ctx,x+i*zone+2,y+2,zone-4,h-4,6);ctx.fill();}
    const tint=playRate===rate?palette.chosen:ink;
    uiText(ctx,labels[i],x+i*zone+zone/2,y+h/2,9.5,zone-2,tint,'center',700);
   });
  }
  seg('metronome','M',metronomeOn);
  if(metronomeOn){const [x,y]=dock.metronome;ctx.fillStyle=palette.accent;ctx.beginPath();ctx.arc(x+34,y+8,3,0,Math.PI*2);ctx.fill();}
  glyph('loop',(cx,cy,tint)=>{
   ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.lineCap='round';
   ctx.beginPath();ctx.arc(cx,cy,6.5,-0.5,Math.PI*1.35);ctx.stroke();
   ctx.fillStyle=tint;ctx.beginPath();ctx.moveTo(cx+6.5,cy-5.5);ctx.lineTo(cx+9.5,cy-1);ctx.lineTo(cx+3.5,cy-1.5);ctx.closePath();ctx.fill();
  },loopPreview);
  }
  // ---- transport expand strip: chevron + label, one tap toggles.
  // Collapsed the chevron points up (expand); expanded it points down.
  {
   const [x,y,w,h]=dock.transportExpand;
   ctx.fillStyle=palette.panel;ctx.fillRect(x,y,w,h);
   if(hitHovered('transportExpand')){ctx.fillStyle='#ecebf6';ctx.fillRect(x,y,w,h);}
   ctx.fillStyle='#d8d8e0';ctx.fillRect(x,y,w,1);
   const cx=x+w/2,cy=y+h/2;
   ctx.fillStyle=ink;ctx.beginPath();
   if(transportExpanded){ctx.moveTo(cx-20,cy-3);ctx.lineTo(cx-10,cy-3);ctx.lineTo(cx-15,cy+4);ctx.closePath();}
   else{ctx.moveTo(cx-20,cy+4);ctx.lineTo(cx-10,cy+4);ctx.lineTo(cx-15,cy-3);ctx.closePath();}
   ctx.fill();
   uiText(ctx,'試聴',cx-4,cy,9,48,ink,'left',700);
  }
  // ---- judgement line, fixed near the bottom of the lanes
  ctx.fillStyle=palette.accent;ctx.fillRect(left,fieldGrid.y-1,pitch*4,3);
  for(let lane=1;lane<=4;lane++){
   const x=left+(lane-.5)*pitch;
   ctx.fillStyle=palette.accent;ctx.beginPath();
   ctx.moveTo(x-5,fieldGrid.y-9);ctx.lineTo(x+5,fieldGrid.y-9);ctx.lineTo(x,fieldGrid.y-2);ctx.closePath();ctx.fill();
  }
  // Pan edge (refined delta 3): invisible at rest; while an edge pan
  // is active the strip shows itself so the gesture's source is
  // visible, then it disappears again on release.
  if(pan?.fromEdge){
   const [ex,ey,ew,eh]=editorPanEdgeRect(geometry);
   ctx.fillStyle='rgba(35,32,100,0.08)';ctx.fillRect(ex,ey,ew,eh);
   ctx.fillStyle='rgba(35,32,100,0.25)';ctx.fillRect(ex,ey,2,eh);
  }
  // ---- minimap strip, 28 dp in from the right edge: density + viewport rect
  {
   const [mx,my,mw,mh]=geometry.minimap,total=stanceTotalBeats();
   ctx.fillStyle='rgba(0,0,0,0.07)';ctx.fillRect(mx,my,mw,mh);
   const rows=48,counts=new Array(rows).fill(0);
   for(const n of working.notes){const row=Math.floor(n.beat/total*rows);if(row>=0&&row<rows)counts[row]++;}
   ctx.fillStyle='rgba(35,32,100,0.55)';
   for(let i=0;i<rows;i++)if(counts[i])ctx.fillRect(mx+2,my+i/rows*mh,mw-4,Math.max(1,mh/rows-1));
   const y0=my+base/total*mh,y1=my+Math.min(1,(base+stanceVisibleBeats())/total)*mh;
   ctx.strokeStyle=palette.accent;ctx.lineWidth=1.5;ctx.strokeRect(mx+0.5,y0+0.5,mw-1,Math.max(2,y1-y0));
  }
  // ---- vertical event column beside Lane 1 (refined deltas 4/8)
  // A slim visual strip (20 dp) at x=48, right of the 48 dp pan edge
  // and far left of the minimap column. No solid fill: one would cover
  // the right part of Lane 1's notes, so only a 1 dp divider marks
  // the strip's right edge. Every event mark is a ≥48×48 dp hit
  // region even though the visual tick is 12 dp; events closer than
  // 48 dp vertically stack into one ×N badge (the stacked-count
  // resolution). Marks start below the 88 dp column head, which holds
  // the Notes/Events layer lock and the Lock Notes toggle.
  {
   const [cx0,,cw]=geometry.eventColumnVisual;
   const spacing=fieldGrid.distance,marksTop=geometry.lanesTop+88;
   ctx.fillStyle='#d8d8e0';ctx.fillRect(cx0+cw,geometry.lanesTop,1,geometry.lanesH);
   const data=working.events();
   const marks=[];
   for(const type of ['tempo','speed','camera','colors','guides']){
    for(const [index,row] of (data[type]??[]).entries()){
     const beat=Number(row[0]);if(!Number.isFinite(beat))continue;
     const y=fieldGrid.y-(beat-base)*spacing;
     if(y<marksTop-12||y>geometry.lanesBottom+12)continue;
     marks.push({type,index,beat,pos:y});
    }
   }
   for(const cluster of clusterEventMarks(marks,48)){
    const first=cluster.items[0],tint=EVENT_COLUMN_COLORS[first.type]??'#6666ff',y=cluster.pos;
    if(cluster.count>1){
     ctx.fillStyle=tint;roundRectPath(ctx,49,y-9,18,18,4);ctx.fill();
     uiText(ctx,'×'+cluster.count,58,y,8,18,'#ffffff','center',700);
    }else{
     ctx.fillStyle=tint;roundRectPath(ctx,52,y-6,12,12,3);ctx.fill();
    }
   }
   // Column head: Notes/Events layer lock + Lock Notes toggle.
   {
    const [x,y,w,h]=dock.layerMode,events=layerMode==='events';
    ctx.fillStyle=events?'#dde':'#ffffff';roundRectPath(ctx,x,y,w,h,8);ctx.fill();
    ctx.strokeStyle=events?palette.chosen:'#8a8a9a';ctx.lineWidth=events?2:1;ctx.stroke();
    uiText(ctx,events?'Events':'Notes',x+w/2,y+h/2,10,w-4,events?palette.chosen:ink,'center',700);
    if(hitFocused('layerMode')){ctx.strokeStyle=palette.chosen;ctx.lineWidth=1.5;roundRectPath(ctx,x+1,y+1,w-2,h-2,7);ctx.stroke();}
   }
   {
    const [x,y,w,h]=dock.lockNotes;
    ctx.fillStyle=notesLocked?'#dde':'#ffffff';roundRectPath(ctx,x,y,w,h,8);ctx.fill();
    ctx.strokeStyle=notesLocked?palette.chosen:'#8a8a9a';ctx.lineWidth=notesLocked?2:1;ctx.stroke();
    const tint=notesLocked?palette.chosen:ink;
    uiText(ctx,'Lock',x+w/2,y+15,10,w-4,tint,'center',700);
    uiText(ctx,'notes only',x+w/2,y+30,7,w-4,notesLocked?palette.chosen:'#666666','center',600);
    if(notesLocked){ctx.fillStyle=palette.chosen;ctx.beginPath();ctx.arc(x+w-8,y+8,3,0,Math.PI*2);ctx.fill();}
    if(hitFocused('lockNotes')){ctx.strokeStyle=palette.chosen;ctx.lineWidth=1.5;roundRectPath(ctx,x+1,y+1,w-2,h-2,7);ctx.stroke();}
   }
  }
  // ---- "Notes locked" indicator (refined delta 12): Canvas-drawn,
  // never a toast; shown for ~1.2 s after a blocked note edit.
  if(notesLockedFlash){
   const label='Notes locked';
   ctx.save();ctx.font='700 12px system-ui,-apple-system,"Noto Sans JP",sans-serif';
   const tw=ctx.measureText(label).width,bw=tw+28,bh=30;
   const bx=(width-bw)/2,by=geometry.lanesTop+8;
   ctx.fillStyle='#232064';roundRectPath(ctx,bx,by,bw,bh,8);ctx.fill();
   ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.fillText(label,bx+bw/2,by+bh/2+0.5);ctx.restore();
  }
  // ---- bottom toolbar: undo | Move Note Select Erase | redo
  // The toolbar sits above the safe-area inset plus 16 dp of dead
  // margin (geometry.toolbarY), not flush against the bottom edge.
  ctx.fillStyle=palette.panel;ctx.fillRect(0,geometry.toolbarY,width,geometry.toolbarH);
  ctx.fillStyle='#d8d8e0';ctx.fillRect(0,geometry.toolbarY,width,1);
  for(const id of ['undo','redo']){
   const [x,y,w,h]=dock[id],disabled=hitDisabled(id);
   glyph(id,(cx,cy,tint)=>{
    ctx.save();ctx.translate(cx,cy);if(id==='redo')ctx.scale(-1,1);
    ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.beginPath();
    ctx.moveTo(-9,0);ctx.lineTo(-3,-6);ctx.moveTo(-9,0);ctx.lineTo(-3,6);
    ctx.moveTo(-8,0);ctx.lineTo(1,0);ctx.quadraticCurveTo(9,0,9,8);ctx.stroke();ctx.restore();
   },false,disabled);
  }
  seg('move','移動',mode==='move');
  seg('note','ノーツ',mode==='note',locked);
  seg('selectNotes','選択',mode==='select',locked);
  seg('erase','消去',mode==='erase',locked);
  // ---- Note sub-selector (refined delta 2): Tap | Hold | Slide pills
  // above the Note tool while it is active. Slide is the slide-STAMP
  // (one drag creates two notes + a link); linking existing notes is
  // the Slide action in the selection sheet, not this pill — the pill
  // says so with its 新規作成 sub-label.
  if(mode==='note'&&!timingLocked()){
   const pills=editorNotePillRects(geometry,transportExpanded);
   if(pills){
    for(const [id,label,sub,pill] of [['noteTap','Tap','置く','tap'],['noteHold','Hold','伸ばす','hold'],['noteSlide','Slide','新規作成','slide']]){
     const [x,y,w,h]=pills[pill],active=notePill===pill;
     ctx.fillStyle=active?'#dde':'#ffffff';
     roundRectPath(ctx,x,y,w,h,8);ctx.fill();
     ctx.strokeStyle=active?palette.chosen:'#8a8a9a';ctx.lineWidth=active?2:1;ctx.stroke();
     const tint=active?palette.chosen:ink;
     uiText(ctx,label,x+w/2,y+14,11,w-4,tint,'center',700);
     uiText(ctx,sub,x+w/2,y+30,7,w-4,active?palette.chosen:'#666666','center',600);
     if(hitFocused(id)){ctx.strokeStyle=palette.chosen;ctx.lineWidth=1.5;roundRectPath(ctx,x+1,y+1,w-2,h-2,7);ctx.stroke();}
    }
   }
  }
  // ---- guide-height gauge while placing guides
  if(mode==='guide'||guideMove){
   const [x,y,w,h]=dock.guideHeight,value=guideMove?.height??guideHeight;
   uiText(ctx,'HEIGHT '+value,x+4,y+h/2,9,70,ink,'left',700);
   const trackL=x+78,trackR=x+w-7,cy=y+h/2;
   ctx.fillStyle='#aaa';ctx.fillRect(trackL,cy-1,trackR-trackL,2);
   ctx.fillStyle=ink;ctx.beginPath();ctx.arc(trackL+value/100*(trackR-trackL),cy,4,0,Math.PI*2);ctx.fill();
  }
  // ---- drag readout bubble above the finger
  if(dragReadout){
   const text=dragReadout.text;
   ctx.save();ctx.font='700 11px system-ui,-apple-system,"Noto Sans JP",sans-serif';
   const tw=ctx.measureText(text).width,bw=tw+20,bh=26;
   const bx=Math.max(4,Math.min(width-bw-4,dragReadout.x-bw/2)),by=Math.max(geometry.topH+4,dragReadout.y-56);
   ctx.fillStyle='#232064';roundRectPath(ctx,bx,by,bw,bh,8);ctx.fill();
   ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.fillText(text,bx+bw/2,by+bh/2+0.5);ctx.restore();
  }
 }

 function paint(){
  if(!working||root.hidden||!ctx)return;
  layout();if(!geometry)return;
  canvas.dataset.scrollBeat=String(Number(base.toFixed(4)));
  canvas.dataset.selectedCount=String(working?.selected?.size??0);
  syncConfirming();
  // The export tool only exists while an export callback is available.
  // An open export panel is a dock beside the chart, not a modal, so it
  // does not disable the toolbar (unlike the old details menu).
  const exportHidden=confirming||saving||Boolean(recordingJob)||!settings.export;
  // One source of truth for what the canvas draws and what it hits:
  // the hit targets are rebuilt from the live state on every paint.
  // Craft buttons used to look enabled with nothing selected and answer
  // with a toast. They are honestly disabled instead: every craft needs
  // at least one selected note, and Intersect needs two (selectionNeeded,
  // applied inside editorHitTargets).
  hitTargets=editorHitTargets(geometry,{
   style:prefs.edit,mode,guideActive:mode==='guide'||Boolean(guideMove),
   previewing,confirming,saving,exportHidden,transportExpanded,
   recordingBusy:Boolean(recordingJob),canUndo:working.canUndo,canRedo:working.canRedo,
   selectedCount:working.selected.size,recordingAvailable:!recordingHidden,
   inventoryEmpty:!readEditorInventory(),timingLocked:timingLocked(),layerMode,
   eventCounts:Object.fromEntries(classicEventTracks.map(t=>[t.type,working.events()[t.type].length])),
  });
  // The events sheet owns the event tab while it is open; the column
  // remembers it for the next new-event form.
  if(sheetOpen()&&panels?.kind()==='events'&&panels.state()?.tab)eventTab=panels.state().tab;
  // Test and assistive-technology observables on the hit layer itself.
  canvas.dataset.saveDisabled=String(hitDisabled('save'));
  canvas.dataset.undoDisabled=String(hitDisabled('undo'));
  canvas.dataset.redoDisabled=String(hitDisabled('redo'));
  canvas.dataset.copyDisabled=String(hitDisabled('copyNotes'));
  canvas.dataset.editStyle=prefs.edit;
  canvas.dataset.editorMode=mode;
  canvas.dataset.guideHeight=String(guideHeight);
  canvas.dataset.xGrid=String(xDivision);
  canvas.dataset.snap=String(divide);
  canvas.dataset.zoom=String(Math.sqrt(distance));
  canvas.dataset.visibleTools=hitTargets.filter(t=>t.kind!=='grid').map(t=>t.id).join(',');
  canvas.dataset.waveform=waveform?'true':'false';
  canvas.dataset.metronome=metronomeOn?'true':'false';
  canvas.dataset.timingConfirmed=timingConfirmed?'true':'false';
  canvas.dataset.saveFailed=saveFailed?'true':'false';
  canvas.dataset.timingSkipped=timingSkipped?'true':'false';
  canvas.dataset.audioState=audioLoad.status;
  canvas.dataset.linearGrid=linearGrid?'true':'false';
  canvas.dataset.waveformOpacity=String(waveformOpacity);
  canvas.dataset.undoLabel=working.undoLabel()??'';
  canvas.dataset.redoLabel=working.redoLabel()??'';
  canvas.dataset.transportExpanded=transportExpanded?'true':'false';
  canvas.dataset.playRate=String(playRate);
  canvas.dataset.loop=loopPreview?'true':'false';
  canvas.dataset.stanceA=geometry.stanceA?'true':'false';
  canvas.dataset.snapMode=snapHeldFree?'free':snapFine?'fine':'snap';
  canvas.dataset.notePill=notePill;
  canvas.dataset.layerMode=layerMode;
  canvas.dataset.notesLocked=notesLocked?'true':'false';
  canvas.dataset.operationLock=operationLock?.kind??'';
  syncCanvasLabel();
  const styleNow=prefs.edit,classic=styleNow==='re013';
  const guideHeightVisible=mode==='guide'||Boolean(guideMove);
  const {width,height,grid:fieldGrid,dock,title,difficulty,status,tools,history,clipboard,timingPanel,noteBox,dialog}=geometry;
  const {x:left,top,pitch,distance:spacing}=fieldGrid;
  const yAt=beat=>fieldGrid.y-(beat-base)*spacing;
  const laneX=lane=>left+(lane-.5)*pitch;
  const xAt=note=>laneX(note.lane);
  const noteY=note=>yAt(note.beat)-(classic?editorHeight(note.height):0);
  const panelInk=palette.graph?palette.ink:blue,panelSoft=palette.graph?'#555':grey;
  const canvasInk=palette.graph?'#f7f9fa':blue,canvasSoft=palette.graph?palette.soft:grey;
  ctx.save();
  ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
  if(!geometry.node&&!geometry.stanceA){fillPanel(tools);fillPanel(geometry.slidersPanel);fillPanel(history);fillPanel(clipboard);fillPanel(timingPanel);fillPanel(noteBox);}
  if(palette.graph){
   if(geometry.node)drawNodeBands(ctx,yAt);
   ctx.fillStyle=palette.subgrid;
   for(let i=0;i<=4;i++)ctx.fillRect(left+i*pitch-.5,top,1,fieldGrid.height);
   for(const lane of graphLaneGrid(xDivision)){
    const x=laneX(lane);
    if(x<=left+1||x>=left+pitch*4-1)continue;
    ctx.fillStyle=palette.line;ctx.fillRect(x-.5,top,1,fieldGrid.height);
   }
   const first=Math.floor((base+(fieldGrid.y-height)/spacing)*divide),last=Math.ceil((base+(fieldGrid.y-top)/spacing)*divide);
   for(let tick=first;tick<=last;tick++){
    const y=yAt(tick/divide),measure=tick%divide===0;
    if(y<top||y>=height)continue;
    ctx.fillStyle=measure?palette.line:palette.subgrid;
    ctx.fillRect(left,y-(measure?.75:.5),pitch*4,measure?1.5:1);
    if(measure)color(ctx,String(tick/divide),left-12,y,8,39,palette.soft,'right');
   }
   const zeroY=yAt(0);
   if(zeroY>=top&&zeroY<=height){
    ctx.fillStyle=palette.line;ctx.fillRect(left,zeroY-1,pitch*4,2);
    color(ctx,'START',left+pitch*2,zeroY+9,9,pitch*3,palette.soft,'center');
   }
  }else{
   for(let i=0;i<=4;i++){ctx.fillStyle=grey;ctx.fillRect(left+i*pitch-1,top,2,fieldGrid.height);}
   const first=Math.floor((base+(fieldGrid.y-height)/spacing)*divide),last=Math.ceil((base+(fieldGrid.y-top)/spacing)*divide);
   for(let tick=first;tick<=last;tick++){
    const y=yAt(tick/divide),measure=tick%divide===0;
    if(y<top||y>=height)continue;
    ctx.fillStyle=measure?grey:'#ddd';ctx.fillRect(left-(measure?10:5),y,measure?10:5,measure?2:1);
    if(measure){
     color(ctx,String(tick/divide),left-12,y,8,39,grey,'right');
    }
   }
  }
  const editorEvents=working.events();
  const hover=classic&&mode==='move'&&guideHover&&!guideMove&&!touchMove&&!keyboardMove&&!dragging&&!previewing
   ?classicTarget(guideHover,null,editorEvents.guides):null;
  const guideInfo=hover?.type==='guide'?hover:null;
  for(const track of classicEventTracks){
   const placing=mode==='addevent',editing=mode==='event-edit'||mode==='move';
   if(!classic)continue;
   const ww=20,originalRight=grid.x+4*grid.pitch;
   const x=track.x>originalRight?left+4*pitch+(track.x-originalRight):left+(track.x-grid.x);
   if(placing){ctx.fillStyle=track.color+'14';ctx.fillRect(x-ww/2+1,top,ww-2,fieldGrid.height);}
   for(const row of editorEvents[track.type]){
    const y=yAt(Number(row[0]));
    if(!Number.isFinite(y)||y<top||y>height)continue;
    if(track.type==='camera'||track.type==='colors'){
     const end=yAt(Number(row[0])+Number(row[1]));
     ctx.fillStyle=track.color+'66';
     ctx.fillRect(x+(track.type==='colors'?-9:8),Math.max(top,end),2,Math.max(0,y-Math.max(top,end)));
    }
    drawOriginalArt(ctx,'event-'+track.type,x,y,400,{color:track.color,alpha:.8});
   }
   if(placing&&eventHover?.type===track.type){
    drawOriginalArt(ctx,'event-'+track.type,x,yAt(eventHover.beat),400,{color:track.color,alpha:.35});
   }
   if(placing||editing){
    // MOVE still exposes authored events. Empty track icons would sit
    // underneath the export button and bleed through its top edge.
    if(mode!=='move')drawOriginalArt(ctx,'event-'+track.type,x,top+17,240,{color:track.color});
    if(hitFocused(track.type)){
     ctx.strokeStyle=track.color;ctx.lineWidth=1;ctx.strokeRect(x-ww/2+1,top+1,ww-2,fieldGrid.height-2);
    }
   }
  }
  const eventLanes=!palette.graph&&styleNow==='ne013'&&!geometry.stanceA;
  if(eventLanes){
   const data=editorEvents;
   for(const [type,label,tint] of [['tempo','B','#6666ff'],['speed','S','#ff8c1a'],['camera','C','#12a594'],['colors','K','#d63384']]){
    for(const row of data[type]){
     const y=yAt(Number(row[0]));
     if(!Number.isFinite(y)||y<top+8||y>height-8)continue;
     ctx.save();ctx.strokeStyle=tint;ctx.globalAlpha=.5;ctx.lineWidth=1;ctx.setLineDash([4,4]);
     ctx.beginPath();ctx.moveTo(left,y+.5);ctx.lineTo(left+pitch*4,y+.5);ctx.stroke();
     ctx.setLineDash([]);ctx.globalAlpha=1;ctx.fillStyle=tint;roundRectPath(ctx,left+3,y-6,12,11,2);ctx.fill();
     color(ctx,label,left+9,y,7,10,'#fff','center');ctx.restore();
    }
   }
  }
  ctx.fillStyle=palette.graph?palette.line:'#0001';ctx.fillRect(left,fieldGrid.y,pitch*4,palette.graph?2:3);
  const selected=working.selected;
  // A single-lane note keeps its shape. Extra width in a multi-lane
  // note describes the distance between occupied lanes, not glyph zoom.
  const notePitch=classic?grid.pitch:pitch;
  const plateHalf=n=>{
   const lanes=n.width??1;
   return Math.max(4,(Math.min(1,lanes)*notePitch+Math.max(0,lanes-1)*pitch)/2-1);
  };
  const plateHeight=n=>Math.max(5,Math.min(Math.max(6,notePitch*.3),6+Math.abs(n.height??0)*.35));
  const drawGhost=(beat,lane)=>{
   if(lane<1||lane>4||!Number.isFinite(beat))return;
   const x=laneX(lane),y=yAt(beat);
   if(y<top-10||y>height+10)return;
   ctx.save();
   const half=Math.max(5,pitch/2-1),ph=Math.max(5,palette.graph?7:4);
   roundRectPath(ctx,x-half,y-ph/2,half*2,ph,Math.min(3,ph/2));
   ctx.fillStyle=palette.ghost;ctx.fill();
   ctx.strokeStyle=palette.graph?palette.accent:palette.accent;ctx.lineWidth=1.5;ctx.setLineDash([3,2]);ctx.stroke();
   ctx.restore();
  };
  // The waveform sits behind the lanes; notes clip to the lanes only, so
  // in Stance A nothing draws over the toolbar.
  drawWaveform();
  ctx.save();ctx.beginPath();ctx.rect(...(geometry.lanesClip??dock.grid));ctx.clip();
  if(palette.graph){
   if(mode==='note'&&current)drawGhost(current.beat,current.lane);
   else if(mode==='move'){
    if(dragging&&current){
     if(dragging.group){const db=current.beat-dragging.start.beat,dl=current.lane-dragging.start.lane;for(const n of dragging.group)drawGhost(n.beat+db,n.lane+dl);}
     else if(dragging.note)drawGhost(current.beat,current.lane);
    }else if(touchMove&&current){
     const db=current.beat-touchMove.anchor.beat,dl=current.lane-touchMove.anchor.lane;
     for(const n of touchMove.notes)drawGhost(n.beat+db,n.lane+dl);
    }
   }else if(mode==='link'&&current)drawGhost(current.beat,current.lane);
  }else if(current&&mode==='classic-link'&&hitFocused('grid')){
   const x=laneX(current.lane),y=yAt(current.beat);
   ctx.strokeStyle=palette.chosen;ctx.lineWidth=1.5;ctx.strokeRect(x-6,y-6,12,12);
  }else if(current&&!guideMove&&!guideInfo&&mode!=='select'&&mode!=='link'&&mode!=='guide'&&mode!=='classic-link'){
   ctx.globalAlpha=.45;ctx.fillStyle=blue;ctx.fillRect(xAt(current)-pitch/2+1,yAt(current.beat)-2,pitch-2,4);ctx.globalAlpha=1;
  }
  if(mode==='link'&&linkStart&&current){
   const y1=yAt(linkStart.beat),y2=yAt(current.beat);
   ctx.save();ctx.strokeStyle=palette.chosen;ctx.lineWidth=1.6;ctx.setLineDash([4,3]);
   ctx.beginPath();ctx.moveTo(xAt(linkStart),y1);ctx.lineTo(laneX(current.lane),y2);ctx.stroke();ctx.restore();
  }
  // Events mode (refined delta 4, §G2): notes dim to ~30% and lock
  // against touch; the column marks stay full opacity (they paint
  // later, in paintStanceA). Guides keep full opacity — they are
  // events, not notes.
  const dimNotes=geometry.stanceA&&layerMode==='events';
  if(dimNotes)ctx.globalAlpha=0.3;
  for(const [a,b] of working.connections){
   const y1=noteY(a),y2=noteY(b);
   if(Math.min(y1,y2)>height+12||Math.max(y1,y2)<top-12)continue;
   const classicActive=classicLinkStart?.type==='note'&&classicLinkStart.note===a;
   const active=selected.has(a)||selected.has(b);
   ctx.strokeStyle=palette.graph?(active?'#ff4d55':'#ffffff88'):(classicActive?'#ff0000':active?palette.chosen:palette.accent);
   ctx.lineWidth=palette.graph?2.4:2;ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(xAt(a),y1);ctx.lineTo(xAt(b),y2);ctx.stroke();
  }
  if(palette.graph){
   for(const n of working.notes){
    const y=yAt(n.beat);if(y<top-14||y>height+14)continue;
    const x=xAt(n),active=keyboardMove===n||Boolean(touchMove?.notes.includes(n)),isSelected=selected.has(n),linking=linkStart===n;
    const half=plateHalf(n),ph=plateHeight(n);
    roundRectPath(ctx,x-half,y-ph/2,half*2,ph,Math.min(3,ph/2));
    ctx.fillStyle=isSelected||active||linking?palette.chosen:palette.accent;ctx.fill();
    ctx.strokeStyle=isSelected||active?'#ffffff':working.protectedNote(n)?palette.head:'#ffffff';
    ctx.lineWidth=1.6;ctx.stroke();
    if(isSelected||active){ctx.strokeStyle=palette.chosen;ctx.lineWidth=1.5;ctx.stroke();}
   }
  }else{
   for(const n of working.notes){
    const origin=yAt(n.beat),y=noteY(n);
    if(classic&&origin!==y&&Math.min(origin,y)<=height&&Math.max(origin,y)>=top){
     ctx.fillStyle='#ddd';ctx.fillRect(xAt(n)-1.5,Math.min(origin,y),3,Math.abs(origin-y));
    }
    if(y<top-12||y>height+12)continue;
    const half=plateHalf(n),ph=plateHeight(n),active=keyboardMove===n||Boolean(touchMove?.notes.includes(n));
    ctx.fillStyle=classicLinkStart?.note===n?'#ff0000':active||selected.has(n)?palette.chosen:working.protectedNote(n)?palette.head:geometry.stanceA?snapNoteColour(n.beat,divide):blue;
    ctx.fillRect(xAt(n)-half,y-ph/2,half*2,ph);
   }
  }
  if(dimNotes)ctx.globalAlpha=1;
  if(selectionRect){
   const x1=laneX(Math.max(.5,Math.min(4.5,selectionRect.start.lane))),x2=laneX(Math.max(.5,Math.min(4.5,selectionRect.end.lane)));
   const y1=yAt(selectionRect.start.beat),y2=yAt(selectionRect.end.beat);
   const rx=Math.min(x1,x2),ry=Math.min(y1,y2),rw=Math.abs(x2-x1),rh=Math.abs(y2-y1);
   ctx.save();
   if(palette.graph){
    ctx.fillStyle='rgba(255,255,255,.08)';ctx.fillRect(rx,ry,rw,rh);
    ctx.strokeStyle='#ffffff';
   }else{
    ctx.fillStyle=palette.chosen+'22';ctx.fillRect(rx,ry,rw,rh);
    ctx.strokeStyle=palette.chosen;
   }
   ctx.lineWidth=1.5;ctx.setLineDash([4,3]);ctx.strokeRect(rx+.5,ry+.5,rw,rh);ctx.restore();
  }
  // Drag previews (refined delta 2: the slide-stamp shows its two
  // endpoints + ribbon before release) and the operation-lock
  // highlight (InferHub §5): the locked target is ringed from
  // touch-down until release, so the operation never silently changes
  // mid-gesture. The ring appears on the same frame as the touch, well
  // inside the 100–150 ms the lock must be visible within.
  if(!palette.graph&&geometry.stanceA){
   const plate=(beat,lane)=>{
    const x=laneX(lane),y=yAt(beat),half=plateHalf({width:1}),ph=plateHeight({height:0});
    ctx.save();roundRectPath(ctx,x-half,y-ph/2,half*2,ph,Math.min(3,ph/2));
    ctx.fillStyle=palette.chosen+'44';ctx.fill();
    ctx.strokeStyle=palette.chosen;ctx.lineWidth=1.5;ctx.setLineDash([3,2]);ctx.stroke();ctx.restore();
   };
   const holdOutline=(beat,height)=>{
    const y0=yAt(beat),top=Math.min(y0,y0-Math.max(0,height));
    return {top,hgt:Math.max(plateHeight({height:0}),Math.abs(Math.max(0,height)))};
   };
   if(noteDrag?.kind==='hold'){
    const {top,hgt}=holdOutline(noteDrag.cell.beat,noteDrag.height);
    ctx.save();ctx.strokeStyle=palette.chosen;ctx.lineWidth=2;ctx.setLineDash([4,3]);
    ctx.strokeRect(laneX(noteDrag.cell.lane)-plateHalf({width:1})+.5,top+.5,plateHalf({width:1})*2,hgt);ctx.restore();
    plate(noteDrag.cell.beat,noteDrag.cell.lane);
   }else if(noteDrag?.kind==='slide'){
    plate(noteDrag.start.beat,noteDrag.start.lane);
    plate(noteDrag.end.beat,noteDrag.end.lane);
    ctx.save();ctx.strokeStyle=palette.chosen;ctx.lineWidth=1.6;ctx.setLineDash([4,3]);
    ctx.beginPath();ctx.moveTo(laneX(noteDrag.start.lane),yAt(noteDrag.start.beat));
    ctx.lineTo(laneX(noteDrag.end.lane),yAt(noteDrag.end.beat));ctx.stroke();ctx.restore();
   }else if(noteDrag?.kind==='tap'){
    plate(noteDrag.cell.beat,noteDrag.cell.lane);
   }else if(noteDrag?.kind==='resize'){
    const n=noteDrag.note,y0=yAt(n.beat),top=Math.min(y0,y0-Math.max(0,noteDrag.height));
    ctx.save();ctx.strokeStyle=palette.chosen;ctx.lineWidth=2;ctx.setLineDash([4,3]);
    ctx.strokeRect(xAt(n)-plateHalf(n)+.5,top+.5,plateHalf(n)*2,Math.max(plateHeight(n),Math.abs(Math.max(0,noteDrag.height))));ctx.restore();
   }else if(noteDrag?.kind==='move'){
    const cur=current??{beat:noteDrag.note.beat,lane:noteDrag.note.lane};
    plate(cur.beat,cur.lane);
   }
   if(operationLock?.note&&(operationLock.kind==='move'||operationLock.kind==='resize')){
    const n=operationLock.note;
    if(working.notes.includes(n)){
     const y=noteY(n);
     ctx.save();ctx.strokeStyle=palette.chosen;ctx.lineWidth=2;
     if(operationLock.kind==='resize'&&n.height>0){
      const tailY=yAt(n.beat)-n.height;
      ctx.strokeRect(xAt(n)-plateHalf(n)-3,Math.min(y,tailY)-3,plateHalf(n)*2+6,Math.abs(y-tailY)+6);
     }else{
      ctx.strokeRect(xAt(n)-plateHalf(n)-3,y-plateHeight(n)/2-3,plateHalf(n)*2+6,plateHeight(n)+6);
     }
     ctx.restore();
    }
   }
  }
  // Guides are drawn in every style: the guide tool is no longer hidden
  // in Ne:013, so its points and links must be visible there too.
  {
   const guideColor=palette.graph?'#88ddff':'#eeaa00';
   const drawGuideMark=(x,y,tint=guideColor)=>{ctx.fillStyle=tint;ctx.beginPath();
    if(classic)ctx.arc(x,y,5,0,Math.PI*2);
    else{ctx.moveTo(x,y-4);ctx.lineTo(x+4,y);ctx.lineTo(x,y+4);ctx.lineTo(x-4,y);ctx.closePath();}
    ctx.fill();};
   const drawStem=({x,origin,y})=>{
    if(origin!==y&&Math.min(origin,y)<=height&&Math.max(origin,y)>=top){
     ctx.strokeStyle='#ddd';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(x,origin);ctx.lineTo(x,y);ctx.stroke();
    }
   };
   const drawPoint=({x,y,tint})=>{
    if(y>=top-10&&y<=height+10)drawGuideMark(x,y,tint);
   };
   const guideRows=editorEvents.guides;
   const guidePoints=guideRows.map((row,index)=>{
    const moving=guideMove?.index===index;
    const point=moving?current??guideMove.original:editorGuidePoint(row);
    if(!point)return null;
    const origin=yAt(point.beat),elevation=classic?guideLift(moving?guideMove.height:point.height):0;
    const tint=moving||classicLinkStart?.type==='guide'&&classicLinkStart.index===index?'#ff0000':guideColor;
    return {x:laneX(point.lane),origin,y:origin-elevation,tint,links:guideLinkTokens(row)};
   });
   const cursor=(classic||!palette.graph)&&mode==='guide'&&current
    ?{x:laneX(current.lane),origin:yAt(current.beat),y:yAt(current.beat)-guideLift(guideHeight)}:null;
   if(cursor||guidePoints.some(Boolean)){
    ctx.save();
    // The pointer tracks the ground beat. A lifted point sits above it.
    if(guideMove||guideInfo){
     const selected=guidePoints[(guideMove??guideInfo).index];
     ctx.fillStyle='#ffaaaa';ctx.fillRect(left,(guideMove?selected.origin:selected.y)-1,pitch*4,2);
     if(guideMove&&selected.y!==selected.origin){
      ctx.fillStyle='#aaffaa';ctx.fillRect(left,selected.y-1,pitch*4,2);
     }
    }
    // Original pen layers put every shadow stem behind the raised markers.
    for(const point of guidePoints)if(point)drawStem(point);
    if(cursor){ctx.globalAlpha=.6;drawStem(cursor);ctx.globalAlpha=1;}
    const moving=guideMove&&guidePoints[guideMove.index],incident=[];
    const segment=(point,target,tint)=>{
     ctx.strokeStyle=tint;ctx.beginPath();ctx.moveTo(point.x,point.y);ctx.lineTo(target.x,target.y);ctx.stroke();
    };
    ctx.lineWidth=classic?3:1.2;ctx.setLineDash(classic?[]:[4,3]);
    for(const point of guidePoints){
     if(!point)continue;
     for(const token of point.links){
      const target=guidePoints[guideLinkIndex(token)];
      if(!target)continue;
      if(target===moving||point===moving)incident.push([point,target]);
      else segment(point,target,classic?point.tint:'#ffffff55');
     }
    }
    for(const point of guidePoints)if(point&&point!==moving)drawPoint(point);
    // In main/clc the active lines reach the centers of the other markers.
    for(const [from,to] of incident)segment(from,to,'#ff0000');
    if(moving)drawPoint(moving);
    if(cursor){ctx.globalAlpha=.6;drawPoint(cursor);}
    ctx.restore();
   }
  }
  if(Number.isFinite(preview?.beat)){
   const y=yAt(preview.beat);
   if(y>=top&&y<=height){
    ctx.save();ctx.fillStyle='#ff405d';ctx.fillRect(left,y-1,pitch*4,2);ctx.restore();
   }
  }
  if(palette.graph){
   const trackX=left,trackW=pitch*4,trackY=fieldGrid.height-1;
   const limitBeat=Math.max(1,working.notes.reduce((peak,n)=>Math.max(peak,n.beat),0)+16);
   ctx.fillStyle='#a3a3a1';ctx.fillRect(trackX,trackY-3,trackW,3);
   ctx.fillStyle='#ff4d55';ctx.fillRect(trackX,trackY-3,trackW*Math.max(0,Math.min(1,base/limitBeat)),3);
  }
  if(hitFocused('grid')){
   ctx.strokeStyle=palette.graph?palette.accent:blue;ctx.lineWidth=2;ctx.strokeRect(left+1,top+1,pitch*4-2,fieldGrid.height-2);
  }
  ctx.restore();
  if(geometry.node){paintNodeControls();}
  else if(geometry.stanceA){paintStanceA();}
  else{
  ico('back','back');ico('save','editor-save');ico('move','editor-move',mode==='move');ico('note','editor-note',mode==='note');
  if(!recordingHidden){
   const [x,y,w,h]=dock.recording;
   drawOriginalArt(ctx,'option-voice',x+w/2,y+h/2,300,{color:selectedRecording||hitFocused('recording')?panelInk:panelSoft});
   if(geometry.showInfo!==false&&!guideInfo&&!guideHeightVisible&&!live.textContent)color(ctx,selectedRecording?.name||activeRecordingName,geometry.recordingLabel[0]+geometry.recordingLabel[2],geometry.recordingLabel[1],9,geometry.recordingLabel[2],canvasSoft,'right');
  }
  {
   const [x,y,w,h]=dock.mods;
   color(ctx,'Mod',x+w/2,y+h/2,10,w,hitFocused('mods')?panelInk:panelSoft,'center');
  }
  {
   const [x,y,w,h]=dock.preview;
   color(ctx,'試聴',x+w/2,y+h/2,10,w,previewOpen()||hitFocused('preview')?panelInk:panelSoft,'center');
   if(hitFocused('preview')){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  if(!exportHidden){
   const [x,y,w,h]=geometry.exportBox,cx=x+w/2,cy=y+h/2;
   const active=exportOpen()||hitFocused('export')||hitHovered('export');
   ctx.fillStyle=active?panelInk:palette.panel;roundRectPath(ctx,x+1,y+1,w-2,h-2,4);ctx.fill();
   ctx.strokeStyle=active?'#fff':panelInk;ctx.lineWidth=1.7;ctx.lineJoin='round';ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(cx-7,cy+2);ctx.lineTo(cx-7,cy+6);ctx.lineTo(cx+7,cy+6);
   ctx.lineTo(cx+7,cy+2);ctx.moveTo(cx,cy+2);ctx.lineTo(cx,cy-7);ctx.moveTo(cx-3.5,cy-3.5);
   ctx.lineTo(cx,cy-7);ctx.lineTo(cx+3.5,cy-3.5);ctx.stroke();
   if(hitFocused('export')){ctx.strokeStyle=panelInk;ctx.strokeRect(x+.5,y+.5,w-1,h-1);}
  }
  for(const id of ['undo','redo']){
   const [x,y,w,h]=dock[id],hovered=!hitDisabled(id)&&hitHovered(id);
   if(hitFocused(id)||hovered)chip(dock[id],hovered?'hover':'hover');
   const tint=hitDisabled(id)?disabledInk:hovered||hitFocused(id)?palette.chosen:panelInk,cx=x+w/2,cy=y+h/2;
   ctx.save();ctx.translate(cx,cy);if(id==='redo')ctx.scale(-1,1);
   ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.beginPath();
   ctx.moveTo(-9,0);ctx.lineTo(-3,-6);ctx.moveTo(-9,0);ctx.lineTo(-3,6);
   ctx.moveTo(-8,0);ctx.lineTo(1,0);ctx.quadraticCurveTo(9,0,9,8);ctx.stroke();ctx.restore();
   if(hitFocused(id)){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(x+2,y+2,w-4,h-4);}
  }
  for(const [id,label] of [['selectNotes','選択'],['copyNotes','コピー'],['pasteNotes','貼付']]){
   const [x,y,w,h]=dock[id],active=id==='selectNotes'&&mode==='select';
   const hovered=!hitDisabled(id)&&hitHovered(id);
   if(active||hovered)chip(dock[id],active?'active':'hover');
   const ink=hitDisabled(id)?disabledInk:active||hovered||hitFocused(id)?palette.chosen:panelInk;
   color(ctx,label,x+w/2,y+h/2,id==='copyNotes'?8:9,w-4,ink,'center');
   if(hitFocused(id)){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  for(const [id,label] of [['meta','Map'],['inspect','属性'],['events','イベ'],['guide',''],['playHere',''],['playStart','']]){
   const rect=dock[id];
   if(!rect)continue;
   const [x,y,w,h]=rect,active=id==='playHere'&&previewing||id==='guide'&&mode==='guide'||classic&&(id==='events'&&mode==='addevent'||id==='inspect'&&mode==='event-edit');
   const hovered=!hitDisabled(id)&&hitHovered(id);
   if(active||hovered)chip(rect,active?'active':'hover');
   const ink=hitDisabled(id)?disabledInk:active||hovered||hitFocused(id)?palette.chosen:panelInk;
   if(id==='guide'||classic&&(id==='events'||id==='inspect'))drawOriginalArt(ctx,id==='events'?'event-add':id==='guide'?'guide-add':'editor-wrench',x+w/2,y+h/2,400,{color:ink});
   else if(id==='playHere'||id==='playStart'){
    const cx=x+w/2,cy=y+h/2;ctx.save();ctx.fillStyle=ink;ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.lineCap='round';
    if(id==='playHere'&&previewing){ctx.fillRect(cx-5,cy-5,10,10);}
    else{
     if(id==='playStart'){ctx.beginPath();ctx.moveTo(cx-7,cy-5);ctx.lineTo(cx-7,cy+5);ctx.stroke();}
     ctx.beginPath();ctx.moveTo(cx-2,cy-5);ctx.lineTo(cx+6,cy);ctx.lineTo(cx-2,cy+5);ctx.closePath();ctx.fill();
    }
    ctx.restore();
   }else color(ctx,label,x+w/2,y+h/2,w<38?7:9,w-2,ink,'center');
   // Metronome on: a small accent dot on the play-here button.
   if(id==='playHere'&&metronomeOn){ctx.fillStyle=palette.accent;ctx.beginPath();ctx.arc(x+w-6,y+6,3,0,Math.PI*2);ctx.fill();}
   if(hitFocused(id)){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  if(!classic&&!palette.graph)ico('link','link-add',mode==='link');
  if(classic)ico('link','link-add',mode==='classic-link');
  if(palette.graph&&dock.link){
   const [x,y,w,h]=dock.link,active=mode==='link',hovered=!hitDisabled('link')&&hitHovered('link');
   const tint=hitDisabled('link')?disabledInk:active||hovered||hitFocused('link')?palette.chosen:panelInk,cx=x+w/2,cy=y+h/2;
   if(active||hovered)chip(dock.link,active?'active':'hover');
   ctx.strokeStyle=tint;ctx.fillStyle=tint;ctx.lineWidth=2;ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(cx-6,cy);ctx.lineTo(cx+6,cy);ctx.stroke();
   ctx.beginPath();ctx.arc(cx-6,cy,3.2,0,Math.PI*2);ctx.arc(cx+6,cy,3.2,0,Math.PI*2);ctx.fill();
   if(linkStart){ctx.fillStyle=palette.chosen;ctx.beginPath();ctx.arc(cx-6,cy,4.5,0,Math.PI*2);ctx.fill();}
   if(hitFocused('link')){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  // Slider fractions come from the live values, not from input elements:
  // zoom is the square root of the distance (see SLIDER_DEFS in
  // editorHitTargets), snap/xGrid are integer divisions, guide height is
  // 0..100, seek is the current beat over the chart limit.
  const sliderEntries=[['zoom','Zoom ×'+Number((distance/grid.distance).toFixed(3)),(Math.sqrt(distance)-Math.sqrt(MIN_ZOOM))/(Math.sqrt(MAX_ZOOM)-Math.sqrt(MIN_ZOOM))],['snap','Grid 1/'+divide,(divide-1)/15]];
  if(guideHeightVisible)sliderEntries.push(['guideHeight','HEIGHT '+(guideMove?.height??guideHeight),(guideMove?.height??guideHeight)/100]);
  if(palette.graph)sliderEntries.push(['xGrid','X grid '+xDivision,(xDivision-1)/15]);
  for(const [id,label,fraction] of sliderEntries){
   const rect=dock[id];if(!rect)continue;
   const [x,y,w,h]=rect,tint=hitDisabled(id)?disabledInk:(geometry.slidersOnPanel?panelInk:canvasInk);
   const trackLeft=x+7,trackRight=x+w-7,cy=y+h*.68;
   color(ctx,label,x+2,y+h*.20,w<80?7:9,w-4,tint);
   ctx.fillStyle=palette.graph?'#a3a3a1':grey;ctx.fillRect(trackLeft,cy-1,trackRight-trackLeft,2);
   ctx.fillStyle=tint;ctx.beginPath();ctx.arc(trackLeft+fraction*(trackRight-trackLeft),cy,4,0,Math.PI*2);ctx.fill();
   if(hitFocused(id)){ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  if(dock.editStyle){
   const [x,y,w,h]=dock.editStyle,hovered=!hitDisabled('editStyle')&&hitHovered('editStyle'),focused=hitFocused('editStyle');
   const tint=hitDisabled('editStyle')?disabledInk:focused||hovered?palette.chosen:panelInk,cx=x+w/2;
   ctx.fillStyle=palette.panel;roundRectPath(ctx,x+1,y+1,w-2,h-2,7);ctx.fill();
   if(hovered||focused){ctx.strokeStyle=focused?palette.chosen:palette.line;ctx.lineWidth=focused?2:1.2;ctx.stroke();}
   color(ctx,w>=110?'Edit Style':'Style',cx,y+h*.31,8,w-6,tint,'center');
   color(ctx,EDIT_STYLE_LABEL[prefs.edit]??'',cx,y+h*.69,w<56?7.5:9.5,w-5,tint,'center');
  }
  if(guideMove||guideInfo){
   const {index}=guideMove??guideInfo;
   const {beat,lane}=guideMove?current??guideMove.original:guideInfo.guide;
   const shown=guideMove?guideBeat(beat,divide):beat;
   color(ctx,'GUIDE ('+(index+1)+')',title[0],75,12,title[2],canvasInk);
   color(ctx,'BEAT '+shown+'   LANE '+lane,title[0],96,9,title[2],canvasInk);
   if(!guideMove)color(ctx,'HEIGHT '+guideInfo.guide.height,title[0],117,9,title[2],canvasInk);
  }else if(geometry.showInfo!==false){
   color(ctx,view.title,title[0],title[1],12,title[2]-(changed||saving?132:0),canvasInk);
   color(ctx,view.difficulty,difficulty[0],difficulty[1],10,difficulty[2],canvasSoft);
  }
  for(const [id,char] of [['earlier','▲'],['later','▼']]){
   const [x,y,w,h]=dock[id];color(ctx,char,x+w/2,y+h/2,11,20,panelInk,'center');
  }
  const saveLabel=saveIndicatorLabel({dirty:dirty(),saving,lastSavedAt,autosavedAt});
  if(changed||saving){
   color(ctx,saveLabel,title[0]+title[2],title[1],9,132,canvasInk,'right');
  }
  if(live.textContent&&geometry.showInfo!==false)color(ctx,live.textContent,status[0]+status[2],status[1],9,status[2],canvasInk,'right');  }
  ctx.restore();
  // Deselect collapses (§D6): every paint re-validates the open sheet
  // against the live selection, so erasing, undoing or deleting the
  // inspected note closes its inspector instead of leaving a stale
  // one open. This line used to sit one brace too far out, at factory
  // top level, where it ran once at setup with the sheet closed.
  if(sheetOpen())panels.refresh();
 }
 function pointAt(e){
  if(!geometry)return null;
  const r=root.getBoundingClientRect(),{px,py,sx,sy}=geometry;
  const x=(e.clientX-r.left-px)/sx,y=(e.clientY-r.top-py)/sy;
  return editorViewportPoint(geometry,x,y,base);
 }
 function xy(e){
  if(!geometry)return null;
  const r=root.getBoundingClientRect(),{px,py,sx,sy}=geometry;
  const x=(e.clientX-r.left-px)/sx,y=(e.clientY-r.top-py)/sy;
  if(mode==='guide'||mode==='classic-link'||guideMove)return classicGuideCell(editorViewportPoint(geometry,x,y,base),divide,guideMove?.original.lane);
  if(palette.graph)return editorGraphCell(geometry,x,y,base,divide,xDivision);
  // Snap states (refined delta 9): press-and-hold Free places at the
  // raw touched beat (no magnet); Fine drags at 1:3 from the drag
  // start and then snaps. Both read the live drag start, never a
  // stored cell, so the gesture stays anchored where it began.
  const point=editorViewportPoint(geometry,x,y,base);
  if(snapHeldFree)return editorCellFromPoint(point,divide,true);
  if(snapFine&&dragging?.startPoint)return editorCellFromPoint(editorFinePoint(point,dragging.startPoint),divide,false);
  return editorViewportCell(geometry,x,y,base,divide);
 }
 // Raw pointer point, Fine-scaled from the drag start while a note
 // drag is active (the same 1:3 as xy(); the resize/hold math reads
 // the beat from here, so it stays consistent with the cell).
 function dragPoint(e){
  const point=pointAt(e);if(!point)return null;
  if(snapFine&&dragging?.startPoint)return editorFinePoint(point,dragging.startPoint);
  return point;
 }
 // Magnet cell for drags (refined delta 5): the drop beat snaps only
 // inside the grid-relative magnet radius; outside it the note lands
 // off-grid (visibly grey) instead of jumping to a neighbour line.
 // Tap placement keeps the hard grid snap (the touched cell IS a grid
 // line); only drags use the magnet.
 function magnetCell(e){
  const point=pointAt(e);if(!point)return null;
  const bpm=Number(working?.meta()?.bpm)||120;
  return {beat:magnetSnapBeat(point.beat,bpm,divide),lane:Math.min(4,Math.max(1,Math.floor(point.lane+0.5)))};
 }
 function noteNearPoint(point){
  if(!working||!geometry||!point)return null;
  const pitch=geometry.grid.pitch,spacing=geometry.grid.distance,reach=Math.max(10,Math.min(18,pitch*.45));
  let best=null,bestDistance=Infinity;
  for(const note of working.notes){
   const d=Math.hypot((note.lane-point.lane)*pitch,(note.beat-point.beat)*spacing);
   if(d<reach&&d<bestDistance){best=note;bestDistance=d;}
  }
  return best;
 }
 // A slide-bar tap resolves through the same reach as a head tap.
 function slideBarNearPoint(point){
  if(!working||!geometry||!point)return null;
  return editorSlideBarHit(working.connections,point,geometry.grid.pitch,geometry.grid.distance);
 }
 function selectMode(value){
  cancelGuideMove();
  if(mode!==value&&[mode,value].some(v=>v==='guide'||v==='classic-link'))current=null;
  guideHeightGesture=null;lastGuidePointerY=null;
  clearTimeout(snapHoldTimer);snapHoldTimer=0;snapHeldFree=false;operationLock=null;edgePanPending=null;
  mode=value;dragging=null;keyboardMove=null;touchMove=null;selectionDrag=null;selectionRect=null;linkStart=null;classicLinkStart=null;eventHover=null;noteDrag=null;dragReadout=null;setStatus('');paint();
 }
 function askBack(){
  cancelGuideMove();
  if(!working||saving)return;
  if(confirming){closeSheet();canvas.focus({preventScroll:true});return;}
  if(sheetOpen())closeSheet();
  if(!dirty()){settings.close();return;}
  openSheet('confirm');
 }
 async function save(asCopy=false,{force=false}={}){
  if(!working||saving||recordingJob)return;
  if(!asCopy&&!dirty()&&!force)return;
  saving=true;saveFailed=false;setStatus('');paint();
  try{
   await settings.save(working.value(),{recording:selectedRecording,asCopy:Boolean(asCopy)});
   if(selectedRecording){activeRecordingName=selectedRecording.name;selectedRecording=null;}
   working.saved();
   // The saved timestamp is the latest COMMITTED edit, not the
   // latest save attempt (InferHub §9).
   lastSavedAt=gestureAutosave.lastCommittedAt()??Date.now();
   if(sheetOpen())closeSheet();
   confirming=false;
   setStatus('');
  }catch(err){saveFailed=true;setStatus(err.message||'Mapを保存できませんでした。');}
  finally{saving=false;paint();try{canvas.focus({preventScroll:true});}catch{}}
 }
 function historyAction(kind){
  if(!working||confirming||saving||modsOpen()||exportOpen())return;
  cancelGuideMove();
  const ok=kind==='undo'?working.undo():working.redo();
  operationLock=null;edgePanPending=null;
  dragging=null;keyboardMove=null;touchMove=null;selectionDrag=null;selectionRect=null;linkStart=null;classicLinkStart=null;
  if(ok){
   changed=true;
   // Labelled undo (delta 10, §J3): name the undone step in the
   // live region, then scroll to + highlight the restored note.
   const label=working.lastActionLabel();
   setStatus((kind==='undo'?'Undo ':'Redo ')+(label??'edit'));
   const focus=working.focusNote?.();
   if(focus){
    const visible=stanceVisibleBeats();
    base=Math.min(limit(),Math.max(0,focus.beat-visible/2));
    current={beat:focus.beat,lane:focus.lane};
   }
   scheduleAutosaveBackup();
  }
  paint();
 }
 function deleteSelection(){
  if(!working||confirming||saving)return;
  if(notesLocked&&working.selected.size){flashNotesLocked();return;}
  const result=edit(()=>working.removeSelected());
  if(result!==undefined){keyboardMove=null;touchMove=null;linkStart=null;}
 }
 function pasteAnchor(clip,useCurrent=true){
  let minLane=Infinity,maxLane=-Infinity,minBeat=Infinity,maxBeat=-Infinity;
  for(const item of clip.notes){
   const laneOffset=item.lane-clip.originLane,beatOffset=item.beat-clip.originBeat;
   minLane=Math.min(minLane,laneOffset);maxLane=Math.max(maxLane,laneOffset);
   minBeat=Math.min(minBeat,beatOffset);maxBeat=Math.max(maxBeat,beatOffset);
  }
  const spanLane=maxLane-minLane;
  const preferredLane=useCurrent&&current?current.lane:clip.originLane;
  const lane=Math.min(Math.max(1,4-spanLane),Math.max(1,preferredLane));
  let beat;
  if(useCurrent&&current)beat=current.beat;
  else if(working.selected.size){beat=Math.max(...[...working.selected].map(note=>note.beat))+1;}
  else beat=clip.originBeat+(maxBeat-minBeat)+1;
  return {beat:Math.min(10000,Math.max(-10000,beat)),lane};
 }
 function pasteClip(clip){
  if(!working||!clip)return null;
  if(notesLocked){flashNotesLocked();return null;}
  const preferred=pasteAnchor(clip,true),fallback=pasteAnchor(clip,false);
  const anchors=[preferred];
  if(fallback.beat!==preferred.beat||fallback.lane!==preferred.lane)anchors.push(fallback);
  let lastError=null;
  for(const anchor of anchors){
   try{
    const notes=working.pasteNotes(clip,anchor);
    if(notes){changed=true;setStatus('');scheduleAutosaveBackup();paint();return notes;}
   }catch(error){lastError=error;}
  }
  setStatus(lastError?.message||'貼り付けられませんでした。');paint();return null;
 }
 // ---- NODENOTE inventory ---------------------------------------------------
 // The real inventory holds craft input/output items; here it holds one
 // saved selection, serialised exactly like the copy clipboard, in a
 // localStorage slot the load action pastes back.
 function saveSelectionToInventory(){
  if(!working||!working.selected.size){setStatus('保存するノーツを選択してください。');paint();return;}
  const copy=working.copyNotes();if(!copy)return;
  try{globalThis.localStorage?.setItem(EDITOR_INVENTORY_KEY,serializeNoteClipboard(copy));}catch{}
  setStatus('選択を保存しました。');paint();
 }
 function loadSelectionFromInventory(){
  const clip=readEditorInventory();
  if(!clip){setStatus('保存した選択がありません。');paint();return;}
  if(!pasteClip(clip))setStatus('貼り付けられませんでした。');
 }
 function resetEditorInventory(){
  try{globalThis.localStorage?.removeItem(EDITOR_INVENTORY_KEY);}catch{}
  setStatus('保存した選択を消しました。');paint();
 }
 // The thumbnail is the current chart view, rendered at 512px and copied
 // as a PNG. Without clipboard image support the copy reports the failure.
 async function copyThumbnailPng(){
  if(!working||!geometry?.node)return;
  const size=512,off=document.createElement('canvas');off.width=size;off.height=size;
  const octx=off.getContext('2d');
  const [beatMin,beatMax]=thumbnailBeatRange();
  drawNodeThumbnail(octx,0,0,size,size,working.notes,beatMin,beatMax);
  try{
   const blob=await new Promise((resolve,reject)=>off.toBlob(b=>b?resolve(b):reject(Error('empty')), 'image/png'));
   await globalThis.navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
   setStatus('サムネイルをコピーしました。');
  }catch{setStatus('サムネイルをコピーできませんでした。');}
  paint();
 }
 function thumbnailBeatRange(){
  if(!working||!geometry?.node)return [0,0];
  const beats=working.notes.map(n=>n.beat);
  if(!beats.length)return [0,0];
  return [Math.min(...beats),Math.max(...beats)];
 }
 async function copySelection(system=true){
  if(!working||!working.selected.size){setStatus('コピーするノーツがありません。');paint();return false;}
  const copy=working.copyNotes();if(!copy)return false;
  localClipboard=copy;
  if(system&&globalThis.navigator?.clipboard?.writeText){
   try{await globalThis.navigator.clipboard.writeText(serializeNoteClipboard(copy));}catch{}
  }
  setStatus('');paint();return true;
 }
 async function pasteFromClipboard(system=true){
  if(!working||confirming||saving||modsOpen()||exportOpen())return false;
  const chart=working;
  let clip=null;
  if(system&&globalThis.navigator?.clipboard?.readText){
   try{clip=parseNoteClipboard(await globalThis.navigator.clipboard.readText());}catch{}
  }
  if(working!==chart||root.hidden)return false;
  if(!clip&&localClipboard)clip=parseNoteClipboard(localClipboard);
  if(!clip){setStatus('貼り付けられるノーツがありません。');paint();return false;}
  return Boolean(pasteClip(clip));
 }
 function linkWith(note){
  if(!working)return;
  if(notesLocked){flashNotesLocked();return;}
  if(!note){setStatus('リンクするノーツにポインタを合わせてください。');paint();return;}
  if(!linkStart||!working.notes.includes(linkStart)){linkStart=note;setStatus('');paint();return;}
  const start=linkStart;linkStart=null;
  if(start===note){edit(()=>working.clearLinks(note));return;}
  const pair=working.connections.find(([a,b])=>(a===start&&b===note)||(a===note&&b===start));
  edit(()=>pair?working.unlinkNotes(pair[0],pair[1]):working.linkNotes(start,note));
 }
 function classicTarget(point,first=null,rows){
  const {pitch,distance}=geometry.grid;
  let next=null,best=20;
  if(point?.inField){
   const nearest=(lane,beat,elevation,halfWidth,bias,target)=>{
    const dx=Math.abs((lane-point.lane)*pitch),dy=(beat-point.beat)*distance+elevation;
    const d=Math.hypot(Math.max(0,dx-halfWidth),dy),rank=d+bias+dx*.001*(halfWidth>0);
    if(d<20&&rank<best){best=rank;next=target;}
   };
   if(first?.type!=='note'){
    const guides=rows??working.events().guides;
    for(let index=guides.length-1;index>=0;index--){
     const guide=editorGuidePoint(guides[index]);
     if(guide)nearest(guide.lane,guide.beat,guideLift(guide.height),0,-2,{type:'guide',index,guide});
    }
   }
   if(first?.type!=='guide'){
    for(const note of working.notes){
     const width=note.width??1;
     nearest(note.lane,note.beat,editorHeight(note.height),width*pitch/2,width*.0001,{type:'note',note});
    }
   }
  }
  return next;
 }
 function selectClassicLink(point){
  if(!working||previewing||sheetOpen()||modsOpen()||exportOpen())return;
  const first=classicLinkStart,next=classicTarget(point,first);
  if(!first||!next){classicLinkStart=next;paint();return;}
  classicLinkStart=null;
  edit(()=>{
   if(next.type==='guide'){
    if(first.type!=='guide')return false;
    return working.toggleClassicGuideLink(first.index,next.index);
   }
   if(first.type!=='note')return false;
   if(first.note===next.note)return working.clearLinks(next.note);
   return working.toggleNoteLink(first.note,next.note);
  });
 }
 // Keep the picked row in the draft until the second tap or drag release.
 // Links can then follow the preview without renumbering or recording history.
 function pickGuide(point){
  if(mode!=='move'||prefs.edit!=='re013'||keyboardMove||touchMove||previewing||sheetOpen()||modsOpen()||exportOpen())return false;
  const target=classicTarget(point);
  if(target?.type!=='guide')return false;
  const {index,guide}=target;
  guideMove={index,original:guide,height:guide.height};
  current={beat:guide.beat,lane:guide.lane};
  syncGuideHeight();
  return true;
 }
 function dropGuide(cell){
  const {index,height}=guideMove;
  cancelGuideMove();
  if(!cell||previewing||sheetOpen()||modsOpen()||exportOpen()){paint();return;}
  const lane=Math.round(cell.lane*1000)/1000;
  edit(()=>working.moveClassicGuide(index,guideBeat(cell.beat,divide),lane,height));
 }
 function applyStyle(value){
  cancelGuideMove();if(sheetOpen())closeSheet();
  palette=stylePalette(value);blue=palette.accent;grey=palette.soft;disabledInk=palette.graph?'#a8b2bc':'#aaa';
  root.dataset.editStyle=value;
  const validModes=value==='re013'?['note','move','select','erase','guide','classic-link','addevent','event-edit']
   :value==='nodenote'?['note','move','select','erase','link','guide']:['note','move','select','erase','link','guide'];
  if(!validModes.includes(mode))mode='note';
  eventHover=null;classicLinkStart=null;guideHeightGesture=null;lastGuidePointerY=null;
  if(!palette.graph)linkStart=null;
  paint();
 }
 // ---- Hit-layer actions -------------------------------------------------
 // Every toolbar tool, slider and event track is a hit target on the
 // canvas (editorHitTargets); this dispatches a tap / Enter on one.
 // Sliders share the same dispatch: a pointer drag or an arrow key calls
 // applySliderValue with the slider's own units.
 function cycleEditStyle(){prefs.setEdit(nextEditStyle(prefs.edit));applyStyle(prefs.edit);}
 function setDivide(next){divide=Math.max(1,Math.min(16,next));dragging=null;paint();}
 function sliderRange(id){
  if(id==='zoom')return {min:Math.sqrt(MIN_ZOOM),max:Math.sqrt(MAX_ZOOM),step:0};
  if(id==='snap'||id==='xGrid')return {min:1,max:16,step:1};
  if(id==='guideHeight')return {min:0,max:100,step:10};
  if(id==='seek')return {min:0,max:Math.max(1,limit()),step:0};
  return null;
 }
 function sliderValue(id){
  if(id==='zoom')return Math.sqrt(distance);
  if(id==='snap')return divide;
  if(id==='xGrid')return xDivision;
  if(id==='guideHeight')return guideMove?.height??guideHeight;
  if(id==='seek')return base;
  return 0;
 }
 function sliderLabelValue(id){
  if(id==='zoom')return '×'+Number((distance/grid.distance).toFixed(2));
  if(id==='snap')return '1/'+divide+'拍';
  if(id==='xGrid')return 'X '+xDivision+'分割';
  if(id==='guideHeight')return 'HEIGHT '+(guideMove?.height??guideHeight);
  if(id==='seek')return '拍 '+Number(base.toFixed(2));
  return '';
 }
 function applySliderValue(id,value){
  const range=sliderRange(id);if(!range)return;
  value=Math.max(range.min,Math.min(range.max,value));
  if(id==='zoom'){distance=boundedDistance(value**2);dragging=null;paint();}
  else if(id==='snap'){
   if(!EDIT_DIVISIONS.includes(value))return;
   divide=value;if(current)current={...current,beat:snapBeat(current.beat,divide)};dragging=null;paint();
  }
  else if(id==='xGrid'){xDivision=value;dragging=null;paint();}
  else if(id==='guideHeight'){guideHeightGesture=null;setGuideHeight(value);paint();}
  else if(id==='seek'){if(!working)return;base=Math.min(limit(),Math.max(0,snapBeat(value,divide)));current=null;dragging=null;paint();}
 }
 function applySliderFromPointer(target,event){
  if(!geometry)return;
  const range=sliderRange(target.id);if(!range)return;
  const r=root.getBoundingClientRect(),{px,py,sx,sy}=geometry;
  const x=(event.clientX-r.left-px)/sx;
  applySliderValue(target.id,sliderValueAt(target.rect,x,range.min,range.max,range.step));
 }
 // The canvas carries one tab stop; the focused control inside it is
 // named through the canvas label so a screen reader still hears it.
 function syncCanvasLabel(){
  let label;
  if(focusId==='grid'){
   const cell=current??{beat:base,lane:1};
   label='4レーンのMapグリッド · '+cell.lane+'レーン · '+cell.beat+'拍';
  }else{
   const target=hitTargets.find(t=>t.id===focusId);
   label=EDITOR_TOOL_LABELS[focusId]??focusId;
   if(target?.kind==='slider')label+=' · '+sliderLabelValue(focusId);
   if(target?.disabled)label+=' · 無効';
  }
  if(label!==lastCanvasLabel){lastCanvasLabel=label;canvas.setAttribute('aria-label',label);}
 }
 // Pointer position in layout units, for hit testing.
 function hitAt(event){
  if(!geometry)return null;
  const r=root.getBoundingClientRect(),{px,py,sx,sy}=geometry;
  const x=(event.clientX-r.left-px)/sx,y=(event.clientY-r.top-py)/sy;
  return hitEditorTarget(hitTargets,x,y);
 }
 function activateTool(id){
  if(!working)return;
  if(hitDisabled(id)){
   // A locked note tool opens the timing sheet instead of doing
   // nothing: timing comes first, then the tools unlock.
   if((id==='note'||id==='selectNotes'||id==='erase')&&timingLocked())openSheet('timing');
   return;
  }
  switch(id){
   case 'back':askBack();break;
   case 'save':openSheet('save');break;
   case 'more':openSheet('more');break;
   case 'bpm':openSheet('timing');break;
   case 'erase':selectMode('erase');break;
   case 'metronome':toggleMetronome();break;
   case 'loop':loopPreview=!loopPreview;paint();break;
   case 'transportExpand':transportExpanded=!transportExpanded;paint();break;
   case 'rate':playRate=playRate===1?0.5:playRate===0.5?0.75:1;paint();break;
   case 'meta':openSheet('meta');break;
   case 'inspect':
    if(prefs.edit!=='re013'){openSheet('inspect');break;}
    selectMode('event-edit');break;
   case 'events':
    if(prefs.edit!=='re013'){openSheet('events');break;}
    selectMode('addevent');break;
   case 'guide':selectMode('guide');break;
   case 'playHere':togglePreview(false);break;
   case 'playStart':togglePreview(true);break;
   case 'recording':recordingInput.click();break;
   case 'move':selectMode('move');break;
   case 'note':selectMode('note');break;
   case 'noteTap':notePill='tap';paint();break;
   case 'noteHold':notePill='hold';paint();break;
   case 'noteSlide':notePill='slide';paint();break;
   case 'snapMode':snapFine=!snapFine;paint();break;
   // Notes/Events layer lock (delta 4, §G2) and Lock Notes (refined
   // delta 12, §J5): both live at the event column head, both are
   // Canvas-drawn toggles with a persistent label.
   case 'layerMode':layerMode=layerMode==='events'?'notes':'events';paint();break;
   case 'lockNotes':notesLocked=!notesLocked;paint();break;
   case 'selectNotes':selectMode(mode==='select'?'note':'select');break;
   case 'link':
    if(working?.selected.size>=2){linkStart=classicLinkStart=null;edit(()=>working.toggleSelectionLinks());break;}
    {const next=prefs.edit==='re013'?'classic-link':'link';selectMode(mode===next?'note':next);}break;
   case 'undo':historyAction('undo');break;
   case 'redo':historyAction('redo');break;
   case 'copyNotes':void copySelection(true);break;
   case 'pasteNotes':void pasteFromClipboard(true);break;
   case 'mods':cancelGuideMove();openSheet('mods');break;
   case 'export':cancelGuideMove();openSheet('export');break;
   case 'preview':cancelGuideMove();openSheet('preview');break;
   case 'earlier':shift(-1);break;
   case 'later':shift(1);break;
   case 'editStyle':cycleEditStyle();break;
   case 'xMinus':gridDecorate(xDivision-1);break;
   case 'xPlus':gridDecorate(xDivision+1);break;
   case 'yMinus':setDivide(divide-1);break;
   case 'yPlus':setDivide(divide+1);break;
   case 'gridFit':
    if(!working.selected.size){setStatus('合わせるノーツを選択してください。');paint();break;}
    setStatus('選択に合わせました。');paint();break;
   case 'gridReset':xDivision=4;divide=4;setStatus('');dragging=null;paint();break;
   case 'craftResizeMinus':case 'craftResizePlus':case 'craftRotate':case 'craftBend':
   case 'craftSubdivide':case 'craftRandom':case 'craftFlip':{
    // The real craft is parameterised (WS4's nodenote-craft.mjs): the
    // toolbar button opens the craft panel with that type preselected
    // (the old one-shot values are the starting parameters). Intersect
    // stays one-shot: its parameters have no Ne:Laser equivalent.
    const preset=craftPanelPresetForTool(id);
    if(preset)openSheet('craft',{preset});
    break;}
   case 'craftIntersect':{const sel=[...working.selected];if(sel.length<2){setStatus('2つ以上のノーツを選択してください。');paint();break;}const [a,b]=sel;const beat=snapBeat((a.beat+b.beat)/2,divide),lane=snapGraphLane((a.lane+b.lane)/2,xDivision);edit(()=>working.toggle(beat,lane));const mid=working.at(beat,lane);if(mid){edit(()=>{working.linkNotes(a,mid);return true;});edit(()=>{working.linkNotes(mid,b);return true;});}}break;
   case 'invSave':saveSelectionToInventory();break;
   case 'invLoad':loadSelectionFromInventory();break;
   case 'invReset':resetEditorInventory();break;
   case 'craftParams':openSheet('craft');break;
   case 'thumbnail':copyThumbnailPng();break;
   case 'bandTempo':case 'bandSpeed':case 'bandCamera':case 'bandColors':case 'bandGuides':{
    const type={bandTempo:'tempo',bandSpeed:'speed',bandCamera:'camera',bandColors:'colors',bandGuides:'guides'}[id];
    if(!working||sheetOpen()||confirming||saving)return;openSheet('events',{type});}break;
  }
 }
 recordingInput.addEventListener('change',async()=>{
  const file=recordingInput.files?.[0];recordingInput.value='';
  if(!file||!settings?.validateRecording||confirming||saving)return;
  const job={};recordingJob=job;audioLoad=nextAudioLoadState(audioLoad,{type:'start'});setStatus('音源を読み込み中…');paint();
  try{
   await settings.validateRecording(file);
   if(recordingJob!==job)return;
   selectedRecording=file;changed=true;
   recordingName.textContent=file.name;setStatus('');
   void refreshWaveform();scheduleAutosaveBackup();
  }catch(error){if(recordingJob===job){audioLoad=nextAudioLoadState(audioLoad,{type:'fail',error:error?.message});setStatus(error.message||'音源を読み込めませんでした。');}}
  finally{if(recordingJob===job){recordingJob=null;paint();}}
 });
 // ---- NODENOTE structure controls -------------------------------------------
 const gridDecorate=(next)=>{xDivision=Math.max(1,Math.min(16,next));dragging=null;paint();};

 const field=canvas;
 const placementCell=e=>guideHeightGesture?.cell?guideHeightGesture.cell:xy(e);
 function toggleGuideAt(cell){
  if(cell&&!previewing&&!sheetOpen()&&!modsOpen()&&!exportOpen())
   edit(()=>working.toggleGuide(cell.beat,cell.lane,guideHeight));
 }

 function editAtCursor(){
  const cell=current??{beat:base,lane:1};current=cell;
  if((mode==='note'||mode==='select'||mode==='erase')&&timingLocked())return;
  if(mode==='addevent')return;
  if(guideMove){dropGuide(cell);return;}
  if(pickGuide({...cell,inField:true})){paint();return;}
  if(mode==='classic-link'){selectClassicLink({...cell,inField:true});return;}
  if(mode==='guide'){toggleGuideAt(cell);return;}
  if(mode==='event-edit'){
   const note=working.at(cell.beat,cell.lane);
   if(note){working.select(note);openSheet('inspect');}
   return;
  }
  if(mode==='link'){linkWith(noteNearPoint({beat:cell.beat,lane:cell.lane}));return;}
  if(mode==='select'){const note=working.at(cell.beat,cell.lane);if(note)inspectTappedNote(note,{toggle:true});paint();return;}
  if(mode==='erase'){const note=working.at(cell.beat,cell.lane);if(note&&!blockedByNoteLock())edit(()=>working.toggleNote(note));return;}
  // Keyboard placement follows the same rule as a tap: an existing note
  // is selected (and its inspector opened), never deleted.
  let cursorNote=null;
  edit(()=>{
   if(mode!=='move'){
    // Keyboard placement follows the same rule as a tap: an existing
    // note is selected, never deleted (refined delta 2).
    const existing=working.at(cell.beat,cell.lane);
    if(existing){working.selectOnly(existing);cursorNote=existing;return false;}
    if(notesLocked){flashNotesLocked();return false;}
    return working.toggle(cell.beat,cell.lane);
   }
   if(keyboardMove){const selected=keyboardMove;keyboardMove=null;if(blockedByNoteLock())return false;return working.move(selected,cell.beat,cell.lane);}
   keyboardMove=working.at(cell.beat,cell.lane);return false;
  });
  if(cursorNote)openSheet('inspect',{note:cursorNote});
 }
 function nodeToggleLongShort(center){
  if(!working||!palette.graph||prefs.edit!=='nodenote')return;
  const sel=[...working.selected];
  if(sel.length){
   const anyLong=sel.some(n=>Math.abs(n.height??0)>0);
   edit(()=>working.transformSelected(()=>({height:anyLong?0:20})));
   return;
  }
  if(center){
   const point=pointAt({clientX:center.x,clientY:center.y});
   const note=noteNearPoint(point);
   if(note)edit(()=>working.updateNote(note,{height:Math.abs(note.height??0)>0?0:20}));
  }
 }
 function chartEventHitAt(clientX,clientY){
  if(!geometry||!working||prefs.edit!=='ne013')return null;
  // Stance A: the event column owns event selection; the old
  // left-strip grid-marker hit would fire inside the pan edge.
  if(geometry.stanceA)return null;
  const r=root.getBoundingClientRect(),{px,py,sx,sy}=geometry;
  const x=(clientX-r.left-px)/sx,y=(clientY-r.top-py)/sy;
  const [left,top,w,h]=geometry.dock.grid;
  if(x<left-4||x>left+26||y<top-10||y>top+h+10)return null;
  const data=working.events();
  let best=null,bestDy=12;
  for(const type of ['tempo','speed','camera','colors']){
   for(const [index,row] of (data[type]??[]).entries()){
    const beat=Number(row[0]);if(!Number.isFinite(beat))continue;
    const my=geometry.grid.y-(beat-base)*geometry.grid.distance;
    const dy=Math.abs(my-y);
    if(dy<bestDy){bestDy=dy;best={type,index};}
   }
  }
  return best;
 }
 // Pointer position in layout units, for the drag readout bubble.
 function layoutXY(clientX,clientY){
  if(!geometry)return null;
  const r=root.getBoundingClientRect(),{px,py,sx,sy}=geometry;
  return {x:(clientX-r.left-px)/sx,y:(clientY-r.top-py)/sy};
 }
 // Note-mode drag tracking (Stance A P0 3, refined deltas 2/9): the
 // operation was locked at touch-down, so a drag never re-decides
 // mid-gesture — a hold tail resizes, a body moves. On an empty cell
 // the active pill decides what the drag creates: Tap places one note
 // at the start cell, Hold grows a hold from it, Slide stamps two
 // notes + a link from the start cell to here. The drag point is
 // Fine-scaled (1:3) while Fine is on; the readout shows the beat
 // the gesture will actually land on.
 function updateNoteDrag(e){
  // Lock Notes: no move/resize/create preview while locked — the
  // gesture is refused with the indicator at pointerup instead.
  if(!dragging||!geometry||notesLocked)return;
  const point=dragPoint(e);if(!point)return;
  const startBeat=dragging.start.beat,spacing=geometry.grid.distance;
  const p=layoutXY(e.clientX,e.clientY);
  if(dragging.hit){
   if(dragging.target==='resize'){
    const note=dragging.hit;
    const height=Math.max(0,Math.round((note.height+(point.beat-startBeat)*spacing)*1000)/1000);
    noteDrag={kind:'resize',note,height};
    if(p)dragReadout={...p,text:`ホールド ${Math.round(height)}`};
   }else{
    noteDrag={kind:'move',note:dragging.hit};
    if(p){
     const bpm=Number(working?.meta()?.bpm)||120;
     const snapped=magnetSnapBeat(point.beat,bpm,divide);
     const lane=Math.min(4,Math.max(1,Math.floor(point.lane+0.5)));
     dragReadout={...p,text:dragReadoutBeatText(snapped,lane,magnetResidualMs(point.beat,bpm,divide))};
    }
   }
   return;
  }
  const pill=dragging.pill??'tap';
  if(pill==='slide'){
   const end=placementCell(e)??dragging.start;
   noteDrag={kind:'slide',start:dragging.start,end};
   if(p){
    const bpm=Number(working?.meta()?.bpm)||120;
    const residual=Math.round((point.beat-end.beat)*(60000/bpm)*10)/10;
    dragReadout={...p,text:`スライド ${dragging.start.beat.toFixed(2)} → ${dragReadoutBeatText(end.beat,end.lane,residual)}`};
   }
   return;
  }
  if(pill==='hold'){
   const height=Math.max(0,Math.round((point.beat-startBeat)*spacing*1000)/1000);
   noteDrag={kind:'hold',cell:dragging.start,height};
   if(p)dragReadout={...p,text:height>0?`ホールド ${Math.round(height)}`:`${point.beat.toFixed(2)}拍 · ${point.lane}レーン`};
   return;
  }
  noteDrag={kind:'tap',cell:dragging.start};
  if(p)dragReadout={...p,text:`${dragging.start.beat.toFixed(2)}拍 · ${dragging.start.lane}レーン`};
 }
 field.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'){
   fieldPointerTrack.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(fieldPointerTrack.size>=2&&!pressedId&&!sliderDrag){
    // Two fingers: drag pans the timeline and pinching zooms, in every mode.
    // (A tool/slider held by the first finger — e.g. Snap held for
    // temporary Free — is not a pinch: the second finger works
    // normally, so the hold + drag flow keeps working.)
    const pts=[...fieldPointerTrack.values()];
    const cx=(pts[0].x+pts[1].x)/2,cy=(pts[0].y+pts[1].y)/2;
    pinchGesture={startDist:Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)||1,startDistance:distance,startBase:base,
     startCenterY:cy,lastCenterY:cy,moved:false,started:performance.now(),center:{x:cx,y:cy},
     startCenterYL:geometry?((cy-root.getBoundingClientRect().top-geometry.py)/geometry.sy):0};
    clearTimeout(longPressTimer);longPressTimer=0;dragging=null;selectionDrag=null;selectionRect=null;pan=null;touchMove=null;noteDrag=null;operationLock=null;edgePanPending=null;
    stopPanMomentum();
    try{field.releasePointerCapture(e.pointerId);}catch{}
    paint();return;
   }
  }
  // A second touch finger works normally while the first holds a tool
  // or slider (the Snap-hold + drag flow); otherwise only the primary
  // pointer starts a gesture.
  const secondFingerOnHeldTool=e.pointerType==='touch'&&!e.isPrimary&&(pressedId||sliderDrag);
  if(!working||(!e.isPrimary&&!secondFingerOnHeldTool)||e.button!==0||saving||confirming||((mode==='guide'||mode==='classic-link')&&(previewing||modsOpen()||exportOpen())))return;
  keyboardFocus=false;
  // The canvas is the hit layer: a toolbar tool, a slider, an event
  // track, or the chart itself, decided by the drawn rects.
  const target=hitAt(e);
  if(target?.kind==='slider'){
   if(hitDisabled(target.id))return;
   sliderDrag={id:e.pointerId,slider:target.id};
   applySliderFromPointer(target,e);
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  if(target?.kind==='tool'){
   if(hitDisabled(target.id))return;
   if(target.id==='rate'){
    // One target, three tap zones: the x position picks the rate.
    const p=layoutXY(e.clientX,e.clientY),[rx,,rw]=target.rect;
    const zone=p?Math.max(0,Math.min(2,Math.floor((p.x-rx)/(rw/3)))):2;
    playRate=[0.5,0.75,1][zone];focusId='rate';
    field.focus({preventScroll:true});paint();return;
   }
   pressedId=target.id;pressedPointerId=e.pointerId;focusId=target.id;keyboardFocus=false;
   if(target.id==='snapMode'){
    // Press-and-hold Snap (delta 9, doc §C3 hold-Alt on a phone):
    // holding past 500 ms engages temporary Free for the current
    // gesture; a short tap instead toggles Snap/Fine at pointerup.
    clearTimeout(snapHoldTimer);
    snapHoldTimer=setTimeout(()=>{
     snapHoldTimer=0;
     if(pressedId!=='snapMode')return;
     snapHeldFree=true;
     try{globalThis.navigator?.vibrate?.(10);}catch{}
     paint();
    },500);
   }
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  if(target?.kind==='event-track'){
   stopPanMomentum();
   eventDrag={id:e.pointerId,type:target.id,y:e.clientY,base,suppressClick:false};
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  if(target?.kind==='minimap'){
   stopPanMomentum();
   minimapDrag={id:e.pointerId};
   const beat=minimapBeatAt(e.clientY);
   if(beat!=null)base=Math.min(limit(),Math.max(0,beat));
   const p=layoutXY(e.clientX,e.clientY);if(p)dragReadout={...p,text:`${base.toFixed(2)}拍`};
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  if(target?.kind==='event-column'){
   eventColumnTap={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  if(target?.kind==='ruler'){
   rulerTap={id:e.pointerId,x:e.clientX,y:e.clientY};
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  if(!target||(target.kind!=='grid'&&target.kind!=='pan-edge'))return;
  // Pan edge (refined delta 3): a 1-finger drag starting in the left
  // 48 dp strip ALWAYS pans, in any tool. A tap here still falls
  // through to the grid below — the mount decides tap-vs-pan by
  // movement, so the tap target is never stolen.
  const edgeTouch=target.kind==='pan-edge'&&e.pointerType!=='mouse';
  if(edgeTouch)edgePanPending={id:e.pointerId,x:e.clientX,y:e.clientY};
  const point=pointAt(e),cell=placementCell(e);
  if(!point||!point.inField||!cell)return;
  current=cell;
  beginAutosaveGesture();
  const near=palette.graph&&point?noteNearPoint(point):null;
  const hit=near??working.at(cell.beat,cell.lane);
  // Events mode (refined delta 4, §G2): notes lock against touch —
  // only pans reach the grid (the edge strip, or empty-space pan in
  // Move). Event selection/placement goes through the column.
  if(layerMode==='events'&&!(edgeTouch||(mode==='move'&&!hit)))return;
  // Operation lock (InferHub §5 / doc §A4): the operation is decided
  // from the touch TARGET at pointerdown and kept until release.
  // Resize handle > selected body > unselected body > empty space.
  const onTail=hit&&!palette.graph?editorHoldTailHit(hit,point.beat,geometry.grid.distance):false;
  // Lock Notes (refined delta 12): a touch on a note while locked
  // never starts a move/resize/erase — the gesture is a tap, so the
  // note can still be selected, and the mutation is refused with the
  // on-canvas indicator at pointerup.
  const lockedNoteHit=notesLocked&&hit&&(mode==='note'||mode==='move'||mode==='erase');
  if(mode==='select'){
   if(hit&&working.selected.has(hit)){
    // A drag starting on a selected body moves the whole selection
    // (group move, relative beats preserved); a tap toggles it off.
    operationLock={kind:'move',note:hit,fromEdge:false};
    dragging={id:e.pointerId,start:cell,startPoint:{beat:point.beat,lane:point.lane},hit,
     startClient:{x:e.clientX,y:e.clientY},lastClient:{x:e.clientX,y:e.clientY},lastTime:e.timeStamp||performance.now(),velocity:0,
     note:hit,group:[...working.selected],target:'selected-note'};
   }else{
    operationLock={kind:'select-box',note:hit??null,fromEdge:false};
    selectionDrag={id:e.pointerId,start:{beat:point.beat,lane:point.lane},last:{beat:point.beat,lane:point.lane},
     moved:false,additive:e.shiftKey||e.ctrlKey||e.metaKey,base:[...working.selected]};
   }
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  guideHover=null;
  const picked=!guideMove&&pickGuide(point);
  if(guideMove){
   stopPanMomentum();
   dragging={id:e.pointerId,guide:true,picked,startClient:{x:e.clientX,y:e.clientY}};
   if(!picked)current=placementCell(e);
   lastGuidePointerY=e.clientY;
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  operationLock={kind:lockedNoteHit?'tap':edgeTouch?'pan':mode==='move'?(hit?'move':'pan'):mode==='note'?(onTail?'resize':hit?'move':'create'):mode==='erase'?(hit?'erase':'pan'):mode==='guide'?'guide':mode==='link'||mode==='classic-link'?'link':'tap',note:hit??null,fromEdge:edgeTouch};
  dragging={id:e.pointerId,start:cell,startPoint:point?{beat:point.beat,lane:point.lane}:null,hit,
   startClient:{x:e.clientX,y:e.clientY},lastClient:{x:e.clientX,y:e.clientY},lastTime:e.timeStamp||performance.now(),velocity:0,
   note:mode==='move'?hit:null,
   group:mode==='move'&&hit&&working.selected.size>1&&working.selected.has(hit)?[...working.selected]:null,
   target:onTail?'resize':hit?(working.selected.has(hit)?'selected-note':'note'):'empty',
   pill:mode==='note'?notePill:null};
  field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}
  if(e.pointerType==='touch'&&palette.graph&&prefs.edit==='nodenote'&&hit){
   clearTimeout(longPressTimer);
   longPressTimer=setTimeout(()=>{
    longPressTimer=0;
    if(!dragging||dragging.id!==e.pointerId||!dragging.hit)return;
    const dx=e.clientX-dragging.startClient.x,dy=e.clientY-dragging.startClient.y;
    if(Math.hypot(dx,dy)>10)return;
    const hitNote=dragging.hit;dragging=null;suppressTap=true;current=null;
    edit(()=>working.toggleNote(hitNote));
   },520);
  }
  paint();
 });
 const maxBase=()=>Math.min(limit(),Math.max(0,base));
 const applyPan=dyClient=>{
  if(!pan||!geometry)return;
  const dy=dyClient/geometry.sy;
  // Touch scroll: the content follows the finger (E1). A finger drag
  // down moves the chart down, so the base beat grows; the mouse wheel
  // keeps its own direction (see shift() and the wheel handler).
  base=Math.min(limit(),Math.max(0,pan.startBase+dy/geometry.grid.distance));
  paint();
 };
 const stopPanMomentum=()=>{if(panFrame){cancelAnimationFrame(panFrame);panFrame=0;}};
 field.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch'&&fieldPointerTrack.has(e.pointerId)){
   const p=fieldPointerTrack.get(e.pointerId);p.x=e.clientX;p.y=e.clientY;
  }
  if(pinchGesture&&fieldPointerTrack.size>=2){
   const pts=[...fieldPointerTrack.values()];
   const dist=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)||1;
   const cy=(pts[0].y+pts[1].y)/2;
   if(Math.abs(dist-pinchGesture.startDist)>8)pinchGesture.moved=true;
   if(Math.abs(cy-pinchGesture.startCenterY)>8)pinchGesture.moved=true;
   if(pinchGesture.moved){
    if(Math.abs(dist-pinchGesture.startDist)>8){
     distance=boundedDistance(pinchGesture.startDistance*dist/pinchGesture.startDist);
    }
    if(geometry){
     // Pinch zoom anchors at the pinch midpoint: the beat under the
     // midpoint stays under it, and a two-finger drag pans with the
     // content following the fingers (E1 direction).
     const r=root.getBoundingClientRect();
     const cyL=(cy-r.top-geometry.py)/geometry.sy;
     const beatAt=pinchGesture.startBase+(geometry.grid.y-pinchGesture.startCenterYL)/pinchGesture.startDistance;
     base=Math.min(limit(),Math.max(0,beatAt-(geometry.grid.y-cyL)/distance));
    }
    paint();
   }
   return;
  }
  if(minimapDrag?.id===e.pointerId){
   const beat=minimapBeatAt(e.clientY);
   if(beat!=null)base=Math.min(limit(),Math.max(0,beat));
   const p=layoutXY(e.clientX,e.clientY);if(p)dragReadout={...p,text:`${base.toFixed(2)}拍`};
   paint();return;
  }
  if(eventColumnTap?.id===e.pointerId){
   if(Math.hypot(e.clientX-eventColumnTap.x,e.clientY-eventColumnTap.y)>8)eventColumnTap.moved=true;
   return;
  }
  if(rulerTap?.id===e.pointerId)return;
  if(sliderDrag?.id===e.pointerId){
   const target=hitTargets.find(t=>t.id===sliderDrag.slider);
   if(target)applySliderFromPointer(target,e);
   return;
  }
  if(eventDrag?.id===e.pointerId){
   const dy=e.clientY-eventDrag.y;
   if(!eventDrag.suppressClick&&Math.abs(dy)<6)return;
   eventDrag.suppressClick=true;eventHover=null;
   base=Math.min(limit(),Math.max(0,eventDrag.base+dy/geometry.sy/geometry.grid.distance));
   paint();return;
  }
  if(edgePanPending?.id===e.pointerId){
   // The left 48 dp strip always pans, in any tool, at any density:
   // once the touch moves past the tap threshold, the pending tap /
   // box / select drag becomes a timeline pan.
   if(Math.hypot(e.clientX-edgePanPending.x,e.clientY-edgePanPending.y)>8){
    stopPanMomentum();
    pan={id:e.pointerId,startBase:base,startY:edgePanPending.y,lastY:e.clientY,
     lastTime:e.timeStamp||performance.now(),velocity:0,fromEdge:true};
    dragging=null;selectionDrag=null;selectionRect=null;noteDrag=null;edgePanPending=null;
    operationLock={kind:'pan',note:null,fromEdge:true};
    applyPan(e.clientY-pan.startY);
    paint();return;
   }
   return;
  }
  if(e.pointerType==='mouse'&&!dragging&&!selectionDrag&&!pan){
   const hit=hitAt(e);
   const next=hit&&hit.kind!=='grid'&&!hit.disabled?hit.id:null;
   const hoverChanged=next!==hoverId;
   hoverId=next;
   let hoverPaint=hoverChanged;
   if(hit?.kind==='event-track'){
    const beat=eventBeatAt(e.clientY);
    if(eventHover?.type!==hit.id||eventHover.beat!==beat){eventHover={type:hit.id,beat};hoverPaint=true;}
   }else if(eventHover){eventHover=null;hoverPaint=true;}
   if(hoverPaint)paint();
  }
  if((mode==='guide'||guideMove)&&e.pointerType==='mouse'){
   const previous=lastGuidePointerY;lastGuidePointerY=e.clientY;
   if(guideHeightGesture&&!previewing&&!modsOpen()&&!exportOpen()){
    guideHeightGesture.pointer=xy(e);
    guideHeightGesture.cell??=guideHeightGesture.pointer;
    current=guideHeightGesture.cell;
    if(previous!==null)guideHeightGesture.raw=Math.max(0,Math.min(100,guideHeightGesture.raw+2*(previous-e.clientY)/geometry.sy));
    setGuideHeight(guideHeightGesture.raw,guideMove?.original.height);paint();return;
   }
  }
  if(guideMove){
   if(e.isPrimary&&(e.pointerType==='mouse'||dragging?.id===e.pointerId)){
    const point=pointAt(e),cell=classicGuideCell(point,divide,guideMove.original.lane);
    if(cell)current={...cell,beat:point.beat};
    paint();
   }
   return;
  }
  if(selectionDrag?.id===e.pointerId){
   const point=pointAt(e);if(!point||!geometry)return;
   selectionDrag.last={beat:point.beat,lane:point.lane};
   const dx=(point.lane-selectionDrag.start.lane)*geometry.grid.pitch,dy=(point.beat-selectionDrag.start.beat)*geometry.grid.distance;
   if(Math.hypot(dx,dy)>6)selectionDrag.moved=true;
   selectionRect={start:selectionDrag.start,end:selectionDrag.last};
   // Box select replaces the selection, unless a modifier key was
   // held at drag start (then the pre-drag selection is kept).
   working.clearSelection();
   if(selectionDrag.additive)for(const note of selectionDrag.base)working.select(note,{additive:true});
   working.selectInRect({beatMin:selectionRect.start.beat,beatMax:selectionRect.end.beat,
    laneMin:selectionRect.start.lane,laneMax:selectionRect.end.lane},{additive:true});
   const p=layoutXY(e.clientX,e.clientY);if(p)dragReadout={...p,text:`選択 ${working.selected.size}件`};
   paint();return;
  }
  if(pan?.id===e.pointerId){
   const now=e.timeStamp||performance.now(),dt=Math.max(1,now-pan.lastTime);
   pan.velocity=(e.clientY-pan.lastY)/dt;pan.lastY=e.clientY;pan.lastTime=now;
   const p=layoutXY(e.clientX,e.clientY);if(p)dragReadout={...p,text:`${base.toFixed(2)}拍`};
   applyPan(e.clientY-pan.startY);
   return;
  }
  if(dragging?.id===e.pointerId){
   const dx=e.clientX-dragging.startClient.x,dy=e.clientY-dragging.startClient.y;
   const movedDistance=Math.hypot(dx,dy);
   if(movedDistance>10&&longPressTimer){clearTimeout(longPressTimer);longPressTimer=0;}
   // The operation was locked from the touch target at pointerdown;
   // the grammar only refines it by direction (§A3, first ~10 px).
   // A vertical touch drag on empty space scrolls in Move/Erase/
   // Guide/Link modes, but in Note mode it creates (a hold) instead.
   const scrollsTimeline=classifyEditorDrag({pointerType:e.pointerType,mode,dx,dy,fingers:1,target:dragging.target??(dragging.hit?'note':'empty'),onNote:Boolean(dragging.hit),graph:palette.graph})==='timeline-pan';
   if(scrollsTimeline){
    stopPanMomentum();
    pan={id:e.pointerId,startBase:base,startY:dragging.startClient.y,lastY:e.clientY,
     lastTime:e.timeStamp||performance.now(),velocity:0};
    dragging=null;current=null;noteDrag=null;operationLock={kind:'pan',note:null,fromEdge:false};applyPan(e.clientY-pan.startY);
    return;
   }
   if(mode==='note')updateNoteDrag(e);
   else if(mode==='select'&&dragging.target==='selected-note'){
    const point=pointAt(e),p=layoutXY(e.clientX,e.clientY);
    if(point&&p)dragReadout={...p,text:`${working.selected.size}件を移動`};
   }
   if(e.pointerType==='mouse'||dragging?.id===e.pointerId){current=xy(e);paint();}
  }else if(e.pointerType==='mouse'){
   guideHover=mode==='move'&&prefs.edit==='re013'?pointAt(e):null;
   current=xy(e);paint();
  }
 });
 field.addEventListener('pointerleave',()=>{
  lastGuidePointerY=null;guideHover=null;
  if(hoverId!==null||eventHover){hoverId=null;eventHover=null;paint();}
  if(guideHeightGesture)guideHeightGesture.pointer=null;
  else if(!dragging&&!selectionDrag&&!guideMove){current=null;paint();}
 });
 field.addEventListener('pointerup',e=>{
  if(e.pointerType==='touch')fieldPointerTrack.delete(e.pointerId);
  if(pinchGesture){
   if(fieldPointerTrack.size<2){
    const gesture=pinchGesture;pinchGesture=null;suppressTap=true;
    if(!gesture.moved&&performance.now()-gesture.started<600)nodeToggleLongShort(gesture.center);
   }
   return;
  }
  if(suppressTap){
   if(fieldPointerTrack.size>0)return;
   suppressTap=false;clearTimeout(longPressTimer);longPressTimer=0;return;
  }
  clearTimeout(longPressTimer);longPressTimer=0;dragReadout=null;operationLock=null;edgePanPending=null;
  if(sliderDrag?.id===e.pointerId){sliderDrag=null;paint();return;}
  if(eventDrag?.id===e.pointerId){
   const drag=eventDrag;eventDrag=null;
   if(!drag.suppressClick)useEventTrack(drag.type,eventBeatAt(e.clientY));
   paint();return;
  }
  if(minimapDrag?.id===e.pointerId){minimapDrag=null;paint();return;}
  if(eventColumnTap?.id===e.pointerId){
   const tap=eventColumnTap;eventColumnTap=null;
   if(!tap.moved){
    const tick=eventColumnTickAt(e.clientX,e.clientY);
    if(tick)openSheet('events',{type:tick.type,index:tick.index});
    else{
     // Empty time: open the new-event form at the tapped beat with
     // an explicit "+ Keyframe" step — never a silent creation.
     // With nothing selected on empty time this is the visible
     // control that creates the first event (delta 4, §D9).
     const beat=eventColumnBeatAt(e.clientY);
     const tab=panels?.state()?.kind==='events'?panels.state().tab:eventTab;
     if(beat!=null)openSheet('events',{type:tab,beat,newEvent:true});
     else openSheet('events',{type:tab});
    }
   }
   paint();return;
  }
  if(rulerTap?.id===e.pointerId){
   rulerTap=null;
   const bar=rulerBarAt(e.clientX);
   if(bar!=null)jumpToBeat(bar*4);
   paint();return;
  }
  if(pressedId){
   const id=pressedId;pressedId=null;
   const pointerMatch=pressedPointerId===e.pointerId;
   pressedPointerId=null;
   // A finger that did not press the tool must not release it: the
   // press still belongs to its pointer (the Snap-hold + drag flow
   // lifts the dragging finger first).
   if(!pointerMatch){paint();return;}
   clearTimeout(snapHoldTimer);snapHoldTimer=0;
   // A hold engaged temporary Free: releasing the control returns to
   // Snap, and the hold itself was the action — no toggle.
   if(snapHeldFree){snapHeldFree=false;paint();return;}
   const hit=hitAt(e);
   if(hit?.id===id&&hit.kind==='tool')activateTool(id);
   else paint();
   return;
  }
  if(pan?.id===e.pointerId){
   const gesture=pan;pan=null;
   base=snapBeat(Math.min(limit(),Math.max(0,base)),divide);
   const speed=gesture.velocity;
   if(gesture.velocity&&Math.abs(speed)>.02&&geometry){
    let velocity=speed;
    const glide=()=>{
     if(velocity===0||!geometry){panFrame=0;return;}
     const step=velocity*16.7;
     const next=Math.min(limit(),Math.max(0,base+step/geometry.grid.distance));
     if(next===base){panFrame=0;return;}
     base=next;velocity*=.9;paint();
     if(Math.abs(velocity)>.02)panFrame=requestAnimationFrame(glide);else{panFrame=0;base=snapBeat(base,divide);paint();}
    };
    stopPanMomentum();panFrame=requestAnimationFrame(glide);
   }else paint();
   return;
  }
  if(selectionDrag?.id===e.pointerId){
   const drag=selectionDrag;selectionDrag=null;selectionRect=null;
   const point=pointAt(e);if(point)drag.last={beat:point.beat,lane:point.lane};
   if(drag.moved){
    // Box select replaces the selection, unless a modifier key was
    // held at drag start (then the pre-drag selection is kept).
    working.clearSelection();
    if(drag.additive)for(const note of drag.base)working.select(note,{additive:true});
    working.selectInRect({beatMin:drag.start.beat,beatMax:drag.last.beat,laneMin:drag.start.lane,laneMax:drag.last.lane},{additive:true});
    // A finished box select opens the selection sheet: copy / paste /
    // delete / mirror / quantize / slide-link live there.
    if(working.selected.size)openSheet('selection',{count:working.selected.size});
   }else{
    // Tap-toggle: tapping a note flips its membership and keeps the
    // rest; tapping empty space clears the selection. Either way the
    // inspector follows the selection (peek on select, closed on
    // clear). A slide-bar tap resolves to the slide's nearer endpoint.
    const note=noteNearPoint(point??drag.start)??slideBarNearPoint(point??drag.start);
    if(note)inspectTappedNote(note,{toggle:true});
    else{working.clearSelection();if(panels?.kind()==='note'||panels?.kind()==='selection')closeSheet();}
   }
   current=xy(e);paint();return;
  }
  if(dragging?.id!==e.pointerId)return;
  const event=dragging,cell=placementCell(e),mcell=magnetCell(e)??cell;dragging=null;
  const held=noteDrag;noteDrag=null;
  const tapDistance=Math.hypot(e.clientX-event.startClient.x,e.clientY-event.startClient.y);
  if(event.guide){
   if(!pointAt(e)?.inField){cancelGuideMove();paint();return;}
   if(event.picked&&cell&&tapDistance<5){
    const {beat,lane}=guideMove.original;
    current=e.pointerType==='mouse'?{...cell,beat:pointAt(e).beat}:{beat,lane};
    paint();
   }else dropGuide(cell);
   return;
  }
  current=cell;
  if(mode==='link'){
   const point=pointAt(e);
   if(pan?.id===e.pointerId)return;
   const target=noteNearPoint(point);
   linkWith(target);return;
  }
  if(!cell){paint();return;}
  if(mode==='classic-link'){
   if(tapDistance<8)selectClassicLink(pointAt(e));
   else paint();
   return;
  }
  if(mode==='guide'){
   if(tapDistance<8)toggleGuideAt(cell);
   else paint();
   return;
  }
  if(tapDistance<8){
   const ev=chartEventHitAt(e.clientX,e.clientY);
   if(ev){openSheet('events',{type:ev.type,index:ev.index});return;}
  }
  edit(()=>{
   if((mode==='note'||mode==='select'||mode==='erase')&&timingLocked())return false;
   if(mode==='select'){
    // A drag that started on a selected body moves the whole
    // selection (group move, relative beats preserved); a tap
    // toggles that note off.
    if(event.group&&event.hit&&tapDistance>=8){
     if(mcell.beat===event.start.beat&&mcell.lane===event.start.lane)return false;
     if(blockedByNoteLock())return false;
     return working.moveMany(event.group,mcell.beat-event.start.beat,mcell.lane-event.start.lane);
    }
    if(tapDistance<8&&event.hit){working.select(event.hit,{toggle:true});return false;}
    return false;
   }
   if(mode==='addevent')return false;
   if(mode==='erase'){
    if(tapDistance<8){const note=event.hit??working.at(cell.beat,cell.lane);if(note){if(blockedByNoteLock())return false;return working.toggleNote(note);}}
    return false;
   }
   if(mode==='event-edit'){
    if(tapDistance<8){
     const note=event.hit??working.at(cell.beat,cell.lane);
     if(note){working.select(note);openSheet('inspect');}
    }
    return false;
   }
   const upPoint=pointAt(e),pointerMoved=event.startPoint&&upPoint?
    Math.hypot((upPoint.lane-event.startPoint.lane)*geometry.grid.pitch,(upPoint.beat-event.startPoint.beat)*geometry.grid.distance)>8:false;
   if(mode==='note'){
    if(notesLocked){
     // Tap on an existing note still selects it (and opens its
     // inspector); placement, move, resize and slide-stamp are refused
     // with the indicator. A slide-bar tap resolves to the slide's
     // nearer endpoint.
     const tapped=event.hit??slideBarNearPoint(pointAt(e))??working.at(cell.beat,cell.lane);
     if(tapDistance<8&&tapped){working.selectOnly(tapped);openSheet('inspect',{note:tapped});return false;}
     flashNotesLocked();return false;
    }
    // A tap on a note (head or slide bar) selects it and opens the
    // inspector — never places, never deletes (refined delta 2).
    // Checked before the drag branches so a tap with finger jitter
    // still selects instead of placing. NODENOTE style keeps its own
    // tap-to-delete, so this only applies outside the graph style.
    if(tapDistance<8&&!palette.graph){
     const tapped=event.hit??slideBarNearPoint(pointAt(e))??working.at(cell.beat,cell.lane);
     if(tapped){working.selectOnly(tapped);openSheet('inspect',{note:tapped});return false;}
    }
    if(held?.kind==='slide'){
     const a=held.start,b=held.end;
     // A tap with the Slide pill places one note, like Tap.
     if(a.beat===b.beat&&a.lane===b.lane){
      const result=working.toggle(a.beat,a.lane);
      if(result)placementClick();
      return result;
     }
     const ok=working.addSlide(a.beat,a.lane,b.beat,b.lane);
     if(ok)placementClick();
     return ok;
    }
    if(held?.kind==='hold'){
     if(held.height>0){const ok=working.addHold(held.cell.beat,held.cell.lane,held.height);if(ok)placementClick();return ok;}
     return working.toggle(held.cell.beat,held.cell.lane);
    }
    if(held?.kind==='tap'){
     // Tap pill: a drag still places one note, at the drag-start cell.
     const result=working.toggle(held.cell.beat,held.cell.lane);
     if(result)placementClick();
     return result;
    }
    if(held?.kind==='resize')return working.updateNote(held.note,{height:held.height});
    if(held?.kind==='move'&&pointerMoved)return working.move(held.note,mcell.beat,mcell.lane);
    if(palette.graph&&event.hit){
     if(prefs.edit==='nodenote'&&pointerMoved)return working.move(event.hit,mcell.beat,mcell.lane);
     return working.toggleNote(event.hit);
    }
    // Tap (no drag): an empty cell places a note; an existing note is
    // selected, never deleted (refined delta 2 — delete via the Erase
    // tool or selection delete). A drag that started on empty space
    // can only place, because a note at the snapped start cell would
    // have been hit (the hit reach covers the snap distance).
    const existing=event.hit??working.at(cell.beat,cell.lane);
    if(existing){working.selectOnly(existing);openSheet('inspect',{note:existing});return false;}
    const placed=!working.at(cell.beat,cell.lane);
    const result=working.toggle(cell.beat,cell.lane);
    if(result&&placed)placementClick();
    return result;
   }
   if(mode!=='move')return false;
   if(held?.kind==='resize'){if(blockedByNoteLock())return false;return working.updateNote(held.note,{height:held.height});}
   const cellChanged=mcell.beat!==event.start.beat||mcell.lane!==event.start.lane;
   const moved=cellChanged||pointerMoved;
   if(e.pointerType==='touch'&&!moved){
    if(touchMove){
     const group=touchMove;touchMove=null;
     if(blockedByNoteLock())return false;
     return working.moveMany(group.notes,mcell.beat-group.anchor.beat,mcell.lane-group.anchor.lane);
    }
    // First tap arms the move AND selects the note, opening its
    // inspector at peek — a slide-bar tap resolves to the slide's
    // nearer endpoint. The second tap still moves it.
    const note=event.hit??slideBarNearPoint(pointAt(e))??working.at(cell.beat,cell.lane);
    touchMove=note?{notes:event.group??[note],anchor:{beat:note.beat,lane:note.lane}}:null;
    if(note){working.selectOnly(note);openSheet('inspect',{note});}
    return false;
   }
   if(!moved){
    // Mouse tap: select the note and open its inspector; an empty tap
    // leaves the selection alone (Move never clears on a stray tap).
    const note=event.hit??slideBarNearPoint(pointAt(e))??working.at(cell.beat,cell.lane);
    if(note){working.selectOnly(note);openSheet('inspect',{note});}
    return false;
   }
   if(event.group&&event.hit){if(blockedByNoteLock())return false;return working.moveMany(event.group,mcell.beat-event.start.beat,mcell.lane-event.start.lane);}
   if(event.hit){if(blockedByNoteLock())return false;return working.move(event.hit,mcell.beat,mcell.lane);}
   if(e.pointerType==='touch'&&touchMove){
    const group=touchMove;touchMove=null;
    if(blockedByNoteLock())return false;
    return working.moveMany(group.notes,mcell.beat-group.anchor.beat,mcell.lane-group.anchor.lane);
   }
   return false;
  });
  flushAutosaveAtGestureEnd();
 });
 for(const type of ['pointercancel','lostpointercapture'])field.addEventListener(type,e=>{
  if(e.pointerType==='touch')fieldPointerTrack.delete(e.pointerId);
  if(pinchGesture&&fieldPointerTrack.size<2)pinchGesture=null;
  clearTimeout(longPressTimer);longPressTimer=0;dragReadout=null;noteDrag=null;operationLock=null;edgePanPending=null;
  clearTimeout(snapHoldTimer);snapHoldTimer=0;snapHeldFree=false;
  if(minimapDrag?.id===e.pointerId)minimapDrag=null;
  if(eventColumnTap?.id===e.pointerId)eventColumnTap=null;
  if(rulerTap?.id===e.pointerId)rulerTap=null;
  if(sliderDrag?.id===e.pointerId)sliderDrag=null;
  if(eventDrag?.id===e.pointerId)eventDrag=null;
  if(pressedId){pressedId=null;pressedPointerId=null;paint();}
  if(pan?.id===e.pointerId){pan=null;stopPanMomentum();base=snapBeat(Math.min(limit(),Math.max(0,base)),divide);paint();}
  if(dragging?.id===e.pointerId){cancelGuideMove();dragging=null;current=null;paint();}
  if(selectionDrag?.id===e.pointerId){selectionDrag=null;selectionRect=null;paint();}
  flushAutosaveAtGestureEnd();
 });
 const gridClipboardEvent=e=>e.isTrusted&&e.target===field&&document.activeElement===field&&e.clipboardData;
 field.addEventListener('copy',e=>{
  if(!gridClipboardEvent(e)||!working||!working.selected.size)return;
  const copy=working.copyNotes();if(!copy)return;
  localClipboard=copy;e.clipboardData.setData('text/plain',serializeNoteClipboard(copy));e.preventDefault();paint();
 });
 field.addEventListener('cut',e=>{
  if(!gridClipboardEvent(e)||!working||!working.selected.size)return;
  const copy=working.copyNotes();if(!copy)return;
  localClipboard=copy;e.clipboardData.setData('text/plain',serializeNoteClipboard(copy));e.preventDefault();
  deleteSelection();
 });
 field.addEventListener('paste',e=>{
  if(!working||e.target!==field)return;
  const clip=parseNoteClipboard(e.clipboardData?.getData('text/plain')??'')??parseNoteClipboard(localClipboard);
  if(!clip){setStatus('貼り付けられるノーツがありません。');paint();return;}
  e.preventDefault();
  pasteClip(clip);
 });
 root.addEventListener('wheel',e=>{
  // Wheel inside the inspector dock scrolls the dock, not the timeline.
  if(e.target.closest?.('[data-editor-panels]'))return;
  if(working&&!confirming&&!modsOpen()&&!exportOpen()){e.preventDefault();shift(Math.sign(e.deltaY));}
 },{passive:false});
 root.addEventListener('keydown',e=>{
  // The dock owns keys typed into its fields (Escape/Tab are handled there).
  if(e.target.closest?.('[data-editor-panels]'))return;
  if(guideMove&&e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelGuideMove();paint();return;}
  if(!working||e.isComposing)return;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(sheetOpen())closeSheet();else askBack();return;}
  // The canvas carries one tab stop; Tab cycles the focused control
  // inside it, and lets the browser move focus out at either end.
  if(e.key==='Tab'&&e.target===canvas){
   const list=editorFocusList(hitTargets);
   if(list.length){
    const index=list.findIndex(t=>t.id===focusId);
    const next=e.shiftKey?index-1:index+1;
    if(next>=0&&next<list.length){
     e.preventDefault();focusId=list[next].id;keyboardFocus=true;syncCanvasLabel();paint();
    }
   }
   return;
  }
  if(confirming||saving)return;
  const modified=e.ctrlKey||e.metaKey;
  if(modified&&!e.altKey){
   const key=e.key.toLowerCase();
   if(key==='z'){e.preventDefault();historyAction(e.shiftKey?'redo':'undo');return;}
   if(key==='y'){e.preventDefault();historyAction('redo');return;}
   if(key==='c'){e.preventDefault();void copySelection(true);return;}
   if(key==='v'){e.preventDefault();void pasteFromClipboard(true);return;}
   if(key==='a'){e.preventDefault();working.selectAll();setStatus('');paint();return;}
  }
  if((mode==='guide'||guideMove)&&!modified&&!e.altKey&&e.code==='KeyZ'&&!previewing){
   if(!guideHeightGesture)guideHeightGesture={cell:current,raw:guideMove?.height??guideHeight};
   e.preventDefault();return;
  }
  if(e.key==='Delete'||e.key==='Backspace'){
   if(document.activeElement===field||e.target===field||working.selected.size){e.preventDefault();deleteSelection();return;}
  }
  if(e.key==='w'||e.key==='s'){e.preventDefault();shift(e.key==='w'?1:-1);return;}
  if(!modified&&!e.altKey&&(e.key==='g'||e.key==='G')){e.preventDefault();cancelGuideMove();openSheet('preview');return;}
  if(!modified&&!e.altKey&&(e.key==='m'||e.key==='M')){e.preventDefault();toggleMetronome();return;}
  if(e.target!==field)return;
  keyboardFocus=true;
  // A focused tool or slider takes the arrows (move focus, or adjust a
  // slider); the grid keeps them for the cursor.
  if(focusId!=='grid'){
   const target=hitTargets.find(t=>t.id===focusId);
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='ArrowUp'||e.key==='ArrowDown'){
    e.preventDefault();
    if(target?.kind==='slider'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
     const range=sliderRange(focusId);
     const step=focusId==='zoom'?(range.max-range.min)/20:(range.step||1);
     applySliderValue(focusId,sliderValue(focusId)+(e.key==='ArrowRight'?step:-step));
    }else{
     const list=editorFocusList(hitTargets);
     const index=list.findIndex(t=>t.id===focusId);
     const next=index+(e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1);
     if(next>=0&&next<list.length){focusId=list[next].id;syncCanvasLabel();paint();}
    }
    return;
   }
   if((e.key==='Home'||e.key==='End')&&target?.kind==='slider'){
    e.preventDefault();
    const range=sliderRange(focusId);
    applySliderValue(focusId,e.key==='Home'?range.min:range.max);
    return;
   }
   if(e.key==='Enter'||e.key===' '){
    e.preventDefault();
    if(!e.repeat){
     if(target?.kind==='tool')activateTool(focusId);
     else if(target?.kind==='event-track')useEventTrack(focusId,current?.beat??base);
    }
    return;
   }
   return;
  }
  const cell=current??{beat:base,lane:1};
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){
   const snapped=Math.min(10000,Math.max(0,snapBeat(cell.beat+(e.key==='ArrowUp'?1/divide:-1/divide),divide)));
   const beat=mode==='guide'||mode==='classic-link'||guideMove?guideBeat(snapped,divide):snapped;current={...cell,beat};
   if(beat>base+Math.max(0,(geometry.grid.y-geometry.grid.top)/geometry.grid.distance-.5/divide))base=Math.min(limit(),base+1);
   else if(beat<base)base=Math.max(0,base-1);
  }else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
   if(mode==='guide'||mode==='classic-link'||guideMove)current={...cell,lane:Math.max(.5,Math.min(4.5,cell.lane+(e.key==='ArrowRight'?.125:-.125)))};
   else if(palette.graph){const step=graphLaneGrid(xDivision);const index=step.findIndex(v=>Math.abs(v-cell.lane)<1e-6);let next;
    if(index>=0)next=step[Math.max(0,Math.min(step.length-1,index+(e.key==='ArrowRight'?1:-1)))];
    else next=snapGraphLane(cell.lane+(e.key==='ArrowRight'?1:-1),xDivision);
    current={...cell,lane:next};
   }else current={...cell,lane:Math.min(4,Math.max(1,cell.lane+(e.key==='ArrowRight'?1:-1)))};
  }else if(e.key==='Enter'||e.key===' '){
   if(!e.repeat)editAtCursor();
  }else return;
  e.preventDefault();
  syncCanvasLabel();
  paint();
 });
 window.addEventListener('keyup',e=>{
  if(e.code!=='KeyZ'||!guideHeightGesture)return;
  if(!guideMove&&guideHeightGesture.pointer!==undefined)current=guideHeightGesture.pointer;
  guideHeightGesture=null;paint();
 });
 window.addEventListener('blur',()=>{guideHeightGesture=null;lastGuidePointerY=null;if(guideMove){cancelGuideMove();paint();}});
 for(const event of ['focusin','focusout'])root.addEventListener(event,paint);
 new ResizeObserver(paint).observe(root);
 const editor={
  open(chart,callbacks){
   stopPreview();closeSheet();
   delete canvas.dataset.previewBeat;
   exportGeneration++;exportClearUpload();exportBusy=false;templateInput.value='';exportTemplateApproved=false;
   // Crash recovery first (a backup that differs wins, no dialog), then
   // the first-open sample chart for a blank chart — never over a
   // non-blank chart, and only once per chart identity.
   const resolved=resolveOpenedChart(chart,globalThis.localStorage);
   const openedChart=resolved.chart;
   working=openChartEdit(openedChart);view=openedChart;settings=callbacks;changed=false;
   base=0;divide=grid.divide;distance=grid.distance;xDivision=4;mode='move';
   // Timing-first: note tools unlock only after BPM + offset are
   // confirmed. A chart that already has both is confirmed on open.
   timingConfirmed=(()=>{const bpm=Number(openedChart.bpm),offset=openedChart.offset;
    return Number.isFinite(bpm)&&bpm>0&&offset!==undefined&&offset!==null&&Number.isFinite(Number(offset));})();
   playRate=1;loopPreview=false;transportExpanded=false;snapFine=false;snapHeldFree=false;clearTimeout(snapHoldTimer);snapHoldTimer=0;notePill='tap';operationLock=null;edgePanPending=null;dragReadout=null;minimapDrag=null;eventColumnTap=null;rulerTap=null;noteDrag=null;
   layerMode='notes';notesLocked=false;notesLockedFlash=false;clearTimeout(notesLockedTimer);notesLockedTimer=0;eventTab='tempo';
   cancelGuideMove();setGuideHeight(0);guideHeightGesture=null;lastGuidePointerY=null;
   const style=prefs.edit;palette=stylePalette(style);blue=palette.accent;grey=palette.soft;disabledInk=palette.graph?'#a8b2bc':'#aaa';
   root.dataset.editStyle=style;
   focusId='grid';hoverId=null;pressedId=null;sliderDrag=null;eventDrag=null;keyboardFocus=false;lastCanvasLabel='';
   confirming=false;saving=false;current=null;dragging=null;keyboardMove=null;selectionDrag=null;selectionRect=null;touchMove=null;linkStart=null;classicLinkStart=null;localClipboard=null;pan=null;eventHover=null;
   setStatus('');
   selectedRecording=null;recordingJob=null;activeRecordingName=settings.recordingName??'';
   modGeneration++;modBusy=false;pendingModLanguage=null;modInput.value='';
   globalThis.clearTimeout?.(autosaveTimer);lastSavedAt=null;autosavedAt=null;
   saveFailed=false;timingSkipped=false;audioLoad=createAudioLoadState();gestureAutosave.cancelGesture();
   if(resolved.restored){autosavedAt=Date.now();changed=true;}
   waveform=null;void refreshWaveform();
   recordingName.textContent=activeRecordingName;recordingHidden=!settings.validateRecording;
   heading.textContent=openedChart.title+' / '+openedChart.difficulty;root.hidden=false;
   loadEditorArt().then(paint);
   if(!recordingHidden)loadOptionArt().then(paint);
   paint();heading.focus({preventScroll:true});
   // An unconfirmed chart opens on the timing sheet; a confirmed chart
   // with issues opens on the checker instead.
   if(!timingConfirmed)openSheet('timing');
   else{
    const findings=checkChart(working.value(),{durationSec:waveform?.duration??null},divide);
    if(findings.length)openSheet('check',{findings});
   }
  },
  hide(){stopPreview();closeSheet();exportGeneration++;exportClearUpload();exportBusy=false;working=null;settings=null;selectedRecording=null;recordingJob=null;root.hidden=true;},
 };
 return editor;
}
