import {setStageTextMode} from './glyph-stage.mjs';
import {mountEditorExport} from './editor-export-ui.mjs';
import {mountEditorMods} from './editor-mod-stage.mjs';
import {mountEditorPanels} from './editor-panels.mjs';
import {openChartEdit,editorCell,EDIT_GRID,EDIT_DIVISIONS,snapBeat,parseNoteClipboard,serializeNoteClipboard,classicEventTracks,round3Value,parseEventRow} from './editor-model.mjs';
import {createStylePreferences} from './style-preferences.mjs';
import {drawOriginalArt,loadEditorArt,loadOptionArt} from './original-art.mjs';
import {glyph,uiStageViewport} from './picker-stage.mjs';
import {guideLinkIndex,guideLinkTokens} from './guide-links.mjs';
import {beatAtTempoMs} from './playback-clock.mjs';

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
 undo:[10,145,40,40],redo:[50,145,40,40],selectNotes:[10,190,44,40],copyNotes:[54,190,48,40],pasteNotes:[102,190,48,40],link:[150,190,42,40],
 zoom:[40,230,120,28],snap:[40,258,120,28],editStyle:[165,234,68,40],
 note:[10,315,40,40],meta:[54,315,40,40],inspect:[96,315,40,40],events:[138,315,40,40],playHere:[180,315,40,40],more:[54,315,40,40],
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
 earlier:[465,284,15,34],later:[465,322,15,34],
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
function fullWorkspace(stage,zoom,graph){
 const unit=Math.min(stage.width,stage.height)/390;
 const width=stage.width/unit,height=stage.height/unit,sx=stage.sx*unit;
 const portrait=stage.height>360+1e-6,pad=8,touch=44,rail=52;
 const primaryCount=14,sliderCount=graph?3:2;
 const usableColumns=Math.max(1,Math.floor((width-pad*2)/touch));
 const dialogW=Math.min(260,width-pad*2),dialogX=(width-dialogW)/2,dialogY=(height-160)/2;
 const commonDock=(slot,slider,left,top,pitch)=>({
  back:slot(0),save:slot(1),move:slot(2),note:slot(3),link:slot(4),recording:slot(5),mods:slot(6),
  editStyle:slot(8),meta:slot(9),inspect:slot(10),events:slot(11),playHere:slot(12),playStart:slot(13),more:slot(9),
  ...(graph?{xGrid:slider(2)}:{}),zoom:slider(0),snap:slider(1),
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
// thin Speed/Camera/Color/Guide bands, ink edit area, info bar, 7 slots, craft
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
 let editTop=118,editBottom,toolsTop,craftTop,slotsTop,infoTop;
 const toolsH=44,infoH=42,slotsH=44,craftRowH=32,craftGap=4;
 let rightCol=0;
 if(portrait){
  const craftH=craftRowH*2+craftGap;
  toolsTop=H-4-toolsH;
  craftTop=toolsTop-6-craftH;
  slotsTop=craftTop-6-slotsH;
  infoTop=slotsTop-6-infoH;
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
 dock.more=dock.meta;
 dock.earlier=rx(W-220,0,0,0);dock.later=rx(W-176,0,0,0);
 // Confirm dialog
 dock.discard=rx(W/2-84,(H-150)/2+50,70,70);dock.confirm=rx(W/2+14,(H-150)/2+50,70,70);
 dock.outside=rx(0,0,W,H);
 return {...stage,dock,grid:fieldGrid,node:true,portrait,unit:u,
  title:[6*S,10*S,150*S],difficulty:[6*S,26*S,150*S],status:[editX*S,(editTop+gridH+2)*S,editW*S],
  recordingLabel:[0,0,0],tools:[0,0,W*S,headerH*S+36*S],slidersPanel:null,history:null,clipboard:null,timingPanel:null,noteBox:null,
  dialog:[(W-250)/2*S,((H-150)/2)*S,250*S,150*S],exportBox:dock.exportBox,showInfo:true,editTop,editBottom,editX,editW,editH,lw:W,lh:H,
  infoTop,slotsTop,craftTop,toolsTop,rightCol,portrait};
}

// One layout drives the canvas, its real controls and pointer coordinates.
export function editorViewport(w,h,screenMode,editStyle='ne013',distance=grid.distance){
 // The recovered v22 call site passed the distance as the fourth argument.
 if(typeof editStyle==='number'){distance=editStyle;editStyle='ne013';}
 const stage=uiStageViewport(w,h,screenMode),zoom=boundedDistance(distance),graph=editStyle==='nodenote',classic=editStyle==='re013';
 if(graph)return nodenoteLayout(stage,zoom);
 // One extra CSS pixel (or a scrollbar) must not replace the whole toolbar.
 // Change composition only when the aspect supplies a useful new column
 // (two authored lanes) or one full beat; otherwise extend the source plane.
 const extraColumn=stage.width-480>=2*grid.pitch-1e-6,extraBeat=stage.height-360>=grid.distance-1e-6;
 if(screenMode==='native'&&!classic&&(extraColumn||extraBeat))return fullWorkspace(stage,zoom,graph);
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
 for(const id of ['note','meta','inspect','events','guide','link','playHere','more']){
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
const splitHintLines=(ctx,text,size,max,weight=600)=>{
 const value=String(text??'');
 if(!ctx||!value||max<=0)return value?[value]:[];
 const sep=' ・ ';
 const parts=value.split(/\s*・\s*/).filter(Boolean);
 if(parts.length<2)return [value];
 ctx.save();ctx.font=`${weight} ${size}px system-ui,-apple-system,"Noto Sans JP",sans-serif`;
 const width=part=>ctx.measureText(part).width;
 const total=width(parts.join(sep));
 if(total<=max){ctx.restore();return [parts.join(sep)];}
 let best=null;
 for(let i=1;i<parts.length;i++){
  const a=parts.slice(0,i).join(sep),b=parts.slice(i).join(sep),wa=width(a),wb=width(b);
  if(wa<=max&&wb<=max&&(!best||Math.abs(wa-wb)<best.diff))best={a,b,diff:Math.abs(wa-wb)};
 }
 ctx.restore();
 return best?[best.a,best.b]:[value];
};
const roundRectPath=(ctx,x,y,w,h,r=4)=>{
 const radius=Math.max(0,Math.min(r,w/2,h/2));
 ctx.beginPath();ctx.moveTo(x+radius,y);ctx.arcTo(x+w,y,x+w,y+h,radius);ctx.arcTo(x+w,y+h,x,y+h,radius);
 ctx.arcTo(x,y+h,x,y,radius);ctx.arcTo(x,y,x+w,y,radius);ctx.closePath();
};

export function mountChartEditor(root){
 const canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false});
 const heading=root.querySelector('h2'),live=root.querySelector(':scope > p[role=status]')??root.querySelector('[role=status]');
 const exportDetails=root.querySelector('[data-editor-export]'),exportTrigger=exportDetails.querySelector('summary');
 const recordingInput=root.querySelector('#chart-editor-recording-file'),recordingName=root.querySelector('#chart-editor-recording-name');
 const buttons=Object.fromEntries([...root.querySelectorAll('[data-tool]')].map(el=>[el.dataset.tool,el]));
 const snap=buttons.snap,zoom=buttons.zoom,xGrid=buttons.xGrid,guideHeightInput=buttons.guideHeight,styleSelect=buttons.editStyle,linkButton=buttons.link;
 const seek=buttons.seek;
 const prefs=createStylePreferences(globalThis.localStorage);
 let working=null,settings=null,geometry=null,view=null,dragging=null,keyboardMove=null,current=null;
 let base=0,divide=grid.divide,distance=grid.distance,xDivision=4,mode='note',confirming=false,saving=false,changed=false;
 let palette=stylePalette(prefs.edit),blue=palette.accent,grey=palette.soft,disabledInk=palette.graph?'#a8b2bc':'#aaa';
 zoom.min=String(Math.sqrt(MIN_ZOOM));zoom.max=String(Math.sqrt(MAX_ZOOM));
 xGrid.min='1';xGrid.max='16';xGrid.step='1';
 let guideMove=null,guideHover=null,guideHeight=0,guideHeightGesture=null,lastGuidePointerY=null;
 let selectedRecording=null,activeRecordingName='',recordingJob=null;
 let localClipboard=null,selectionDrag=null,selectionRect=null,touchMove=null,linkStart=null,classicLinkStart=null,pan=null,panFrame=0;
 const fieldPointerTrack=new Map();let pinchGesture=null,longPressTimer=0,suppressTap=false;
 function syncGuideHeight(){
  const height=guideMove?.height??guideHeight;
  guideHeightInput.value=String(height);
  guideHeightInput.setAttribute('aria-valuetext',String(height));
 }
 function setGuideHeight(raw,origin=0){
  const height=Math.max(0,Math.min(100,origin+Math.round((raw-origin)/10)*10))||0;
  if(guideMove)guideMove.height=height;
  else guideHeight=height;
  syncGuideHeight();
 }
 function cancelGuideMove(){
  guideHover=null;
  if(!guideMove)return;
  guideMove=null;guideHeightGesture=null;lastGuidePointerY=null;
  dragging=null;current=null;syncGuideHeight();
 }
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
  prepareUpload(signal){
   if(!working||confirming||saving||recordingJob||modPanel.visible||!settings?.prepareUpload)
    throw Error('いまは譜面を投稿できません。');
   return settings.prepareUpload(working.value(),{recording:selectedRecording,signal});
  },
  canUpload(){return typeof settings?.prepareUpload==='function';},
  report(text){setStatus(text);paint();}
 });
 let preview=null,previewing=false,eventHover=null;
 let panels=null;
 const eventButtons=new Map();
 for(const track of classicEventTracks){
  const el=document.createElement('button');
  el.type='button';el.hidden=true;el.className='editor-event-track';
  el.dataset.eventTrack=track.type;
  canvas.after(el);eventButtons.set(track.type,el);
  el.addEventListener('pointermove',event=>{
   if(event.pointerType!=='mouse')return;
   const beat=eventBeatAt(event.clientY);
   if(eventHover?.type!==track.type||eventHover.beat!==beat){eventHover={type:track.type,beat};paint();}
  });
  el.addEventListener('pointerleave',()=>{eventHover=null;paint();});
  el.addEventListener('click',event=>useEventTrack(track.type,event.detail===0?(current?.beat??base):eventBeatAt(event.clientY)));
 }
 function eventBeatAt(clientY){
  const local=(clientY-root.getBoundingClientRect().top-geometry.py)/geometry.sy;
  return snapBeat(base+(geometry.grid.y-local)/geometry.grid.distance,divide);
 }
 function useEventTrack(type,beat){
  if(!working||confirming||saving||previewing||modPanel.visible||exportDetails.open||!Number.isFinite(beat)||Math.abs(beat)>10000)return;
  if(mode==='addevent'){edit(()=>working.toggleClassicEvent(type,beat,divide));return;}
  if(mode!=='event-edit'&&mode!=='move')return;
  const tolerance=20/geometry.grid.distance;
  let nearest=-1,best=tolerance;
  for(const [index,row] of working.events()[type].entries()){
   const d=Math.abs(Number(row[0])-beat);
   if(d<=best){nearest=index;best=d;}
  }
  if(nearest>=0)openSheet('event',{type,index:nearest});
 }
 const openSheet=(kind,details={})=>{
  if(!working||saving||modPanel.visible||exportDetails.open)return;
  if(confirming&&kind!=='confirm')return;
  cancelGuideMove();classicLinkStart=null;guideHeightGesture=null;
  if(kind==='inspect'){
   const note=inspectTarget();
   if(!note){setStatus('ノーツを選んでください。');paint();return;}
   panels.open('note',{note});
   return;
  }
  panels.open(kind,details);
  paint();
 };
 const closeSheet=()=>{if(panels?.isOpen())panels.close();};
 const sheetOpen=()=>Boolean(panels?.isOpen());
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
  edit:(action)=>edit(action),
  status:()=>live.textContent,
  save:(asCopy)=>{void save(asCopy);},
  openSongInfo:()=>{if(typeof settings?.openSongInfo==='function')settings.openSongInfo();},
  changed:()=>{changed=true;setStatus('');},
  repaint:()=>{if(panels?.isOpen())panels.refresh();},
  panelsChanged:()=>{if(panels?.isOpen())panels.refresh();},
  dockChanged:()=>{syncConfirming();paint();},
  confirmSave:()=>{void save(false);},
  discardAndClose:()=>{if(!saving)settings.close();},
  cancelConfirm:()=>{closeSheet();buttons.back.focus({preventScroll:true});},
  focusAfterClose:(kind)=>{try{(kind==='confirm'?buttons.back:buttons.grid).focus({preventScroll:true});}catch{}},
 });
 function stopPreview(){
  if(!preview)return;
  const control=preview.control;preview=null;previewing=false;
  try{control?.stop?.();}catch{}
  setStatus('');paint();
 }
 async function startPreview(fromStart){
  if(!working||!settings?.preview)return;
  cancelGuideMove();stopPreview();guideHeightGesture=null;
  const ticket={};preview=ticket;previewing=true;
  const beat=fromStart?0:snapBeat(Math.min(limit(),Math.max(0,base)),divide);
  // Re:LASER's EDITOR.setupPlayer starts the recording at zero for either
  // PLAY control when its selected beat is zero, independently of Map offset.
  const fromRecordingStart=fromStart||(prefs.edit==='re013'&&beat===0);
  setStatus(fromStart?'先頭から試聴を準備中…':'この位置から試聴を準備中…');paint();
  try{
   const control=await settings.preview({beat,fromRecordingStart,chart:working.value(),recording:selectedRecording},{
    onEnd(){if(preview===ticket){preview=null;previewing=false;setStatus('');paint();}},
   });
   if(preview!==ticket){try{control?.stop?.();}catch{}
    return;}
   ticket.control=control;
   setStatus((fromStart?'先頭':'拍 '+beat)+' から試聴中 — 停止するには試聴ボタン');paint();
  }catch(error){if(preview===ticket){preview=null;previewing=false;setStatus(error.message||'試聴できません。');paint();}}
 }
 function togglePreview(fromStart){
  if(previewing){stopPreview();return;}
  void startPreview(fromStart);
 }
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
  if(!working||saving||confirming)return undefined;
  try{
   const result=action();
   if(result){changed=true;classicLinkStart=null;setStatus('');}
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
  const [x,y,w,h]=rect,el=buttons[key],focused=el.matches(':focus-visible'),hovered=!el.disabled&&el.matches(':hover');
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
 function layout(){
  const w=root.clientWidth,h=root.clientHeight;
  if(!w||!h)return;
  const screenMode=document.body.dataset.screenMode;
  setStageTextMode(ctx,screenMode);
  const dpr=Math.min(devicePixelRatio||1,2),dw=Math.round(w*dpr),dh=Math.round(h*dpr);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const dockBounds=sheetOpen()?editorDockBounds(w,h):null;
  if(dockBounds)panels.setBounds(dockBounds);else panels.setBounds(null);
  const chartW=dockBounds&&dockBounds.side==='right'?Math.max(200,w-dockBounds.w):w;
  const chartH=dockBounds&&dockBounds.side==='bottom'?Math.max(180,h-dockBounds.h):h;
  geometry=editorViewport(chartW,chartH,screenMode,prefs.edit,distance);
  const {px,py,sx,sy,dock}=geometry;
  ctx.setTransform(dw/w,0,0,dh/h,0,0);ctx.fillStyle=palette.graph&&geometry.node?'#f7f9fa':palette.background;ctx.fillRect(0,0,w,h);
  ctx.translate(px,py);ctx.scale(sx,sy);
  const nodeStyle=prefs.edit==='nodenote';
  xGrid.hidden=!palette.graph;linkButton.hidden=false;buttons.guide.hidden=prefs.edit==='ne013';
  guideHeightInput.hidden=(mode!=='guide'&&!guideMove)||buttons.guide.hidden;
  for(const id of ['xMinus','xPlus','yMinus','yPlus','gridFit','gridReset','craftResizeMinus','craftResizePlus','craftRotate','craftBend','craftSubdivide','craftIntersect','craftRandom','craftFlip','seek','bandTempo','bandSpeed','bandCamera','bandColors','bandGuides'])if(buttons[id])buttons[id].hidden=!nodeStyle;
  if(buttons.earlier)buttons.earlier.hidden=buttons.later.hidden=nodeStyle;
  if(nodeStyle){seek.max=String(Math.max(1,limit()));seek.value=String(Math.min(base,Number(seek.max)));}
  for(const [tool,rect] of Object.entries(dock)){
   const el=buttons[tool];if(el)position(el,rect);
  }
  for(const range of [snap,zoom,xGrid,guideHeightInput])range.style.setProperty('--range-handle',14*sx+'px');
  position(exportDetails,geometry.exportBox);
  exportDetails.style.setProperty('--export-right-space',w-px-geometry.exportBox[0]*sx-4+'px');
  exportDetails.style.setProperty('--export-below-space',Math.max(44,h-py-(geometry.exportBox[1]+geometry.exportBox[3])*sy-4)+'px');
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
  const saveLabel=saving?'…':dirty()?'not saved':'saved!';
  uiText(ctx,title,8*S,15*S,13*S,158*S,'#ffffff','left',800);
  uiText(ctx,`${diff}  Lv.${level}`,8*S,31*S,10*S,112*S,'#cfcfcf','left',600);
  uiText(ctx,saveLabel,122*S,31*S,10*S,50*S,dirty()||changed?'#ffdd88':'#99d9f9','left',700);
  for(const id of ['back','undo','redo','playHere','playStart']){
   const [x,y,w,h]=dock[id];if(!w)continue;
   const cx=x+w/2,cy=y+h/2,disabled=(id==='undo'&&!working.canUndo)||(id==='redo'&&!working.canRedo);
   const tint=disabled?'#666':buttons[id].matches(':hover,:focus-visible')?'#ff4d55':'#ffffff';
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
   }
  }
  // ---- Grid setting rows (X grid / Y grid)
  const rowLabel=(txt,x,y,max)=>uiText(ctx,txt,x,y,8.5*S,max,'#5a6064','left',700);
  const drawSmallBtn=(rect,label,active=false)=>{
   const [x,y,w,h]=rect;const r=2*S;
   ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=active?'#262626':'#e6ebee';ctx.fill();
   ctx.strokeStyle=active?'#262626':'#b9bfc3';ctx.lineWidth=1*S;ctx.stroke();
   uiText(ctx,label,x+w/2,y+h/2,9*S,w-4*S,active?'#ffffff':'#262626','center',700);
  };
  const drawSlider=(rect,fraction,label)=>{
   const [x,y,w,h]=rect;
   uiText(ctx,label,x,y+7*S,8.5*S,w,'#262626','left',700);
   const cy=y+h-8*S,trackL=x+2*S,trackR=x+w-2*S;
   ctx.fillStyle='#bfbfbd';ctx.fillRect(trackL,cy-1*S,trackR-trackL,2*S);
   ctx.fillStyle='#262626';ctx.beginPath();ctx.arc(trackL+Math.max(0,Math.min(1,fraction))*(trackR-trackL),cy,3.2*S,0,Math.PI*2);ctx.fill();
  };
  const xRow=50,yRow=84,xr=60,yrow=94;
  ctx.strokeStyle='#dcdfe1';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,48*S);ctx.lineTo(lw*S,48*S);ctx.moveTo(0,82*S);ctx.lineTo(lw*S,82*S);ctx.moveTo(0,116*S);ctx.lineTo(lw*S,116*S);ctx.stroke();
  rowLabel('X',4*S,(xRow+18)*S,12*S);
  drawSmallBtn(dock.xMinus,'÷');
  drawSlider(dock.xGrid,(xDivision-1)/15,`X grid  ${xDivision}`);
  drawSmallBtn(dock.xPlus,'×');
  uiText(ctx,'offset +0.000',158*S,xr+6*S,8.5*S,70*S,'#5a6064','left',600);
  drawSmallBtn(dock.gridFit,'合わせる');
  drawSmallBtn(dock.gridReset,'リセット');
  rowLabel('Y',4*S,(yRow+18)*S,12*S);
  drawSmallBtn(dock.yMinus,'÷');
  drawSlider(dock.snap,(divide-1)/15,`Y grid  1/${divide}`);
  drawSmallBtn(dock.yPlus,'×');
  if(!buttons.guideHeight.hidden)drawSlider(dock.guideHeight,Number(guideMove?.height??guideHeight)/100,`HEIGHT ${guideMove?.height??guideHeight}`);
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
  // ---- Info bar (NODE/LINK/TAP/LONG, selection BEAT/LANE, status) + operation diagram
  const [ix,iy,iw,ih]=[4*S,geometry.infoTop*S,(geometry.rightCol?lw-geometry.rightCol-8:lw-8)*S,42*S];
  ctx.fillStyle='#1f1f1f';ctx.fillRect(ix,iy,iw,ih);
  ctx.fillStyle='#323232';ctx.fillRect(ix,iy,iw,1*S);
  const notes=working.notes,selected=working.selected;
  let line1;
  if(selected.size===1){
   const note=[...selected][0],index=notes.indexOf(note);
   line1=`NODE ${index+1}/${notes.length}    BEAT ${note.beat}    LANE ${note.lane}`;
  }else if(selected.size>1)line1=`NODE ${selected.size} 選択 / ${notes.length}    LINK ${working.connections.length}`;
  else{
   const linked=new Set(working.connections.flat());
   const isLong=n=>Math.abs(n.height??0)>0||linked.has(n);
   const long=notes.filter(isLong).length;
   line1=`NODE ${notes.length}/${notes.length}   LINK ${working.connections.length}/${working.connections.length}   TAP ${notes.length-long}   LONG ${long}`;
  }
  const diagramW=104*S,hintMax=iw-diagramW-16*S;
  const modeHint={note:'タップ: 置く／消す ・ ドラッグ: 移動 ・ 長押し: 削除 ・ 2本指: ロング切替',move:'ドラッグ/2回タップ: 移動 ・ 長押し: 削除',select:'ドラッグ: 範囲選択 ・ タップ: 選択',link:'リンク: 起点→相手（同じ対象で全解除）',guide:'タップ: ガイドを置く／消す'}[mode]??'';
  const hintText=live.textContent||modeHint,hintColor=live.textContent?'#ffdd88':'#b9bdbf';
  const hintLines=splitHintLines(ctx,hintText,8.5*S,hintMax,600);
  if(hintLines.length<=1){
   uiText(ctx,line1,ix+8*S,iy+13*S,10*S,iw-diagramW-16*S,'#ffffff','left',700);
   if(hintLines.length)uiText(ctx,hintLines[0],ix+8*S,iy+30*S,8.5*S,hintMax,hintColor,'left',600);
  }else{
   uiText(ctx,line1,ix+8*S,iy+11.5*S,10*S,iw-diagramW-16*S,'#ffffff','left',700);
   uiText(ctx,hintLines[0],ix+8*S,iy+24.5*S,8.2*S,hintMax,hintColor,'left',600);
   uiText(ctx,hintLines[1],ix+8*S,iy+36*S,8.2*S,hintMax,hintColor,'left',600);
  }
  // operation diagram (mouse + dynamic action + touch translation)
  {
   const dx=ix+iw-diagramW+8*S,dy=iy+5*S;
   ctx.strokeStyle='#9a9a9a';ctx.lineWidth=1.2*S;
   ctx.beginPath();ctx.roundRect(dx,dy,18*S,32*S,9*S);ctx.stroke();
   ctx.beginPath();ctx.moveTo(dx,dy+12*S);ctx.lineTo(dx+9*S,dy+12*S);ctx.moveTo(dx+9*S,dy);ctx.lineTo(dx+9*S,dy+12*S);ctx.stroke();
   ctx.fillStyle='#ff4d55';ctx.fillRect(dx+2*S,dy+2*S,7*S,4*S);
   const glyphAct={note:'置く/選択',move:'移動',select:'範囲選択',link:'リンク',guide:'ガイド'}[mode]??'—';
   uiText(ctx,glyphAct,dx+24*S,dy+9*S,9.5*S,diagramW-28*S,'#ffffff','left',700);
   uiText(ctx,'長押し=削除',dx+24*S,dy+22*S,8*S,diagramW-24*S,'#a3a3a1','left',600);
  }
  // ---- 7 slots
  const slotDefs=[['note','●','単発'],['move','✥','移動'],['selectNotes','▢','選択'],['copyNotes','CP','コピー'],['pasteNotes','PS','貼付'],['link','∞','リンク'],['guide','◆','ガイド']];
  for(const [id,symbol,label] of slotDefs){
   const rect=dock[id];if(!rect)continue;
   const [x,y,w,h]=rect,active=(id==='note'&&mode==='note')||(id==='move'&&mode==='move')||(id==='selectNotes'&&mode==='select')||(id==='link'&&(mode==='link'||mode==='classic-link'))||(id==='guide'&&mode==='guide');
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle=active?'#ffffff':'#ffffff';ctx.fill();
   ctx.strokeStyle=active?'#ff4d55':'#262626';ctx.lineWidth=(active?2.4:1.2)*S;ctx.stroke();
   const disabled=(id==='copyNotes'&&!working.selected.size)||buttons[id].disabled;
   uiText(ctx,symbol,x+w/2,y+h*0.40,12*S,w-4*S,disabled?'#b0b0b0':active?'#ff4d55':'#262626','center',800);
   uiText(ctx,label,x+w/2,y+h*0.73,7.5*S,w-2*S,disabled?'#b0b0b0':active?'#ff4d55':'#5a6064','center',700);
  }
  // ---- craft panel
  const crafts=[['craftResizeMinus','リサイズ ÷'],['craftResizePlus','リサイズ ×'],['craftRotate','回転'],['craftBend','曲げる'],['craftSubdivide','細分化'],['craftIntersect','交点'],['craftRandom','ランダム'],['craftFlip','左右反転']];
  for(const [id,label] of crafts){
   const rect=dock[id];if(!rect)continue;
   const [x,y,w,h]=rect;
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle='#ffffff';ctx.fill();
   ctx.strokeStyle='#262626';ctx.lineWidth=1.2*S;ctx.stroke();
   uiText(ctx,label,x+w/2,y+h/2,Math.min(9.5*S,w/4.6),w-4*S,'#262626','center',700);
  }
  // ---- bottom tool row
  const tools=[['meta','Map情報'],['inspect','属性'],['events','イベ'],['save','保存'],['mods','Mod'],['recording','音源']];
  for(const [id,label] of tools){
   const rect=dock[id];if(!rect||buttons[id].hidden)continue;
   const [x,y,w,h]=rect;
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle=id==='save'&&dirty()?'#ff4d55':'#e6ebee';ctx.fill();
   ctx.strokeStyle='#bfbfbd';ctx.lineWidth=1*S;ctx.stroke();
   uiText(ctx,label,x+w/2,y+h/2,id==='recording'?8*S:9.5*S,w-4*S,id==='save'&&dirty()?'#ffffff':'#262626','center',700);
  }
  // export glyph button
  {
   const [x,y,w,h]=geometry.exportBox,cx=x+w/2,cy=y+h/2;
   ctx.beginPath();ctx.roundRect(x,y,w,h,2*S);ctx.fillStyle='#e6ebee';ctx.fill();ctx.strokeStyle='#bfbfbd';ctx.lineWidth=1*S;ctx.stroke();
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

 function paint(){
  if(!working||root.hidden||!ctx)return;
  layout();if(!geometry)return;
  field.dataset.scrollBeat=String(Number(base.toFixed(4)));
  field.dataset.selectedCount=String(working?.selected?.size??0);
  syncConfirming();
  const hideExport=confirming||saving||Boolean(recordingJob)||modPanel.visible||!settings.export;
  if(hideExport&&!exportDetails.hidden)exportDetails.open=false;
  exportDetails.hidden=hideExport;
  const exportOpen=exportDetails.open;
  exportUi.paint(palette);
  for(const id of ['back','save','move','note','earlier','later','grid','mods','meta','inspect','events','guide','playHere','playStart'])buttons[id].disabled=confirming||saving||modPanel.visible||exportOpen;
  buttons.more.hidden=true;
  const styleNow=styleSelect.value,classic=styleNow==='re013';
  for(const id of ['meta','inspect','events','playHere','playStart'])buttons[id].hidden=false;
  buttons.events.setAttribute('aria-label',classic?'イベントを置く':'イベント編集');
  buttons.inspect.setAttribute('aria-label',classic?'ノーツ・イベントを選んで編集':'ノーツ属性・リンク');
  buttons.events.setAttribute('aria-pressed',String(classic&&mode==='addevent'));
  buttons.guide.setAttribute('aria-pressed',String(classic&&mode==='guide'));
  buttons.inspect.setAttribute('aria-pressed',String(classic&&mode==='event-edit'));
  buttons.playHere.setAttribute('aria-pressed',String(previewing));
  buttons.recording.disabled=confirming||saving||modPanel.visible||exportOpen||!settings.validateRecording;
  buttons.save.disabled||=Boolean(recordingJob);
  zoom.disabled=snap.disabled=xGrid.disabled=styleSelect.disabled=confirming||saving||modPanel.visible||exportOpen;
  guideHeightInput.disabled=styleSelect.disabled||previewing;
  for(const id of ['undo','redo','selectNotes','copyNotes','pasteNotes','link'])if(buttons[id].disabled!==undefined)buttons[id].disabled=confirming||saving||modPanel.visible||exportOpen;
  buttons.undo.disabled||=!working.canUndo;
  buttons.redo.disabled||=!working.canRedo;
  buttons.copyNotes.disabled||=!working.selected.size;
  buttons.note.setAttribute('aria-pressed',String(mode==='note'));
  buttons.move.setAttribute('aria-label',classic?'ノーツ・ガイドを移動':'ノーツを移動');
  buttons.move.setAttribute('aria-pressed',String(mode==='move'));
  buttons.selectNotes.setAttribute('aria-pressed',String(mode==='select'));
  buttons.link.setAttribute('aria-label',classic?'ノーツ・ガイドをつなぐ':'ノードをリンク');
  buttons.link.setAttribute('aria-pressed',String(mode==='link'||mode==='classic-link'));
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
  if(!geometry.node){fillPanel(tools);fillPanel(geometry.slidersPanel);fillPanel(history);fillPanel(clipboard);fillPanel(timingPanel);fillPanel(noteBox);}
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
   const el=eventButtons.get(track.type),placing=mode==='addevent',editing=mode==='event-edit'||mode==='move';
   el.hidden=!classic||(!placing&&!editing)||(mode==='move'&&!editorEvents[track.type].length)||
    Boolean(previewing||confirming||saving||modPanel.visible||exportOpen);
   if(!classic)continue;
   const ww=20,originalRight=grid.x+4*grid.pitch;
   const x=track.x>originalRight?left+4*pitch+(track.x-originalRight):left+(track.x-grid.x);
   position(el,[x-ww/2,top,ww,fieldGrid.height]);
   el.setAttribute('aria-label',track.label+(placing?'を置く／削除':'の位置を選んで編集'));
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
    if(el.matches(':focus-visible')){
     ctx.strokeStyle=track.color;ctx.lineWidth=1;ctx.strokeRect(x-ww/2+1,top+1,ww-2,fieldGrid.height-2);
    }
   }
  }
  const eventLanes=!palette.graph&&styleNow==='ne013';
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
  ctx.save();ctx.beginPath();ctx.rect(...dock.grid);ctx.clip();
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
  }else if(current&&mode==='classic-link'&&buttons.grid.matches(':focus-visible')){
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
    ctx.fillStyle=classicLinkStart?.note===n?'#ff0000':active||selected.has(n)?palette.chosen:working.protectedNote(n)?palette.head:blue;
    ctx.fillRect(xAt(n)-half,y-ph/2,half*2,ph);
   }
  }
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
  if(styleNow==='ne013'&&selected.size){
   const first=[...selected][0];
   const label=`選択 ${selected.size}件 · #${first.id} 拍${first.beat} L${first.lane} W${first.width??1} H${first.height??0}`;
   ctx.save();ctx.fillStyle='#ffffffe6';roundRectPath(ctx,left+4,height-28,pitch*4-8,21,4);ctx.fill();
   ctx.strokeStyle=palette.accent;ctx.lineWidth=1;ctx.stroke();
   color(ctx,label,left+10,height-17,8,pitch*4-20,panelInk);ctx.restore();
  }
  if(palette.graph||classic){
   const guideColor=classic?'#eeaa00':'#99d9f9';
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
   const cursor=classic&&mode==='guide'&&current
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
  if(palette.graph){
   const trackX=left,trackW=pitch*4,trackY=fieldGrid.height-1;
   const limitBeat=Math.max(1,working.notes.reduce((peak,n)=>Math.max(peak,n.beat),0)+16);
   ctx.fillStyle='#bfbfbd';ctx.fillRect(trackX,trackY-3,trackW,3);
   ctx.fillStyle='#ff4d55';ctx.fillRect(trackX,trackY-3,trackW*Math.max(0,Math.min(1,base/limitBeat)),3);
  }
  if(buttons.grid.matches(':focus-visible')){
   ctx.strokeStyle=palette.graph?palette.accent:blue;ctx.lineWidth=2;ctx.strokeRect(left+1,top+1,pitch*4-2,fieldGrid.height-2);
  }
  ctx.restore();
  if(geometry.node){paintNodeControls();}else{
  ico('back','back');ico('save','editor-save');ico('move','editor-move',mode==='move');ico('note','editor-note',mode==='note');
  if(!buttons.recording.hidden){
   const [x,y,w,h]=dock.recording;
   drawOriginalArt(ctx,'option-voice',x+w/2,y+h/2,300,{color:selectedRecording||buttons.recording.matches(':focus-visible')?panelInk:panelSoft});
   if(geometry.showInfo!==false&&!guideInfo&&guideHeightInput.hidden&&!live.textContent)color(ctx,selectedRecording?.name||activeRecordingName,geometry.recordingLabel[0]+geometry.recordingLabel[2],geometry.recordingLabel[1],9,geometry.recordingLabel[2],canvasSoft,'right');
  }
  {
   const [x,y,w,h]=dock.mods;
   color(ctx,'Mod',x+w/2,y+h/2,10,w,buttons.mods.matches(':focus-visible')?panelInk:panelSoft,'center');
  }
  if(!hideExport){
   const [x,y,w,h]=geometry.exportBox,cx=x+w/2,cy=y+h/2;
   const active=exportOpen||exportTrigger.matches(':hover,:focus-visible');
   ctx.fillStyle=active?panelInk:palette.panel;roundRectPath(ctx,x+1,y+1,w-2,h-2,4);ctx.fill();
   ctx.strokeStyle=active?'#fff':panelInk;ctx.lineWidth=1.7;ctx.lineJoin='round';ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(cx-7,cy+2);ctx.lineTo(cx-7,cy+6);ctx.lineTo(cx+7,cy+6);
   ctx.lineTo(cx+7,cy+2);ctx.moveTo(cx,cy+2);ctx.lineTo(cx,cy-7);ctx.moveTo(cx-3.5,cy-3.5);
   ctx.lineTo(cx,cy-7);ctx.lineTo(cx+3.5,cy-3.5);ctx.stroke();
   if(exportTrigger.matches(':focus-visible')){ctx.strokeStyle=panelInk;ctx.strokeRect(x+.5,y+.5,w-1,h-1);}
  }
  for(const id of ['undo','redo']){
   const [x,y,w,h]=dock[id],el=buttons[id],hovered=!el.disabled&&el.matches(':hover');
   if(el.matches(':focus-visible')||hovered)chip(dock[id],hovered?'hover':'hover');
   const tint=el.disabled?disabledInk:hovered||el.matches(':focus-visible')?palette.chosen:panelInk,cx=x+w/2,cy=y+h/2;
   ctx.save();ctx.translate(cx,cy);if(id==='redo')ctx.scale(-1,1);
   ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.beginPath();
   ctx.moveTo(-9,0);ctx.lineTo(-3,-6);ctx.moveTo(-9,0);ctx.lineTo(-3,6);
   ctx.moveTo(-8,0);ctx.lineTo(1,0);ctx.quadraticCurveTo(9,0,9,8);ctx.stroke();ctx.restore();
   if(el.matches(':focus-visible')){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(x+2,y+2,w-4,h-4);}
  }
  for(const [id,label] of [['selectNotes','選択'],['copyNotes','コピー'],['pasteNotes','貼付']]){
   const [x,y,w,h]=dock[id],el=buttons[id],active=id==='selectNotes'&&mode==='select';
   const hovered=!el.disabled&&el.matches(':hover');
   if(active||hovered)chip(dock[id],active?'active':'hover');
   const ink=el.disabled?disabledInk:active||hovered||el.matches(':focus-visible')?palette.chosen:panelInk;
   color(ctx,label,x+w/2,y+h/2,id==='copyNotes'?8:9,w-4,ink,'center');
   if(el.matches(':focus-visible')){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  for(const [id,label] of [['meta','Map'],['inspect','属性'],['events','イベ'],['guide',''],['playHere',''],['playStart','']]){
   const rect=dock[id],el=buttons[id];
   if(!rect||!el||el.hidden)continue;
   const [x,y,w,h]=rect,active=id==='playHere'&&previewing||classic&&(id==='events'&&mode==='addevent'||id==='guide'&&mode==='guide'||id==='inspect'&&mode==='event-edit');
   const hovered=!el.disabled&&el.matches(':hover');
   if(active||hovered)chip(rect,active?'active':'hover');
   const ink=el.disabled?disabledInk:active||hovered||el.matches(':focus-visible')?palette.chosen:panelInk;
   if(classic&&(id==='events'||id==='inspect'||id==='guide'))drawOriginalArt(ctx,id==='events'?'event-add':id==='guide'?'guide-add':'editor-wrench',x+w/2,y+h/2,400,{color:ink});
   else if(id==='playHere'||id==='playStart'){
    const cx=x+w/2,cy=y+h/2;ctx.save();ctx.fillStyle=ink;ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.lineCap='round';
    if(id==='playHere'&&previewing){ctx.fillRect(cx-5,cy-5,10,10);}
    else{
     if(id==='playStart'){ctx.beginPath();ctx.moveTo(cx-7,cy-5);ctx.lineTo(cx-7,cy+5);ctx.stroke();}
     ctx.beginPath();ctx.moveTo(cx-2,cy-5);ctx.lineTo(cx+6,cy);ctx.lineTo(cx-2,cy+5);ctx.closePath();ctx.fill();
    }
    ctx.restore();
   }else color(ctx,label,x+w/2,y+h/2,w<38?7:9,w-2,ink,'center');
   if(el.matches(':focus-visible')){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  if(!classic&&!palette.graph&&dock.link){
   const rect=dock.link,el=buttons.link,active=mode==='link',hovered=!el.disabled&&el.matches(':hover');
   if(active||hovered)chip(rect,active?'active':'hover');
   const ink=el.disabled?disabledInk:active||hovered||el.matches(':focus-visible')?palette.chosen:panelInk;
   color(ctx,'リンク',rect[0]+rect[2]/2,rect[1]+rect[3]/2,8,rect[2]-2,ink,'center');
   if(el.matches(':focus-visible')){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(rect[0]+1,rect[1]+1,rect[2]-2,rect[3]-2);}
  }
  if(classic)ico('link','link-add',mode==='classic-link');
  if(palette.graph&&dock.link){
   const [x,y,w,h]=dock.link,active=mode==='link',hovered=!linkButton.disabled&&linkButton.matches(':hover');
   const tint=linkButton.disabled?disabledInk:active||hovered||linkButton.matches(':focus-visible')?palette.chosen:panelInk,cx=x+w/2,cy=y+h/2;
   if(active||hovered)chip(dock.link,active?'active':'hover');
   ctx.strokeStyle=tint;ctx.fillStyle=tint;ctx.lineWidth=2;ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(cx-6,cy);ctx.lineTo(cx+6,cy);ctx.stroke();
   ctx.beginPath();ctx.arc(cx-6,cy,3.2,0,Math.PI*2);ctx.arc(cx+6,cy,3.2,0,Math.PI*2);ctx.fill();
   if(linkStart){ctx.fillStyle=palette.chosen;ctx.beginPath();ctx.arc(cx-6,cy,4.5,0,Math.PI*2);ctx.fill();}
   if(linkButton.matches(':focus-visible')){ctx.strokeStyle=panelInk;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  const sliderEntries=[['zoom','Zoom ×'+Number((distance/grid.distance).toFixed(3))],['snap','Grid 1/'+divide]];
  if(!guideHeightInput.hidden)sliderEntries.push(['guideHeight','HEIGHT '+(guideMove?.height??guideHeight)]);
  if(palette.graph)sliderEntries.push(['xGrid','X grid '+xDivision]);
  for(const [id,label] of sliderEntries){
   const rect=dock[id],el=buttons[id];if(!rect||!el)continue;
   const [x,y,w,h]=rect,tint=el.disabled?disabledInk:(geometry.slidersOnPanel?panelInk:canvasInk);
   const fraction=(+el.value-(+el.min))/(+el.max-(+el.min)),trackLeft=x+7,trackRight=x+w-7,cy=y+h*.68;
   color(ctx,label,x+2,y+h*.20,w<80?7:9,w-4,tint);
   ctx.fillStyle=palette.graph?'#bfbfbd':grey;ctx.fillRect(trackLeft,cy-1,trackRight-trackLeft,2);
   ctx.fillStyle=tint;ctx.beginPath();ctx.arc(trackLeft+fraction*(trackRight-trackLeft),cy,4,0,Math.PI*2);ctx.fill();
   if(el.matches(':focus-visible')){ctx.strokeStyle=tint;ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,w-2,h-2);}
  }
  if(dock.editStyle){
   const [x,y,w,h]=dock.editStyle,hovered=!styleSelect.disabled&&styleSelect.matches(':hover'),focused=styleSelect.matches(':focus-visible');
   const tint=styleSelect.disabled?disabledInk:focused||hovered?palette.chosen:panelInk,cx=x+w/2;
   ctx.fillStyle=palette.panel;roundRectPath(ctx,x+1,y+1,w-2,h-2,7);ctx.fill();
   if(hovered||focused){ctx.strokeStyle=focused?palette.chosen:palette.line;ctx.lineWidth=focused?2:1.2;ctx.stroke();}
   color(ctx,w>=110?'Edit Style':'Style',cx,y+h*.31,8,w-6,tint,'center');
   color(ctx,styleSelect.selectedOptions[0]?.textContent??'',cx,y+h*.69,w<56?7.5:9.5,w-5,tint,'center');
  }
  if(guideMove||guideInfo){
   const {index}=guideMove??guideInfo;
   const {beat,lane}=guideMove?current??guideMove.original:guideInfo.guide;
   const shown=guideMove?guideBeat(beat,divide):beat;
   color(ctx,'GUIDE ('+(index+1)+')',title[0],75,12,title[2],canvasInk);
   color(ctx,'BEAT '+shown+'   LANE '+lane,title[0],96,9,title[2],canvasInk);
   if(!guideMove)color(ctx,'HEIGHT '+guideInfo.guide.height,title[0],117,9,title[2],canvasInk);
  }else if(geometry.showInfo!==false){
   color(ctx,view.title,title[0],title[1],12,title[2]-(changed||saving?78:0),canvasInk);
   color(ctx,view.difficulty,difficulty[0],difficulty[1],10,difficulty[2],canvasSoft);
  }
  for(const [id,char] of [['earlier','▲'],['later','▼']]){
   const [x,y,w,h]=dock[id];color(ctx,char,x+w/2,y+h/2,11,20,panelInk,'center');
  }
  const saveLabel=saving?'…':dirty()?'not saved':'saved!';
  if(changed||saving){
   color(ctx,saveLabel,title[0]+title[2],title[1],9,80,canvasInk,'right');
  }
  if(live.textContent&&geometry.showInfo!==false)color(ctx,live.textContent,status[0]+status[2],status[1],9,status[2],canvasInk,'right');  }

  ctx.restore();
 }
 if(sheetOpen())panels.refresh();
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
  return palette.graph?editorGraphCell(geometry,x,y,base,divide,xDivision):editorViewportCell(geometry,x,y,base,divide);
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
 function selectMode(value){
  cancelGuideMove();
  if(mode!==value&&[mode,value].some(v=>v==='guide'||v==='classic-link'))current=null;
  guideHeightGesture=null;lastGuidePointerY=null;
  mode=value;dragging=null;keyboardMove=null;touchMove=null;selectionDrag=null;selectionRect=null;linkStart=null;classicLinkStart=null;eventHover=null;setStatus('');paint();
 }
 function askBack(){
  cancelGuideMove();
  if(!working||saving)return;
  if(confirming){closeSheet();buttons.back.focus({preventScroll:true});return;}
  if(sheetOpen())closeSheet();
  if(!dirty()){settings.close();return;}
  openSheet('confirm');
 }
 async function save(asCopy=false){
  if(!working||saving||recordingJob)return;
  if(!asCopy&&!dirty())return;
  saving=true;setStatus('');paint();
  try{
   await settings.save(working.value(),{recording:selectedRecording,asCopy:Boolean(asCopy)});
   if(selectedRecording){activeRecordingName=selectedRecording.name;selectedRecording=null;}
   working.saved();
   if(sheetOpen())closeSheet();
   confirming=false;
   setStatus('');
  }catch(err){setStatus(err.message||'Mapを保存できませんでした。');}
  finally{saving=false;paint();try{buttons.save.focus({preventScroll:true});}catch{}}
 }
 function historyAction(kind){
  if(!working||confirming||saving||modPanel.visible||exportDetails.open)return;
  cancelGuideMove();
  const ok=kind==='undo'?working.undo():working.redo();
  dragging=null;keyboardMove=null;touchMove=null;selectionDrag=null;selectionRect=null;linkStart=null;classicLinkStart=null;
  if(ok){changed=true;setStatus('');}
  paint();
 }
 function deleteSelection(){
  if(!working||confirming||saving)return;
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
  const preferred=pasteAnchor(clip,true),fallback=pasteAnchor(clip,false);
  const anchors=[preferred];
  if(fallback.beat!==preferred.beat||fallback.lane!==preferred.lane)anchors.push(fallback);
  let lastError=null;
  for(const anchor of anchors){
   try{
    const notes=working.pasteNotes(clip,anchor);
    if(notes){changed=true;setStatus('');paint();return notes;}
   }catch(error){lastError=error;}
  }
  setStatus(lastError?.message||'貼り付けられませんでした。');paint();return null;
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
  if(!working||confirming||saving||modPanel.visible||exportDetails.open)return false;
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
  if(!working||previewing||sheetOpen()||modPanel.visible||exportDetails.open)return;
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
  if(mode!=='move'||prefs.edit!=='re013'||keyboardMove||touchMove||previewing||sheetOpen()||modPanel.visible||exportDetails.open)return false;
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
  if(!cell||previewing||sheetOpen()||modPanel.visible||exportDetails.open){paint();return;}
  const lane=Math.round(cell.lane*1000)/1000;
  edit(()=>working.moveClassicGuide(index,guideBeat(cell.beat,divide),lane,height));
 }
 function applyStyle(value){
  cancelGuideMove();if(sheetOpen())closeSheet();
  palette=stylePalette(value);blue=palette.accent;grey=palette.soft;disabledInk=palette.graph?'#a8b2bc':'#aaa';
  root.dataset.editStyle=value;
  const validModes=value==='re013'?['note','move','select','guide','classic-link','addevent','event-edit']
   :value==='nodenote'?['note','move','select','link','guide']:['note','move','select','link'];
  if(!validModes.includes(mode))mode='note';
  eventHover=null;classicLinkStart=null;guideHeightGesture=null;lastGuidePointerY=null;
  if(!palette.graph)linkStart=null;
  paint();
 }
 Object.assign(buttons.back,{onclick:askBack});
 buttons.save.onclick=()=>openSheet('save');
 buttons.meta.onclick=()=>openSheet('meta');
 buttons.inspect.onclick=()=>{
  if(prefs.edit!=='re013'){openSheet('inspect');return;}
  selectMode('event-edit');
 };
 buttons.events.onclick=()=>{
  if(prefs.edit!=='re013'){openSheet('events');return;}
  selectMode('addevent');
 };
 buttons.guide.onclick=()=>selectMode('guide');
 buttons.playHere.onclick=()=>togglePreview(false);
 buttons.playStart.onclick=()=>togglePreview(true);
 buttons.save.onclick=()=>openSheet('save');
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
 buttons.move.onclick=()=>selectMode('move');buttons.note.onclick=()=>selectMode('note');
 buttons.selectNotes.onclick=()=>selectMode(mode==='select'?'note':'select');
 buttons.link.onclick=()=>{const next=prefs.edit==='re013'?'classic-link':'link';selectMode(mode===next?'note':next);};
 buttons.undo.onclick=()=>historyAction('undo');buttons.redo.onclick=()=>historyAction('redo');
 buttons.copyNotes.onclick=()=>void copySelection(true);
 buttons.pasteNotes.onclick=()=>void pasteFromClipboard(true);
 buttons.mods.onclick=()=>{cancelGuideMove();closeSheet();modPanel.show();paint();};
 buttons.earlier.onclick=()=>shift(-1);buttons.later.onclick=()=>shift(1);
 styleSelect.onchange=()=>{prefs.setEdit(styleSelect.value);applyStyle(prefs.edit);};
 snap.oninput=()=>{
  const next=+snap.value;if(!EDIT_DIVISIONS.includes(next))return;
  divide=next;snap.setAttribute('aria-valuetext','1/'+divide+' 拍');
  if(current)current={...current,beat:snapBeat(current.beat,divide)};dragging=null;paint();
 };
 zoom.oninput=()=>{
  distance=boundedDistance(Number(zoom.value)**2);zoom.setAttribute('aria-valuetext',Number((distance/grid.distance).toFixed(3))+' 倍');dragging=null;paint();
 };
 xGrid.oninput=()=>{
  xDivision=Math.max(1,Math.min(16,Math.round(+xGrid.value)||4));
  xGrid.setAttribute('aria-valuetext','X '+xDivision+'分割');dragging=null;paint();
 };
 guideHeightInput.oninput=()=>{guideHeightGesture=null;setGuideHeight(Number(guideHeightInput.value));paint();};
 // ---- NODENOTE structure controls -------------------------------------------
 const gridDecorate=(next)=>{xDivision=Math.max(1,Math.min(16,next));xGrid.value=String(xDivision);xGrid.setAttribute('aria-valuetext','X '+xDivision+'分割');dragging=null;paint();};
 buttons.xMinus.onclick=()=>gridDecorate(xDivision-1);
 buttons.xPlus.onclick=()=>gridDecorate(xDivision+1);
 buttons.yMinus.onclick=()=>{divide=Math.max(1,Math.min(16,divide-1));snap.value=String(divide);snap.setAttribute('aria-valuetext','1/'+divide+' 拍');dragging=null;paint();};
 buttons.yPlus.onclick=()=>{divide=Math.min(16,Math.max(1,divide+1));snap.value=String(divide);snap.setAttribute('aria-valuetext','1/'+divide+' 拍');dragging=null;paint();};
 buttons.gridFit.onclick=()=>{if(!working)return;if(!working.selected.size){setStatus('合わせるノーツを選択してください。');paint();return;}setStatus('選択に合わせました。');paint();};
 buttons.gridReset.onclick=()=>{xDivision=4;xGrid.value='4';divide=4;snap.value='4';snap.setAttribute('aria-valuetext','1/4 拍');setStatus('');dragging=null;paint();};
 const craft=(fn)=>{if(!working)return;if(!working.selected.size){setStatus('ノーツを選択してください。');paint();return;}edit(fn);};
 buttons.craftResizeMinus.onclick=()=>craft(()=>working.transformSelected(n=>({width:Math.max(0.01,n.width*0.5),height:n.height*0.5})));
 buttons.craftResizePlus.onclick=()=>craft(()=>working.transformSelected(n=>({width:n.width*2,height:n.height*2})));
 buttons.craftRotate.onclick=()=>{const sel=[...working.selected];if(!sel.length){setStatus('ノーツを選択してください。');paint();return;}const sum=Math.min(...sel.map(n=>n.lane))+Math.max(...sel.map(n=>n.lane));edit(()=>working.transformSelected(n=>({lane:sum-n.lane})));};
 buttons.craftFlip.onclick=()=>{const sel=[...working.selected];if(!sel.length){setStatus('ノーツを選択してください。');paint();return;}const sum=Math.min(...sel.map(n=>n.beat))+Math.max(...sel.map(n=>n.beat));edit(()=>working.transformSelected(n=>({beat:sum-n.beat})));};
 buttons.craftBend.onclick=()=>{const sel=[...working.selected];if(!sel.length){setStatus('ノーツを選択してください。');paint();return;}const minBeat=Math.min(...sel.map(n=>n.beat));edit(()=>working.transformSelected(n=>({lane:Math.max(1,Math.min(4,n.lane+(n.beat-minBeat)*0.15))})));};
 buttons.craftSubdivide.onclick=()=>craft(()=>working.transformSelected(n=>({height:n.height>0?n.height/2:round3Value(1/divide)})));
 buttons.craftIntersect.onclick=()=>{const sel=[...working.selected];if(sel.length<2){setStatus('2つ以上のノーツを選択してください。');paint();return;}const [a,b]=sel;const beat=snapBeat((a.beat+b.beat)/2,divide),lane=snapGraphLane((a.lane+b.lane)/2,xDivision);edit(()=>working.toggle(beat,lane));const mid=working.at(beat,lane);if(mid){edit(()=>{working.linkNotes(a,mid);return true;});edit(()=>{working.linkNotes(mid,b);return true;});}};
 buttons.craftRandom.onclick=()=>craft(()=>working.transformSelected(n=>({beat:Math.round((n.beat+(Math.random()*2-1)*0.25)*1000)/1000,lane:Math.max(1,Math.min(4,Math.round((n.lane+(Math.random()*2-1)*0.3)*1000)/1000))})));
 buttons.seek.oninput=()=>{if(!working)return;base=Math.min(limit(),Math.max(0,snapBeat(Number(buttons.seek.value),divide)));current=null;dragging=null;paint();};
 for(const [id,type] of [['bandTempo','tempo'],['bandSpeed','speed'],['bandCamera','camera'],['bandColors','colors'],['bandGuides','guides']])
  buttons[id].onclick=()=>{if(!working||sheetOpen()||confirming||saving)return;openSheet('events',{type});};

 const field=buttons.grid;
 const placementCell=e=>guideHeightGesture?.cell?guideHeightGesture.cell:xy(e);
 function toggleGuideAt(cell){
  if(cell&&!previewing&&!sheetOpen()&&!modPanel.visible&&!exportDetails.open)
   edit(()=>working.toggleGuide(cell.beat,cell.lane,guideHeight));
 }

 function editAtCursor(){
  const cell=current??{beat:base,lane:1};current=cell;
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
  if(mode==='select'){const note=working.at(cell.beat,cell.lane);if(note)working.select(note,{toggle:true});paint();return;}
  edit(()=>{
   if(mode!=='move')return working.toggle(cell.beat,cell.lane);
   if(keyboardMove){const selected=keyboardMove;keyboardMove=null;return working.move(selected,cell.beat,cell.lane);}
   keyboardMove=working.at(cell.beat,cell.lane);return false;
  });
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
 field.addEventListener('click',e=>{if(e.detail===0&&working)editAtCursor();});
 field.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'){
   fieldPointerTrack.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(fieldPointerTrack.size>=2){
    // Two fingers: drag pans the timeline and pinching zooms, in every mode.
    const pts=[...fieldPointerTrack.values()];
    const cx=(pts[0].x+pts[1].x)/2,cy=(pts[0].y+pts[1].y)/2;
    pinchGesture={startDist:Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y)||1,startDistance:distance,startBase:base,
     startCenterY:cy,lastCenterY:cy,moved:false,started:performance.now(),center:{x:cx,y:cy}};
    clearTimeout(longPressTimer);longPressTimer=0;dragging=null;selectionDrag=null;selectionRect=null;pan=null;touchMove=null;
    stopPanMomentum();
    try{field.releasePointerCapture(e.pointerId);}catch{}
    paint();return;
   }
  }
  if(!working||!e.isPrimary||e.button!==0||saving||confirming||((mode==='guide'||mode==='classic-link')&&(previewing||modPanel.visible||exportDetails.open)))return;
  if(mode==='select'){
   const point=pointAt(e);if(!point||!point.inField)return;
   current=xy(e);
   selectionDrag={id:e.pointerId,start:{beat:point.beat,lane:point.lane},last:{beat:point.beat,lane:point.lane},
    moved:false,additive:e.shiftKey||e.ctrlKey||e.metaKey,base:[...working.selected]};
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  guideHover=null;
  const point=pointAt(e),picked=!guideMove&&pickGuide(point);
  if(guideMove){
   stopPanMomentum();
   dragging={id:e.pointerId,guide:true,picked,startClient:{x:e.clientX,y:e.clientY}};
   if(!picked)current=placementCell(e);
   lastGuidePointerY=e.clientY;
   field.focus({preventScroll:true});try{field.setPointerCapture(e.pointerId);}catch{}paint();return;
  }
  const cell=placementCell(e);if(!cell)return;
  current=cell;
  const near=palette.graph&&point?noteNearPoint(point):null;
  const hit=near??working.at(cell.beat,cell.lane);
  dragging={id:e.pointerId,start:cell,startPoint:point?{beat:point.beat,lane:point.lane}:null,hit,
   startClient:{x:e.clientX,y:e.clientY},lastClient:{x:e.clientX,y:e.clientY},lastTime:e.timeStamp||performance.now(),velocity:0,
   note:mode==='move'?hit:null,
   group:mode==='move'&&hit&&working.selected.size>1&&working.selected.has(hit)?[...working.selected]:null};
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
  base=Math.min(limit(),Math.max(0,pan.startBase-dy/geometry.grid.distance));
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
     zoom.value=String(Math.sqrt(distance));zoom.setAttribute('aria-valuetext',Number((distance/grid.distance).toFixed(3))+' 倍');
    }
    if(geometry){
     const dy=(cy-pinchGesture.startCenterY)/geometry.sy;
     base=Math.min(limit(),Math.max(0,pinchGesture.startBase-dy/geometry.grid.distance));
    }
    paint();
   }
   return;
  }
  if((mode==='guide'||guideMove)&&e.pointerType==='mouse'){
   const previous=lastGuidePointerY;lastGuidePointerY=e.clientY;
   if(guideHeightGesture&&!previewing&&!modPanel.visible&&!exportDetails.open){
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
   working.clearSelection();
   for(const note of selectionDrag.base)working.select(note,{additive:true});
   working.selectInRect({beatMin:selectionRect.start.beat,beatMax:selectionRect.end.beat,
    laneMin:selectionRect.start.lane,laneMax:selectionRect.end.lane},{additive:true});
   paint();return;
  }
  if(pan?.id===e.pointerId){
   const now=e.timeStamp||performance.now(),dt=Math.max(1,now-pan.lastTime);
   pan.velocity=(e.clientY-pan.lastY)/dt;pan.lastY=e.clientY;pan.lastTime=now;
   applyPan(e.clientY-pan.startY);
   return;
  }
  if(dragging?.id===e.pointerId){
   const dx=e.clientX-dragging.startClient.x,dy=e.clientY-dragging.startClient.y;
   const movedDistance=Math.hypot(dx,dy);
   if(movedDistance>10&&longPressTimer){clearTimeout(longPressTimer);longPressTimer=0;}
   // Touch/pen vertical drags scroll the timeline; taps still toggle or move notes.
   // A drag that started on a note in move mode moves the note instead.
   if(e.pointerType!=='mouse'&&mode!=='select'&&movedDistance>=8&&Math.abs(dy)>=Math.abs(dx)*.75&&!(mode==='move'&&dragging.hit)&&!(mode==='link'&&palette.graph&&dragging.hit)){
    stopPanMomentum();
    pan={id:e.pointerId,startBase:base,startY:dragging.startClient.y,lastY:e.clientY,
     lastTime:e.timeStamp||performance.now(),velocity:0};
    dragging=null;current=null;applyPan(e.clientY-pan.startY);
    return;
   }
   if(e.pointerType==='mouse'||dragging?.id===e.pointerId){current=xy(e);paint();}
  }else if(e.pointerType==='mouse'){
   guideHover=mode==='move'&&prefs.edit==='re013'?pointAt(e):null;
   current=xy(e);paint();
  }
 });
 field.addEventListener('pointerleave',()=>{
  lastGuidePointerY=null;guideHover=null;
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
  clearTimeout(longPressTimer);longPressTimer=0;
  if(pan?.id===e.pointerId){
   const gesture=pan;pan=null;
   base=snapBeat(Math.min(limit(),Math.max(0,base)),divide);
   const speed=gesture.velocity;
   if(gesture.velocity&&Math.abs(speed)>.02&&geometry){
    let velocity=speed;
    const glide=()=>{
     if(velocity===0||!geometry){panFrame=0;return;}
     const step=velocity*16.7;
     const next=Math.min(limit(),Math.max(0,base-step/geometry.grid.distance));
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
    working.clearSelection();
    for(const note of drag.base)working.select(note,{additive:true});
    working.selectInRect({beatMin:drag.start.beat,beatMax:drag.last.beat,laneMin:drag.start.lane,laneMax:drag.last.lane},{additive:true});
   }else{
    const note=noteNearPoint(point??drag.start);
    if(note){if(drag.additive)working.select(note,{toggle:true});else working.selectOnly(note);}
    else if(!drag.additive)working.clearSelection();
   }
   current=xy(e);paint();return;
  }
  if(dragging?.id!==e.pointerId)return;
  const event=dragging,cell=placementCell(e);dragging=null;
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
   if(ev){openSheet('event',{type:ev.type,index:ev.index});return;}
  }
  edit(()=>{
   if(mode==='select')return false;
   if(mode==='addevent')return false;
   if(mode==='event-edit'){
    if(tapDistance<8){
     const note=event.hit??working.at(cell.beat,cell.lane);
     if(note){working.select(note);openSheet('inspect');}
    }
    return false;
   }
   if(mode==='note'){
    if(palette.graph&&event.hit){
     const upPoint=pointAt(e),moved=event.startPoint&&upPoint?
      Math.hypot((upPoint.lane-event.startPoint.lane)*geometry.grid.pitch,(upPoint.beat-event.startPoint.beat)*geometry.grid.distance)>8:false;
     if(prefs.edit==='nodenote'&&moved)return working.move(event.hit,cell.beat,cell.lane);
     return working.toggleNote(event.hit);
    }
    return working.toggle(cell.beat,cell.lane);
   }
   if(mode!=='move')return false;
   const upPoint=pointAt(e),cellChanged=cell.beat!==event.start.beat||cell.lane!==event.start.lane;
   const pointerMoved=event.startPoint&&upPoint?
    Math.hypot((upPoint.lane-event.startPoint.lane)*geometry.grid.pitch,(upPoint.beat-event.startPoint.beat)*geometry.grid.distance)>8:false;
   const moved=cellChanged||pointerMoved;
   if(e.pointerType==='touch'&&!moved){
    if(touchMove){
     const group=touchMove;touchMove=null;
     return working.moveMany(group.notes,cell.beat-group.anchor.beat,cell.lane-group.anchor.lane);
    }
    const note=event.hit??working.at(cell.beat,cell.lane);
    touchMove=note?{notes:event.group??[note],anchor:{beat:note.beat,lane:note.lane}}:null;
    return false;
   }
   if(!moved)return false;
   if(event.group&&event.hit)return working.moveMany(event.group,cell.beat-event.start.beat,cell.lane-event.start.lane);
   if(event.hit)return working.move(event.hit,cell.beat,cell.lane);
   if(e.pointerType==='touch'&&touchMove){
    const group=touchMove;touchMove=null;
    return working.moveMany(group.notes,cell.beat-group.anchor.beat,cell.lane-group.anchor.lane);
   }
   return false;
  });
 });
 for(const type of ['pointercancel','lostpointercapture'])field.addEventListener(type,e=>{
  if(e.pointerType==='touch')fieldPointerTrack.delete(e.pointerId);
  if(pinchGesture&&fieldPointerTrack.size<2)pinchGesture=null;
  clearTimeout(longPressTimer);longPressTimer=0;
  if(pan?.id===e.pointerId){pan=null;stopPanMomentum();base=snapBeat(Math.min(limit(),Math.max(0,base)),divide);paint();}
  if(dragging?.id===e.pointerId){cancelGuideMove();dragging=null;current=null;paint();}
  if(selectionDrag?.id===e.pointerId){selectionDrag=null;selectionRect=null;paint();}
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
  if(working&&!confirming&&!modPanel.visible&&!exportDetails.open&&!exportDetails.contains(e.target)&&!e.target.closest('input[type=range]')&&!e.target.closest('select')){e.preventDefault();shift(Math.sign(e.deltaY));}
 },{passive:false});
 root.addEventListener('keydown',e=>{
  // The dock owns keys typed into its fields (Escape/Tab are handled there).
  if(e.target.closest?.('[data-editor-panels]'))return;
  if(guideMove&&e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelGuideMove();paint();return;}
  if(!working||e.isComposing||modPanel.visible||exportDetails.contains(e.target)||e.target.closest('input[type=range]')||e.target.closest('select'))return;
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(exportDetails.open)exportUi.close();else if(sheetOpen())closeSheet();else askBack();return;}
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
  if(e.target!==field)return;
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
  if(current)field.setAttribute('aria-label','4レーンのMapグリッド · '+current.lane+'レーン · '+current.beat+'拍');
  paint();
 });
 window.addEventListener('keyup',e=>{
  if(e.code!=='KeyZ'||!guideHeightGesture)return;
  if(!guideMove&&guideHeightGesture.pointer!==undefined)current=guideHeightGesture.pointer;
  guideHeightGesture=null;paint();
 });
 window.addEventListener('blur',()=>{guideHeightGesture=null;lastGuidePointerY=null;if(guideMove){cancelGuideMove();paint();}});
 exportDetails.addEventListener('toggle',()=>{if(exportDetails.open){cancelGuideMove();closeSheet();}paint();});
 for(const e of ['focus','blur','pointerenter','pointerleave'])exportTrigger.addEventListener(e,()=>queueMicrotask(paint));
 for(const event of ['focusin','focusout'])root.addEventListener(event,paint);
 new ResizeObserver(paint).observe(root);
 return {
  open(chart,callbacks){
   stopPreview();closeSheet();
   exportUi.reset();working=openChartEdit(chart);view=chart;settings=callbacks;changed=false;
   base=0;divide=grid.divide;distance=grid.distance;xDivision=4;mode='note';
   cancelGuideMove();setGuideHeight(0);guideHeightGesture=null;lastGuidePointerY=null;
   const style=prefs.edit;palette=stylePalette(style);blue=palette.accent;grey=palette.soft;disabledInk=palette.graph?'#a8b2bc':'#aaa';
   root.dataset.editStyle=styleSelect.value=style;
   snap.value=String(divide);snap.setAttribute('aria-valuetext','1/'+divide+' 拍');
   zoom.value=String(Math.sqrt(distance));zoom.setAttribute('aria-valuetext','1 倍');
   xGrid.value=String(xDivision);xGrid.setAttribute('aria-valuetext','X '+xDivision+'分割');
   confirming=false;saving=false;current=null;dragging=null;keyboardMove=null;selectionDrag=null;selectionRect=null;touchMove=null;linkStart=null;classicLinkStart=null;localClipboard=null;pan=null;eventHover=null;
   setStatus('');
   field.setAttribute('aria-label','4レーンのMapグリッド');
   selectedRecording=null;recordingJob=null;activeRecordingName=settings.recordingName??'';
   recordingName.textContent=activeRecordingName;buttons.recording.hidden=!settings.validateRecording;
   heading.textContent=chart.title+' / '+chart.difficulty;root.hidden=false;
   loadEditorArt().then(paint);
   if(!buttons.recording.hidden)loadOptionArt().then(paint);
   paint();heading.focus({preventScroll:true});
  },
  hide(){stopPreview();closeSheet();modPanel.hide();exportUi.reset();working=null;settings=null;selectedRecording=null;recordingJob=null;root.hidden=true;},
 };
}
