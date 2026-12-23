import {drawScratchText,drawStageText,loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt,loadEditorArt} from './original-art.mjs';
import {NODE_CHROME,nodeText,drawNodeWindowFrame,drawNodeSpanner,nodeSpannerZone,NODE_SPANNER_WIDTH} from './nodenote-style.mjs';
export {NODE_CHROME};
// Re:LASER 2.17: MENU.draw.sub / topBar / senkyokuBar / nanidoBar.
// Original Scratch coordinates: x=-100, a 50-unit pen stroke from x-4
// towards +300, a 60-unit row pitch, and the difficulty divider at x+64.
// Here the stage origin is top-left. Canvas commands own the visible scene;
// transparent, focusable hit regions preserve native scrolling and activation.
export const PICK_COLORS={blue:'#aaccff',active:'#6666ff',side:'#aaaaaa',white:'#ffffff'};
export function nodeLabel(ctx,value,x,y,size,max,align='left',color=NODE_CHROME.ink){
 nodeText(ctx,value,x,y,size,max,align,color);
}

const ink='#25324d';
const ROW=60, RADIUS=25, LEFT=111, RAIL_START=59, RAIL_END_PAD=21;
// MENU.sortSong/aT] and MENU.sortDifficults/a%x. Stable strict Scratch
// comparisons preserve the authored order for ties in either direction.
export const UNPACKAGED=Symbol('Unpackaged');
const typeCycles={all:['ID','level','name','pack'],songs:['ID','level','name'],difficulty:['ID','name','level']};
export function nextPickerSortType(phase,type){
 const cycle=typeCycles[phase];
 return cycle[(cycle.indexOf(type)+1)%cycle.length];
}
export function comparePickerSort(left,right){
 const l=String(left??''),r=String(right??'');
 if(l.trim()&&r.trim()&&Number.isFinite(+l)&&Number.isFinite(+r))return +l-+r;
 const a=l.toLowerCase(),b=r.toLowerCase();
 return a<b?-1:a>b?1:0;
}
export function pickerSongRows(songs,{type,order}){
 const rows=songs.flatMap((song,id)=>type==='level'
  ?song.charts.map(entry=>({song,entry,key:entry.level}))
  :[{song,entry:null,key:type==='name'?(song.sortTitle??song.title):id+1}]);
 return rows.sort((a,b)=>comparePickerSort(a.key,b.key)*(order==='max'?-1:1));
}
export const packageKey=pack=>pack.sourceKind==='standalone-map'?UNPACKAGED:pack.id;
// One row per Map (song): its difficulties stay attached to the same Map
// instead of being split into separate rows. `sources`, `difficulties`,
// `levels` and `types` are the unified FILTER axes; empty sets mean no filter.
export function pickerAllMapRows(packs,{type='pack',order='min',sources=new Set(),difficulties=new Set(),levels=new Set(),types=new Set()}={}){
 const rows=[];
 for(const pack of packs.values()){
  const source=packageKey(pack);
  if(sources.size&&!sources.has(source))continue;
  const kind=source===UNPACKAGED?'standalone':pack.id==='original'?'original':'pack';
  if(types.size&&!types.has(kind))continue;
  const packageTitle=source===UNPACKAGED?'Unpackaged':pack.title;
  for(const [songIndex,song] of pack.songs.entries()){
   const charts=song.charts.filter(entry=>{
    if(difficulties.size&&!difficulties.has(String(entry.difficulty)))return false;
    if(levels.size&&!levels.has(String(entry.level)))return false;
    return true;
   });
   if(!charts.length)continue;
   const key=JSON.stringify([pack.id,songIndex]);
   const sourceLabel=source===UNPACKAGED&&pack.title!==song.title?packageTitle+' · '+pack.title:packageTitle;
   rows.push({key,packId:pack.id,songIndex,song,charts,packageTitle,sourceLabel,kind});
  }
 }
 // Pack order is the stable Pack insertion order (the original Re:LASER first,
 // then saved Packs in storage order) followed by each Pack's song order.
 // ID keeps the same authored order inside that listing.
 if(type==='pack'||type==='package'||type==='ID')return order==='max'?rows.reverse():rows;
 const numeric=value=>{const n=Number(value);return Number.isFinite(n)&&String(value).trim()!==''?n:null;};
 const key=row=>type==='name'?(row.song.sortTitle??row.song.title):(()=>{const nums=row.charts.map(c=>numeric(c.level)).filter(n=>n!==null);return nums.length?Math.max(...nums):null;})();
 return rows.sort((a,b)=>{
  const ka=key(a),kb=key(b);
  if(type==='level'){
   if(ka===null&&kb===null)return 0;if(ka===null)return 1;if(kb===null)return -1;
   return (ka-kb)*(order==='max'?-1:1);
  }
  return comparePickerSort(ka,kb)*(order==='max'?-1:1);
 });
}
export function pickerDifficultyRows(song,{type,order}){
 const rows=song.charts.map((entry,id)=>({entry,key:type==='level'?entry.level:type==='name'?(entry.sortDifficulty??entry.difficulty):id+1}));
 return rows.sort((a,b)=>comparePickerSort(a.key,b.key)*(order==='max'?-1:1)).map(row=>row.entry);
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
// The title→songs "wipe" is the original's own two-part motion, not a white
// disc: TITLE.draw.sub rogo3 expands the #aaccff icon disc (size 50+2000t^2,
// x -150+200t^2, y 50-100t^2, angle 500t^2, 0.8s) until it covers the stage,
// then MENU.draw.sub senkyoku_init_fromtitle draws the blue ring for 0.6s.
// There is no white circular wipe anywhere in project.json 2.17, so no white
// wipe is drawn here; this scale only sizes that authored art in Full mode.
export function titleWipeScale(width,height,mode){
 if(mode!=='native')return 1;
 const size=Math.hypot(width,height)/600;
 return size>1+1e-9?size/Math.cos(Math.PI/20):1;
}
export function pickerLayout(w,h,mode,phase,isAll=false,uiStyle='nelaser'){
 const {width,height,sx,sy,px,py}=uiStageViewport(w,h,mode);
 const edge=0;
 const isDifficulty=phase==='difficulty',isSongs=phase==='songs';
 const flat=uiStyle==='nodenote';
 // WS1: the Maps header is gone on every picker screen (user decision
 // 2026-12-22 22:44 JST, B1/B3). The song list starts at the top edge:
 // top=11 puts the first row centre at 37, the original
 // MENU.scroll.senkyoku rest position (scroll 143). No header band, no
 // back plate, no header chips; railStart is the packs value everywhere.
 // WS4: the NODENOTE select panel has a Search section above its list, so
 // the flat skin puts a search row at the top of the select screens
 // (songs/packs) and the list starts below it. The difficulty screen is
 // the ready panel, which has no search, so its list stays at the top.
 // 2026-12-23 voice decision (items 3+4): the difficulty screen DOES get
 // a header back — the original's topBar, the expanded chosen-song bar
 // (full width, stage y 45..145; BACK icon stage x 100, title stage x 160,
 // size 15). The whole bar is the back control (UI.easyButton "back"
 // 480×100). The difficulty pills start below it (top=151, first centre
 // 177); the Maps list header stays removed.
 const hasSearch=flat&&!isDifficulty;
 const top=isDifficulty?151:hasSearch?47:11;
 const right=width-20;
 const header=isDifficulty?[0,45,width,100]:null;
 const railTop=0;
 const railStart=RAIL_START;
 // Left-rail rebuild (2026-12-23 voice, user screenshots 17:17 JST):
 // the commit-1 rail was plain white boxes dropped into the free gaps —
 // the sort chip reading "pack" duplicated the Pack manager, the
 // short-branch chips overlapped AUTO and the SKIP INTRO label, and the
 // difficulty header covered the PACK chip and the BACK icon. The rail
 // is now one column with its own row per control, and the settings rows
 // (OFFSET / SKIP INTRO / PRACTICE) move to their own section — a
 // horizontal strip under the list — when the stage is too short to hold
 // them in the rail. Roomy stages keep the settings rows in the rail and
 // stack the chips below PRACTICE. Short means the roomy chip stack
 // (ending stage y 440) would run into the EDIT disk (starting at
 // height-90), so the cut is height<540, not 500.
 const short=height<540;
 const strip=short?{x:edge+LEFT,y:height-52,w:right-(edge+LEFT),h:52,cx:[]}:null;
 if(strip){
  const third=strip.w/3;
  strip.cx=[strip.x+third/2,strip.x+third*1.5,strip.x+third*2.5];
 }
 const listBottom=strip?strip.y:height;
 const chipY=short?{filter:151,sort:199,packs:243}:{filter:280,sort:340,packs:396};
 const chipH=short?28:44;
 return {sx,sy,px,py,width,height,mode,wipeWidth:width,wipeHeight:height,edge,top,right,first:top+26,isDifficulty,isSongs,header,railTop,strip,listBottom,
  rail:[railStart,Math.max(0,listBottom-railStart-RAIL_END_PAD)],
  rows:[edge+LEFT,top,right-edge-LEFT,listBottom-top],
  controls:{
   // NODENOTE search row: the real select panel's Search section, as one
   // field across the list (title / author / level terms). The sort tab
   // left the top-right corner for the rail (2026-12-23 voice decision),
   // so the field runs the full list width now.
   ...(hasSearch?{'picker-search':[edge+LEFT,11,right-edge-LEFT,28]}:{}),
   // Difficulty header (2026-12-23 voice decision, items 3+4): the whole
   // bar is the back control. It sits before the rail buttons in the DOM
   // so the rail controls keep their taps where they overlap it.
   ...(isDifficulty?{'picker-back':[0,45,width,100]}:{}),
   // Rail controls: FILTER, sort pair, Pack — one row each, 44px coarse
   // targets (44-tall visuals when roomy; 28-tall visuals with the
   // centred 44px expansion when short). The sort pair carries a SORT
   // caption and a chevron icon so the "pack" criterion never reads as
   // the Pack manager; the Pack chip carries a stack icon. All four are
   // bordered white buttons now, not bare white boxes.
   ...(isAll?{'picker-filter':[4,chipY.filter,100,chipH]}:{}),
   ...((isDifficulty||isSongs)?{'picker-sort-type':[4,chipY.sort,64,chipH],'picker-sort-order':[72,chipY.sort,32,chipH],'picker-packs':[4,chipY.packs,100,chipH]}:{}),
   'picker-edit':short?[0,283,110,77]:[0,Math.max(0,height-90),110,90],
   // 2.17 MENU.draw.leftBar/o|: centre (30,25), size 60×50. The flat skin owns its full rectangular plate.
   'picker-settings':uiStyle==='nodenote'?[0,0,62,58]:[0,0,60,50],
   // History and AUTO leave the rail on difficulty: the header bar
   // (stage y 45..145) covers their band, so they would be invisible
   // controls there. They stay on songs and packs.
   ...(!isDifficulty?{'picker-auto':[57.5,107.5,25,25],'picker-replay-history':[3,60,30,30]}:{}),
   // Settings rows: in the rail when roomy (authored positions), in the
   // strip when short — label above, control below, one group per third
   // of the strip. The OFFSET value sits between its minus and plus.
   ...(strip?{
    'offset-minus':[strip.cx[0]-42,strip.y+16,24,32],
    'offset-plus':[strip.cx[0]+18,strip.y+16,24,32],
    'picker-skip-intro':[strip.cx[1]-25,strip.y+16,50,32],
    'picker-practice':[strip.cx[2]-37,strip.y+16,75,32],
   }:uiStyle==='nodenote'?{'offset-minus':[0,153,27,42],'offset-plus':[63,153,26,42],
    'picker-skip-intro':[4,197,80,32],'picker-practice':[4,233,80,34]}:
   {'offset-minus':[0,152,20,20],'offset-plus':[70,152,20,20],
    'picker-skip-intro':[5,201.5,50,15],'picker-practice':[5,246.5,75,15]}),
  }};
}
// Polygon relative to a row's semantic button, in stage units. Painting
// and native hit-testing must move together when the card moves ten units.
export function nodeCardShape(width,raised){
 const x=raised?4:14,r=width-(raised?18:8);
 return [[x,1],[r,1],[r,51],[x+12,51],[x,39]];
}
function nodeCardClip(points,sx,sy){
 return 'polygon('+points.map(([x,y])=>(x*sx)+'px '+(y*sy)+'px').join(',')+')';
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
export function plainText(ctx,text,x,y,size,max,align='left',color='#25324d',weight=700){
 if(text==null||max<=0)return;
 ctx.save();ctx.fillStyle=color;ctx.font=`${weight} ${size}px system-ui,-apple-system,"Noto Sans JP",sans-serif`;
 ctx.textAlign=align;ctx.textBaseline='middle';
 let copy=String(text);
 if(ctx.measureText(copy).width>max){const chars=Array.from(copy);while(chars.length&&ctx.measureText(chars.join('')+'…').width>max)chars.pop();copy=chars.length?chars.join('')+'…':'';}
 if(copy)ctx.fillText(copy,x,y);ctx.restore();
}
export function poly(ctx,color,points){
 ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
 ctx.closePath();ctx.fill();
}
export function capsule(ctx,center,y,right,color){
 ctx.fillStyle=color;ctx.fillRect(center,y-RADIUS,Math.max(0,right-center),RADIUS*2);
 ctx.beginPath();ctx.arc(center,y,RADIUS,0,Math.PI*2);ctx.fill();
}
export function focus(ctx,x,y,w,h){ctx.strokeStyle='#373a97';ctx.lineWidth=2;ctx.strokeRect(x+2,y+2,w-4,h-4);}
function roundRectChip(ctx,x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=stroke;ctx.lineWidth=1.2;ctx.stroke();}
export function drawPicker(ctx,L,state){
 const flat=state.uiStyle==='nodenote';
 const {white,blue,active,side,ink:nodeInk='#fff'}=flat?NODE_CHROME:PICK_COLORS;
 const text=flat?nodeLabel:glyph;
 const {width,height,edge,top,right,first,isDifficulty,isSongs}=L;
 const motion=state.motion??{rows:0,top:0,left:0,right:0};
 ctx.fillStyle=white;ctx.fillRect(0,0,width,height);
 // WS4 (B2): the NODENOTE picker is a window inside the screen, not a
 // bare fullscreen page, so the flat skin draws its ink frame first.
 if(flat)drawNodeWindowFrame(ctx,0,0,width,height);
 // WS1: no header on any picker screen. The left operation panel and
 // right scroll rail stay fixed and are painted below; the rows start at
 // the top edge (top=11).
 // Fixed left operation panel: OFFSET, SKIP INTRO, PRACTICE and the EDIT disk
 // ignore the row/rail transition motion and stay painted on every selection
 // screen, including the Paint/Pack list.
 if(flat){ctx.fillStyle=side;ctx.fillRect(edge,110,88,height-110);}
 else{
  // Original MENU.draw.leftBar l~/C/ma: two 15-wide lines and a 125-wide
  // fill, drawn as round-capped pen strokes. The round join at the slope's
  // foot is the gentle curve the single angular polygon lacked.
  ctx.strokeStyle=blue;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.lineWidth=15;ctx.beginPath();
  ctx.moveTo(edge,120);ctx.lineTo(edge+80,149);ctx.lineTo(edge+80,height);ctx.stroke();
  ctx.lineWidth=125;ctx.beginPath();
  ctx.moveTo(edge+20,187);ctx.lineTo(edge+20,height);ctx.stroke();
 }
 const field=L.controls['picker-skip-intro'],practiceBox=L.controls['picker-practice'];
 const [sx,sy,sw,sh]=field,[px,py,pw,ph]=practiceBox;
 const practice=state.practice??'off',pLabel=state.practiceLabel||({off:'-',fc:'FC',aj:'AJ'}[practice]??'-');
 const [minus,plus]=['offset-minus','offset-plus'].map(k=>L.controls[k]);
 if(L.strip){
  // Short stages: the settings rows live in their own strip under the
  // list (label above, control below, one group per third) so the rail
  // keeps one row per control and nothing overlaps.
  const st=L.strip,[ocx,scx,pcx]=st.cx;
  ctx.fillStyle=flat?side:blue;ctx.fillRect(st.x,st.y,st.w,st.h);
  const offsetY=sy+sh/2;
  if(flat)text(ctx,'OFFSET',ocx,st.y+8,7,78,'center',nodeInk);
  else drawScratchText(ctx,'offset',ocx,st.y+8,50,78,'center',white);
  if(flat)text(ctx,state.offset,ocx,offsetY,10,36,'center',nodeInk);
  else drawScratchText(ctx,state.offset,ocx,offsetY,75,58,'center',white);
  for(const [key,box,angular] of [['offset-minus',minus,-90],['offset-plus',plus,90]]){
   const col=state.hover===key?active:white;
   if(flat)text(ctx,angular<0?'‹':'›',box[0]+box[2]/2,offsetY,10,22,'center',nodeInk);
   else drawOriginalArt(ctx,'sort-up',box[0]+box[2]/2,offsetY,250,{color:col,angle:angular});
   if(state.focus===key)focus(ctx,...box);
  }
  ctx.fillStyle=white;ctx.fillRect(...field);
  if(flat){
   text(ctx,'SKIP INTRO',scx,st.y+8,5.2,78,'center',nodeInk);
   text(ctx,state.skipIntro||'0',sx+sw-18,offsetY,11,sw-26,'right',ink);
   text(ctx,'s',sx+sw-4,offsetY+1,6,10,'right',ink);
  }else{
   drawScratchText(ctx,'skip intro',scx,st.y+8,50,81,'center',white);
   drawScratchText(ctx,state.skipIntro||'0',sx+sw/2,offsetY,75,sw-2,'center',side);
   drawScratchText(ctx,'sec',sx+sw+4,offsetY,50,26,'left',white);
  }
  if(state.focus==='picker-skip-intro')focus(ctx,...field);
  ctx.fillStyle=flat&&practice!=='off'?active:white;ctx.fillRect(...practiceBox);
  if(flat){
   text(ctx,'PRACTICE',pcx,st.y+8,5.2,78,'center',nodeInk);
   text(ctx,pLabel,px+pw/2,offsetY,12,pw-12,'center',nodeInk);
  }else{
   drawScratchText(ctx,'practice',pcx,st.y+8,50,81,'center',white);
   drawScratchText(ctx,pLabel,px+pw/2,offsetY,75,pw-4,'center',state.hover==='picker-practice'?active:side);
  }
  if(state.focus==='picker-practice')focus(ctx,...practiceBox);
 }else{
 if(flat)text(ctx,'OFFSET',edge+5,151,7.5,78);
 else drawScratchText(ctx,'offset',edge+7,150,50,78);
 const offsetY=flat?178:minus[1]+minus[3]/2;
 if(flat)text(ctx,state.offset,edge+44,offsetY,10,36,'center');
 else drawScratchText(ctx,state.offset,edge+45,offsetY,75,58,'center');
 for(const [key,box,angular] of [['offset-minus',minus,-90],['offset-plus',plus,90]]){
  const x=flat?(angular<0?10:75):box[0]+box[2]/2,col=state.hover===key?active:white;
  if(flat)text(ctx,angular<0?'‹':'›',edge+x,offsetY,10,22,'center');
  else drawOriginalArt(ctx,'sort-up',edge+x,offsetY,250,{color:col,angle:angular});
  if(state.focus===key)focus(ctx,...box);
 }
 ctx.fillStyle=white;ctx.fillRect(...field);
 if(flat){
  text(ctx,'SKIP INTRO',sx+4,sy+8,5.2,sw-8,'left',ink);
  text(ctx,state.skipIntro||'0',sx+sw-18,sy+21,11,sw-26,'right',ink);
  text(ctx,'s',sx+sw-4,sy+22,6,10,'right',ink);
 }else{
  drawScratchText(ctx,'skip intro',edge+7,195,50,81);
  drawScratchText(ctx,state.skipIntro||'0',sx+sw/2,sy+sh/2,75,sw-2,'center',side);
  drawScratchText(ctx,'sec',edge+62,214,50,26);
 }
 if(state.focus==='picker-skip-intro')focus(ctx,...field);
 ctx.fillStyle=flat&&practice!=='off'?active:white;ctx.fillRect(...practiceBox);
 if(flat){
  text(ctx,'PRACTICE',px+4,py+8,5.2,pw-8,'left',nodeInk);
  text(ctx,pLabel,px+pw/2,py+22,12,pw-12,'center',nodeInk);
 }else{
  drawScratchText(ctx,'practice',edge+7,240,50,81);
  drawScratchText(ctx,pLabel,px+pw/2,py+ph/2,75,pw-4,'center',state.hover==='picker-practice'?active:side);
 }
 if(state.focus==='picker-practice')focus(ctx,...practiceBox);
 }
 const gear=state.hover==='picker-settings'?active:side;
 if(flat){ctx.fillStyle=gear;ctx.fillRect(...L.controls['picker-settings']);}
 else{
  // Original MENU.draw.leftBar g?/g@/o}: two 15-wide grey lines and a
  // 108-wide dot at the corner, behind the settings icon. Same backing as
  // the original's left-panel gear, now that the header band is gone.
  ctx.strokeStyle=gear;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.lineWidth=15;ctx.beginPath();
  ctx.moveTo(edge,50);ctx.lineTo(edge+55,30);ctx.lineTo(edge+55,0);ctx.stroke();
  ctx.fillStyle=gear;ctx.beginPath();ctx.arc(edge,0,54,0,Math.PI*2);ctx.fill();
 }
 drawOriginalArt(ctx,'settings',edge+30,22,400,{color:nodeInk});
 if(state.focus==='picker-settings')focus(ctx,...L.controls['picker-settings']);
 // Replay history shortcut: the original scoreboard circle slot above the
 // rail, kept flat (gray circle + white pixel label) instead of a white card.
 if(L.controls['picker-replay-history']){
  const [x,y,w,h]=L.controls['picker-replay-history'];
  const cx=x+w/2,cy=y+h/2,r=w/2,hot=state.hover==='picker-replay-history';
  ctx.fillStyle=flat?(hot?NODE_CHROME.active:NODE_CHROME.side):(hot?active:side);
  ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fill();
  text(ctx,'履歴',cx,cy+0.5,8.5,w-2,'center',flat?nodeInk:white);
  if(state.focus==='picker-replay-history')focus(ctx,x,y,w,h);
 }
 // Original AUTO toggle (MENU.draw.leftBar pi): light-blue circle with the
 // white AUTOicon at the rail corner; active fills the vivid blue.
 if(L.controls['picker-auto']){
  const [x,y,w,h]=L.controls['picker-auto'],cx=x+w/2,cy=y+h/2,r=Math.min(w,h)/2;
  const on=Boolean(state.autoPlay),hot=state.hover==='picker-auto';
  ctx.fillStyle=flat?NODE_CHROME.blue:(on||hot?active:blue);
  ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.fill();
  drawOriginalArt(ctx,'auto',cx,cy,250,{color:flat?nodeInk:white});
  if(state.focus==='picker-auto')focus(ctx,x,y,w,h);
 }
 if(typeof state.editMode==='boolean'&&L.controls['picker-edit']){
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
 // Difficulty header (2026-12-23 voice decision, items 3+4): the original's
 // topBar — the chosen song expanded into a full-width bar, the whole bar
 // a back control. It rides motion.top, so it slides down from above the
 // stage on entry (pickerEntrance top:-600·ramp, WASM route frame on the
 // adjacent route) and up on exit. Blue normally, active on hover/focus,
 // like a selected row; the BACK icon is the original BACKicon art at
 // stage x 100, the title at stage x 160, size 15, white, left-aligned.
 if(L.header){
  const [hx,hy,hw,hh]=L.header,barY=hy+(motion.top??0);
  const hot=state.hover==='picker-back'||state.focus==='picker-back';
  ctx.fillStyle=hot?active:blue;ctx.fillRect(hx,barY,hw,hh);
  drawOriginalArt(ctx,'back',100,barY+50,650,{color:'#ffffff'});
  if(state.headerTitle)text(ctx,state.headerTitle,160,barY+50,15,Math.max(0,right-168),'left',white);
  if(state.focus==='picker-back')focus(ctx,hx,barY,hw,hh);
 }
 const listBottom=L.listBottom??height;
 ctx.save();ctx.beginPath();ctx.rect(0,top,right,listBottom-top);ctx.clip();
 // A wider capsule travels farther to leave the same clip. Keep the
 // authored clock and easing, but normalize travel to the actual list width.
 const rowTravel=(right-edge-LEFT)/(480-20-LEFT);
 const visibleStart=Math.max(0,Math.floor(state.scroll/ROW));
 const visibleEnd=Math.min(state.rows.length,Math.ceil((state.scroll+listBottom-top)/ROW)+1);
 // The i-mark paints last, on top of the name text and the selection
 // outline, so a long name can never cover it (2026-12-23 voice item 5).
 const infoMarks=[];
 for(let i=visibleStart;i<visibleEnd;i++){
  const row=state.rows[i], y=first+i*ROW-state.scroll;
  const exiting=Number.isInteger(state.exiting);
  const selected=exiting?i===state.exiting:i===state.selected||i===state.hovered;
  ctx.save();
  ctx.translate((exiting&&selected?motion.selectedRows:motion.rows)*rowTravel,0);
  const nodeRow=flat&&(isSongs||isDifficulty);
  const shift=nodeRow?(selected?0:10):selected&&!flat?-10:0;
  const rowLabel=nodeRow?((ctx,v,x,y,size,max,align='left',color=selected?white:nodeInk)=>nodeLabel(ctx,v,x,y,size,max,align,color)):text;
  // WS4: the NODENOTE difficulty card shows a spanner at its right end
  // while hovered or selected, and the spanner opens the editor for that
  // chart (the card itself still plays it). No spanner in edit mode,
  // where the i button owns the edit path, and none while exiting.
  const spannerShown=nodeRow&&isDifficulty&&!state.editMode&&selected&&!exiting;
  let labelEnd=right-(row.info?44:8);
  if(nodeRow){
   const points=nodeCardShape(L.rows[2],selected);
   // The flat card's text must stop at the i-mark's left edge too: the old
   // formula ran the name to the card edge, under the mark (2026-12-23
   // voice item 5). The spanner and the i-mark never show together
   // (spanner hides in EDIT mode, the mark only exists there).
   labelEnd=row.info?right-44:L.rows[0]+points[1][0]-8-(spannerShown?NODE_SPANNER_WIDTH+4:0);
   poly(ctx,selected?nodeInk:blue,points.map(([x,dy])=>[L.rows[0]+x,y-26+dy]));
  }else if(flat){
   const a=edge+LEFT+4,b=right-8,c=y-RADIUS,d=y+RADIUS;
   poly(ctx,selected?active:blue,[[a,c],[b,c],[b,d],[a+12,d],[a,d-12]]);
  }else capsule(ctx,edge+136+shift,y,right,selected?active:blue);
  if(state.editMode&&row.editId)(nodeRow?rowLabel:glyph)(ctx,'ID:'+row.editId,edge+116+shift,y-RADIUS+1,7,68,'left',nodeRow?(selected?white:nodeInk):active);
  const ranked=isDifficulty||(isSongs&&!row.groupSummary&&(state.sortType==='Lv'||row.packageTitle));
  if(ranked){
   ctx.fillStyle=nodeRow&&!selected?nodeInk:white;ctx.fillRect(edge+203+shift,y-20,2,40);
   if(isDifficulty){
    rowLabel(ctx,'LEVEL',edge+160+shift,y-14,8,58,'center');
    rowLabel(ctx,row.level||'–',edge+160+shift,y+8,18,60,'center');
   }else{
    rowLabel(ctx,row.level||'–',edge+160+shift,y-5,18,60,'center');
    rowLabel(ctx,row.detail||'',edge+160+shift,y+15,8.5,60,'center');
   }
  }
  const tx=edge+(isDifficulty?230:ranked?225:146)+shift;
  // NYADDON Fv puts the local high score below a difficulty name.
  const line=isDifficulty?row.record:row.groupSummary||row.subline||row.packageTitle;
  if(isDifficulty&&row.groupSource){
   // Group variants have their own attribution and record, not the
   // representative Map's text or score. Keep all text inside the capsule.
   const annotation=[row.groupByline,line==='NODATA'?null:line].filter(Boolean).join(' · ');
   rowLabel(ctx,row.name,tx,y-14,15,labelEnd-tx);
   const metaInk=nodeRow&&selected?white:flat?nodeInk:selected?white:ink;
   rowLabel(ctx,row.groupSource,tx,y+1,11,labelEnd-tx,'left',metaInk);
   if(annotation)rowLabel(ctx,annotation,tx,y+14,9.5,labelEnd-tx,'left',metaInk);
  }else{
   rowLabel(ctx,row.name,tx,y+(line?-8:1),16,labelEnd-tx);
   if(line)rowLabel(ctx,line,tx,y+12,10,labelEnd-tx);
  }
  if(spannerShown){
   const cardRight=L.rows[0]+nodeCardShape(L.rows[2],selected)[1][0];
   const [sx,sy,sw,sh]=nodeSpannerZone(L.rows[0],cardRight,y);
   drawNodeSpanner(ctx,sx,sy,sw,sh);
  }
  if(row.info)infoMarks.push({y,selected,tx:(exiting&&selected?motion.selectedRows:motion.rows)*rowTravel});
  if(!exiting&&i===state.selected){
   if(nodeRow){
    const points=nodeCardShape(L.rows[2],true);
    ctx.save();ctx.beginPath();
    points.forEach(([x,dy],j)=>j?ctx.lineTo(L.rows[0]+x,y-26+dy):ctx.moveTo(L.rows[0]+x,y-26+dy));
    ctx.closePath();ctx.clip();ctx.strokeStyle=active;ctx.lineWidth=4;ctx.stroke();ctx.restore();
   }else focus(ctx,edge+LEFT,y-RADIUS,right-edge-LEFT,50);
  }
  ctx.restore();
 }
 // The i-mark paints last, on top of the name text and the selection
 // outline, at its fixed row-right position (2026-12-23 voice item 5).
 // Each mark rides its own row's entrance/exit travel.
 for(const mark of infoMarks){
  const cx=right-32,cy=mark.y;
  ctx.save();ctx.translate(mark.tx,0);
  roundRectChip(ctx,cx-12,cy-15,24,30,flat?4:7,white,flat?nodeInk:blue);
  plainText(ctx,'i',cx,cy+0.5,13,18,'center',blue,800);
  ctx.restore();
 }
 ctx.restore();
 // The right scroll rail (sort chip and scrollbar) stays fixed during
 // transitions so the scrollbar never leaves the screen edge.
 ctx.save();
 ctx.fillStyle=side;ctx.fillRect(right,L.railTop,20,height-L.railTop);
 // WS4: the NODENOTE search field chrome. The DOM <input> sits over this
 // rect with a transparent background; the Canvas owns the white field,
 // the ink border and the focus ring, the input owns the text.
 if(flat&&L.controls['picker-search']){
  const [sx,sy,sw,sh]=L.controls['picker-search'];
  ctx.fillStyle=NODE_CHROME.white;ctx.fillRect(sx,sy,sw,sh);
  ctx.strokeStyle=state.focus==='picker-search'?NODE_CHROME.active:NODE_CHROME.ink;
  ctx.lineWidth=state.focus==='picker-search'?1.6:1;ctx.strokeRect(sx+0.5,sy+0.5,sw-1,sh-1);
 }
 if(isSongs||isDifficulty){
  // Rail chips are bordered white buttons with an icon and a label, so
  // they read as buttons on the white list background and on the blue
  // rail panel alike (bare white boxes were the complaint). The sort pair
  // carries a SORT caption and a chevron icon so the "pack" criterion
  // never reads as the Pack manager; the Pack chip carries a stack icon.
  const type='picker-sort-type',order='picker-sort-order';
  const [tx,ty,tw,th]=L.controls[type],[ox,oy,ow,oh]=L.controls[order];
  const sortLabel=state.sortType||'ID';
  text(ctx,'SORT',4,ty-7,6.5,40,'left',flat?nodeInk:ink);
  for(const [id,x,y,w,h] of [[type,tx,ty,tw,th],[order,ox,oy,ow,oh]]){
   const hot=state.hover===id;
   roundRectChip(ctx,x,y,w,h,3,hot?(flat?NODE_CHROME.blue:'#dfeaff'):white,flat?nodeInk:active);
   if(state.focus===id)focus(ctx,x,y,w,h);
  }
  // Chevron icon + criterion, left-aligned after the icon.
  const sortColor=flat?nodeInk:state.hover===type?active:ink;
  const cy=ty+th/2;
  ctx.save();ctx.fillStyle=sortColor;
  ctx.beginPath();ctx.moveTo(tx+5,cy-2);ctx.lineTo(tx+9,cy-7);ctx.lineTo(tx+13,cy-2);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(tx+5,cy+2);ctx.lineTo(tx+9,cy+7);ctx.lineTo(tx+13,cy+2);ctx.closePath();ctx.fill();
  ctx.restore();
  text(ctx,sortLabel,tx+17,cy,9,tw-20,'left',sortColor);
  drawOriginalArt(ctx,state.sortOrder==='↓'?'sort-down':'sort-up',ox+ow/2,oy+oh/2,
   state.hover===order?250:300,{color:flat?nodeInk:state.hover===order?active:ink});
 }
 // FILTER chip in the left rail (2026-12-23 voice decision; was the list
 // footer under B3), painted above the scrolling rows in the fixed section.
 const filterChip=L.controls['picker-filter'];
 if(filterChip){
  const [x,y,w,h]=filterChip,hot=state.hover==='picker-filter'||state.focus==='picker-filter';
  const activeFilter=Boolean(state.filterCount);
  roundRectChip(ctx,x,y,w,h,3,activeFilter?active:hot?(flat?NODE_CHROME.blue:'#dfeaff'):white,flat?nodeInk:active);
  const label='FILTER'+(activeFilter?' '+state.filterCount:'');
  const color=activeFilter?white:flat?nodeInk:hot?active:ink;
  // Funnel icon + label.
  ctx.save();ctx.fillStyle=color;
  const fy=y+h/2;
  ctx.fillRect(x+8,fy-6,16,3);ctx.fillRect(x+11,fy-1,10,3);ctx.fillRect(x+14,fy+4,4,3);
  ctx.restore();
  if(flat)nodeLabel(ctx,label,x+28,y+h/2,9.5,w-32,'left',color);
  else text(ctx,label,x+28,y+h/2,9.5,w-32,'left',color);
  if(state.focus==='picker-filter')focus(ctx,x,y,w,h);
 }
 // Pack manager chip in the left rail (2026-12-23 voice decision): the
 // Pack manager was reachable only via Settings; this chip opens the same
 // showPacks view from songs or difficulty.
 const packChip=L.controls['picker-packs'];
 if(packChip){
  const [x,y,w,h]=packChip,hot=state.hover==='picker-packs'||state.focus==='picker-packs';
  roundRectChip(ctx,x,y,w,h,3,hot?(flat?NODE_CHROME.blue:'#dfeaff'):white,flat?nodeInk:active);
  const color=flat?nodeInk:hot?active:ink;
  // Stack icon + label.
  ctx.save();ctx.strokeStyle=color;ctx.lineWidth=1.5;
  const py=y+h/2;
  ctx.strokeRect(x+8,py-7,14,10);ctx.strokeRect(x+11,py-3,14,10);
  ctx.restore();
  if(flat)nodeLabel(ctx,'PACK',x+28,y+h/2,9.5,w-32,'left',color);
  else text(ctx,'PACK',x+28,y+h/2,9.5,w-32,'left',color);
  if(state.focus==='picker-packs')focus(ctx,x,y,w,h);
 }

 const [railStart,railHeight]=L.rail;
 if(railHeight>0){
  const x=right+10;
  ctx.fillStyle=white;ctx.fillRect(x-4,railStart,8,railHeight);
  ctx.fillStyle=side;ctx.fillRect(x-2,railStart+2,4,railHeight-4);
  const total=state.rows.length*ROW;
  const viewport=listBottom-top;
  if(total>viewport){
   const length=Math.max(12,railHeight*viewport/total);
   ctx.fillStyle=active;ctx.fillRect(x-2,railStart+(railHeight-length)*state.scroll/Math.max(1,total-viewport),4,length);
  }
  text(ctx,'▲',x,railStart-10,9,18,'center');text(ctx,'▼',x,listBottom-10,9,18,'center');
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
// ---------------------------------------------------------------------------
// Unified FILTER overlay. Everything visible is drawn on the picker Canvas;
// the DOM layer only holds transparent native controls (same pattern as the
// picker rows and settings panels) so taps, scrolling and screen readers work.
// ---------------------------------------------------------------------------
export const FILTER_PALETTE={scrim:'#17153b70',white:'#ffffff',blue:'#aaccff',active:'#6666ff',ink:'#25324d',side:'#aaaaaa',pale:'#e6efff',hover:'#dfeaff'};
const FILTER_PAD=14,FILTER_HEAD=42,FILTER_FOOT=50,FILTER_ROW=30,FILTER_ROW_GAP=4,FILTER_CHIP=26,FILTER_CHIP_GAP=6,FILTER_SECTION=26;
function filterTextWidth(label,size){return Array.from(String(label)).reduce((sum,ch)=>sum+(ch.charCodeAt(0)>0x2e7f?size:size*0.72),0);}
export function filterScene(L,model={},scroll=0){
 const width=Math.max(0,L.width),height=Math.max(0,L.height);
 const panelW=width;
 const innerW=panelW-FILTER_PAD*2;
 const content=[];let y=4;
 for(const section of model.sections??[]){
  const head={kind:'heading',id:'sec-'+section.id,label:section.label??'',y,height:FILTER_SECTION};
  content.push(head);y+=FILTER_SECTION;
  const items=section.items??[];
  if(section.kind==='check'){
   for(const item of items){
    const row={kind:'check',group:section.id,id:String(item.value??item.id),label:item.label??'',checked:Boolean(item.checked),rect:[0,y,innerW,FILTER_ROW]};
    content.push(row);y+=FILTER_ROW+FILTER_ROW_GAP;
   }
  }else{
   let x=0,rowH=FILTER_CHIP;
   for(const item of items){
    const label=item.label??'',w=Math.min(innerW,Math.max(46,Math.round(filterTextWidth(label,10)+20)));
    if(x>0&&x+w>innerW){x=0;y+=rowH+FILTER_CHIP_GAP;}
    content.push({kind:'chip',group:section.id,id:String(item.value??item.id),label,checked:Boolean(item.checked),rect:[x,y,w,rowH]});
    x+=w+FILTER_CHIP_GAP;
   }
   y+=FILTER_CHIP+FILTER_CHIP_GAP;
  }
  y+=6;
 }
 const contentHeight=Math.max(1,y+4);
 const panelX=0,panelY=0,panelH=height;
 const bodyH=Math.max(1,height-FILTER_HEAD-FILTER_FOOT);
 const header=[panelX,panelY,panelW,FILTER_HEAD];
 const close=[panelX+panelW-42,panelY+6,34,30];
 const viewport=[panelX+FILTER_PAD,panelY+FILTER_HEAD,innerW,bodyH];
 const footerY=panelY+FILTER_HEAD+bodyH;
 const footer=[];
 const names=model.footer??[{id:'clear',label:'クリア'},{id:'cancel',label:'戻る'},{id:'apply',label:'適用'}];
 let fx=panelX+panelW-FILTER_PAD;
 for(const button of [...names].reverse()){
  const w=Math.min(96,Math.max(56,Math.round(filterTextWidth(button.label,10)+26)));
  fx-=w;
  footer.unshift({...button,rect:[fx,footerY+9,w,32]});
  fx-=8;
 }
 const items=content.filter(o=>o.rect);
 for(const o of items)o.drawRect=[viewport[0]+o.rect[0],viewport[1]+o.rect[1]-scroll,o.rect[2],o.rect[3]];
 return {panel:[panelX,panelY,panelW,panelH],header,close,viewport,content,items,footer,contentHeight,bodyH,headerHeight:FILTER_HEAD,footerY,height,width};
}
function drawFilterCheck(ctx,x,y,size,checked,color){
 ctx.save();
 ctx.fillStyle=checked?color:'#ffffff';ctx.strokeStyle=checked?color:FILTER_PALETTE.ink;ctx.lineWidth=2;
 ctx.beginPath();ctx.rect(x+1,y+1,size-2,size-2);ctx.fill();ctx.stroke();
 if(checked){
  ctx.strokeStyle='#ffffff';ctx.lineWidth=2.4;ctx.lineCap='square';ctx.lineJoin='miter';
  ctx.beginPath();ctx.moveTo(x+size*.22,y+size*.52);ctx.lineTo(x+size*.44,y+size*.74);ctx.lineTo(x+size*.80,y+size*.28);ctx.stroke();
 }
 ctx.restore();
}
export function drawFilterOverlay(ctx,L,model={},scene,{hoverId=null,focusId=null,scroll=0}={}){
 const S=scene??filterScene(L,model,0);
 const flat=model.uiStyle==='nodenote';
 const text=flat?nodeLabel:drawStageText;
 const {scrim,white,blue,active,ink,side,pale,hover}=FILTER_PALETTE;
 ctx.save();
 ctx.fillStyle=scrim;ctx.fillRect(0,0,L.width,L.height);
 const [px,py,pw,ph]=S.panel;
 ctx.fillStyle=white;ctx.fillRect(px,py,pw,ph);
 ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.strokeRect(px+1,py+1,pw-2,ph-2);
 // Header bar + title + close mark. WS4: the flat skin uses the dark
 // NODENOTE header band instead of the blue bar.
 const [hx,hy,hw,hh]=S.header;
 ctx.fillStyle=flat?NODE_CHROME.ink:active;ctx.fillRect(hx+1,hy+1,hw-2,hh-1);
 text(ctx,model.title??'FILTER',hx+15,hy+hh/2+1,12,hw-66,'left',white);
 const [cx,cy,cw,ch]=S.close;
 const closeHot=hoverId==='close'||focusId==='picker-filter-close';
 if(closeHot){ctx.fillStyle='#ffffff33';ctx.fillRect(cx,cy,cw,ch);}
 ctx.strokeStyle=white;ctx.lineWidth=2.6;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(cx+cw/2-6,cy+ch/2-6);ctx.lineTo(cx+cw/2+6,cy+ch/2+6);
 ctx.moveTo(cx+cw/2+6,cy+ch/2-6);ctx.lineTo(cx+cw/2-6,cy+ch/2+6);ctx.stroke();
 // Scrollable body.
 const [vx,vy,vw,vh]=S.viewport;
 ctx.save();ctx.beginPath();ctx.rect(vx-2,vy,vw+4,vh);ctx.clip();
 for(const item of S.content){
  if(item.kind==='heading'){
   // item.y is in lane coordinates; the viewport starts at lane y=0.
   const yy=vy+item.y-scroll;
   if(yy+item.height<vy||yy>vy+vh)continue;
   const label=String(item.label);
   text(ctx,label,vx+2,yy+13,9.5,Math.max(10,vw-8),'left',active);
   const lx2=vx+6+filterTextWidth(label,9.5)+8;
   if(lx2<vx+vw-4){ctx.strokeStyle=blue;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(lx2,yy+13);ctx.lineTo(vx+vw-2,yy+13);ctx.stroke();}
   continue;
  }
  const [ix,iy,iw,ih]=item.drawRect;
  if(iy+ih<vy-2||iy>vy+vh+2)continue;
  const isHover=hoverId===item.group+'|'+item.id,focused=focusId==='item|'+item.group+'|'+item.id;
  if(item.kind==='check'){
   if(isHover||focused){ctx.fillStyle=hover;ctx.fillRect(ix,iy,iw,ih);}
   drawFilterCheck(ctx,ix+6,iy+(ih-17)/2,17,item.checked,active);
   text(ctx,item.label,ix+32,iy+ih/2+0.5,11,iw-40,'left',ink);
   if(focused)focus(ctx,ix,iy,iw,ih);
  }else{
   const [x,y,w,h]=[ix,iy,iw,ih];
   ctx.beginPath();ctx.roundRect(x,y,w,h,flat?0:4);
   ctx.fillStyle=item.checked?active:isHover?hover:pale;ctx.fill();
   if(item.checked){ctx.fillStyle=active;ctx.fill();}
   text(ctx,item.label,x+w/2,y+h/2+0.5,10,w-12,'center',item.checked?white:ink);
   if(focused){ctx.strokeStyle=active;ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(x+1,y+1,w-2,h-2,4);ctx.stroke();}
  }
 }
 ctx.restore();
 // Footer actions (Re:LASER pills). WS4: the flat skin uses the #88ddff
 // apply button with ink text and grey secondary buttons.
 for(const button of S.footer){
  const [x,y,w,h]=button.rect,hot=hoverId==='footer|'+button.id||focusId==='picker-filter-'+button.id;
  ctx.beginPath();ctx.roundRect(x,y,w,h,flat?0:h/2);
  ctx.fillStyle=flat?(button.id==='apply'?(hot?'#a8e4ff':NODE_CHROME.active):(hot?NODE_CHROME.blue:NODE_CHROME.side))
   :button.id==='apply'?(hot?'#7a7aff':active):(hot?active:blue);ctx.fill();
  text(ctx,button.label,x+w/2,y+h/2+0.5,10,w-12,'center',flat&&button.id==='apply'?NODE_CHROME.ink:white);
  if(focusId==='picker-filter-'+button.id)focus(ctx,x,y,w,h);
 }
 ctx.restore();
}
function ensureFilterLayer(root){
 let layer=root.querySelector('#picker-filter-layer');
 if(layer)return layer;
 layer=document.createElement('div');
 layer.id='picker-filter-layer';layer.className='pick-filter-layer';layer.hidden=true;
 layer.setAttribute('role','region');layer.setAttribute('aria-label','FILTER');
 layer.innerHTML='<div id="picker-filter-scroll" class="pick-filter-scroll"><div id="picker-filter-lane" class="pick-filter-lane"></div></div>'+
  '<button id="picker-filter-close" type="button" aria-label="絞り込みを閉じる"></button>'+
  '<div id="picker-filter-actions"></div>';
 root.append(layer);
 return layer;
}
// ---------------------------------------------------------------------------
// Canvas info panel (2026-12-23 voice item 6). The i-mark dialog is drawn
// on the picker Canvas with the same fields and actions as openPickerInfo
// (title/BPM/offset, difficulty/level, duplicate, close, save, message).
// The Canvas panel owns its hit handling: the footer buttons and the close
// mark are hit-tested from pointer coordinates (pickerInfoHit), no
// transparent HTML buttons. Text entry follows the NODENOTE search
// precedent: the Canvas draws the field chrome, a transparent input owns
// the text (and shows it — background transparent, ink text).
// ---------------------------------------------------------------------------
export const PICKER_INFO_HEAD=40,PICKER_INFO_FOOT=50,PICKER_INFO_PAD=14,
 PICKER_INFO_LABEL=16,PICKER_INFO_FIELD=36,PICKER_INFO_GAP=8,PICKER_INFO_MSG=20;
export function pickerInfoScene(L,model={},scroll=0){
 const width=Math.max(0,L.width),height=Math.max(0,L.height);
 const panelW=Math.min(Math.max(240,width-24),410);
 const innerW=panelW-PICKER_INFO_PAD*2;
 const fields=(model.fields??[]).map((field,index)=>{
  const y=4+index*(PICKER_INFO_LABEL+PICKER_INFO_FIELD+PICKER_INFO_GAP);
  return {id:String(field.id),label:field.label??'',
   labelRect:[0,y,innerW,PICKER_INFO_LABEL],
   inputRect:[0,y+PICKER_INFO_LABEL,innerW,PICKER_INFO_FIELD],
   rect:[0,y,innerW,PICKER_INFO_LABEL+PICKER_INFO_FIELD]};
 });
 const messageY=4+fields.length*(PICKER_INFO_LABEL+PICKER_INFO_FIELD+PICKER_INFO_GAP);
 const contentHeight=Math.max(1,messageY+PICKER_INFO_MSG+4);
 const headH=PICKER_INFO_HEAD,footH=PICKER_INFO_FOOT;
 const maxBody=Math.max(80,Math.min(height-24-headH-footH,560-headH-footH));
 const bodyH=Math.min(contentHeight,maxBody);
 const panelH=headH+bodyH+footH;
 const panelX=Math.round((width-panelW)/2);
 const panelY=Math.max(8,Math.min(height-panelH-8,Math.round((height-panelH)*0.42)));
 const header=[panelX,panelY,panelW,headH];
 const close=[panelX+panelW-40,panelY+5,32,30];
 const viewport=[panelX+PICKER_INFO_PAD,panelY+headH,innerW,bodyH];
 const messageRect=[0,messageY,innerW,PICKER_INFO_MSG];
 const footerY=panelY+headH+bodyH;
 const footer=[];
 const buttons=[
  {id:'duplicate',label:model.duplicateLabel??'複製',align:'left'},
  {id:'cancel',label:'閉じる',align:'right'},
  {id:'save',label:'保存',align:'right',primary:true},
 ];
 let rx=panelX+panelW-PICKER_INFO_PAD;
 for(const button of [...buttons].reverse()){
  if(button.align!=='right')continue;
  const w=Math.min(120,Math.max(58,Math.round(filterTextWidth(button.label,10)+28)));
  rx-=w;footer.unshift({...button,rect:[rx,footerY+9,w,32]});rx-=8;
 }
 let lx=panelX+PICKER_INFO_PAD;
 for(const button of buttons){
  if(button.align!=='left')continue;
  const w=Math.min(140,Math.max(58,Math.round(filterTextWidth(button.label,10)+28)));
  footer.unshift({...button,rect:[lx,footerY+9,w,32]});lx+=w+8;
 }
 const drawRect=([x,y,w,h])=>[viewport[0]+x,viewport[1]+y-scroll,w,h];
 for(const field of fields){
  field.drawLabel=drawRect(field.labelRect);
  field.drawInput=drawRect(field.inputRect);
 }
 const message={text:model.message??'',drawRect:drawRect(messageRect)};
 return {panel:[panelX,panelY,panelW,panelH],header,close,viewport,fields,message,footer,
  contentHeight,bodyH,scroll};
}
export function pickerInfoHit(scene,x,y){
 if(!scene)return null;
 const inside=([rx,ry,rw,rh])=>x>=rx&&x<rx+rw&&y>=ry&&y<ry+rh;
 const [cx,cy,cw,ch]=scene.close;
 if(inside(scene.close))return {type:'action',id:'close'};
 for(const button of scene.footer)if(inside(button.rect))return {type:'action',id:button.id};
 for(const field of scene.fields)if(inside(field.drawInput))return {type:'field',id:field.id};
 const [px,py,pw,ph]=scene.panel;
 if(inside(scene.panel))return {type:'panel'};
 return null;
}
export function drawPickerInfoOverlay(ctx,L,model={},scene,{hover=null,focus=null}={}){
 const S=scene??pickerInfoScene(L,model,0);
 const flat=model.uiStyle==='nodenote';
 const text=flat?nodeLabel:drawStageText;
 const {scrim,white,blue,active,ink,side,pale,hover:hov}=FILTER_PALETTE;
 ctx.save();
 ctx.fillStyle=scrim;ctx.fillRect(0,0,L.width,L.height);
 const [px,py,pw,ph]=S.panel;
 ctx.fillStyle=white;ctx.fillRect(px,py,pw,ph);
 ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.strokeRect(px+1,py+1,pw-2,ph-2);
 const [hx,hy,hw,hh]=S.header;
 ctx.fillStyle=flat?NODE_CHROME.ink:active;ctx.fillRect(hx+1,hy+1,hw-2,hh-1);
 text(ctx,model.title??'',hx+15,hy+hh/2+1,12,hw-62,'left',white);
 const [cx,cy,cw,ch]=S.close;
 const closeHot=hover==='close'||focus==='close';
 if(closeHot){ctx.fillStyle='#ffffff33';ctx.fillRect(cx,cy,cw,ch);}
 ctx.strokeStyle=white;ctx.lineWidth=2.6;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(cx+cw/2-6,cy+ch/2-6);ctx.lineTo(cx+cw/2+6,cy+ch/2+6);
 ctx.moveTo(cx+cw/2+6,cy+ch/2-6);ctx.lineTo(cx+cw/2-6,cy+ch/2+6);ctx.stroke();
 const [vx,vy,vw,vh]=S.viewport;
 ctx.save();ctx.beginPath();ctx.rect(vx-2,vy,vw+4,vh);ctx.clip();
 for(const field of S.fields){
  const [lx,ly,lw,lh]=field.drawLabel;
  if(ly+lh>=vy-2&&ly<=vy+vh+2)text(ctx,field.label,lx,ly+lh/2+0.5,10,lw,'left',ink);
  const [ix,iy,iw,ih]=field.drawInput;
  if(iy+ih<vy-2||iy>vy+vh+2)continue;
  const focused=focus==='field|'+field.id,hot=hover==='field|'+field.id;
  ctx.fillStyle=hot?hov:white;ctx.fillRect(ix,iy,iw,ih);
  ctx.strokeStyle=focused?active:ink;ctx.lineWidth=focused?2:1.2;
  ctx.strokeRect(ix+0.5,iy+0.5,iw-1,ih-1);
 }
 const [mx,my,mw,mh]=S.message.drawRect;
 if(S.message.text&&my+mh>=vy-2&&my<=vy+vh+2)
  text(ctx,S.message.text,mx,my+mh/2+0.5,9.5,mw,'left','#c0392b');
 ctx.restore();
 for(const button of S.footer){
  const [x,y,w,h]=button.rect,key='action|'+button.id,
   hot=hover===key||focus===key;
  ctx.beginPath();ctx.roundRect(x,y,w,h,flat?0:h/2);
  ctx.fillStyle=flat?(button.primary?(hot?'#a8e4ff':NODE_CHROME.active):(hot?NODE_CHROME.blue:NODE_CHROME.side))
   :button.primary?(hot?'#7a7aff':active):(hot?active:blue);ctx.fill();
  text(ctx,button.label,x+w/2,y+h/2+0.5,10,w-12,'center',
   flat&&button.primary?NODE_CHROME.ink:white);
  if(focus===key){ctx.strokeStyle=active;ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(x+1,y+1,w-2,h-2,4);ctx.stroke();}
 }
 ctx.restore();
}
export function mountPickerStage(root,canvas,getWasm,options={}){
 const ctx=canvas.getContext('2d',{alpha:false}), list=root.querySelector('#pick-list');
 if(!ctx||!list)return;
 let pending=false,hover=null,dragging=false,entered=null,exiting=null,adjacent=null,layout=null;
 let titleLanding=null,hasLandedFromTitle=false,editorArtRequested=false;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const elements=Object.fromEntries([...root.querySelectorAll('button[id], input[id]')].map(el=>[el.id,el]));
 const filterOptions=options.filter??null;
 const filterLayer=filterOptions?ensureFilterLayer(root):null;
 const filterScroller=filterLayer?.querySelector('#picker-filter-scroll'),filterLane=filterLayer?.querySelector('#picker-filter-lane'),filterActions=filterLayer?.querySelector('#picker-filter-actions');
 let filterShown=false;
 const filterListeners=filterLayer?(()=>{
  const close=filterLayer.querySelector('#picker-filter-close');
  close.addEventListener('click',()=>filterOptions.onCancel?.());
  filterScroller.addEventListener('scroll',queue,{passive:true});
  return true;
 })():false;
 // Canvas info panel (2026-12-23 voice item 6): the layer is static markup
 // in index.html; the stage draws the panel, positions the field inputs
 // over the drawn fields, and owns the footer/close hit handling. The
 // inputs stay real (transparent background, visible ink text) so keyboard
 // entry and assistive tech keep working.
 const infoOptions=options.info??null;
 const infoLayer=infoOptions?root.querySelector('#picker-info-layer'):null;
 const infoScroller=infoLayer?.querySelector('#picker-info-scroll');
 const infoFields=infoLayer?.querySelector('#picker-info-fields');
 let infoShown=false,infoSceneNow=null,infoHover=null,infoFocus=null;
 let lastInfoSx=null,lastInfoSy=null,lastInfoFirst=null;
 const infoPoint=e=>{
  if(!layout)return null;
  const rect=root.getBoundingClientRect();
  return {x:(e.clientX-rect.left-layout.px)/layout.sx,y:(e.clientY-rect.top-layout.py)/layout.sy};
 };
 const infoActivate=hit=>{
  if(!hit||hit.type!=='action')return;
  if(hit.id==='save')infoOptions.onSave?.();
  else if(hit.id==='duplicate')infoOptions.onDuplicate?.();
  else infoOptions.onCancel?.();
 };
 const infoListeners=infoLayer?(()=>{
  infoScroller.addEventListener('scroll',queue,{passive:true});
  infoLayer.addEventListener('pointermove',e=>{
   if(e.pointerType!=='mouse')return;
   const point=infoPoint(e);
   let next=null;
   if(point){
    if(e.target.closest('input'))next='field|'+e.target.id;
    else{const hit=infoSceneNow?pickerInfoHit(infoSceneNow,point.x,point.y):null;
     if(hit?.type==='action')next='action|'+hit.id;
     else if(hit?.type==='field')next='field|'+hit.id;}
   }
   if(next!==infoHover){infoHover=next;queue();}
  });
  infoLayer.addEventListener('pointerleave',()=>{if(infoHover){infoHover=null;queue();}});
  infoLayer.addEventListener('click',e=>{
   if(e.target.closest('input'))return;
   const point=infoPoint(e);
   if(!point||!infoSceneNow)return;
   const hit=pickerInfoHit(infoSceneNow,point.x,point.y);
   if(hit?.type==='action'){infoFocus='action|'+hit.id;infoActivate(hit);}
   else if(hit?.type==='field'){const input=infoFields?.querySelector('#'+hit.id);input?.focus({preventScroll:true});}
  });
  infoLayer.addEventListener('focusin',e=>{
   if(e.target.closest('input')&&infoFocus!=='field|'+e.target.id){infoFocus='field|'+e.target.id;queue();}
  });
  infoLayer.addEventListener('keydown',e=>{
   const model=infoOptions?.getModel?.();
   if(!model||e.defaultPrevented)return;
   const order=['action|close',...model.fields.map(f=>'field|'+f.id),'action|duplicate','action|cancel','action|save'];
   if(e.key==='Tab'){
    e.preventDefault();e.stopPropagation();
    const at=order.indexOf(infoFocus);
    const next=order[(at<0?0:at+(e.shiftKey?-1:1)+order.length)%order.length];
    infoFocus=next;queue();
    if(next.startsWith('field|'))infoFields?.querySelector('#'+next.slice(6))?.focus({preventScroll:true});
    else infoLayer.focus({preventScroll:true});
    return;
   }
   if(e.key==='Enter'&&!e.repeat){
    e.preventDefault();e.stopPropagation();
    if(infoFocus?.startsWith('action|'))infoActivate({type:'action',id:infoFocus.slice(7)});
    else infoOptions.onSave?.();
    return;
   }
   if(e.key===' '&&infoFocus?.startsWith('action|')){
    e.preventDefault();e.stopPropagation();
    infoActivate({type:'action',id:infoFocus.slice(7)});
   }
  });
  return true;
 })():false;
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
  if(titleLanding&&phase!==titleLanding.phase)finishTitleLanding();
  if(!['songs','difficulty','packs'].includes(phase))return;
  if(phase!=='packs'&&!editorArtRequested){editorArtRequested=true;loadEditorArt().then(queue);}
  const L=layout=pickerLayout(w,h,document.body.dataset.screenMode,phase,root.dataset.all==='true',document.body.dataset.uiStyle);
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
  const coarse=window.matchMedia('(pointer: coarse)').matches;
  const place=(el,[x,y,bw,bh])=>{
   if(!el)return;
   let left=L.px+x*L.sx,top=L.py+y*L.sy,width=bw*L.sx,height=bh*L.sy;
   // AUTO / history stay at their authored visual size; only the transparent
   // hit target expands to the 44px touch minimum on coarse pointers. The
   // rail chips (FILTER / sort / Pack) expand the same way, but only when
   // their visual rect is roomy (32 tall) — in short stages the rail gaps
   // are too tight for a centred 44px target each.
   if(coarse&&((el.id==='picker-auto'||el.id==='picker-replay-history')||
    (bh>=28&&(el.id==='picker-filter'||el.id==='picker-sort-type'||el.id==='picker-sort-order'||el.id==='picker-packs')))){
    const min=44;
    if(width<min){left-=(min-width)/2;width=min;}
    if(height<min){top-=(min-height)/2;height=min;}
   }
   const s=el.style;for(const [k,v] of Object.entries({left,top,width,height})){
    const px=v+'px';if(s[k]!==px)s[k]=px;
   }
  };
  place(list,L.rows);
  if(document.body.dataset.uiStyle==='nodenote'&&(L.isSongs||L.isDifficulty)){
   for(const [name,raised] of [['--nn-card-idle',false],['--nn-card-active',true]]){
    const clip=nodeCardClip(nodeCardShape(L.rows[2],raised),L.sx,L.sy);
    if(list.style.getPropertyValue(name)!==clip)list.style.setProperty(name,clip);
   }
  }
  place(rail,[L.right,L.railTop,20,L.height-L.railTop]);
  for(const [id,r] of Object.entries(L.controls))place(elements[id],r);
  // History and AUTO leave the rail on difficulty (the header bar covers
  // their band); hide their hit regions there so no invisible control
  // keeps receiving taps under the header.
  for(const id of ['picker-auto','picker-replay-history']){
   const el=elements[id];if(el)el.hidden=!L.controls[id];
  }
  // The i-mark hit region follows the Canvas mark in stage units
  // (2026-12-23 voice item 5): the old fixed 56×44 CSS px box drifted
  // from the drawn 24×30-unit chip as the stage scale grew — in landscape
  // it sat ~50px left of the visible mark, so tapping the mark did
  // nothing. The hit box stays centred on the mark centre (stage
  // right−32) and keeps the 44px touch minimum. It only depends on the
  // stage scale and the row set, so it is repositioned when either changes.
  if(lastInfoSx!==L.sx||lastInfoSy!==L.sy||lastInfoFirst!==list.firstElementChild){
   lastInfoSx=L.sx;lastInfoSy=L.sy;lastInfoFirst=list.firstElementChild;
   const wpx=Math.max(24*L.sx,44),hpx=Math.max(30*L.sy,44);
   const cx=(L.rows[2]-32)*L.sx,cy=30*L.sy;
   for(const mark of list.querySelectorAll?.('.pick-info')??[]){
    Object.assign(mark.style,{left:(cx-wpx/2)+'px',top:(cy-hpx/2)+'px',
     width:wpx+'px',height:hpx+'px',right:'auto'});
   }
  }
  // WS4: the NODENOTE search input lives only on the select screens.
  // Its value stays in sync with the app's query; the Canvas draws the
  // field chrome, the input owns the text.
  const searchEl=elements['picker-search'];
  if(searchEl){
   const show=Boolean(L.controls['picker-search']);
   if(searchEl.hidden!==!show)searchEl.hidden=!show;
   if(show){
    const query=options.search?.getQuery?.()??'';
    if(searchEl.value!==query)searchEl.value=query;
   }
  }
  const pitch=ROW*L.sy+'px';if(list.style.getPropertyValue('--pick-pitch')!==pitch)list.style.setProperty('--pick-pitch',pitch);
  const buttons=[...list.children];
  const selection=document.activeElement?.matches(':focus-visible')?document.activeElement:null;
  // Unified FILTER overlay: sync transparent native controls and draw the
  // panel on the same Canvas after the picker scene.
  const filterModel=filterOptions?.getModel?.();
  const filterNow=Boolean(filterModel?.open);
  let filterSceneNow=null,filterHoverId=null,filterFocusId=null,filterScroll=0;
  if(filterLayer){
   if(filterLayer.hidden===filterNow){
    filterLayer.hidden=!filterNow;
    for(const child of root.children)if(child!==filterLayer&&child!==canvas)child.inert=filterNow;
   }
   if(filterNow){
    filterLayer.setAttribute('aria-label',filterModel.title??'FILTER');
    filterSceneNow=filterScene(L,filterModel,0);
    filterScroll=filterScroller.scrollTop/L.sy;
    filterSceneNow=filterScene(L,filterModel,filterScroll);
    place(filterScroller,filterSceneNow.viewport);
    filterLane.style.height=filterSceneNow.contentHeight*L.sy+'px';
    filterLane.style.width=filterSceneNow.viewport[2]*L.sx+'px';
    const old=new Map([...filterLane.children].map(el=>[el.dataset.filterKey,el]));
    const keys=new Set();
    for(const item of filterSceneNow.items){
     const key=item.group+'|'+item.id;keys.add(key);
     let el=old.get(key);
     if(!el){
      el=document.createElement('button');el.type='button';el.dataset.filterKey=key;el.dataset.filterGroup=item.group;el.dataset.filterValue=item.id;
      el.addEventListener('click',()=>{if(filterOptions.onToggle)filterOptions.onToggle(el.dataset.filterGroup,el.dataset.filterValue);});
      filterLane.append(el);
     }
     el.setAttribute('role','checkbox');el.setAttribute('aria-checked',String(item.checked));el.setAttribute('aria-label',item.label);
     const [x,y,bw,bh]=item.rect;
     Object.assign(el.style,{left:x*L.sx+'px',top:y*L.sy+'px',width:bw*L.sx+'px',height:bh*L.sy+'px'});
    }
    for(const [key,el] of old)if(!keys.has(key))el.remove();
    const oldActions=new Map([...filterActions.children].map(el=>[el.dataset.filterAction,el])),actionKeys=new Set();
    for(const button of filterSceneNow.footer){
     actionKeys.add(button.id);
     let el=oldActions.get(button.id);
     if(!el){
      el=document.createElement('button');el.type='button';el.id='picker-filter-'+button.id;el.dataset.filterAction=button.id;
      el.addEventListener('click',()=>{if(button.id==='clear')filterOptions.onClear?.();else if(button.id==='cancel')filterOptions.onCancel?.();else if(button.id==='apply')filterOptions.onApply?.();});
      filterActions.append(el);
     }
     el.setAttribute('aria-label',button.label);
     place(el,button.rect);
    }
    for(const [key,el] of oldActions)if(!actionKeys.has(key))el.remove();
    place(filterLayer.querySelector('#picker-filter-close'),filterSceneNow.close);
    if(!filterShown){
     filterShown=true;filterScroller.scrollTop=0;
     const first=filterLane.querySelector('button')??filterActions.querySelector('button');
     first?.focus({preventScroll:true});
    }
    if(hover?.closest?.('#picker-filter-layer')){
     if(hover.dataset.filterKey)filterHoverId=hover.dataset.filterKey;
     else if(hover.dataset.filterAction)filterHoverId='footer|'+hover.dataset.filterAction;
     else if(hover.id==='picker-filter-close')filterHoverId='close';
    }
    const active=document.activeElement;
    if(active?.dataset?.filterKey)filterFocusId='item|'+active.dataset.filterKey;
    else if(active?.id)filterFocusId=active.id;
   }else if(filterShown){
    filterShown=false;
    elements['picker-filter']?.focus?.({preventScroll:true});
   }
  }
  // Canvas info panel (2026-12-23 voice item 6): sync the layer and the
  // field inputs with the model, and draw the panel on the same Canvas
  // after the picker scene. The scroller mirrors the FILTER pattern: the
  // lane holds the inputs at content coordinates, the Canvas draws the
  // fields at viewport coordinates minus the scroll.
  const infoModel=infoOptions?.getModel?.();
  const infoNow=Boolean(infoModel);
  let infoHoverId=null,infoFocusId=null;
  if(infoLayer){
   if(infoLayer.hidden===infoNow){
    infoLayer.hidden=!infoNow;
    for(const child of root.children)if(child!==infoLayer&&child!==canvas)child.inert=infoNow;
   }
   if(infoNow){
    infoLayer.setAttribute('aria-label',infoModel.title??'');
    if(!infoShown){infoShown=true;infoScroller.scrollTop=0;
     // openPickerInfo focuses the first input in a microtask, and the
     // focusin already recorded it — but this redraw runs after that
     // microtask, so resetting to null here would lose it and the first
     // Tab would jump to Close instead of the next field. Seed the
     // focus to the field that actually has it.
     infoFocus=infoModel.fields[0]?'field|'+infoModel.fields[0].id:null;}
    const scroll=infoScroller.scrollTop/L.sy;
    infoSceneNow=pickerInfoScene(L,infoModel,scroll);
    place(infoScroller,infoSceneNow.viewport);
    infoFields.style.height=infoSceneNow.contentHeight*L.sy+'px';
    infoFields.style.width=infoSceneNow.viewport[2]*L.sx+'px';
    for(const field of infoSceneNow.fields){
     const input=infoFields.querySelector('#'+field.id);
     if(!input)continue;
     const [x,y,w,h]=field.inputRect;
     Object.assign(input.style,{left:x*L.sx+'px',top:y*L.sy+'px',
      width:w*L.sx+'px',height:h*L.sy+'px',
      fontSize:Math.max(13,Math.round(13*L.sy))+'px',
      padding:'0 '+Math.round(8*L.sx)+'px'});
    }
    for(const button of infoSceneNow.footer)
     infoLayer.dataset['action'+button.id[0].toUpperCase()+button.id.slice(1)]=button.rect.join(',');
    infoLayer.dataset.actionClose=infoSceneNow.close.join(',');
    infoLayer.dataset.focus=infoFocus??'';
    infoHoverId=infoHover;infoFocusId=infoFocus;
   }else if(infoShown){
    infoShown=false;infoSceneNow=null;infoHover=null;infoFocus=null;
   }
  }
  setStageTextMode(ctx,document.body.dataset.screenMode);
  ctx.setTransform(dw/w,0,0,dh/h,0,0);
  ctx.fillStyle=PICK_COLORS.white;ctx.fillRect(0,0,w,h);
  ctx.translate(L.px,L.py);ctx.scale(L.sx,L.sy);
  const locked=Boolean(adjacent||exiting||returnMotion||titleLanding);
  if(!filterNow&&!infoNow)drawPicker(ctx,L,{rows:buttons.map(b=>({name:b.querySelector('.pick-name')?.textContent,level:b.querySelector('.pick-level strong')?.textContent,detail:b.querySelector('.pick-detail')?.textContent,record:b.dataset?.record,editId:b.dataset?.editId,info:Boolean(b.querySelector('.pick-info')),packageTitle:b.dataset?.packageTitle,groupSummary:b.dataset?.groupSummary,groupSource:b.dataset?.groupSource,groupByline:b.dataset?.groupByline,subline:b.dataset?.subline})),
   uiStyle:document.body.dataset.uiStyle,
   filterCount:+(elements['picker-filter']?.dataset.count??0),
   editMode:elements['picker-edit']&&!elements['picker-edit'].hidden?elements['picker-edit'].getAttribute('aria-pressed')==='true':null,
   offset:root.querySelector('#offset-readout').textContent,
   skipIntro:elements['picker-skip-intro']?.value,practice:elements['picker-practice']?.dataset.mode??'off',
   practiceLabel:elements['picker-practice']?.textContent?.replace(/^PRACTICE\s*/,''),
   autoPlay:elements['picker-auto']?.getAttribute('aria-pressed')==='true',
   sortType:elements['picker-sort-type']?.textContent,sortOrder:elements['picker-sort-order']?.textContent,
   headerTitle:root.querySelector('#pick-title')?.textContent??'',
   scroll:list.scrollTop/L.sy,selected:locked?-1:buttons.indexOf(selection),hovered:locked?-1:buttons.indexOf(hover),focus:locked||filterNow||infoNow?null:selection?.id,hover:locked||filterNow||infoNow?null:hover?.id,motion,exiting:adjacentFrame?.phase===0?adjacent?.chosen:exiting?.chosen});
  if(filterNow&&filterSceneNow){drawFilterOverlay(ctx,L,{...filterModel,uiStyle:document.body.dataset.uiStyle},filterSceneNow,{hoverId:filterHoverId,focusId:filterFocusId,scroll:filterScroll});}
  if(infoNow&&infoSceneNow){drawPickerInfoOverlay(ctx,L,{...infoModel,uiStyle:document.body.dataset.uiStyle},infoSceneNow,{hover:infoHoverId,focus:infoFocusId});}
  if(exiting&&(exitElapsed>=1000||reduced.matches))exiting.resolve(true);
 }
 function queue(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;redraw(true);});}}
 const observer=new MutationObserver(queue);
 observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','aria-pressed','data-mode','data-filter-version']});
 observer.observe(document.body,{attributes:true,attributeFilter:['data-phase','data-screen-mode','data-ui-style']});
 const size=new ResizeObserver(queue);size.observe(root);
 list.addEventListener('scroll',queue,{passive:true});
 function setHover(next){
  if(hover===next)return;
  if(hover?.parentElement===list)hover.classList.remove('pick-pointed');
  hover=next;
  if(next?.parentElement===list)next.classList.add('pick-pointed');
 }
 // WPE can retarget a physical tap in the cut-away corner to a nearby
 // button: even the synthesized click coordinates are shifted. Preserve the
 // unadjusted pointer hit, without cancelling scrolling, keyboard, or AT.
 let cardContact=null;
 const usesNodeCards=()=>document.body.dataset.uiStyle==='nodenote'&&
  ['songs','difficulty'].includes(document.body.dataset.phase);
 const physicalCard=e=>{
  const button=document.elementFromPoint(e.clientX,e.clientY)?.closest('button');
  return button?.parentElement===list?button:null;
 };
 root.addEventListener('pointerdown',e=>{
  cardContact=null;
  if(e.pointerType!=='mouse'&&hover){setHover(null);queue();}
  if(e.isPrimary&&e.pointerType==='touch'&&usesNodeCards()){
   cardContact={id:e.pointerId,start:physicalCard(e),end:null,endedAt:0};
  }
 },true);
 root.addEventListener('pointerup',e=>{
  if(cardContact?.id!==e.pointerId)return;
  cardContact.end=physicalCard(e);cardContact.endedAt=performance.now();
 },true);
 root.addEventListener('pointercancel',()=>{cardContact=null;},true);
 root.addEventListener('click',e=>{
  // WS4: the NODENOTE difficulty spanner opens the editor for the card
  // instead of playing it. The card under the pointer is hovered, so it
  // uses the raised shape (18-unit right shift).
  if(layout&&document.body.dataset.uiStyle==='nodenote'&&document.body.dataset.phase==='difficulty'){
   const editMode=elements['picker-edit']&&!elements['picker-edit'].hidden?elements['picker-edit'].getAttribute('aria-pressed')==='true':null;
   if(!editMode){
    const button=e.target.closest('button');
    if(button?.parentElement===list){
     const index=buttons.indexOf(button);
     const rect=root.getBoundingClientRect();
     const x=(e.clientX-rect.left-layout.px)/layout.sx,y=(e.clientY-rect.top-layout.py)/layout.sy;
     const rowY=layout.first+index*ROW-list.scrollTop/layout.sy;
     const cardRight=layout.rows[0]+nodeCardShape(layout.rows[2],true)[1][0];
     const [zx,zy,zw,zh]=nodeSpannerZone(layout.rows[0],cardRight,rowY);
     if(x>=zx&&x<zx+zw&&y>=zy&&y<zy+zh){e.preventDefault();e.stopImmediatePropagation();options.onSpanner?.(button);return;}
    }
   }
  }
  const touch=cardContact;cardContact=null;
  if(!touch?.endedAt||performance.now()-touch.endedAt>1000||!e.detail||!usesNodeCards())return;
  const row=e.target.closest('button');
  if(row?.parentElement===list&&(touch.start!==row||touch.end!==row)){
   e.preventDefault();e.stopImmediatePropagation();
  }
 },true);
 root.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse')return;
  const next=e.target.closest('button');if(next!==hover){setHover(next);queue();}
 });
 root.addEventListener('pointerleave',()=>{setHover(null);queue();});
 for(const type of ['focusin','focusout','input','change'])root.addEventListener(type,queue);
 elements['picker-search']?.addEventListener('input',()=>options.search?.onQuery?.(elements['picker-search'].value));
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
  // Focus restoration runs after the list scroll offset has been restored;
  // default focus scrolling would jump the new view back to the target.
  if(restoreFocus)focusTarget?.focus({preventScroll:true});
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
  if(from==='title'&&!hasLandedFromTitle){
   hasLandedFromTitle=true;
   const wasm=getWasm?.();
   if(!reduced.matches&&wasm?.pack_title_landing_frame){
    titleLanding={wasm,at:performance.now(),phase,focusTarget:null};
    root.inert=true;
   }
  }
  entered={phase,from,at:performance.now(),focusTarget:null};
  // A same-view EDIT toggle rebuilds the rows, not the stationary controls.
  // Retain only a live desktop pointer target that is genuinely still hovered.
  if(from!==null||!hover?.isConnected||!root.contains(hover)||!hover.matches(':hover'))setHover(null);
  if(from==='result'&&!reduced.matches)root.inert=true;
  redraw();
 };
 enter.resetTitleLanding=()=>{hasLandedFromTitle=false;};
 // The Canvas info panel model lives in app.mjs; opening/closing it only
 // mutates JS state, so app.mjs calls this to repaint the panel (and sync
 // the layer) instead of relying on a DOM mutation.
 enter.refreshInfo=()=>{queue();};
 enter.between=(to,chosen,switchView)=>{
  if(adjacent||exiting||titleLanding||entered?.from==='result')return true;
  const wasm=getWasm?.();
  if(reduced.matches||!wasm?.menu_route_frame)return false;
  if(entered&&pickerEntrance(entered.phase,entered.from,performance.now()-entered.at))return true;
  entered=null;setHover(null);root.inert=true;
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
  entered=null;setHover(null);root.inert=true;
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
