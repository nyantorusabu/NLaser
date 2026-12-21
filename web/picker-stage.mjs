import {drawStageText,loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt,loadEditorArt} from './original-art.mjs';
// Re:LASER 2.17: MENU.draw.sub / topBar / senkyokuBar / nanidoBar.
// Original Scratch coordinates: x=-100, a 50-unit pen stroke from x-4
// towards +300, a 60-unit row pitch, and the difficulty divider at x+64.
// Here the stage origin is top-left. Canvas commands own the visible scene;
// transparent, focusable hit regions preserve native scrolling and activation.
export const PICK_COLORS={blue:'#aaccff',active:'#6666ff',side:'#aaaaaa',white:'#ffffff'};
// NODENOTE 1.0.2 window field, ink, button and sort accent.
export const NODE_CHROME=Object.freeze({white:'#f7f9fa',blue:'#bfbfbd',active:'#99d9f9',side:'#dce1e4',ink:'#262626'});
export function nodeLabel(ctx,value,x,y,size,max,align='left',color=NODE_CHROME.ink){
 if(!value||max<=0)return;
 ctx.save();ctx.fillStyle=color;ctx.font='700 '+size+'px system-ui,sans-serif';
 ctx.textAlign=align;ctx.textBaseline='middle';
 // Fit text by truncating at a character boundary, not stretching glyphs.
 let copy=String(value);
 if(ctx.measureText(copy).width>max){
  const chars=Array.from(copy);
  while(chars.length&&ctx.measureText(chars.join('')+'…').width>max)chars.pop();
  copy=chars.length?chars.join('')+'…':'';
 }
 if(copy)ctx.fillText(copy,x,y);
 ctx.restore();
}

const ink='#25324d';
const ROW=60, RADIUS=25, LEFT=111, RAIL_START=59, RAIL_END_PAD=21;
// MENU.sortSong/aT] and MENU.sortDifficults/a%x. Stable strict Scratch
// comparisons preserve the authored order for ties in either direction.
export const UNPACKAGED=Symbol('Unpackaged');
const typeCycles={all:['ID','level','name','package'],songs:['ID','level','name'],difficulty:['ID','name','level']};
export function nextPickerSortType(phase,type){
 const cycle=typeCycles[phase];
 return cycle[(cycle.indexOf(type)+1)%cycle.length];
}
function compareSort(left,right){
 const l=String(left??''),r=String(right??'');
 if(l.trim()&&r.trim()&&Number.isFinite(+l)&&Number.isFinite(+r))return +l-+r;
 const a=l.toLowerCase(),b=r.toLowerCase();
 return a<b?-1:a>b?1:0;
}
export function pickerSongRows(songs,{type,order}){
 const rows=songs.flatMap((song,id)=>type==='level'
  ?song.charts.map(entry=>({song,entry,key:entry.level}))
  :[{song,entry:null,key:type==='name'?(song.sortTitle??song.title):id+1}]);
 return rows.sort((a,b)=>compareSort(a.key,b.key)*(order==='max'?-1:1));
}
export const packageKey=pack=>pack.sourceKind==='standalone-map'?UNPACKAGED:pack.id;
export function pickerAllMapRows(packs,{type='ID',order='min',sources=new Set()}={}){
 const rows=[];
 for(const pack of packs.values()){
  const source=packageKey(pack);
  if(sources.size&&!sources.has(source))continue;
  const packageTitle=source===UNPACKAGED?'Unpackaged':pack.title;
  for(const [songIndex,song] of pack.songs.entries())for(const [ordinal,entry] of song.charts.entries()){
   const songRow=Number.isSafeInteger(entry.songRow)?entry.songRow:'index:'+songIndex;
   const key=JSON.stringify([pack.id,songRow,ordinal]);
   const sourceLabel=source===UNPACKAGED&&pack.title!==song.title?packageTitle+' · '+pack.title:packageTitle;
   rows.push({key,packId:pack.id,songIndex,song,entry,packageTitle,sourceLabel});
  }
 }
 if(type==='ID')return order==='max'?rows.reverse():rows;
 const key=row=>type==='package'?row.packageTitle:type==='level'?row.entry.level:(row.song.sortTitle??row.song.title);
 return rows.sort((a,b)=>compareSort(key(a),key(b))*(order==='max'?-1:1));
}
export function pickerDifficultyRows(song,{type,order}){
 const rows=song.charts.map((entry,id)=>({entry,key:type==='level'?entry.level:type==='name'?(entry.sortDifficulty??entry.difficulty):id+1}));
 return rows.sort((a,b)=>compareSort(a.key,b.key)*(order==='max'?-1:1)).map(row=>row.entry);
}
// Full exposes the physical aspect ratio without stretching the original plane.
export function stageViewport(w,h){
 const unit=Math.min(w/480,h/360);
 return {width:w/unit,height:h/unit,sx:unit,sy:unit};
}
// Full gives the UI the available logical width/height, without changing
// the size of an authored unit. 4:3 keeps exactly the original coordinate box.
export function uiStageViewport(w,h,mode='scratch'){
 const stage=stageViewport(w,h);
 if(mode==='native')return {...stage,px:0,py:0};
 const {sx,sy}=stage;
 return {width:480,height:360,sx,sy,px:(w-480*sx)/2,py:(h-360*sy)/2};
}
// The source's boundary covers the half diagonal of its 480×360 stage.
// Full exposes extra stage units; 4:3 does not.
export function titleWipeScale(width,height,mode){
 if(mode!=='native')return 1;
 const size=Math.hypot(width,height)/600;
 return size>1+1e-9?size/Math.cos(Math.PI/20):1;
}
export function pickerLayout(w,h,mode,phase,isAll=false){
 const {width,height,sx,sy,px,py}=uiStageViewport(w,h,mode);
 const edge=0;
 const isDifficulty=phase==='difficulty',isSongs=phase==='songs';
 const top=isDifficulty||isSongs?104:11;
 const right=width-20;
 const header=isDifficulty||isSongs?[0,0,width,95]:null;
 const railTop=header?header[3]:0;
 const railStart=header?railTop+22:RAIL_START;
 return {sx,sy,px,py,width,height,mode,wipeWidth:width,wipeHeight:height,edge,top,right,first:top+26,isDifficulty,isSongs,header,railTop,
  rail:[railStart,Math.max(0,height-railStart-RAIL_END_PAD)],
  rows:[edge+LEFT,top,right-edge-LEFT,height-top],
  controls:{
   ...(header?{'pick-back':header,
    'picker-sort-type':[right-35,10,30,20],'picker-sort-order':[right-5,10,20,20]}:{}),
   ...(isAll?(()=>{const fw=92,fh=30;
    return {'picker-filter':[right-fw,95-fh-6,fw,fh]};})():{}),
   ...(isDifficulty||isSongs?{'picker-edit':[0,Math.max(0,height-90),110,90]}:{}),
   'picker-settings':[0,0,55,55],
   'offset-minus':[0,153,27,42],
   'offset-plus':[63,153,26,42],
   ...(isDifficulty||isSongs?{'picker-skip-intro':[4,197,80,32],'picker-practice':[4,233,80,34]}:{}),
  }};
}
export function pickerRailFraction(L,y){
 const [start,height]=L.rail;
 return height?Math.max(0,Math.min(1,((y-L.py)/L.sy-start)/height)):0;
}
// MENU.draw.sub evaluates max(0, .6 - TIME.game.sub)^2 for entry.
// Returning along an adjacent menu keeps the shared left rail in place.
export function pickerEntrance(phase,from,elapsedMs){
 if(phase==='packs'||from===null||elapsedMs>=600)return null;
 const remaining=Math.max(0,.6-Math.max(0,elapsedMs)/1000);
 const ramp=remaining*remaining;
 return {rows:1000*ramp,top:phase==='difficulty'?-600*ramp:0,
  left:(phase==='difficulty'&&from!=='player')||(phase==='songs'&&from==='difficulty')?0:-400*ramp,
  right:400*ramp};
}
// MENU.draw.sub / nanido_out: the chosen capsule waits 150ms before
// leaving, but the three rails and all other capsules move immediately.
// The player enters only after this substate's one-second transition.
export function difficultyExit(elapsedMs){
 const t=Math.max(0,Math.min(1,elapsedMs/1000));
 const elapsed=t*t, selected=Math.max(0,t-.15)**2;
 return {rows:2000*elapsed,selectedRows:2000*selected,top:-600*elapsed,left:-400*elapsed,right:400*elapsed};
}
// senkyoku_out_toplay shares the row/rail motion of nanido_out. The
// songs screen does not draw an independently moving top bar in this substate.
export function songPlayExit(elapsedMs){
 return {...difficultyExit(elapsedMs),top:0};
}
export const MENU_ROUTE_MS=600;
export function sampleMenuRoute(wasm,incoming,elapsedMs,hasHeader,hasChosen=false){
 const ptr=wasm.menu_route_frame(Number(incoming),elapsedMs,Number(hasHeader),Number(hasChosen));
 const [part,rows,selectedRows,top,right]=new Float64Array(wasm.memory.buffer,ptr,5);
 return {phase:part,rows,selectedRows,top,right,left:0};
}
function pickerRouteFrame(run,elapsedMs){
 const incoming=run.inAt!==null, phase=incoming?run.to:run.from;
 return sampleMenuRoute(run.wasm,incoming,elapsedMs,phase!=='packs',Number.isInteger(run.chosen));
}
export function resultReturnFrame(wasm,elapsedMs,reduced){
 const ptr=wasm.result_return_frame(elapsedMs,Number(reduced));
 const [entry,rows,top,left,right]=new Float64Array(wasm.memory.buffer,ptr,5);
 return entry?{rows,top,left,right}:null;
}
export function packLandingFrame(wasm,elapsedMs){
 const ptr=wasm.pack_title_landing_frame(elapsedMs);
 const [active,rows,left,right,radius,diameter]=new Float64Array(wasm.memory.buffer,ptr,6);
 return active?{rows,top:0,left,right,ring:diameter>0?{radius,diameter}:null}:null;
}
export const glyph=drawStageText;
export function poly(ctx,color,points){
 ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
 ctx.closePath();ctx.fill();
}
export function capsule(ctx,center,y,right,color){
 ctx.fillStyle=color;ctx.fillRect(center,y-RADIUS,Math.max(0,right-center),RADIUS*2);
 ctx.beginPath();ctx.arc(center,y,RADIUS,0,Math.PI*2);ctx.fill();
}
export function focus(ctx,x,y,w,h){ctx.strokeStyle='#373a97';ctx.lineWidth=2;ctx.strokeRect(x+2,y+2,w-4,h-4);}
export function drawPicker(ctx,L,state){
 const flat=state.uiStyle==='nodenote';
 const {white,blue,active,side,ink:nodeInk='#fff'}=flat?NODE_CHROME:PICK_COLORS;
 const text=flat?nodeLabel:glyph;
 const {width,height,edge,top,right,first,isDifficulty,isSongs}=L;
 const motion=state.motion??{rows:0,top:0,left:0,right:0};
 ctx.fillStyle=white;ctx.fillRect(0,0,width,height);
 ctx.save();ctx.translate(0,motion.top);
 // TopBar's back glyph and label use the original stage-local anchors.
 if(L.header){
  ctx.fillStyle=flat?nodeInk:blue;ctx.fillRect(...L.header);
  // The gear is painted and hit-tested above the bar. Keep the enlarged
  // song Back artwork clear of that independently operable corner.
  const backX=isSongs?Math.max(100,L.controls['picker-settings'][2]+36):edge+100;
  const titleX=isSongs?backX+50:edge+148;
  drawOriginalArt(ctx,'back',backX,45,isSongs?800:650,{color:'#fff'});
  const filterChip=L.controls['picker-filter'];
  text(ctx,state.title,titleX,isSongs?54:60,isSongs?23:18,right-titleX-48-(filterChip?filterChip[2]+8:0),'left','#fff');
  if(state.focus==='pick-back')focus(ctx,...L.controls['pick-back']);
 }
 ctx.restore();
 ctx.save();ctx.translate(motion.left,0);
 if(isDifficulty||isSongs){
  // MENU.draw.leftBar's short rounded strokes join the slope to the rail.
  if(flat){ctx.fillStyle=side;ctx.fillRect(edge,110,88,height-110);}
  else{
   ctx.fillStyle=blue;ctx.beginPath();
   ctx.moveTo(edge,110);ctx.lineTo(edge+80,140);
   ctx.quadraticCurveTo(edge+88,143,edge+88,150);
   ctx.lineTo(edge+88,height);ctx.lineTo(edge,height);ctx.closePath();ctx.fill();
  }
  text(ctx,'OFFSET',edge+5,151,7.5,78);
  text(ctx,'‹',edge+10,178,10,22,'center');text(ctx,state.offset,edge+44,178,10,36,'center');text(ctx,'›',edge+75,178,10,22,'center');
  for(const id of ['offset-minus','offset-plus'])if(state.focus===id)focus(ctx,...L.controls[id]);
  // Original game-menu SKIP INTRO field and PRACTICE control live in the
  // left rail; the browser input layers sit over these Canvas drawings.
  const optionX=4,optionW=80;
  ctx.fillStyle=white;ctx.fillRect(optionX,197,optionW,32);
  text(ctx,'SKIP INTRO',optionX+4,205,5.2,optionW-8,'left',ink);
  text(ctx,state.skipIntro||'0',optionX+optionW-18,218,11,optionW-26,'right',ink);
  text(ctx,'s',optionX+optionW-4,219,6,10,'right',ink);
  if(state.focus==='picker-skip-intro')focus(ctx,optionX,197,optionW,32);
  const practice=state.practice??'off';
  ctx.fillStyle=practice==='off'?white:active;ctx.fillRect(optionX,233,optionW,34);
  const practiceInk=flat?nodeInk:practice==='off'?ink:white;
  text(ctx,'PRACTICE',optionX+4,241,5.2,optionW-8,'left',practiceInk);
  text(ctx,state.practiceLabel||({off:'-',fc:'FC',aj:'AJ'}[practice]??'-'),optionX+optionW/2,255,12,optionW-12,'center',practiceInk);
  if(state.focus==='picker-practice')focus(ctx,optionX,233,optionW,34);
 }
 const gear=state.hover==='picker-settings'?active:side;
 if(flat){ctx.fillStyle=gear;ctx.fillRect(edge,0,62,58);}
 else poly(ctx,gear,[[0,0],[edge+62,0],[edge+62,34],[0,58]]);
 drawOriginalArt(ctx,'settings',edge+30,22,400,{color:nodeInk});
 if(state.focus==='picker-settings')focus(ctx,...L.controls['picker-settings']);
 if(L.controls['picker-filter']){
  // The filter chip lives in the top bar beside the title, clear of the
  // left-rail OFFSET / SKIP INTRO / PRACTICE controls.
  const [x,y,w,h]=L.controls['picker-filter'];
  const on=Boolean(state.filterCount)||state.hover==='picker-filter'||state.focus==='picker-filter';
  const radius=Math.min(10,h/2);
  ctx.beginPath();ctx.moveTo(x+radius,y);ctx.arcTo(x+w,y,x+w,y+h,radius);
  ctx.arcTo(x+w,y+h,x,y+h,radius);ctx.arcTo(x,y+h,x,y,radius);ctx.arcTo(x,y,x+w,y,radius);ctx.closePath();
  ctx.fillStyle=on?active:white;if(flat)ctx.fillRect(x,y,w,h);else ctx.fill();
  text(ctx,state.filterCount?'FILTER '+state.filterCount:'FILTER',x+w/2,y+h/2,10,w-8,'center',flat?nodeInk:on?white:side);
  if(state.focus==='picker-filter')focus(ctx,x,y,w,h);
 }

 if((isDifficulty||isSongs)&&typeof state.editMode==='boolean'){
  const hover=state.hover==='picker-edit',radius=hover?70:67.5;
  // Original layered EDIT disk, separate state text and the labeled costume.
  if(flat){ctx.fillStyle=state.editMode?active:blue;ctx.fillRect(...L.controls['picker-edit']);}
  else{
   ctx.fillStyle=white;ctx.beginPath();ctx.arc(40,height-20,radius+5,0,Math.PI*2);ctx.fill();
   ctx.fillStyle=state.editMode?'#eeaa00':side;
   ctx.beginPath();ctx.arc(40,height-20,radius,0,Math.PI*2);ctx.fill();
  }
  drawOriginalArt(ctx,'edit',55,height-50,600,{color:nodeInk,angle:hover?10:0});
  text(ctx,state.editMode?'ON':'OFF',44,height-10,14,60,'center',nodeInk);
  if(state.focus==='picker-edit')focus(ctx,...L.controls['picker-edit']);
 }
 ctx.restore();
 ctx.save();ctx.beginPath();ctx.rect(0,top,right,height-top);ctx.clip();
 // A wider capsule travels farther to leave the same clip. Keep the
 // authored clock and easing, but normalize travel to the actual list width.
 const rowTravel=(right-edge-LEFT)/(480-20-LEFT);
 const visibleStart=Math.max(0,Math.floor(state.scroll/ROW));
 const visibleEnd=Math.min(state.rows.length,Math.ceil((state.scroll+height-top)/ROW)+1);
 for(let i=visibleStart;i<visibleEnd;i++){
  const row=state.rows[i], y=first+i*ROW-state.scroll;
  const exiting=Number.isInteger(state.exiting);
  const selected=exiting?i===state.exiting:i===state.selected||i===state.hovered;
  ctx.save();
  ctx.translate((exiting&&selected?motion.selectedRows:motion.rows)*rowTravel,0);
  const shift=selected&&!flat?-10:0;
  if(flat){
   const a=edge+LEFT+4,b=right-8,c=y-RADIUS,d=y+RADIUS;
   poly(ctx,selected?active:blue,[[a,c],[b,c],[b,d],[a+12,d],[a,d-12]]);
  }else capsule(ctx,edge+136+shift,y,right,selected?active:blue);
  if(state.editMode&&row.editId)glyph(ctx,'ID:'+row.editId,edge+116+shift,y-RADIUS+1,7,68,'left',active);
  const ranked=isDifficulty||(isSongs&&(state.sortType==='Lv'||row.packageTitle));
  if(ranked){
   ctx.fillStyle=white;ctx.fillRect(edge+203+shift,y-20,2,40);
   if(isDifficulty){
    text(ctx,'LEVEL',edge+160+shift,y-14,8,58,'center');
    text(ctx,row.level||'–',edge+160+shift,y+8,18,60,'center');
   }else{
    text(ctx,row.level||'–',edge+160+shift,y-5,18,60,'center');
    text(ctx,row.detail||'',edge+160+shift,y+15,8.5,60,'center');
   }
  }
  const tx=edge+(isDifficulty?230:ranked?225:146)+shift;
  // NYADDON Fv puts the local high score below a difficulty name.
  const line=isDifficulty?row.record:row.packageTitle;
  text(ctx,row.name,tx,y+(line?-8:1),16,right-tx-8);
  if(line)text(ctx,line,tx,y+12,10,right-tx-8);
  if(!exiting&&i===state.selected)focus(ctx,edge+LEFT,y-RADIUS,right-edge-LEFT,50);
  ctx.restore();
 }
 ctx.restore();
 ctx.save();ctx.translate(motion.right,0);
 ctx.fillStyle=side;ctx.fillRect(right,L.railTop,20,height-L.railTop);
 if(isSongs||isDifficulty){
  // MENU.draw.rightBar aZO/aZ[ draws a single square white chip containing
  // independent sort_type and sort_order hit regions above the scroll rail.
  if(flat)poly(ctx,active,[[right-42,0],[width,0],[width,40],[right-30,40],[right-42,28]]);
  else{
   ctx.fillStyle=side;ctx.beginPath();
   ctx.moveTo(right-42,0);ctx.lineTo(width,0);ctx.lineTo(width,55);
   ctx.lineTo(right-35,37);ctx.quadraticCurveTo(right-42,34,right-42,28);
   ctx.closePath();ctx.fill();
  }
  const [chipX,chipY,typeWidth,chipHeight]=L.controls['picker-sort-type'];
  const chipWidth=typeWidth+L.controls['picker-sort-order'][2];
  if(!flat){ctx.fillStyle=white;ctx.beginPath();ctx.roundRect(chipX,chipY,chipWidth,chipHeight,2);ctx.fill();}
  const type='picker-sort-type',order='picker-sort-order';
  text(ctx,state.sortType||'ID',right-20,20,(['name','Pack'].includes(state.sortType)?7:11),28,'center',
   flat?nodeInk:state.hover===type?active:side);
  drawOriginalArt(ctx,state.sortOrder==='↓'?'sort-down':'sort-up',right+5,20,
   state.hover===order?250:300,{color:flat?nodeInk:state.hover===order?active:side});
  for(const id of [type,order])if(state.focus===id)focus(ctx,...L.controls[id]);
 }

 const [railStart,railHeight]=L.rail;
 if(railHeight>0){
  const x=right+10;
  ctx.fillStyle=white;ctx.fillRect(x-4,railStart,8,railHeight);
  ctx.fillStyle=side;ctx.fillRect(x-2,railStart+2,4,railHeight-4);
  const total=state.rows.length*ROW;
  const viewport=height-top;
  if(total>viewport){
   const length=Math.max(12,railHeight*viewport/total);
   ctx.fillStyle=active;ctx.fillRect(x-2,railStart+(railHeight-length)*state.scroll/Math.max(1,total-viewport),4,length);
  }
  text(ctx,'▲',x,railStart-10,9,18,'center');text(ctx,'▼',x,height-10,9,18,'center');
 }
 ctx.restore();
 // The source draws the ring on layer 999, above the rails and capsules.
 if(motion.ring){
  const scale=titleWipeScale(L.wipeWidth,L.wipeHeight,L.mode);
  const radius=motion.ring.radius*scale,diameter=motion.ring.diameter*scale;
  ctx.save();
  ctx.strokeStyle=PICK_COLORS.blue;ctx.lineWidth=diameter;ctx.lineJoin='round';ctx.beginPath();
  for(let i=0;i<20;i++){
   const angle=i*Math.PI/10;
   const x=width/2+Math.sin(angle)*radius,y=height/2-Math.cos(angle)*radius;
   if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  }
  ctx.closePath();ctx.stroke();ctx.restore();
 }
}
export function mountPickerStage(root,canvas,getWasm){
 const ctx=canvas.getContext('2d',{alpha:false}), list=root.querySelector('#pick-list');
 if(!ctx||!list)return;
 let pending=false,hover=null,dragging=false,entered=null,exiting=null,adjacent=null,layout=null;
 let titleLanding=null,hasLandedFromTitle=false,editorArtRequested=false;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const elements=Object.fromEntries([...root.querySelectorAll('button[id], input[id]')].map(el=>[el.id,el]));
 function redraw(fromFrame=false){
  if(root.hidden){cancelAdjacent();finishResultEntry();finishTitleLanding();return;}
  const w=root.clientWidth,h=root.clientHeight;
  if(!w||!h)return;
  const now=performance.now();
  let adjacentFrame=null;
  if(adjacent){
   const run=adjacent;
   if(reduced.matches){
    if(run.inAt===null){run.inAt=now;run.switchView();}
    cancelAdjacent(true);
   }else{
    // Scratch draws the outgoing substate before GAME.set. The first
    // incoming frame owns a fresh time origin, even after a dropped frame.
    if(run.inAt===null&&run.advance&&fromFrame===true){
     run.inAt=now;run.switchView();
    }
    const outgoing=run.inAt===null, elapsed=now-(run.inAt??run.at);
    if(outgoing&&elapsed>600&&fromFrame===true)run.advance=true;
    if(!outgoing&&elapsed>600)cancelAdjacent(true);
    else adjacentFrame=pickerRouteFrame(run,elapsed);
   }
  }
  const phase=exiting?.phase??document.body.dataset.phase;
  if(phase!=='packs')finishTitleLanding();
  if(!['songs','difficulty','packs'].includes(phase))return;
  if(phase!=='packs'&&!editorArtRequested){editorArtRequested=true;loadEditorArt().then(queue);}
  const L=layout=pickerLayout(w,h,document.body.dataset.screenMode,phase,root.dataset.all==='true');
  const exitElapsed=exiting?now-exiting.at:0;
  let returnMotion=null;
  if(entered?.from==='result'){
   const wasm=getWasm?.();
   if(wasm?.result_return_frame) returnMotion=resultReturnFrame(wasm,now-entered.at,reduced.matches);
   if(!returnMotion)finishResultEntry(phase==='difficulty');
  }
  let landingMotion=null;
  if(titleLanding){
   landingMotion=reduced.matches?null:packLandingFrame(titleLanding.wasm,now-titleLanding.at);
   if(!landingMotion)finishTitleLanding(true);
  }
  const motion=adjacentFrame??returnMotion??landingMotion??(exiting?(exiting.phase==='songs'?songPlayExit(exitElapsed):difficultyExit(exitElapsed)):
   entered?.from!=='result'&&entered?.phase===phase&&!reduced.matches
    ?pickerEntrance(phase,entered.from,now-entered.at):null);
  root.classList.toggle('pick-entering',!exiting&&motion!==null);
  root.classList.toggle('pick-exiting',!!exiting);
  if(exiting){if(exitElapsed<1000&&!reduced.matches)queue();}
  else if(motion)queue();else entered=null;
  const scale=Math.min(window.devicePixelRatio||1,2);
  const dw=Math.round(w*scale),dh=Math.round(h*scale);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const place=(el,[x,y,bw,bh])=>{
   const s=el.style;for(const [k,v] of Object.entries({left:L.px+x*L.sx,top:L.py+y*L.sy,width:bw*L.sx,height:bh*L.sy})){
    const px=v+'px';if(s[k]!==px)s[k]=px;
   }
  };
  place(list,L.rows);
  place(rail,[L.right,L.railTop,20,L.height-L.railTop]);
  for(const [id,r] of Object.entries(L.controls))place(elements[id],r);
  const pitch=ROW*L.sy+'px';if(list.style.getPropertyValue('--pick-pitch')!==pitch)list.style.setProperty('--pick-pitch',pitch);
  const buttons=[...list.children];
  const selection=document.activeElement?.matches(':focus-visible')?document.activeElement:null;
  setStageTextMode(ctx,document.body.dataset.screenMode);
  ctx.setTransform(dw/w,0,0,dh/h,0,0);
  ctx.fillStyle=PICK_COLORS.white;ctx.fillRect(0,0,w,h);
  ctx.translate(L.px,L.py);ctx.scale(L.sx,L.sy);
  const locked=Boolean(adjacent||exiting||returnMotion||titleLanding);
  drawPicker(ctx,L,{rows:buttons.map(b=>({name:b.querySelector('.pick-name')?.textContent,level:b.querySelector('.pick-level strong')?.textContent,detail:b.querySelector('.pick-detail')?.textContent,record:b.dataset?.record,editId:b.dataset?.editId,packageTitle:b.dataset?.packageTitle})),
   uiStyle:document.body.dataset.uiStyle,
   filterCount:+(elements['picker-filter']?.dataset.count??0),
   editMode:elements['picker-edit']&&!elements['picker-edit'].hidden?elements['picker-edit'].getAttribute('aria-pressed')==='true':null,
   title:root.querySelector('#pick-title').textContent,offset:root.querySelector('#offset-readout').textContent,
   skipIntro:elements['picker-skip-intro']?.value,practice:elements['picker-practice']?.dataset.mode??'off',
   practiceLabel:elements['picker-practice']?.textContent?.replace(/^PRACTICE\s*/,''),
   sortType:elements['picker-sort-type']?.textContent,sortOrder:elements['picker-sort-order']?.textContent,
   scroll:list.scrollTop/L.sy,selected:locked?-1:buttons.indexOf(selection),hovered:locked?-1:buttons.indexOf(hover),focus:locked?null:selection?.id,hover:locked?null:hover?.id,motion,exiting:adjacentFrame?.phase===0?adjacent?.chosen:exiting?.chosen});
  if(exiting&&(exitElapsed>=1000||reduced.matches))exiting.resolve(true);
 }
 function queue(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;redraw(true);});}}
 const observer=new MutationObserver(()=>{redraw();});
 observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','aria-pressed','data-mode']});
 observer.observe(document.body,{attributes:true,attributeFilter:['data-phase','data-screen-mode','data-ui-style']});
 const size=new ResizeObserver(()=>redraw());size.observe(root);
 list.addEventListener('scroll',queue,{passive:true});
 root.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse')return;
  const next=e.target.closest('button');if(next!==hover){hover=next;queue();}
 });
 root.addEventListener('pointerleave',()=>{hover=null;queue();});
 for(const type of ['focusin','focusout','input','change'])root.addEventListener(type,queue);
 const rail=root.querySelector('.pick-scroll-rail');
 const drag=e=>{
  if(!layout)return;
  const ratio=pickerRailFraction(layout,e.clientY-root.getBoundingClientRect().top);
  list.scrollTop=ratio*(list.scrollHeight-list.clientHeight);
 };
 rail.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  // Consume the narrow gutter gesture before mobile click adjustment can
  // activate a chart beside it. The native list still supports keyboard use.
  e.preventDefault();dragging=true;rail.setPointerCapture(e.pointerId);drag(e);
 });
 rail.addEventListener('pointermove',e=>{if(dragging)drag(e);});
 rail.addEventListener('lostpointercapture',()=>{dragging=false;});
 loadOriginalArt().then(()=>redraw());
 onGlyphAssets(queue);loadGlyphAssets();
 Promise.all([document.fonts.load('16px MenuPixel'),document.fonts.load('16px MenuJapanese','曲を選ぶ')]).then(()=>redraw(),()=>redraw());
 redraw();
 function cancelAdjacent(restoreFocus=false){
  if(!adjacent)return;
  const focusTarget=adjacent.focusTarget;
  adjacent=null;
  root.inert=false;
  if(restoreFocus)focusTarget?.focus();
 }
 function finishResultEntry(restoreFocus=false){
  if(entered?.from!=='result')return;
  const target=entered.focusTarget;
  entered=null;root.inert=false;
  if(restoreFocus)target?.focus({preventScroll:true});
 }
 function finishTitleLanding(restoreFocus=false){
  if(!titleLanding)return;
  const target=titleLanding.focusTarget;
  titleLanding=null;root.inert=false;
  if(restoreFocus)target?.focus({preventScroll:true});
 }
 const enter=(phase,from)=>{
  if(adjacent)return;
  finishResultEntry();
  if(phase==='packs'&&from==='title'&&!hasLandedFromTitle){
   hasLandedFromTitle=true;
   const wasm=getWasm?.();
   if(!reduced.matches&&wasm?.pack_title_landing_frame){
    titleLanding={wasm,at:performance.now(),focusTarget:null};
    root.inert=true;
   }
  }
  entered={phase,from,at:performance.now(),focusTarget:null};hover=null;
  if(from==='result'&&!reduced.matches)root.inert=true;
  redraw();
 };
 enter.between=(to,chosen,switchView)=>{
  if(adjacent||exiting||titleLanding||entered?.from==='result')return true;
  const wasm=getWasm?.();
  if(reduced.matches||!wasm?.menu_route_frame)return false;
  if(entered&&pickerEntrance(entered.phase,entered.from,performance.now()-entered.at))return true;
  entered=null;hover=null;root.inert=true;
  adjacent={wasm,from:document.body.dataset.phase,to,chosen,switchView,at:performance.now(),inAt:null,advance:false,focusTarget:null};
  redraw();
  return true;
 };
 enter.betweenBusy=()=>Boolean(adjacent||entered?.from==='result');
 enter.deferFocus=target=>{
  const active=adjacent??titleLanding??(entered?.from==='result'?entered:null);
  if(!active)return false;
  active.focusTarget=target;
  return true;
 };
 enter.exit=(chosen,phase='difficulty')=>{
  if(reduced.matches||adjacent||entered?.from==='result')return null;
  if(exiting)return exiting.finished;
  entered=null;hover=null;root.inert=true;
  let resolve;
  const finished=new Promise(done=>{resolve=done;});
  exiting={phase,chosen,at:performance.now(),resolve,finished};
  redraw();
  return finished;
 };
 enter.cancelExit=()=>{
  if(!exiting)return;
  exiting.resolve(false);exiting=null;root.inert=false;
  root.classList.remove('pick-exiting');
  redraw();
 };
 return enter;
}
