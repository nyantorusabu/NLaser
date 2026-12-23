import {
 parseEventRow,serializeEventRow,validateEventRow,parseColorInput,serializeColorToken,
 intToHexRgb,hsvToInt,intToHsv,round3Value,snapBeat,
} from './editor-model.mjs';
import {CRAFT_PARAM_DEFS,craftParamDef,craftDefaultParams,clampCraftParams,craftMapper,subdividePlan} from './nodenote-craft.mjs';
import {MOD_SOURCE_COUNT_LIMIT} from './mod-sources.mjs';
import {waveformPeaks,audioLoadLabel,waveformZoomWindow} from './editor-waveform.mjs';

// Bottom-sheet inspector (Stance A "Cascade-faithful").
//
// The inspector is a bottom sheet with three detents — peek, half, full —
// drawn entirely on one canvas. There is no DOM sync layer: no real
// <button>/<input> elements and no .editor-panel-scroll div. Canvas
// hit-testing, Canvas-managed scroll (natural touch direction: the
// content follows the finger; the wheel keeps its own direction) and
// Canvas text fields with a caret live here. The ONLY DOM input is one
// invisible <textarea> bridge for the rare text fields (song title,
// difficulty name, BPM/offset typed entry): a virtual keyboard cannot be
// opened without a real input element (research §N5).
//
// Stage contract (the stage owns the dock geometry; this module only
// reports detent changes):
// - When the detent changes, this module calls api.dockChanged(). The
//   stage should size the dock from panels.state().detent (see
//   sheetHeightForDetent) so the playfield is never hidden behind the
//   sheet. Until the stage wires that, detents render inside the fixed
//   dock bounds the stage passes via setBounds().
// - Optional stage api, all guarded with ?.: api.confirmTiming({bpm,
//   offset}), api.timingState() -> {confirmed, bpm, offset},
//   api.jumpToBeat(beat), api.getWaveform() -> {peaks, duration},
//   api.detectBpm(), api.copySelection(), api.pasteSelection(clip),
//   api.resnapNote(note). When an optional call is absent the sheet
//   falls back to the model (undoable) or omits the control.
// - panels.open('event', {type, index}) is kept for the grid-marker taps
//   the stage still makes: it opens the events sheet focused on that row.
//   There is no 'event' drill-down panel any more; event rows are edited
//   in place in the events sheet.
// - panels.open('timing') opens the timing-first sheet; the stage shows
//   it when nothing is selected and timing is not yet confirmed, and
//   from the top-bar BPM display afterwards.

const MOD_FORMATS=Object.freeze([
 ['sprite3','Sprite3 (.sprite3)'],
 ['tsmod','TSMod (.ts)'],
 ['rustlaser-ts','専用API (.ts)'],
]);

// Detents as fractions of the host (dock) height. Peek is ~25% of the
// editor area: identity + the one most-edited value + delete.
export const SHEET_DETENTS=Object.freeze({peek:0.25,half:0.55,full:1});
const DETENT_ORDER=Object.freeze(['peek','half','full']);
export function sheetHeightForDetent(detent,hostH,side){
 if(side&&side!=='bottom')return Math.max(0,hostH);
 const frac=SHEET_DETENTS[detent]??SHEET_DETENTS.peek;
 return Math.max(0,Math.round(hostH*frac));
}
export function nearestDetent(heightPx,hostH,side){
 if(side&&side!=='bottom')return 'full';
 if(!(hostH>0))return 'peek';
 const frac=Math.max(0,Math.min(1,heightPx/hostH));
 let best='peek',bestD=Infinity;
 for(const name of DETENT_ORDER){
  const d=Math.abs(frac-SHEET_DETENTS[name]);
  if(d<bestD){bestD=d;best=name;}
 }
 return best;
}

// Scrub-to-change (research §D4, Figma/Blender model): horizontal drag on
// a field/label. Shift = x10, Alt = x0.1, a second finger down while
// scrubbing = coarse step. Returns the new value, rounded to 3 decimals.
export function scrubValue(value,dxPx,step,{shift=false,alt=false,coarse=false}={}){
 const base=Number(value)||0;
 const per=Number(step)||1;
 let factor=0.1;
 if(shift)factor=1;
 else if(alt)factor=0.01;
 if(coarse)factor*=5;
 return Math.round((base+dxPx*per*factor)*1000)/1000;
}

// Tap tempo (research §H2, refined delta 6): the median of the last 8
// tap intervals, with outlier rejection — intervals further than 40%
// from the median are dropped before averaging, so one stray tap (a
// double-tap, a hesitation) cannot drag the BPM. taps are millisecond
// timestamps; returns a BPM or null when fewer than 2 taps.
export function tapTempoBpm(taps){
 if(!Array.isArray(taps)||taps.length<2)return null;
 const recent=taps.slice(-9);
 const intervals=[];
 for(let i=1;i<recent.length;i++){
  const d=recent[i]-recent[i-1];
  if(d>0&&d<3000)intervals.push(d);
 }
 if(!intervals.length)return null;
 const sorted=[...intervals].sort((a,b)=>a-b);
 const median=sorted.length%2?sorted[(sorted.length-1)/2]:(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2;
 const kept=intervals.filter(d=>d>=median*0.6&&d<=median*1.4);
 const mean=(kept.length?kept:intervals).reduce((a,b)=>a+b,0)/(kept.length||intervals.length);
 if(!(mean>0))return null;
 const bpm=60000/mean;
 return bpm>=20&&bpm<=400?Math.round(bpm*10)/10:null;
}

// Simple onset/autocorrelation BPM estimate on a waveform peak array
// (peaks 0..1, durationSec seconds). The onset envelope is the positive
// first difference; the lag with the strongest autocorrelation in the
// 60..200 BPM band wins. Returns {bpm, confidence} or null when the
// signal is too flat to read. This is a fallback: the stage may provide
// api.detectBpm() instead.
export function detectBpmFromPeaks(peaks,durationSec,{minBpm=60,maxBpm=200}={}){
 if(!peaks?.length||!(durationSec>0))return null;
 const n=peaks.length,dt=durationSec/n;
 const onset=new Float64Array(n);
 let energy=0;
 for(let i=1;i<n;i++){const d=peaks[i]-peaks[i-1];onset[i]=d>0?d:0;energy+=onset[i];}
 if(!(energy>0))return null;
 const minLag=Math.max(1,Math.floor(60/maxBpm/dt));
 const maxLag=Math.min(n-1,Math.ceil(60/minBpm/dt));
 let bestLag=-1,bestScore=0,total=0;
 for(let lag=minLag;lag<=maxLag;lag++){
  let score=0;
  for(let i=0;i+lag<n;i++)score+=onset[i]*onset[i+lag];
  total+=score;
  if(score>bestScore){bestScore=score;bestLag=lag;}
 }
 if(bestLag<0||!(bestScore>0))return null;
 const bpm=60/(bestLag*dt);
 if(!(bpm>=minBpm-5&&bpm<=maxBpm+5))return null;
 return {bpm:Math.round(bpm*10)/10,confidence:total>0?Math.round(bestScore/total*1000)/1000:0};
}

export function quantizeBeatValue(beat,divide){
 return snapBeat(beat,divide||4);
}

// Topmost-first hit test over scene nodes ({x,y,w,h} in host pixels).
export function hitTestNode(nodes,x,y){
 if(!nodes)return null;
 for(let i=nodes.length-1;i>=0;i--){
  const node=nodes[i];
  if(x>=node.x&&x<node.x+node.w&&y>=node.y&&y<node.y+node.h)return node;
 }
 return null;
}

const EVENT_TYPES=['tempo','speed','camera','colors','guides'];
const EVENT_LABELS={tempo:'BPM',speed:'Speed',camera:'Camera',colors:'Color',guides:'Guide'};
const EVENT_SHORT={tempo:'BPM',speed:'Speed',camera:'Camera',colors:'Color',guides:'Guide'};
const MODE_LABEL={move:'うごく',abs:'そこにいく',res:'もどる'};
const CHANNELS=[{key:'bg',label:'背景'},{key:'lane',label:'レーン'},{key:'notes',label:'ノーツ'}];
const PALETTE=Object.freeze([
 '#000000','#404040','#808080','#c0c0c0','#ffffff','#ff0000','#ff8000','#ffff00',
 '#80ff00','#00ff00','#00ff80','#00ffff','#0080ff','#0000ff','#8000ff','#ff00ff',
 '#ff0080','#800000','#804000','#808000','#408000','#008000','#008080','#000080',
 '#400080','#800040','#ff4040','#ff9f40','#40ff40','#40b0ff',
]);
const THEMES={
 re013:{cardBg:'#ffffff',ink:'#25324d',sub:'#6b6b80',accent:'#6666ff',pale:'#e6efff',field:'#f2f7ff',line:'#b8c4e8',
  button:'#e6efff',buttonInk:'#25324d',primary:'#6666ff',primaryInk:'#ffffff',danger:'#c0392b',active:'#eeaa00',
  headerBg:'#ffffff',headerInk:'#6666ff',radius:2,fieldRadius:2,buttonRadius:2,font:'system-ui,-apple-system,"Noto Sans JP",sans-serif'},
 ne013:{cardBg:'#ffffff',ink:'#232064',sub:'#6a6a86',accent:'#6666ff',pale:'#ecebf6',field:'#f7f7ff',line:'#d8d8ea',
  button:'#ecebf6',buttonInk:'#232064',primary:'#6666ff',primaryInk:'#ffffff',danger:'#c0392b',active:'#dde',
  headerBg:'#ffffff',headerInk:'#232064',radius:14,fieldRadius:10,buttonRadius:10,font:'system-ui,-apple-system,"Noto Sans JP",sans-serif'},
 nodenote:{cardBg:'#f7f9fa',ink:'#262626',sub:'#6f7377',accent:'#ff4d55',pale:'#e6ebee',field:'#ffffff',line:'#c9ced2',
  button:'#e6ebee',buttonInk:'#262626',primary:'#262626',primaryInk:'#ffffff',danger:'#c0362a',active:'#ff4d55',
  headerBg:'#262626',headerInk:'#ffffff',radius:2,fieldRadius:2,buttonRadius:2,font:'system-ui,-apple-system,"Noto Sans JP",sans-serif'},
};
const themeOf=style=>THEMES[style]??THEMES.ne013;

function fitText(ctx,text,x,y,size,max,align='left',color='#232064',weight=600,family){
 if(text==null||max<=0)return;
 const value=String(text);
 let shown=value;
 ctx.save();
 ctx.font=`${weight} ${size}px ${family||'system-ui,-apple-system,"Noto Sans JP",sans-serif'}`;
 ctx.fillStyle=color;
 ctx.textAlign=align;ctx.textBaseline='middle';
 if(ctx.measureText(shown).width>max){
  const chars=Array.from(shown);
  while(chars.length&&ctx.measureText(chars.join('')+'…').width>max)chars.pop();
  shown=chars.length?chars.join('')+'…':'';
 }
 if(shown)ctx.fillText(shown,x,y);
 ctx.restore();
}
function textWidth(ctx,text,size,weight=600){
 ctx.save();ctx.font=`${weight} ${size}px system-ui,-apple-system,"Noto Sans JP",sans-serif`;
 const w=ctx.measureText(String(text)).width;ctx.restore();return w;
}
function fitFontSize(ctx,text,size,max,weight=700,min=8){
 if(!ctx||max<=0)return size;
 let next=size;
 ctx.save();ctx.font=`${weight} ${next}px system-ui,-apple-system,"Noto Sans JP",sans-serif`;
 while(next>min&&ctx.measureText(String(text)).width>max){
  next=Math.max(min,next-.25);ctx.font=`${weight} ${next}px system-ui,-apple-system,"Noto Sans JP",sans-serif`;
 }
 ctx.restore();return next;
}
function wrapText(ctx,text,size,max,weight=500){
 const lines=[];let line='';
 const wordChar=/[A-Za-z0-9#_./:+\-%=~〜]/;
 const noStart=new Set(Array.from('、。，．,.!?！？：:；;）)]］}｝」』】〉》…'));
 const noEnd=new Set(Array.from('（([{「『【〈《'));
 const tokens=[];
 for(const ch of Array.from(String(text))){
  const prev=tokens[tokens.length-1];
  if(prev&&(noStart.has(ch)||noEnd.has(prev.text[prev.text.length-1]))){prev.text+=ch;continue;}
  if(prev&&prev.word&&wordChar.test(ch)&&wordChar.test(prev.text[prev.text.length-1])){prev.text+=ch;continue;}
  tokens.push({text:ch,word:wordChar.test(ch)});
 }
 if(!ctx){
  for(const token of tokens){
   if(line.length>=Math.max(4,Math.floor(max/(size*.92)))){lines.push(line);line='';}
   line+=token.text;
  }
  if(line||!lines.length)lines.push(line);
  return lines;
 }
 const pushLine=()=>{lines.push(line.replace(/\s+$/,''));line='';};
 for(const token of tokens){
  if(!line&&/^\s+$/.test(token.text))continue;
  const next=line+token.text;
  if(line&&textWidth(ctx,next,size,weight)>max){
   if(!/^\s+$/.test(token.text)&&textWidth(ctx,token.text,size,weight)>max){
    for(const ch of Array.from(token.text)){
     if(line&&textWidth(ctx,line+ch,size,weight)>max){pushLine();line=ch;}else line+=ch;
    }
   }else{pushLine();if(!/^\s+$/.test(token.text))line=token.text;}
  }else line=next;
 }
 if(line.trim()||!lines.length)pushLine();
 return lines;
}
function roundRect(ctx,x,y,w,h,r=4){
 const radius=Math.max(0,Math.min(r,w/2,h/2));
 ctx.beginPath();ctx.moveTo(x+radius,y);ctx.arcTo(x+w,y,x+w,y+h,radius);ctx.arcTo(x+w,y+h,x,y+h,radius);
 ctx.arcTo(x,y+h,x,y,radius);ctx.arcTo(x,y,x+w,y,radius);ctx.closePath();
}

export function mountEditorPanels(root,api){
 const host=root.querySelector('[data-editor-panels]');
 host.hidden=true;
 const canvas=document.createElement('canvas');
 canvas.setAttribute('role','img');
 canvas.setAttribute('aria-label','編集パネル');
 canvas.tabIndex=0;
 // The canvas owns pointer input now (the stylesheet still says
 // pointer-events:none for the old DOM layer; the inline style wins).
 canvas.style.pointerEvents='auto';
 canvas.style.touchAction='none';
 // The one invisible textarea bridge (research §N5): position:fixed,
 // opacity:0, small but non-zero, 16px so iOS does not zoom on focus,
 // never display:none / visibility:hidden.
 const bridge=document.createElement('textarea');
 bridge.setAttribute('aria-label','テキスト入力');
 bridge.style.cssText='position:fixed;left:0;top:0;width:10px;height:20px;opacity:0;font-size:16px;border:0;padding:0;margin:0;resize:none;';
 host.append(canvas,bridge);

 let open=false,state=null,lastFrame=null;
 let bounds=null;
 const ctx=canvas.getContext('2d');
 // Live drafts: a scrub / stepper / text edit updates only the draft
 // while the gesture runs and applies to the model once, on release —
 // so a whole drag is one undo step (research §J2). The draft lives in
 // state.live (one active edit at a time) so repaints mid-gesture keep it.
 function liveValue(key,fallback){
  if(state?.live&&state.live.key===key)return state.live.value;
  return fallback;
 }
 function liveSet(key,value){if(state)state.live={key,value};}
 function liveClear(key){if(state?.live&&(!key||state.live.key===key))state.live=null;}
 function applyPanel(action){
  const before=state?.message;
  let result;
  try{result=action();}catch(error){if(state)state.message=error.message||'編集できませんでした。';api.repaint();return undefined;}
  if(result){state.message='';api.changed?.();}
  else if(result===undefined){if(state)state.message=api.status()||'編集できませんでした。';}
  if(state&&before===null)state.message='';
  return result;
 }
 // Commit a live draft through the model's undoable path, once.
 function commitLive(key,apply){
  if(!state?.live||state.live.key!==key)return false;
  const value=state.live.value;
  liveClear(key);
  const ok=applyPanel(()=>apply(value));
  api.repaint();
  return ok;
 }

 function setBounds(next){
  bounds=next&&next.w>0&&next.h>0?next:null;
  if(!bounds){host.style.cssText='';return;}
  host.style.left=bounds.x+'px';host.style.top=bounds.y+'px';
  host.style.width=bounds.w+'px';host.style.height=bounds.h+'px';
  host.dataset.dockSide=bounds.side??'';
 }
 function sheetSide(){return bounds?.side??'bottom';}
 function detentHeight(){
  // Detents are fractions of the full dock height. The stage sizes the
  // host to the visible sheet height, so the reference is bounds.dockH
  // when the stage passes it; a standalone host falls back to its own
  // height, which is the dock height there.
  const H=(bounds?.dockH??host.clientHeight)||1;
  if(state?.sheetHOverride!=null)return Math.max(80,Math.min(H,state.sheetHOverride));
  return sheetHeightForDetent(state?.detent??'peek',H,sheetSide());
 }
 function setDetent(next,{notify=true}={}){
  if(!state)return;
  const clamped=sheetSide()==='bottom'?next:'full';
  if(state.detent===clamped)return;
  state.detent=clamped;
  state.scrollTop=0;
  if(notify)api.dockChanged?.();
  paint();
 }
 function hasSelection(){
  const model=api.getModel?.();
  if(!model)return false;
  if(state?.kind==='note')return true;
  if(state?.kind==='events')return state.focusIndex!=null||(model.events?.()[state.tab]?.length??0)>0;
  return false;
 }
 // Inspector selection for the deselect-collapse rule (§D6): only the
 // kinds whose selection lives in the model and can be cleared from
 // the chart count. The events sheet never closes from this check —
 // its focus is sheet-internal navigation (tab switch, row collapse,
 // the new-event form), and its chart-side close paths are the handle,
 // swipe-down and the dedicated close control.
 function inspectorSelection(s=state){
  const model=api.getModel?.();
  if(!model||!s)return false;
  if(s.kind==='note')return model.notes.some(n=>n.id===s.details.note?.id);
  if(s.kind==='selection')return (model.selected?.size??0)>0;
  return false;
 }
 // Lock Notes (refined delta 12, §J5, notes-only): note mutations
 // from the sheets are refused with an in-sheet message while the
 // stage's lock is on. Event mutations keep using applyPanel — the
 // lock never blocks event editing. The stage's canvas gestures show
 // the on-canvas indicator instead. Returns false when blocked:
 // returning undefined would make an outer applyPanel (commitLive)
 // overwrite the message with its own failure text, and false is
 // already the "didn't happen" value every call site guards on.
 function applyNotePanel(action){
  if(api.notesLocked?.()===true){
   if(state)state.message='Notes locked';
   api.repaint();
   return false;
  }
  return applyPanel(action);
 }

 function makeState(kind,details={}){
  const style=api.getStyle();
  const model=api.getModel();
  const base={kind,details,style,message:'',tab:details.tab??'tempo',activeChannel:0,
   detent:'half',scrollTop:0,scrollToKey:null,live:null,sheetHOverride:null};
  if(kind==='events'){
   base.tab=details.type??details.tab??'tempo';
   base.detent=details.index!=null?'half':'peek';
   base.focusIndex=Number.isInteger(details.index)?details.index:null;
   base.focusType=base.tab;
   if(base.focusIndex!=null)base.scrollToKey=`${base.tab}:${base.focusIndex}`;
   // New-event form (delta 4): a column tap on empty time opens the
   // sheet at a fixed beat with a staged event — creation waits for
   // the explicit "+ Keyframe" step, never a silent value change.
   if(details.newEvent&&Number.isFinite(Number(details.beat))){
    const beat=round3Value(Number(details.beat));
    base.newEvent={type:base.tab,beat};
    base.pendingKey=defaultEventObj(base.tab,beat);
    base.detent='half';
    base.focusIndex=null;
   }
  }
  if(kind==='note'){
   const note=details.note;
   if(!note)return null;
   base.detent='peek';
   base.draft={beat:String(note.beat),lane:String(note.lane),width:String(note.width??1),height:String(note.height??0)};
  }
  if(kind==='meta'){
   const meta=model.meta();
   base.draft={title:String(meta.title??''),difficulty:String(meta.difficulty??''),
    level:String(meta.level??''),bpm:String(meta.bpm??''),offset:String(meta.offset??'')};
  }
  if(kind==='craft'){
   const preset=details.preset??null;
   const type=preset?.type&&craftParamDef(preset.type)?preset.type:'resize';
   base.draft={type,params:clampCraftParams(type,{...craftDefaultParams(type),...(preset?.params??{})})};
  }
  if(kind==='timing'){
   // Timing-first sheet (research §H1): BPM + offset before the note
   // tools unlock. The stage reports its state; without it the sheet
   // reads the model meta and treats timing as confirmed.
   const reported=api.timingState?.()??null;
   const meta=model.meta();
   base.timing={
    bpm:Number(reported?.bpm??meta.bpm??120),
    offset:Number(reported?.offset??meta.offset??0),
    confirmed:reported?Boolean(reported.confirmed):true,
    taps:[],detected:null,detecting:false,waveZoom:1,
   };
  }
  if(kind==='check'){
   base.findings=Array.isArray(details.findings)?details.findings:[];
  }
  if(kind==='selection'){
   base.clipboard=null;
   base.count=model.selected?.size??0;
  }
  return base;
 }

 function openPanel(kind,details={}){
  // Back-compat: the stage's grid-marker taps still open 'event';
  // there is no drill-down panel any more — open the events sheet
  // focused on that row instead. 'inspect' is the stage's alias for
  // the note sheet.
  if(kind==='event')return openPanel('events',{type:details.type??'tempo',index:details.index});
  if(kind==='inspect')return openPanel('note',details);
  const model=api.getModel();
  if(!model)return;
  const next=makeState(kind,details);
  if(!next)return;
  // Inspector collapse rule (InferHub §10 / §D3): tapping another
  // event/note on the chart swaps the sheet's contents WITHOUT closing
  // it and KEEPS the detent. The detent only changes via the handle,
  // swipe-down, or a dedicated close control — never on a chart tap.
  if(open&&state&&state.kind===kind)next.detent=state.detent;
  next.hadSelection=inspectorSelection(next);
  state=next;open=true;host.hidden=false;
  host.setAttribute('aria-label',titleFor(state));
  api.dockChanged?.();
  paint();
  try{canvas.focus({preventScroll:true});}catch{}
 }
 function closePanel(){
  if(!open)return;
  const closedKind=state?.kind??null;
  stopTextEdit(true);
  open=false;state=null;host.hidden=true;
  api.dockChanged?.();
  api.repaint();
  api.focusAfterClose?.(closedKind);
 }
 function titleFor(s){
  if(!s)return '編集パネル';
  if(s.kind==='save')return '保存';
  if(s.kind==='confirm')return '未保存の変更';
  if(s.kind==='meta')return 'Map情報';
  if(s.kind==='more')return 'その他';
  if(s.kind==='timing')return 'タイミング';
  if(s.kind==='check')return `確認 ${s.findings?.length??0}件`;
  if(s.kind==='selection')return `選択中 ${s.count??0}件`;
  if(s.kind==='note'){
   const note=s.details.note;
   return `#${note?.id??''} · ${note?.beat??''}拍 · レーン ${note?.lane??''}`;
  }
  if(s.kind==='craft')return 'クラフト';
  if(s.kind==='mods')return 'MapのMod';
  if(s.kind==='preview')return '試聴';
  if(s.kind==='events'){
   const bar=beat=>Math.floor(Number(beat||0)/4);
   if(s.newEvent){
    const pb=round3Value(api.getCurrent?.().beat??NaN);
    if(Number.isFinite(pb)&&round3Value(s.newEvent.beat)===pb)return 'New event @ playhead';
    return `New event @ m.${bar(s.newEvent.beat)}`;
   }
   if(s.focusIndex!=null){
    const model=api.getModel();
    const rows=model?.events?.()[s.tab]??[];
    const row=rows[s.focusIndex];
    if(row){
     const obj=parseEventRow(s.tab,row);
     return `Edit event @ m.${bar(obj.beat)}`;
    }
   }
   return 'イベント編集';
  }
  if(s.kind==='export')return '書き出し';
  return '編集パネル';
 }

 // ---- textarea bridge ------------------------------------------------------
 let textEdit=null,caretVisible=true,caretTimer=0;
 function startTextEdit(field){
  // Focus synchronously inside the pointer gesture: iOS requires it.
  textEdit=field;
  bridge.value=String(field.value??'');
  bridge.setAttribute('inputmode',field.inputmode??'text');
  bridge.setAttribute('aria-label',field.aria??field.label??'テキスト入力');
  const rect=canvas.getBoundingClientRect();
  bridge.style.left=Math.max(0,rect.left+(field.screenX??0))+'px';
  bridge.style.top=Math.max(0,rect.top+(field.screenY??0))+'px';
  try{bridge.focus({preventScroll:true});}catch{}
  try{bridge.setSelectionRange(bridge.value.length,bridge.value.length);}catch{}
  caretVisible=true;
  clearInterval(caretTimer);
  caretTimer=setInterval(()=>{caretVisible=!caretVisible;if(open&&textEdit)paint();},530);
  caretTimer.unref?.();
  paint();
 }
 function stopTextEdit(commit){
  if(!textEdit)return;
  const field=textEdit;textEdit=null;
  clearInterval(caretTimer);
  try{bridge.blur();}catch{}
  if(commit&&field.onCommit)field.onCommit(bridge.value);
  paint();
 }
 bridge.addEventListener('input',()=>{
  if(!textEdit)return;
  textEdit.onInput?.(bridge.value);
  caretVisible=true;
  paint();
 });
 bridge.addEventListener('compositionstart',()=>{if(textEdit)textEdit.composing=true;});
 bridge.addEventListener('compositionend',()=>{if(textEdit){textEdit.composing=false;textEdit.onInput?.(bridge.value);paint();}});
 bridge.addEventListener('keydown',e=>{
  if(e.key==='Enter'){e.preventDefault();stopTextEdit(true);}
  if(e.key==='Escape'){e.preventDefault();stopTextEdit(false);closePanel();}
 });
 bridge.addEventListener('blur',()=>{if(textEdit&&!textEdit.composing)stopTextEdit(true);});

 host.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePanel();return;}
  if(e.key==='Tab'&&lastFrame){
   const focusable=lastFrame.nodes.filter(n=>n.kind==='button'||n.kind==='scrub'||n.kind==='text');
   if(!focusable.length)return;
   e.preventDefault();
   const i=focusable.findIndex(n=>n.key===state.focusKey);
   const next=focusable[(i+(e.shiftKey?-1:1)+focusable.length)%focusable.length];
   state.focusKey=next.key;paint();
  }
 });

 // ---- scene builder --------------------------------------------------------
 // All coordinates in the builder are content coordinates (y from the top
 // of the scrollable body); nodes are stored in absolute host pixels so
 // hit-testing is a plain point-in-rect.
 function buildScene(){
  if(!state)return null;
  const style=state.style,theme=themeOf(style),model=api.getModel();
  if(!model)return null;
  const W=host.clientWidth||1,H=host.clientHeight||1;
  const sheetH=detentHeight();
  const sheetTop=H-sheetH;
  const handleH=24;
  // At peek there is no header bar: the single peek row names the
  // selection and carries the close control, so the ~25% sheet still
  // fits its one value. Half/full keep the header with the title.
  const headerH=state.detent==='peek'?0:style==='re013'?28:34;
  const padX=style==='re013'?12:16,padY=8;
  const contentW=W-padX*2;
  const body={x:padX,y:sheetTop+handleH+headerH,w:contentW,h:Math.max(40,sheetH-handleH-headerH-padY)};
  const draws=[],nodes=[],rows=[];
  let y=0;
  const absY=contentY=>body.y+contentY-state.scrollTop;
  const b={
   theme,style,state,model,W,H,contentW,draws,nodes,rows,sheetTop,sheetH,body,
   get y(){return y;},set y(v){y=v;},
   gap(h=10){y+=h;},
   line(text,{size=11.5,color=theme.sub,weight=600,max=contentW,align='left'}={}){
    const yy=y;const textY=yy+size/2;
    draws.push(g=>fitText(g,text,align==='center'?contentW/2:0,textY,size,max,align,color,weight));
    y+=size+6;
   },
   note(text,{size=11,color=theme.sub,weight=500,gap=8}={}){
    const lines=wrapText(ctx,text,size,contentW,weight);
    const start=y;
    draws.push(g=>{lines.forEach((ln,i)=>fitText(g,ln,0,start+i*(size+4)+size/2,size,contentW,'left',color,weight));});
    y+=lines.length*(size+4)+gap;
   },
   heading(text,{size=12,color=theme.accent}={}){
    const yy=y;draws.push(g=>fitText(g,text,0,yy+size/2+1,size,contentW,'left',color,800));y+=size+8;
   },
   box(x,yy,w,h,{fill=theme.field,stroke=theme.line,radius=theme.fieldRadius,lineWidth=1.2}={}){
    draws.push(g=>{roundRect(g,x,yy,w,h,radius);g.fillStyle=fill;g.fill();
     if(stroke){g.strokeStyle=stroke;g.lineWidth=lineWidth;g.stroke();}});
   },
   // Drawn button (Canvas hit node; no DOM element).
   button({key,label,aria=label,onClick,x=0,width=contentW,height=38,kind='normal',active=false,disabled=false,size=12}){
    const yy=y;
    const focused=state.focusKey===key;
    draws.push(g=>{
     const fill=disabled?theme.pale:active?(kind==='primary'?theme.primary:theme.active):
      kind==='primary'?theme.primary:kind==='danger'?'#ffffff':theme.button;
     const ink=disabled?theme.sub:active?(kind==='primary'?theme.primaryInk:(style==='nodenote'?'#ffffff':theme.ink)):
      kind==='primary'?theme.primaryInk:kind==='danger'?theme.danger:theme.buttonInk;
     const stroke=focused?theme.ink:kind==='danger'?theme.danger:kind==='primary'?theme.primary:(style==='nodenote'?'#262626':theme.accent);
     roundRect(g,x,yy,width,height,theme.buttonRadius);g.fillStyle=fill;g.fill();
     g.strokeStyle=stroke;g.lineWidth=focused?2.4:1.4;g.stroke();
     fitText(g,label,x+width/2,yy+height/2,size,width-10,'center',ink,700);
    });
    if(!disabled)nodes.push({key,kind:'button',aria,active:Boolean(active),x:body.x+x,y:absY(yy),w:width,h:height,onClick});
    y=yy+height+8;
   },
   buttonRow(items,{gap=8,height=38,size=12}={}){
    const total=items.reduce((sum,it)=>sum+(it.width??1),0);
    const unit=(contentW-gap*(items.length-1))/total;let x=0;
    const startY=y;let maxBottom=y;
    for(const it of items){
     const w=it.width!=null?it.width*unit:unit;
     const keep=y;y=startY;
     this.button({...it,x,width:w,height,size});
     maxBottom=Math.max(maxBottom,y);y=keep;x+=w+gap;
    }
    y=maxBottom;
   },
   checkbox({key,label,aria=label,checked=false,disabled=false,onChange,size=12}){
    const yy=y,box=20,lines=wrapText(ctx,label,size,contentW-box-10,600);
    const h=Math.max(44,lines.length*(size+4)+8);
    const textStart=yy+(h-lines.length*(size+4))/2+size/2;
    draws.push(g=>{
     const boxY=textStart-size/2-box/2;
     roundRect(g,0,boxY,box,box,4);g.fillStyle=theme.field;g.fill();
     g.strokeStyle=disabled?theme.sub:theme.line;g.lineWidth=1.4;g.stroke();
     if(checked){
      g.strokeStyle=disabled?theme.sub:theme.accent;g.lineWidth=2.4;g.lineCap='round';g.lineJoin='round';
      g.beginPath();g.moveTo(4,boxY+box/2);g.lineTo(9,boxY+box/2+5);g.lineTo(16,boxY+box/2-5);g.stroke();
     }
     lines.forEach((ln,i)=>fitText(g,ln,box+10,textStart+i*(size+4),size,contentW-box-10,'left',disabled?theme.sub:theme.ink,600));
    });
    if(!disabled)nodes.push({key:'checkbox:'+key,kind:'button',aria,active:checked,x:body.x,y:absY(yy),w:contentW,h,onClick:()=>onChange?.(!checked)});
    y=yy+h+8;
   },
   // Scrub field: label above, value box with − / + steppers beside it.
   // Drag the label or the value horizontally to scrub; Shift = x10,
   // Alt = x0.1, second finger = coarse. Tap the value to type.
   // A whole drag commits once, on release (one undo step).
   scrub({key,label,value,step=1,min,max,format,aria,x=0,width=contentW,onCommit}){
    const fmt=format??(v=>String(v));
    const shown=liveValue(key,value);
    const yy=y,labelY=yy+10.5/2+1;
    const boxY=yy+10.5+5,boxH=40,stepW=44;
    const valueW=width-stepW*2-8;
    const focused=state.focusKey===key;
    draws.push(g=>{
     fitText(g,label,x,labelY,10.5,width,'left',theme.sub,700);
     roundRect(g,x,boxY,valueW,boxH,theme.fieldRadius);g.fillStyle=theme.field;g.fill();
     g.strokeStyle=focused?theme.ink:theme.line;g.lineWidth=focused?2.2:1.2;g.stroke();
     fitText(g,fmt(shown),x+10,boxY+boxH/2,17,valueW-20,'left',theme.ink,700);
     // Drag hint: small horizontal arrows at the right of the value.
     fitText(g,'↔',x+valueW-18,boxY+boxH/2,11,16,'center',theme.sub,700);
     for(const [i,sign,glyph] of [[0,-1,'−'],[1,1,'＋']]){
      const sx=x+valueW+4+i*(stepW+4);
      roundRect(g,sx,boxY,stepW,boxH,theme.buttonRadius);g.fillStyle=theme.button;g.fill();
      g.strokeStyle=theme.line;g.lineWidth=1.2;g.stroke();
      fitText(g,glyph,sx+stepW/2,boxY+boxH/2,16,stepW-6,'center',theme.buttonInk,700);
     }
    });
    const clamp=v=>{
     let next=v;
     if(min!=null)next=Math.max(min,next);
     if(max!=null)next=Math.min(max,next);
     return Math.round(next*1000)/1000;
    };
    nodes.push({key,kind:'scrub',aria:aria??label,value:shown,step,min,max,
     x:body.x+x,y:absY(boxY),w:valueW,h:boxH,
     onScrub:(dx,mods)=>{liveSet(key,clamp(scrubValue(value,dx,step,mods)));paint();},
     onScrubStart:()=>{liveSet(key,clamp(Number(value)||0));},
     onCommit:()=>commitLive(key,v=>onCommit?.(clamp(v))),
     onStep:dir=>{const from=liveValue(key,value);liveSet(key,clamp(from+dir*step));paint();},
     // Tap (no drag) on the value box types the exact value instead:
     // the tap-to-type field rides on the scrub node so the two never
     // fight over the same rect in hit-testing.
     typeField:{key:key+':type',label:aria??label,value:shown,inputmode:'decimal',
      screenX:x,screenY:absY(boxY),
      onInput:v=>{const n=Number(v);if(Number.isFinite(n)){liveSet(key,clamp(n));paint();}},
      onCommit:v=>{const n=Number(v);
       if(Number.isFinite(n)){liveSet(key,clamp(n));commitLive(key,nv=>onCommit?.(clamp(nv)));}
       else paint();}},
    });
    for(const [i,dir] of [[0,-1],[1,1]]){
     const sx=x+valueW+4+i*(stepW+4);
     nodes.push({key:key+':step'+dir,kind:'stepper',aria:`${label} ${dir>0?'増やす':'減らす'}`,
      x:body.x+sx,y:absY(boxY),w:stepW,h:boxH,
      onStep:()=>{const from=liveValue(key,value);liveSet(key,clamp(from+dir*step));paint();},
      onCommit:()=>commitLive(key,v=>onCommit?.(clamp(v)))});
    }
    y=boxY+boxH+8;
   },
   // Text field: Canvas-drawn box + caret; typing goes through the
   // single textarea bridge (focus inside the pointer gesture).
   text({key,label,value,aria,inputmode='text',maxlength,x=0,width=contentW,onInput,onCommit}){
    const yy=y,labelY=yy+10.5/2+1;
    const boxY=yy+10.5+5,boxH=40;
    const shown=liveValue(key,value);
    const focused=textEdit?.key===key;
    draws.push(g=>{
     fitText(g,label,x,labelY,10.5,width,'left',theme.sub,700);
     roundRect(g,x,boxY,width,boxH,theme.fieldRadius);g.fillStyle=theme.field;g.fill();
     g.strokeStyle=focused?theme.ink:theme.line;g.lineWidth=focused?2.2:1.2;g.stroke();
     fitText(g,String(shown),x+10,boxY+boxH/2,15,width-20,'left',theme.ink,600);
     if(focused&&caretVisible){
      const before=bridge.value.slice(0,bridge.selectionStart??bridge.value.length);
      const cx=x+10+textWidth(g,before,15,600);
      g.strokeStyle=theme.ink;g.lineWidth=2;
      g.beginPath();g.moveTo(cx,boxY+8);g.lineTo(cx,boxY+boxH-8);g.stroke();
     }
    });
    nodes.push({key,kind:'text',aria:aria??label,value:shown,inputmode,maxlength,
     x:body.x+x,y:absY(boxY),w:width,h:boxH,screenX:x,screenY:absY(boxY),
     onInput:v=>{liveSet(key,v);onInput?.(v);paint();},
     onCommit:v=>{liveClear(key);onCommit?.(v);}});
    y=boxY+boxH+8;
   },
   twoFields(f1,f2,{gapX=8}={}){
    const half=(contentW-gapX)/2;const startY=y;
    const run=(f,x,width)=>{
     const keep=y;y=startY;
     if(f.scrub)this.scrub({...f,x,width});else this.text({...f,x,width});
     const nextY=y;y=keep;return nextY;
    };
    const n1=run(f1,0,half),n2=run(f2,half+gapX,half);
    y=Math.max(n1,n2)+2;
   },
   // Horizontal slider (HSV, waveform marker): drag the thumb.
   slider({key,label,value,min,max,aria,x=0,width=contentW,onDrag,onCommit}){
    const yy=y,boxH=30;
    const frac=Math.max(0,Math.min(1,(Number(value)-min)/(max-min||1)));
    draws.push(g=>{
     fitText(g,label,0,yy+boxH/2,12,18,'left',theme.ink,800);
     const x0=22,x1=width-50,tx=yy+boxH/2;
     fitText(g,String(Math.round(Number(value))),width,yy+boxH/2,12,44,'right',theme.ink,700);
     roundRect(g,x0,tx-4,x1-x0,8,4);g.fillStyle=theme.pale;g.fill();
     g.fillStyle='#ffffff';g.strokeStyle=theme.ink;g.lineWidth=1.6;
     g.beginPath();g.arc(x0+frac*(x1-x0),tx,6.5,0,Math.PI*2);g.fill();g.stroke();
    });
    nodes.push({key,kind:'slider',aria:aria??label,value,min,max,x:body.x+x,y:absY(yy),w:width,h:boxH,
     onDragAt:px=>{const frac2=Math.max(0,Math.min(1,(px-(body.x+x+22))/((width-50)-22)));liveSet(key,min+frac2*(max-min));paint();},
     onCommit:()=>commitLive(key,v=>onCommit?.(v))});
    y=yy+boxH+4;
   },
   // Single peek row (research §D3): identity + the ONE most-edited
   // value as a big scrub/stepper + delete + close, in one 48px row —
   // the whole peek sheet. Tapping the identity expands to half.
   // With no numeric value, an action button takes the value's place.
   peekRow({key,identity,value,step=1,min,max,format,aria,onCommit,onDelete,onAction,actionLabel}){
    const fmt=format??(v=>String(v));
    const yy=y,rowH=48,gap=6;
    const closeW=28,delW=onDelete?48:0,stepW=34;
    const valueW=value!=null?Math.max(76,Math.round(contentW*0.30)):0;
    const actionW=value!=null?0:Math.max(90,Math.round(contentW*0.34));
    const idW=Math.max(40,contentW-valueW-actionW-(value!=null?stepW*2:0)-delW-closeW-gap*5);
    const shown=value!=null?liveValue(key,value):null;
    const clamp=v=>{let n=v;if(min!=null)n=Math.max(min,n);if(max!=null)n=Math.min(max,n);return Math.round(n*1000)/1000;};
    const cy=yy+rowH/2;
    draws.push(g=>{
     fitText(g,identity,0,cy,13,idW,'left',theme.ink,700);
     if(value!=null){
      const vx=idW+gap;
      roundRect(g,vx,yy,valueW,rowH,theme.fieldRadius);g.fillStyle=theme.field;g.fill();
      g.strokeStyle=state.focusKey===key?theme.ink:theme.line;g.lineWidth=state.focusKey===key?2.2:1.2;g.stroke();
      fitText(g,fmt(shown),vx+8,cy,17,valueW-16,'left',theme.ink,700);
      for(const [i,dir,glyph] of [[0,-1,'−'],[1,1,'＋']]){
       const sx=vx+valueW+gap+i*(stepW+gap);
       roundRect(g,sx,yy,stepW,rowH,theme.buttonRadius);g.fillStyle=theme.button;g.fill();
       g.strokeStyle=theme.line;g.lineWidth=1.2;g.stroke();
       fitText(g,glyph,sx+stepW/2,cy,16,stepW-6,'center',theme.buttonInk,700);
      }
     }else if(onAction){
      const ax=idW+gap;
      roundRect(g,ax,yy,actionW,rowH,theme.buttonRadius);g.fillStyle=theme.primary;g.fill();
      fitText(g,actionLabel,ax+actionW/2,cy,12,actionW-8,'center',theme.primaryInk,700);
     }
     if(onDelete){
      const dx=contentW-delW-closeW-gap;
      roundRect(g,dx,yy,delW,rowH,theme.buttonRadius);g.fillStyle='#ffffff';g.fill();
      g.strokeStyle=theme.danger;g.lineWidth=1.3;g.stroke();
      fitText(g,'削除',dx+delW/2,cy,11,delW-4,'center',theme.danger,700);
     }
     const xx=contentW-closeW;
     g.strokeStyle=theme.sub;g.lineWidth=2;g.lineCap='round';
     g.beginPath();g.moveTo(xx+8,cy-6);g.lineTo(xx+20,cy+6);g.moveTo(xx+20,cy-6);g.lineTo(xx+8,cy+6);g.stroke();
    });
    nodes.push({key:key+':identity',kind:'button',aria:identity+' をくわしく編集',
     x:body.x,y:absY(yy),w:idW,h:rowH,onClick:()=>setDetent('half')});
    if(value!=null){
     const vx=idW+gap;
     nodes.push({key,kind:'scrub',aria:aria??identity,value:shown,step,min,max,
      x:body.x+vx,y:absY(yy),w:valueW,h:rowH,
      onScrub:(dx,mods)=>{liveSet(key,clamp(scrubValue(value,dx,step,mods)));paint();},
      onScrubStart:()=>{liveSet(key,clamp(Number(value)||0));},
      onCommit:()=>commitLive(key,v=>onCommit?.(clamp(v))),
      onStep:dir=>{const from=liveValue(key,value);liveSet(key,clamp(from+dir*step));paint();},
      typeField:{key:key+':type',label:aria??identity,value:shown,inputmode:'decimal',
       screenX:vx,screenY:absY(yy),
       onInput:v=>{const n=Number(v);if(Number.isFinite(n)){liveSet(key,clamp(n));paint();}},
       onCommit:v=>{const n=Number(v);
        if(Number.isFinite(n)){liveSet(key,clamp(n));commitLive(key,nv=>onCommit?.(clamp(nv)));}
        else paint();}},
     });
     for(const [i,dir] of [[0,-1],[1,1]]){
      const sx=vx+valueW+gap+i*(stepW+gap);
      nodes.push({key:key+':step'+dir,kind:'stepper',aria:`${aria??identity} ${dir>0?'増やす':'減らす'}`,
       x:body.x+sx,y:absY(yy),w:stepW,h:rowH,
       onStep:()=>{const from=liveValue(key,value);liveSet(key,clamp(from+dir*step));paint();},
       onCommit:()=>commitLive(key,v=>onCommit?.(clamp(v)))});
     }
    }else if(onAction){
     nodes.push({key:key+':action',kind:'button',aria:actionLabel,
      x:body.x+idW+gap,y:absY(yy),w:actionW,h:rowH,onClick:onAction});
    }
    if(onDelete){
     const dx=contentW-delW-closeW-gap;
     nodes.push({key:key+':delete',kind:'button',aria:'削除',
      x:body.x+dx,y:absY(yy),w:delW,h:rowH,onClick:onDelete});
    }
    nodes.push({key:key+':close',kind:'button',aria:'閉じる',
     x:body.x+contentW-closeW,y:absY(yy),w:closeW,h:rowH,onClick:()=>closePanel()});
    y=yy+rowH+8;
   },
  };
  try{buildContent(b,state,model,api);}
  catch(error){b.note('内容を表示できませんでした: '+(error.message||error),{color:theme.danger});}
  const contentH=Math.max(20,y+4);
  // Clamp the scroll offset to the content.
  const scrollUsed=state.scrollTop;
  const maxScroll=Math.max(0,contentH-body.h);
  state.scrollTop=Math.max(0,Math.min(maxScroll,state.scrollTop));
  if(state.scrollToKey){
   const row=rows.find(r=>r.key===state.scrollToKey);
   if(row){
    state.scrollTop=Math.max(0,Math.min(maxScroll,Math.max(0,row.y-8)));
    state.scrollToKey=null;
   }
  }
  // Nodes were hit-tested against scrollUsed; shift them when the clamp
  // or the scroll-to-row moved the offset after the build.
  const scrollShift=scrollUsed-state.scrollTop;
  if(scrollShift){
   for(const node of nodes)node.y+=scrollShift;
  }
  const closeSize=26;
  const fixedNodes=headerH>0?[{key:'button:close',kind:'button',aria:'閉じる',
   x:W-padX-closeSize-2,y:sheetTop+(handleH+headerH-closeSize)/2,w:closeSize+4,h:closeSize+4,
   onClick:()=>{closePanel();}}]:[];
  const handleNode={key:'handle',kind:'handle',aria:'シートの高さを変える',
   x:0,y:sheetTop,w:W,h:handleH};
  return {W,H,sheetTop,sheetH,handleH,headerH,body,contentH,draws,nodes:[...nodes,...fixedNodes],fixedNodes,
   handleNode,rows,theme,style,title:titleFor(state),padX};
 }

 function paint(){
  if(!open||!state||host.hidden)return;
  const scene=buildScene();
  if(!scene)return;
  lastFrame=scene;
  const {W,H,sheetTop,sheetH,handleH,headerH,body,contentH,theme,style,frame}=scene;
  const dpr=Math.min(globalThis.devicePixelRatio||1,2),dw=Math.round(W*dpr),dh=Math.round(H*dpr);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  ctx.setTransform(dw/W,0,0,dh/H,0,0);
  ctx.clearRect(0,0,W,H);
  // Sheet surface only: the area above the sheet stays transparent so
  // the chart behind it stays visible.
  ctx.fillStyle=theme.cardBg;ctx.fillRect(0,sheetTop,W,sheetH);
  // Drag handle.
  ctx.fillStyle=theme.line;
  roundRect(ctx,W/2-20,sheetTop+7,40,4,2);ctx.fill();
  // Header (half/full only; peek has no header bar — see above).
  if(headerH>0){
   if(style==='nodenote'){
    ctx.fillStyle=theme.headerBg;ctx.fillRect(0,sheetTop+handleH,W,headerH);
   }else if(style==='ne013'){
    ctx.fillStyle='#f2f2fb';ctx.fillRect(0,sheetTop+handleH,W,headerH);
    ctx.fillStyle='#e3e3f5';ctx.fillRect(14,sheetTop+handleH+headerH-1,W-28,1);
   }else{
    ctx.fillStyle='#e6efff';ctx.fillRect(0,sheetTop+handleH,W,headerH);
    ctx.fillStyle=theme.accent;ctx.fillRect(0,sheetTop+handleH+headerH-2,W,2);
   }
   const headerTextY=sheetTop+handleH+headerH/2+1;
   fitText(ctx,scene.title,scene.padX+2,headerTextY,style==='re013'?14:15.5,
    W-scene.padX*2-48,'left',theme.headerInk,800,theme.font);
   // Close x (the hit target is the fixed button node).
   {
    const r=scene.fixedNodes[0];
    const cx=r.x+r.w/2,cy=r.y+r.h/2,cr=6;
    ctx.strokeStyle=style==='nodenote'?'#ffffff':theme.headerInk;ctx.lineWidth=2;ctx.lineCap='round';
    ctx.beginPath();ctx.moveTo(cx-cr,cy-cr);ctx.lineTo(cx+cr,cy+cr);ctx.moveTo(cx+cr,cy-cr);ctx.lineTo(cx-cr,cy+cr);ctx.stroke();
   }
  }
  // Body (clipped, Canvas-managed scroll).
  const scrollTop=state.scrollTop;
  ctx.save();
  ctx.beginPath();ctx.rect(body.x,body.y,body.w,body.h);ctx.clip();
  ctx.translate(body.x,body.y-scrollTop);
  for(const draw of scene.draws)draw(ctx);
  ctx.restore();
  // Scrollbar.
  if(contentH>body.h+1){
   const trackX=W-7,trackY=body.y+4,trackH=body.h-8;
   ctx.fillStyle=style==='nodenote'?'#3a3a3a':theme.pale;roundRect(ctx,trackX,trackY,4,trackH,2);ctx.fill();
   const thumb=Math.max(20,trackH*body.h/contentH);
   const pos=trackY+(trackH-thumb)*(scrollTop/Math.max(1,contentH-body.h));
   ctx.fillStyle=style==='nodenote'?'#9a9a9a':theme.accent;roundRect(ctx,trackX,pos,4,thumb,2);ctx.fill();
  }
  // Edge separator between the sheet and the chart.
  ctx.strokeStyle=style==='nodenote'?'#262626':theme.accent;ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(0,sheetTop+1);ctx.lineTo(W,sheetTop+1);ctx.stroke();
  canvas.setAttribute('aria-label',scene.title);
  // The host label tracks the title too: openPanel sets it once, but
  // in-sheet navigation (focus change, keyframe creation) changes the
  // title without reopening, and a stale label would name the old
  // selection (delta 4 header naming).
  host.setAttribute('aria-label',scene.title);
 }

 // ---- pointer input (research §N1: one Pointer Events path) ---------------
 let gesture=null,stepperTimer=0,stepperInterval=0;
 function canvasPos(e){
  const rect=canvas.getBoundingClientRect();
  return {x:(e.clientX??0)-rect.left,y:(e.clientY??0)-rect.top};
 }
 function stopStepper(){
  clearTimeout(stepperTimer);clearInterval(stepperInterval);
  stepperTimer=0;stepperInterval=0;
 }
 canvas.addEventListener('pointerdown',e=>{
  if(!open||!state||!lastFrame)return;
  const {x,y}=canvasPos(e);
  // Drag handle: move between detents; swipe down collapses to peek,
  // never fully away while a selection exists.
  if(y>=lastFrame.handleNode.y&&y<lastFrame.handleNode.y+lastFrame.handleNode.h){
   gesture={type:'handle',pointerId:e.pointerId,startY:y,startH:lastFrame.sheetH};
   try{canvas.setPointerCapture?.(e.pointerId);}catch{}
   return;
  }
  if(y<lastFrame.sheetTop)return; // transparent area above the sheet
  const node=hitTestNode(lastFrame.nodes,x,y);
  if(!node){
   // Empty body area: drag to scroll (content follows the finger).
   if(y>=lastFrame.body.y&&y<lastFrame.body.y+lastFrame.body.h){
    gesture={type:'scroll',pointerId:e.pointerId,startY:y,startScroll:state.scrollTop,moved:false};
    try{canvas.setPointerCapture?.(e.pointerId);}catch{}
   }
   return;
  }
  state.focusKey=node.key;
  if(node.kind==='button'){
   gesture={type:'button',pointerId:e.pointerId,node};
   try{canvas.setPointerCapture?.(e.pointerId);}catch{}
   paint();
   return;
  }
  if(node.kind==='scrub'){
   node.onScrubStart?.();
   gesture={type:'scrub',pointerId:e.pointerId,node,startX:x,startY:y,startValue:node.value,coarse:false};
   try{canvas.setPointerCapture?.(e.pointerId);}catch{}
   paint();
   return;
  }
  if(node.kind==='stepper'){
   node.onStep?.();
   gesture={type:'stepper',pointerId:e.pointerId,node,committed:false};
   // Long-press auto-repeats with acceleration (research §D5).
   let delay=120;
   const repeat=()=>{
    node.onStep?.();
    delay=Math.max(40,delay*0.75);
    stepperInterval=setTimeout(repeat,delay);
    stepperInterval.unref?.();
   };
   stepperTimer=setTimeout(repeat,400);
   stepperTimer.unref?.();
   try{canvas.setPointerCapture?.(e.pointerId);}catch{}
   return;
  }
  if(node.kind==='text'){
   // Focus the textarea bridge synchronously inside the gesture.
   startTextEdit({key:node.key,label:node.aria,value:node.value,inputmode:node.inputmode,
    screenX:node.x,screenY:node.y,onInput:node.onInput,onCommit:node.onCommit});
   gesture={type:'text',pointerId:e.pointerId,node};
   return;
  }
  if(node.kind==='slider'){
   node.onDragAt?.(x);
   gesture={type:'slider',pointerId:e.pointerId,node};
   try{canvas.setPointerCapture?.(e.pointerId);}catch{}
   return;
  }
 });
 canvas.addEventListener('pointermove',e=>{
  if(!gesture||e.pointerId!==gesture.pointerId)return;
  const {x,y}=canvasPos(e);
  if(gesture.type==='handle'){
   const refH=(bounds?.dockH??host.clientHeight)||1;
   state.sheetHOverride=Math.max(80,Math.min(refH,gesture.startH+(gesture.startY-y)));
   // The stage sizes its dock from the detent, so it must follow the
   // drag live or the growing sheet would cover the lanes mid-drag.
   api.dockChanged?.();
   paint();
   return;
  }
  if(gesture.type==='scroll'){
   const dy=y-gesture.startY;
   if(Math.abs(dy)>2)gesture.moved=true;
   // Natural touch direction: content follows the finger.
   state.scrollTop=Math.max(0,gesture.startScroll-dy);
   paint();
   return;
  }
  if(gesture.type==='scrub'){
   const mods={shift:e.shiftKey,alt:e.altKey,coarse:gesture.coarse};
   gesture.node.onScrub?.(x-gesture.startX,mods);
   return;
  }
  if(gesture.type==='slider'){
   gesture.node.onDragAt?.(x);
   return;
  }
 });
 // A second finger down while scrubbing = coarse step (research §A5).
 canvas.addEventListener('pointerdown',e=>{
  if(gesture?.type==='scrub'&&e.pointerId!==gesture.pointerId)gesture.coarse=true;
 });
 function endGesture(e,cancelled){
  if(!gesture)return;
  const g=gesture;gesture=null;
  stopStepper();
  if(cancelled){
   if(g.type==='scrub'||g.type==='stepper')liveClear();
   if(g.type==='handle')state.sheetHOverride=null;
   paint();
   return;
  }
  if(g.type==='button'){
   const {x,y}=canvasPos(e);
   // Nodes are rebuilt on every paint, so compare by key, not identity.
   const node=hitTestNode(lastFrame?.nodes??[],x,y);
   if(node?.key===g.node.key)g.node.onClick?.();
   paint();
   return;
  }
  if(g.type==='scrub'){
   const {x,y}=canvasPos(e);
   // A tap (no drag) on a scrub value types the exact value instead.
   if(g.node.typeField&&Math.abs(x-g.startX)<6&&Math.abs(y-g.startY)<6){
    liveClear();
    startTextEdit(g.node.typeField);
    paint();
    return;
   }
   g.node.onCommit?.();return;
  }
  if(g.type==='stepper'){g.node.onCommit?.();return;}
  if(g.type==='slider'){g.node.onCommit?.();return;}
  if(g.type==='handle'){
   const provisional=state.sheetHOverride??lastFrame.sheetH;
   state.sheetHOverride=null;
   // A deep swipe down closes the sheet — unless a selection exists,
   // in which case it only collapses to peek.
   const refH=(bounds?.dockH??host.clientHeight)||1;
   const peekH=sheetHeightForDetent('peek',refH,sheetSide());
   if(provisional<peekH*0.5&&!hasSelection()){closePanel();return;}
   let next=nearestDetent(provisional,refH,sheetSide());
   // Swipe down never closes the sheet while a selection exists.
   if(next==='peek'&&hasSelection())next='peek';
   const from=state.detent;
   state.detent=next;
   if(from!==next)api.dockChanged?.();
   paint();
   return;
  }
 }
 canvas.addEventListener('pointerup',e=>endGesture(e,false));
 canvas.addEventListener('pointercancel',e=>endGesture(e,true));
 // The wheel keeps its own direction (research §A1): wheel down scrolls
 // the content down. Touch drags use the natural direction instead.
 canvas.addEventListener('wheel',e=>{
  if(!open||!state||!lastFrame)return;
  e.preventDefault();
  const maxScroll=Math.max(0,lastFrame.contentH-lastFrame.body.h);
  state.scrollTop=Math.max(0,Math.min(maxScroll,state.scrollTop+e.deltaY));
  paint();
 },{passive:false});
 canvas.addEventListener('keydown',e=>{
  if(!open||!state||!lastFrame)return;
  const focused=lastFrame.nodes.find(n=>n.key===state.focusKey);
  if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&focused?.kind==='scrub'){
   e.preventDefault();
   const dir=e.key==='ArrowRight'?1:-1;
   const step=focused.step*(e.shiftKey?10:e.altKey?0.1:1);
   liveSet(focused.key,(liveValue(focused.key,focused.value))+dir*step);
   focused.onCommit?.();
   return;
  }
  if(e.key==='Enter'&&focused){
   e.preventDefault();
   if(focused.kind==='button')focused.onClick?.();
   else if(focused.kind==='text')startTextEdit({key:focused.key,label:focused.aria,value:focused.value,
    inputmode:focused.inputmode,screenX:focused.x,screenY:focused.y,
    onInput:focused.onInput,onCommit:focused.onCommit});
  }
 });

 // ---- content builders -----------------------------------------------------
 function eventSummary(type,row){
  const obj=parseEventRow(type,row);
  if(type==='tempo')return `拍 ${obj.beat} · ${obj.bpm} BPM`;
  if(type==='speed'){
   const note=obj.speed===0?'停止':obj.speed<0?'逆走':obj.speed>=99999?'ジャンプ':'';
   return `拍 ${obj.beat} · 速度 ${obj.speed}${note?' ('+note+')':''}`;
  }
  if(type==='camera'){
   const axes=obj.values.map(v=>v===0?null:v).filter(v=>v!=null);
   return `拍 ${obj.beat} · 長さ ${obj.length} · ${MODE_LABEL[obj.mode]}${axes.length?' · '+axes.join(', '):''}`;
  }
  if(type==='colors')return `拍 ${obj.beat} · 長さ ${obj.length}`;
  return `拍 ${obj.beat} · レーン ${obj.lane} · 高さ ${obj.height}${obj.links.length?' · リンク '+obj.links.join(','):''}`;
 }
 function drawColorSwatch(g,x,y,w,h,token,theme){
  if(!token||token.kind==='null'){
   roundRect(g,x,y,w,h,3);g.fillStyle='#ffffff';g.fill();g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
   fitText(g,'null',x+w/2,y+h/2,8.5,w-4,'center',theme.sub,700);return;
  }
  if(token.kind==='clear'||token.kind==='res'){
   roundRect(g,x,y,w,h,3);g.fillStyle=token.kind==='clear'?'#f0f0f0':'#e8eefc';g.fill();
   g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
   fitText(g,token.kind,x+w/2,y+h/2,8.5,w-4,'center',theme.ink,700);return;
  }
  const alpha=(token.value>>>24)&255||255;
  roundRect(g,x,y,w,h,3);
  if(alpha<255){
   g.fillStyle='#ffffff';g.fill();
   g.save();roundRect(g,x,y,w,h,3);g.clip();g.fillStyle=intToHexRgb(token.value)??'#000';g.fillRect(x,y,w*alpha/255,h);g.restore();
   g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
  }else{g.fillStyle=intToHexRgb(token.value)??'#000000';g.fill();g.strokeStyle='#00000044';g.lineWidth=1;g.stroke();}
 }
 function syncHsv(s){
  const key=CHANNELS[s.activeChannel].key;
  const token=s.color?.[key];
  s.hsv=token?.kind==='int'?intToHsv(token.value):{h:0,s:0,v:0,alpha:255};
 }
 // Apply one field change to an event row, undoably. Returns the model's
 // result (false when nothing changed).
 function applyEventValue(type,index,field,value){
  const model=api.getModel();
  const rows=model.events()[type];
  if(!Number.isInteger(index)||!rows[index])return false;
  const obj=parseEventRow(type,rows[index]);
  if(field==='beat')obj.beat=value;
  else if(field==='bpm')obj.bpm=value;
  else if(field==='speed')obj.speed=value;
  else if(field==='length')obj.length=value;
  else if(field==='mode')obj.mode=value;
  else if(field==='lane')obj.lane=value;
  else if(field==='height')obj.height=value;
  else if(field.startsWith('axis'))obj.values[Number(field.slice(4))]=value;
  else return false;
  validateEventRow(type,obj);
  const result=model.updateEvent(type,index,serializeEventRow(type,obj));
  if(result)refocusEvent(type,obj.beat);
  return result;
 }
 function refocusEvent(type,beat){
  if(!state||state.kind!=='events')return;
  const rows=api.getModel().events()[type];
  const at=rows.findIndex(row=>Number(row[0])===round3Value(beat));
  if(at>=0){state.focusIndex=at;state.focusType=type;state.scrollToKey=`${type}:${at}`;}
 }
 // Keyframe-by-playhead (research §O9): the event at a beat, or the
 // value a change there would create. `beatOverride` fixes the beat
 // for the column-tap new-event form; otherwise it is the playhead.
 function playheadEvent(type,beatOverride){
  const model=api.getModel();
  const pb=round3Value(beatOverride??api.getCurrent().beat);
  const rows=model.events()[type];
  const index=rows.findIndex(row=>Number(row[0])===pb);
  const current=index>=0?parseEventRow(type,rows[index]):null;
  let previous=null;
  for(let i=rows.length-1;i>=0;i--){
   if(Number(rows[i][0])<pb){previous=parseEventRow(type,rows[i]);break;}
  }
  return {beat:pb,index,current,previous};
 }
 function defaultEventObj(type,beat){
  const model=api.getModel();
  if(type==='tempo')return {kind:'tempo',beat,bpm:model.meta().bpm??120};
  if(type==='speed')return {kind:'speed',beat,speed:1};
  if(type==='camera')return {kind:'camera',beat,length:round3Value(1/api.getDivide()),mode:'move',values:[0,0,0,0,0,0]};
  if(type==='colors')return {kind:'colors',beat,length:round3Value(1/api.getDivide()),
   bg:{kind:'null'},lane:{kind:'null'},notes:{kind:'null'}};
  return {kind:'guides',beat,lane:Math.max(.5,Math.min(4.5,api.getCurrent().lane)),height:api.getGuideHeight(),links:[]};
 }
 // Edit the event at a beat (O9): only when one already exists there.
 // Creating is gated behind the explicit "+ Keyframe" step (delta 4,
 // §D9): a value change on empty time stages the value in
 // state.pendingKey and never writes the model.
 function applyPlayheadValue(type,field,value,beatOverride){
  const model=api.getModel();
  const {beat,index}=playheadEvent(type,beatOverride);
  if(index<0)return false;
  return applyEventValue(type,index,field,value);
 }
 // Stage a value for a not-yet-created event at a beat: the pending
 // keyframe lives in the sheet state until "+ Keyframe" creates it.
 function stagePlayheadValue(type,field,value,beatOverride){
  const {beat,current,previous}=playheadEvent(type,beatOverride);
  if(!state.pendingKey||state.pendingKey.kind!==type||round3Value(state.pendingKey.beat)!==beat){
   const src=current??previous??defaultEventObj(type,beat);
   state.pendingKey={...src,beat};
   if(type==='camera')state.pendingKey.values=[...src.values];
   if(type==='colors'){state.pendingKey.bg={...src.bg};state.pendingKey.lane={...src.lane};state.pendingKey.notes={...src.notes};}
  }
  const next=state.pendingKey;
  if(field==='bpm')next.bpm=value;
  else if(field==='speed')next.speed=value;
  else if(field==='mode')next.mode=value;
  else if(field==='length')next.length=value;
  else if(field==='lane')next.lane=value;
  else if(field==='height')next.height=value;
  else if(field.startsWith('axis'))next.values[Number(field.slice(4))]=value;
  else return false;
  state.newEvent={type,beat};
  api.repaint();
  return true;
 }
 // The explicit "+ Keyframe" / "Add @ beat" step (delta 4): create
 // the staged event at its beat, then focus it as an existing event.
 // With nothing staged, the previous event's values carry over (its
 // length, mode, colours), else the type defaults.
 function createPendingKeyframe(type,beat){
  const model=api.getModel();
  const {previous}=playheadEvent(type,beat);
  let staged=state.pendingKey&&state.pendingKey.kind===type&&round3Value(state.pendingKey.beat)===beat
   ?state.pendingKey:previous??defaultEventObj(type,beat);
  staged={...staged,beat};
  if(type==='camera')staged.values=[...staged.values];
  if(type==='colors'){staged.bg={...staged.bg};staged.lane={...staged.lane};staged.notes={...staged.notes};}
  if(applyPanel(()=>model.addEventObj(type,staged))===undefined)return false;
  state.newEvent=null;state.pendingKey=null;
  state.tab=type;state.focusType=type;
  refocusEvent(type,beat);
  api.repaint();
  return true;
 }

 function buildEventsList(b,s,model,api){
  const {theme,contentW}=b;
  const showHalf=s.detent!=='peek',showFull=s.detent==='full';
  const data=model.events();
  const playhead=api.getCurrent().beat;
  if(showHalf){
   // Tabs: 5 category buttons in one row, with counts.
   {
    const types=EVENT_TYPES,gap=5,unit=(contentW-gap*(types.length-1))/types.length;let x=0;const startY=b.y;
    for(const type of types){
     const keep=b.y;b.y=startY;
     const count=data[type].length;
     const label=`${EVENT_SHORT[type]} (${count})`;
     b.button({key:'tab:'+type,label,aria:`${EVENT_SHORT[type]} ${count}件`,x,width:unit,height:34,size:fitFontSize(ctx,label,10.5,unit-10,700),
      active:s.tab===type,kind:s.tab===type?'primary':'normal',
      onClick:()=>{s.tab=type;s.focusType=type;s.focusIndex=null;s.newEvent=null;s.pendingKey=null;s.message='';s.scrollTop=0;api.repaint();}});
     x+=unit+gap;b.y=keep;
    }
    b.y=startY+34+10;
   }
   // Playhead row (O9): put the playhead where the change should
   // happen, change the value — the event is created only by the
   // explicit "+ Keyframe" step. A column tap on empty time opens
   // the same row at a fixed beat instead (the new-event form).
   if(s.newEvent)buildPlayheadRow(b,s,model,api,s.newEvent.beat);
   else buildPlayheadRow(b,s,model,api);
  }
  const rows=data[s.tab];
  if(!showHalf){
   // Peek: one row — identity + the one most-edited value + delete.
   if(s.focusIndex!=null&&rows[s.focusIndex]){
    buildEventPeek(b,s,model,api,s.tab,s.focusIndex);
   }else{
    buildPlayheadPeek(b,s,model,api);
   }
   return;
  }
  if(!rows.length)b.note(`${EVENT_LABELS[s.tab]} のイベントはありません。`);
  rows.forEach((row,index)=>{
   const focused=s.focusIndex===index&&s.focusType===s.tab;
   const rowKey=`${s.tab}:${index}`;
   const yy=b.y;
   const cardH=focused?null:50;
   if(!focused){
    const summary=eventSummary(s.tab,row);
    const cardW=contentW-48;
    b.draws.push(g=>{
     roundRect(g,0,yy,cardW,50,theme.fieldRadius);g.fillStyle=theme.field;g.fill();
     g.strokeStyle=theme.line;g.lineWidth=1.1;g.stroke();
     if(s.tab==='colors'){
      const obj=parseEventRow('colors',row);
      fitText(g,`拍 ${obj.beat} · 長さ ${obj.length}`,10,yy+15,12,cardW-20,'left',theme.ink,700);
      [obj.bg,obj.lane,obj.notes].forEach((token,i)=>{
       const cx=10+i*54,cy=yy+26;
       drawColorSwatch(g,cx,cy,22,16,token,theme);
       fitText(g,CHANNELS[i].label,cx+27,cy+8,9,24,'left',theme.sub,600);
      });
     }else fitText(g,summary,10,yy+25,12.5,cardW-20,'left',theme.ink,700);
    });
    b.nodes.push({key:'event:'+rowKey,kind:'button',aria:`${EVENT_SHORT[s.tab]} ${index+1} を編集`,
     x:b.body.x,y:b.body.y+yy-s.scrollTop,w:cardW,h:50,onClick:()=>{
      s.focusIndex=index;s.focusType=s.tab;s.scrollToKey=rowKey;api.repaint();}});
    b.rows.push({key:rowKey,y:yy,h:50});
    const delW=42;
    b.draws.push(g=>{
     roundRect(g,cardW+6,yy+5,delW,40,theme.buttonRadius);g.fillStyle='#ffffff';g.fill();
     g.strokeStyle=theme.danger;g.lineWidth=1.3;g.stroke();
     fitText(g,'削除',cardW+6+delW/2,yy+25,10.5,delW-4,'center',theme.danger,700);
    });
    b.nodes.push({key:'del:'+rowKey,kind:'button',aria:`${EVENT_SHORT[s.tab]} ${index+1} を削除`,
     x:b.body.x+cardW+6,y:b.body.y+yy+5-s.scrollTop,w:delW,h:40,
     onClick:()=>{applyPanel(()=>model.removeEvent(s.tab,index));if(s.focusIndex===index){s.focusIndex=null;}api.repaint();}});
    b.y=yy+50+8;
    return;
   }
   // Focused row: full property set, editable in place.
   b.rows.push({key:rowKey,y:yy,h:0});
   b.line(`${EVENT_LABELS[s.tab]} #${index+1} · 拍 ${parseEventRow(s.tab,row).beat}`,{size:12,color:theme.accent});
   buildEventFields(b,s,model,api,s.tab,index,row);
   if(showFull)buildEventAdvanced(b,s,model,api,s.tab,index,row);
   b.buttonRow([
    {key:'rowCollapse:'+rowKey,label:'たたむ',width:1,onClick:()=>{s.focusIndex=null;api.repaint();}},
    {key:'rowDelete:'+rowKey,label:'削除',kind:'danger',width:1,onClick:()=>{
     if(applyPanel(()=>model.removeEvent(s.tab,index))===true){s.focusIndex=null;api.repaint();}}},
   ],{height:34,size:11});
   b.rows[b.rows.length-1].h=b.y-yy;
  });
  b.gap(2);
  b.button({key:'addEvent',label:`＋ ${EVENT_SHORT[s.tab]} を追加（拍 ${round3Value(playhead)}）`,kind:'primary',onClick:()=>{
    const {index}=playheadEvent(s.tab);
    if(index>=0){s.focusIndex=index;s.focusType=s.tab;s.scrollToKey=`${s.tab}:${index}`;api.repaint();return;}
    const obj=defaultEventObj(s.tab,round3Value(playhead));
    if(applyPanel(()=>model.addEventObj(s.tab,obj))!==undefined){
     s.newEvent=null;s.pendingKey=null;
     refocusEvent(s.tab,obj.beat);api.repaint();
    }
  }});
  b.button({key:'close',label:'閉じる',onClick:closePanel});
 }
 function buildEventPeek(b,s,model,api,type,index){
  const row=model.events()[type][index];
  if(!row)return;
  const obj=parseEventRow(type,row);
  const key=`ev:${type}:${index}`;
  const onDelete=()=>{if(applyPanel(()=>model.removeEvent(type,index))===true){s.focusIndex=null;api.repaint();}};
  if(type==='tempo'){
   b.peekRow({key:key+':bpm',identity:eventSummary(type,row),value:obj.bpm,step:1,min:1,max:1000,
    onCommit:v=>applyEventValue(type,index,'bpm',v),onDelete});
  }else if(type==='speed'){
   b.peekRow({key:key+':speed',identity:eventSummary(type,row),value:obj.speed,step:0.1,
    onCommit:v=>applyEventValue(type,index,'speed',v),onDelete});
  }else if(type==='camera'){
   b.peekRow({key:key+':axis0',identity:eventSummary(type,row),value:obj.values[0],step:1,min:-9999,max:9999,
    onCommit:v=>applyEventValue(type,index,'axis0',v),onDelete});
  }else if(type==='colors'){
   b.peekRow({key:key+':colors',identity:eventSummary(type,row),
    onAction:()=>setDetent('half'),actionLabel:'くわしく編集',onDelete});
  }else{
   b.peekRow({key:key+':lane',identity:eventSummary(type,row),value:obj.lane,step:0.25,min:0.5,max:4.5,
    onCommit:v=>applyEventValue(type,index,'lane',v),onDelete});
  }
 }
 function buildPlayheadPeek(b,s,model,api){
  const type=s.tab;
  const {beat,index,current,previous}=playheadEvent(type);
  const key=`ph:${type}`;
  // A staged value (delta 4): the peek row names the pending state
  // and stages further changes — creation waits for "+ Keyframe" at
  // half detent. An existing event at the beat still edits directly.
  const staged=s.pendingKey&&s.pendingKey.kind===type&&round3Value(s.pendingKey.beat)===beat?s.pendingKey:null;
  const commit=(field,value)=>index>=0?applyPlayheadValue(type,field,value):stagePlayheadValue(type,field,value);
  const identity=label=>staged?`${label} · 新規`:label;
  if(type==='tempo'){
   const value=staged?staged.bpm:current?current.bpm:previous?previous.bpm:model.meta().bpm??120;
   b.peekRow({key:key+':bpm',identity:identity(`▶ ${beat}拍 BPM`),value,step:1,min:1,max:1000,
    onCommit:v=>commit('bpm',v)});
  }else if(type==='speed'){
   const value=staged?staged.speed:current?current.speed:previous?previous.speed:1;
   b.peekRow({key:key+':speed',identity:identity(`▶ ${beat}拍 速度`),value,step:0.1,
    onCommit:v=>commit('speed',v)});
  }else if(type==='camera'){
   const value=staged?staged:current?current:previous??defaultEventObj('camera',beat);
   b.peekRow({key:key+':axis0',identity:identity(`▶ ${beat}拍 Camera`),value:value.values[0],step:1,min:-9999,max:9999,
    onCommit:v=>commit('axis0',v)});
  }else if(type==='colors'){
   if(index>=0){
    b.peekRow({key:key+':colors',identity:`▶ ${beat}拍 色イベントあり`,
     onAction:()=>{s.focusIndex=index;s.focusType=type;s.scrollToKey=`${type}:${index}`;setDetent('half');},
     actionLabel:'編集'});
   }else{
    b.peekRow({key:key+':colors',identity:identity(`▶ ${beat}拍 色`),
     onAction:()=>{createPendingKeyframe('colors',beat);},actionLabel:'＋ 作成'});
   }
  }else{
   const value=staged?staged:current?current:previous??defaultEventObj('guides',beat);
   b.peekRow({key:key+':lane',identity:identity(`▶ ${beat}拍 ガイド`),value:value.lane,step:0.25,min:0.5,max:4.5,
    onCommit:v=>commit('lane',v)});
  }
 }
 function buildPlayheadRow(b,s,model,api,beatOverride){
  const {theme,contentW}=b;
  const type=s.tab;
  const {beat,index,current,previous}=playheadEvent(type,beatOverride);
  const fixed=beatOverride!=null;
  b.line(fixed?`▶ ${beat}拍に作成`:`▶ 再生ヘッド ${beat}拍`,{size:11.5,color:theme.accent,weight:700});
  const key=`ph:${type}`;
  // An existing event at the beat edits directly; on empty time the
  // value is staged and "+ Keyframe" creates it (delta 4, §D9) — a
  // value change never silently spawns an event.
  const commit=(field,value)=>index>=0?applyPlayheadValue(type,field,value,beat):stagePlayheadValue(type,field,value,beat);
  const staged=s.pendingKey&&s.pendingKey.kind===type&&round3Value(s.pendingKey.beat)===beat?s.pendingKey:null;
  if(type==='tempo'){
   const value=staged?staged.bpm:current?current.bpm:previous?previous.bpm:model.meta().bpm??120;
   b.scrub({key:key+':bpm',label:index>=0?'この拍のBPM':'BPM（＋ Keyframe でこの拍に作成）',value,step:1,min:1,max:1000,
    onCommit:v=>commit('bpm',v)});
  }else if(type==='speed'){
   const value=staged?staged.speed:current?current.speed:previous?previous.speed:1;
   b.scrub({key:key+':speed',label:index>=0?'この拍の速度':'速度（＋ Keyframe でこの拍に作成）',value,step:0.1,
    onCommit:v=>commit('speed',v)});
  }else if(type==='camera'){
   const value=staged?staged:current?current:previous??defaultEventObj('camera',beat);
   b.buttonRow(['move','abs','res'].map(mode=>({key:key+':mode'+mode,label:MODE_LABEL[mode],width:1,
    kind:value.mode===mode?'primary':'normal',
    onClick:()=>{commit('mode',mode);api.repaint();}})),{height:34,size:11});
   b.scrub({key:key+':axis0',label:index>=0?'X':'X（＋ Keyframe でこの拍に作成）',value:value.values[0],step:1,min:-9999,max:9999,
    onCommit:v=>commit('axis0',v)});
  }else if(type==='colors'){
   if(index>=0){
    b.button({key:key+':focus',label:`拍 ${beat} の色イベントを編集`,kind:'primary',
     onClick:()=>{s.focusIndex=index;s.focusType=type;s.scrollToKey=`${type}:${index}`;api.repaint();}});
   }else{
    b.button({key:key+':create',label:`＋ 拍 ${beat} に色イベント`,kind:'primary',
     onClick:()=>{createPendingKeyframe('colors',beat);}});
   }
  }else{
   const value=staged?staged:current?current:previous??defaultEventObj('guides',beat);
   b.twoFields(
    {scrub:true,key:key+':lane',label:index>=0?'レーン':'レーン（＋ Keyframe でこの拍に作成）',value:value.lane,step:0.25,min:0.5,max:4.5,
     onCommit:v=>commit('lane',v)},
    {scrub:true,key:key+':height',label:'高さ',value:value.height,step:1,min:0,max:100,
     onCommit:v=>commit('height',v)});
  }
  // The explicit creation step on empty time (delta 4): colours
  // already create from their own button above.
  if(index<0&&type!=='colors'){
   b.button({key:key+':addKeyframe',label:`＋ Keyframe @ ${beat}拍`,kind:'primary',
    onClick:()=>{createPendingKeyframe(type,beat);}});
  }
  void theme;void contentW;
 }
 function buildEventFields(b,s,model,api,type,index,row){
  const obj=parseEventRow(type,row);
  const key=`ev:${type}:${index}`;
  const beatField={scrub:true,key:key+':beat',label:'拍',value:obj.beat,step:0.25,
   onCommit:v=>applyEventValue(type,index,'beat',v)};
  if(type==='tempo'){
   b.twoFields(beatField,
    {scrub:true,key:key+':bpm',label:'BPM',value:obj.bpm,step:1,min:1,max:1000,
     onCommit:v=>applyEventValue(type,index,'bpm',v)});
   b.note('拍の位置からBPMが変わります（0 より大きく 1000 以下）。');
  }else if(type==='speed'){
   b.twoFields(beatField,
    {scrub:true,key:key+':speed',label:'速度',value:obj.speed,step:0.1,
     onCommit:v=>applyEventValue(type,index,'speed',v)});
   b.note('0 = 停止 / 負の値 = 逆走 / 99999・999999 = ジャンプ');
  }else if(type==='camera'){
   b.twoFields(beatField,
    {scrub:true,key:key+':length',label:'長さ（拍）',value:obj.length,step:0.25,min:0,
     onCommit:v=>applyEventValue(type,index,'length',v)});
   b.line('方式',{size:10.5,color:b.theme.sub});
   b.buttonRow(['move','abs','res'].map(mode=>({key:key+':mode'+mode,label:MODE_LABEL[mode],width:1,
    kind:obj.mode===mode?'primary':'normal',
    onClick:()=>{applyPanel(()=>applyEventValue(type,index,'mode',mode));api.repaint();}})),{height:34,size:11});
   b.line('位置',{size:10.5,color:b.theme.sub});
   for(let r=0;r<1;r++){
    b.twoFields(
     {scrub:true,key:key+':axis0',label:'X',value:obj.values[0],step:1,min:-9999,max:9999,onCommit:v=>applyEventValue(type,index,'axis0',v)},
     {scrub:true,key:key+':axis1',label:'Y',value:obj.values[1],step:1,min:-9999,max:9999,onCommit:v=>applyEventValue(type,index,'axis1',v)});
   }
   b.twoFields(
    {scrub:true,key:key+':axis2',label:'Z',value:obj.values[2],step:1,min:-9999,max:9999,onCommit:v=>applyEventValue(type,index,'axis2',v)},
    {scrub:true,key:key+':axis3',label:'RX',value:obj.values[3],step:1,min:-9999,max:9999,onCommit:v=>applyEventValue(type,index,'axis3',v)});
   b.twoFields(
    {scrub:true,key:key+':axis4',label:'RY',value:obj.values[4],step:1,min:-9999,max:9999,onCommit:v=>applyEventValue(type,index,'axis4',v)},
    {scrub:true,key:key+':axis5',label:'RZ',value:obj.values[5],step:1,min:-9999,max:9999,onCommit:v=>applyEventValue(type,index,'axis5',v)});
   b.note('うごく=相対移動 / そこにいく=絶対位置 / もどる=初期位置へ戻す（数値は無視されます）。値は -9999〜9999。');
  }else if(type==='colors'){
   b.twoFields(beatField,
    {scrub:true,key:key+':length',label:'長さ（拍）',value:obj.length,step:0.25,min:0,
     onCommit:v=>applyEventValue(type,index,'length',v)});
   buildColorFields(b,s,model,api,type,index,obj);
  }else{
   b.twoFields(beatField,
    {scrub:true,key:key+':lane',label:'レーン (0.5〜4.5)',value:obj.lane,step:0.25,min:0.5,max:4.5,
     onCommit:v=>applyEventValue(type,index,'lane',v)});
   b.scrub({key:key+':height',label:'高さ (0〜100)',value:obj.height,step:1,min:0,max:100,
    onCommit:v=>applyEventValue(type,index,'height',v)});
   b.heading('リンク');
   b.note('ガイド同士は「ノーツ・ガイドをつなぐ」/「ノードをリンク」ツールで2回タップして切り替えます。');
   if(obj.links.length){
    for(const [i,token] of obj.links.entries()){
     const target=token-1;
     b.button({key:key+':unlink'+i,label:`リンク先 #${token} を解除`,kind:'danger',height:34,size:11,
      onClick:()=>{applyPanel(()=>model.toggleClassicGuideLink(index,target));api.repaint();}});
    }
   }else b.note('リンクなし');
  }
 }
 function buildEventAdvanced(b,s,model,api,type,index,row){
  const obj=parseEventRow(type,row);
  b.gap(2);b.heading('詳細');
  b.button({key:`adv:move:${type}:${index}`,label:`このイベントを再生ヘッド（${round3Value(api.getCurrent().beat)}拍）へ移動`,height:34,size:11,
   onClick:()=>{applyPanel(()=>model.moveEventBeat(type,index,api.getCurrent().beat));api.repaint();}});
  if(type==='tempo'){
   b.button({key:`adv:meta:${type}:${index}`,label:`このBPMを曲全体のBPMにする`,height:34,size:11,
    onClick:()=>{applyPanel(()=>model.updateMeta({bpm:obj.bpm}));api.repaint();}});
  }
  if(type==='colors'){
   b.line('チャンネルの種類',{size:10.5,color:b.theme.sub});
   for(const channel of CHANNELS){
    b.buttonRow(['null','clear','res'].map(kindName=>({key:`adv:color:${type}:${index}:${channel.key}:${kindName}`,
     label:`${channel.label} = ${kindName}`,width:1,
     kind:obj[channel.key].kind===kindName?'primary':'normal',
     onClick:()=>{applyPanel(()=>model.setEventColor(type,index,channel.key,{kind:kindName}));api.repaint();}})),{height:34,size:11});
   }
  }
 }
 function buildColorFields(b,s,model,api,type,index,obj){
  const {theme,contentW}=b;
  const key=`ev:${type}:${index}`;
  // Keep the HSV editor's channel in the sheet state; the colour itself
  // lives in the model row and is committed per gesture.
  if(!s.color||s.colorRow!==`${type}:${index}`){
   s.color={bg:obj.bg,lane:obj.lane,notes:obj.notes};
   s.colorRow=`${type}:${index}`;
   s.copied=null;
   syncHsv(s);
  }
  const rowH=44,swatchH=26,chipH=26;
  CHANNELS.forEach((channel,i)=>{
   const yy=b.y;const cy=yy+rowH/2;const active=s.activeChannel===i;const token=obj[channel.key];
   b.draws.push(g=>{
    roundRect(g,0,yy,contentW,rowH,theme.fieldRadius);
    g.fillStyle=active?theme.pale:theme.field;g.fill();
    g.strokeStyle=active?theme.accent:theme.line;g.lineWidth=active?2:1.1;g.stroke();
    drawColorSwatch(g,10,yy+(rowH-swatchH)/2,34,swatchH,token,theme);
    fitText(g,channel.label,52,cy,12,46,'left',theme.ink,700);
    const display=token.kind==='int'?intToHexRgb(token.value,{alpha:true}):token.kind;
    fitText(g,display,102,cy,13,contentW-102-58,'left',theme.ink,600);
    roundRect(g,contentW-52,yy+(rowH-chipH)/2,44,chipH,theme.buttonRadius);g.fillStyle=theme.button;g.fill();
    g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
    fitText(g,'コピー',contentW-30,cy,9.5,40,'center',theme.buttonInk,700);
   });
   b.nodes.push({key:key+':channel:'+channel.key,kind:'button',aria:`${channel.label}を選ぶ`,
    x:b.body.x,y:b.body.y+yy-s.scrollTop,w:98,h:rowH,onClick:()=>{s.activeChannel=i;s.color[channel.key]=token;syncHsv(s);api.repaint();}});
   b.nodes.push({key:key+':hex:'+channel.key,kind:'text',aria:`${channel.label}の色コード`,
    value:token.kind==='int'?intToHexRgb(token.value,{alpha:true}):token.kind,inputmode:'text',
    x:b.body.x+102,y:b.body.y+yy+7-s.scrollTop,w:contentW-102-58,h:rowH-14,screenX:102,screenY:yy+7,
    onInput:v=>{liveSet(key+':hex:'+channel.key,v);},
    onCommit:v=>{liveClear(key+':hex:'+channel.key);
     try{const parsed=parseColorInput(v);applyPanel(()=>model.setEventColor(type,index,channel.key,parsed));s.message='';}
     catch(e){s.message=e.message;}
     api.repaint();}});
   b.nodes.push({key:key+':copy:'+channel.key,kind:'button',aria:`${channel.label}の色をコピー`,
    x:b.body.x+contentW-52,y:b.body.y+yy+9-s.scrollTop,w:44,h:rowH-18,
    onClick:()=>{s.copied=token;s.message='色をコピーしました。';api.repaint();}});
   b.y=yy+rowH+6;
  });
  b.gap(2);
  b.line('パレット',{size:10.5,color:theme.sub});
  const cols=8,gapC=4,cell=(contentW-gapC*(cols-1))/cols,cellH=30;
  const palY=b.y;
  PALETTE.forEach((hex,palIndex)=>{
   const col=palIndex%cols,row=Math.floor(palIndex/cols);
   const cx=col*(cell+gapC),cy=palY+row*(cellH+gapC);
   b.draws.push(g=>{
    roundRect(g,cx,cy,cell,cellH,b.style==='re013'?2:6);g.fillStyle=hex;g.fill();
    g.strokeStyle=b.style==='nodenote'?'#5a5a5a':theme.line;g.lineWidth=1;g.stroke();
   });
   b.nodes.push({key:key+':pal:'+palIndex,kind:'button',aria:`パレット色 ${palIndex+1}`,
    x:b.body.x+cx,y:b.body.y+cy-s.scrollTop,w:cell,h:cellH,
    onClick:()=>{const value=parseInt(hex.slice(1),16);
     applyPanel(()=>model.setEventColor(type,index,CHANNELS[s.activeChannel].key,
      {kind:'int',value:(((0xff<<24)>>>0)|value)>>>0}));
     api.repaint();}});
  });
  const lastRowY=palY+3*(cellH+gapC);
  {
   const cx=6*(cell+gapC),cy=lastRowY;
   b.draws.push(g=>{
    roundRect(g,cx,cy,cell,cellH,b.style==='re013'?2:6);g.fillStyle=theme.button;g.fill();
    g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
    fitText(g,'copy',cx+cell/2,cy+cellH/2,9.5,cell-4,'center',theme.buttonInk,700);
   });
   b.nodes.push({key:key+':palCopy',kind:'button',aria:'色をコピー',x:b.body.x+cx,y:b.body.y+cy-s.scrollTop,w:cell,h:cellH,
    onClick:()=>{s.copied=obj[CHANNELS[s.activeChannel].key];s.message='色をコピーしました。';api.repaint();}});
   const px=cx+cell+gapC;
   b.draws.push(g=>{
    roundRect(g,px,cy,cell,cellH,b.style==='re013'?2:6);
    if(s.copied?.kind==='int'){g.fillStyle=intToHexRgb(s.copied.value)??'#fff';g.fill();}
    else{g.fillStyle=theme.button;g.fill();}
    g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
    if(!s.copied||s.copied.kind!=='int')fitText(g,'paste',px+cell/2,cy+cellH/2,9.5,cell-4,'center',theme.buttonInk,700);
   });
   b.nodes.push({key:key+':palPaste',kind:'button',aria:'色を貼り付け',x:b.body.x+px,y:b.body.y+cy-s.scrollTop,w:cell,h:cellH,
    onClick:()=>{if(!s.copied){s.message='先に色をコピーしてください。';}
     else{applyPanel(()=>model.setEventColor(type,index,CHANNELS[s.activeChannel].key,s.copied));s.message='';}
     api.repaint();}});
  }
  b.y=lastRowY+cellH+10;
  const channel=CHANNELS[s.activeChannel];
  b.line(`${channel.label}のHSV`,{size:10.5,color:theme.sub});
  const token=obj[channel.key];
  const hsv=token.kind==='int'?intToHsv(token.value):{h:0,s:0,v:0,alpha:255};
  const sliders=[
   {key:'h',label:'H',min:0,max:360,step:30,value:hsv.h},
   {key:'s',label:'S',min:0,max:255,step:51,value:hsv.s},
   {key:'v',label:'V',min:0,max:255,step:31.875,value:hsv.v},
  ];
  for(const slider of sliders){
   const liveKey=`${key}:hsv:${slider.key}`;
   const shown=liveValue(liveKey,slider.value);
   const yy=b.y;const trackH=30;
   b.draws.push(g=>{
    fitText(g,slider.label,0,yy+trackH/2,12,18,'left',theme.ink,800);
    fitText(g,String(Math.round(shown)),contentW,yy+trackH/2,12,44,'right',theme.ink,700);
    const x0=22,x1=contentW-50,tx=yy+trackH/2;
    if(slider.key==='h'){
     const grad=g.createLinearGradient(x0,0,x1,0);
     ['#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff','#ff0000'].forEach((c,i,arr)=>grad.addColorStop(i/(arr.length-1),c));
     g.fillStyle=grad;
    }else if(slider.key==='s'){
     const base=intToHexRgb(hsvToInt(hsv.h,255,hsv.v||255))??'#ff0000';
     const grad=g.createLinearGradient(x0,0,x1,0);grad.addColorStop(0,'#d0d0d0');grad.addColorStop(1,base);g.fillStyle=grad;
    }else{
     const base=intToHexRgb(hsvToInt(hsv.h,hsv.s,255))??'#ff0000';
     const grad=g.createLinearGradient(x0,0,x1,0);grad.addColorStop(0,'#101010');grad.addColorStop(1,base);g.fillStyle=grad;
    }
    roundRect(g,x0,tx-4,x1-x0,8,4);g.fill();
    const frac=(Number(shown)-slider.min)/(slider.max-slider.min);
    g.fillStyle='#ffffff';g.strokeStyle=theme.ink;g.lineWidth=1.6;
    g.beginPath();g.arc(x0+Math.max(0,Math.min(1,frac))*(x1-x0),tx,6.5,0,Math.PI*2);g.fill();g.stroke();
   });
   b.nodes.push({key:liveKey,kind:'slider',aria:`色相 ${slider.label}`,value:shown,min:slider.min,max:slider.max,
    x:b.body.x,y:b.body.y+yy-s.scrollTop,w:contentW,h:trackH,
    onDragAt:px=>{
     const frac2=Math.max(0,Math.min(1,(px-(b.body.x+22))/((contentW-50)-22)));
     liveSet(liveKey,slider.min+frac2*(slider.max-slider.min));paint();},
    onCommit:()=>commitLive(liveKey,v=>{
     const next={h:slider.key==='h'?v:hsv.h,s:slider.key==='s'?v:hsv.s,v:slider.key==='v'?v:hsv.v};
     return model.setEventColor(type,index,channel.key,{kind:'int',value:hsvToInt(next.h,next.s,next.v)});
    })});
   b.y=yy+trackH+4;
  }
  {
   const yy=b.y;const hh=30;
   b.draws.push(g=>{
    const bg=obj.bg.kind==='int'?intToHexRgb(obj.bg.value):'#ffffff';
    const lane=obj.lane.kind==='int'?intToHexRgb(obj.lane.value):'#cccccc';
    const notes=obj.notes.kind==='int'?intToHexRgb(obj.notes.value):'#6666ff';
    roundRect(g,0,yy,contentW,hh,theme.fieldRadius);g.fillStyle=bg;g.fill();g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
    g.fillStyle=lane;for(let i=1;i<4;i++)g.fillRect(contentW*i/4-1,yy+4,2,hh-8);
    g.fillStyle=notes;for(let i=1;i<=4;i++){roundRect(g,contentW*(i-.5)/4-9,yy+hh/2-5,18,10,3);g.fill();}
   });
   b.y=yy+hh+8;
  }
  b.note('色は #rrggbb / #rrggbbaa、または null / clear / res で入力できます。');
 }

 function buildContent(b,s,model,api){
  const {theme,style,contentW}=b;
  const showHalf=s.detent!=='peek',showFull=s.detent==='full';
  if(s.message){
   const msg=s.message;
   const color=/できません|不正|入力して|超え|ください|範囲|見つかり/.test(msg)?theme.danger:theme.accent;
   const yy=b.y;b.draws.push(g=>fitText(g,msg,0,yy+9,11,contentW,'left',color,700));b.y=yy+22;
  }
  if(s.kind==='events'){buildEventsList(b,s,model,api);return;}
  if(s.kind==='note'){
   const note=s.details.note;
   const current=model.notes.includes(note)?note:s.details.note;
   const outgoing=model.connections.filter(([a])=>a===current);
   const incoming=model.connections.filter(([,b2])=>b2===current);
   const D=s.draft;
   const key='note';
   // Peek: one row — identity + beat (the most-edited value) + delete.
   if(!showHalf){
    b.peekRow({key:key+':beat',identity:`#${current.id} · ${current.beat}拍 · レーン ${current.lane}`,
     value:Number(liveValue(key+':beat',D.beat)),step:0.25,
     onCommit:v=>{const ok=applyNotePanel(()=>model.updateNote(current,{beat:v}));
      if(ok){D.beat=String(v);}api.repaint();return ok;},
     onDelete:()=>{if(applyNotePanel(()=>model.toggleNote(current))===true){closePanel();}}});
    return;
   }
   b.line(`#${current.id} (拍 ${current.beat} / レーン ${current.lane})${model.selected.size>1?` ・ 選択中 ${model.selected.size} 件`:''}`,
    {size:13,color:theme.ink,weight:700});
   b.scrub({key:key+':beat',label:'拍',value:Number(liveValue(key+':beat',D.beat)),step:0.25,
    onCommit:v=>{const ok=applyNotePanel(()=>model.updateNote(current,{beat:v}));
     if(ok){D.beat=String(v);}api.repaint();return ok;}});
   b.buttonRow([
    {key:'noteExpand',label:'たたむ',width:1.4,
     onClick:()=>setDetent('peek')},
    {key:'noteDelete',label:'削除',kind:'danger',width:1,onClick:()=>{
     if(applyNotePanel(()=>model.toggleNote(current))===true){closePanel();}}},
   ],{height:38,size:12});
   b.twoFields(
    {scrub:true,key:key+':lane',label:'レーン',value:Number(liveValue(key+':lane',D.lane)),step:0.25,min:0.5,max:4.5,
     onCommit:v=>{const ok=applyNotePanel(()=>model.updateNote(current,{lane:v}));if(ok)D.lane=String(v);api.repaint();return ok;}},
    {scrub:true,key:key+':width',label:'幅',value:Number(liveValue(key+':width',D.width)),step:0.5,min:0.5,
     onCommit:v=>{const ok=applyNotePanel(()=>model.updateNote(current,{width:v}));if(ok)D.width=String(v);api.repaint();return ok;}});
   b.scrub({key:key+':height',label:'高さ',value:Number(liveValue(key+':height',D.height)),step:1,
    onCommit:v=>{const ok=applyNotePanel(()=>model.updateNote(current,{height:v}));if(ok)D.height=String(v);api.repaint();return ok;}});
   if(model.selected.size>1){
    b.button({key:'applySelected',label:`選択中の ${model.selected.size} 件に幅・高さを適用`,onClick:()=>{
      const ok=applyNotePanel(()=>model.updateSelected({width:s.draft.width,height:s.draft.height}));
      if(ok!==undefined&&ok!==false)s.message='選択中のノーツに適用しました。';api.repaint();
    }});
   }
   b.gap(2);b.heading('幅スナップ');
   {
    const snapRow=[0.5,1,1.5,2,3];
    const gap=6,unit=(contentW-gap*(snapRow.length-1))/snapRow.length;let x=0;const startY=b.y;let bottom=b.y;
    for(const value of snapRow){
     const keep=b.y;b.y=startY;
     b.button({key:'snap'+value,label:'幅 '+value,aria:'幅 '+value,x,width:unit,height:34,size:11,
      onClick:()=>{const ok=applyNotePanel(()=>model.updateNote(current,{width:value}));if(ok!==undefined&&ok!==false){s.message='更新しました。';s.draft.width=String(value);}api.repaint();}});
     bottom=Math.max(bottom,b.y);b.y=keep;x+=unit+gap;
    }
    b.y=bottom;
   }
   if(showFull){
    b.gap(2);b.heading(`リンク（${outgoing.length+incoming.length}）`);
    b.note('「ノードをリンク」ツールで、つなぐノーツを2回タップして切り替えます。同じノーツを2回タップすると全リンクを解除します。');
    let linkCount=0;
    for(const [a,b2] of outgoing){
     b.buttonRow([
      {key:'linkText'+linkCount,label:`→ #${b2.id} (拍 ${b2.beat} / レーン ${b2.lane})`,kind:'normal',width:3,onClick:()=>{}},
      {key:'unlink'+linkCount,label:'解除',kind:'danger',width:1,onClick:()=>{applyNotePanel(()=>model.unlinkNotes(a,b2));api.repaint();}},
     ],{height:34,size:11});linkCount++;
    }
    for(const [a,b2] of incoming){
     b.buttonRow([
      {key:'linkText'+linkCount,label:`← #${a.id} (拍 ${a.beat} / レーン ${a.lane})`,kind:'normal',width:3,onClick:()=>{}},
      {key:'unlink'+linkCount,label:'解除',kind:'danger',width:1,onClick:()=>{applyNotePanel(()=>model.unlinkNotes(a,b2));api.repaint();}},
     ],{height:34,size:11});linkCount++;
    }
    if(outgoing.length+incoming.length){
     b.button({key:'clearLinks',label:'リンクをすべて解除',kind:'danger',onClick:()=>{applyNotePanel(()=>model.clearLinks(current));api.repaint();}});
    }
   }
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='meta'){
   const D=s.draft;
   // Peek: one row — Map情報 + BPM.
   if(!showHalf){
    b.peekRow({key:'meta:bpm',identity:'Map情報',value:Number(liveValue('meta:bpm',D.bpm))||120,
     step:1,min:1,max:1000,
     onCommit:v=>{const ok=applyPanel(()=>model.updateMeta({bpm:v}));if(ok){D.bpm=String(v);}api.repaint();}});
    return;
   }
   b.text({key:'meta:title',label:'曲名',aria:'曲名',value:liveValue('meta:title',D.title),
    inputmode:'text',onInput:v=>{D.title=v;},onCommit:v=>{D.title=v;}});
   b.scrub({key:'meta:bpm',label:'BPM',value:Number(liveValue('meta:bpm',D.bpm))||120,step:1,min:1,max:1000,
    onCommit:v=>{const ok=applyPanel(()=>model.updateMeta({bpm:v}));if(ok){D.bpm=String(v);}api.repaint();}});
   if(showHalf){
    b.twoFields(
     {key:'meta:difficulty',label:'難易度名',aria:'難易度名',value:liveValue('meta:difficulty',D.difficulty),
      inputmode:'text',onInput:v=>{D.difficulty=v;},onCommit:v=>{D.difficulty=v;}},
     {key:'meta:level',label:'レベル',aria:'レベル',value:liveValue('meta:level',D.level),
      inputmode:'text',onInput:v=>{D.level=v;},onCommit:v=>{D.level=v;}});
    b.text({key:'meta:offset',label:'初期 offset (ms)',aria:'初期 offset',value:liveValue('meta:offset',D.offset),
     inputmode:'decimal',onInput:v=>{D.offset=v;},onCommit:v=>{D.offset=v;}});
    b.button({key:'metaApply',label:'適用',kind:'primary',onClick:()=>{
     const ok=applyPanel(()=>model.updateMeta({title:D.title,difficulty:D.difficulty,level:D.level,bpm:D.bpm,offset:D.offset}));
     if(ok!==undefined&&ok!==false){
      s.message='更新しました。';
      const meta=model.meta();
      D.title=String(meta.title??'');D.difficulty=String(meta.difficulty??'');
      D.level=String(meta.level??'');D.bpm=String(meta.bpm??'');D.offset=String(meta.offset??'');
     }
     api.repaint();
    }});
   }
   if(showFull){
    b.gap(4);
    const count=model.notes.length;
    b.button({key:'removeAll',label:`全ノーツを削除 (${count})`,kind:'danger',
     onClick:()=>{
      if(!model.notes.length){s.message='ノーツがありません。';api.repaint();return;}
      if(applyNotePanel(()=>model.removeAllNotes()))s.message='すべてのノーツを削除しました。';
      api.repaint();
     }});
   }
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='timing'){buildTiming(b,s,model,api,showHalf,showFull);return;}
  if(s.kind==='check'){
   const findings=s.findings??[];
   if(!findings.length)b.note('問題は見つかりませんでした。');
   findings.forEach((finding,i)=>{
    const beat=finding.beat??0;
    b.buttonRow([
     {key:'check:'+i,label:`${finding.message??finding.kind??'問題'}（${beat}拍）`,width:3,
      onClick:()=>{api.jumpToBeat?.(beat)??api.repaint();}},
     {key:'checkJump:'+i,label:'移動',kind:'primary',width:1,
      onClick:()=>{api.jumpToBeat?.(beat)??api.repaint();}},
    ],{height:38,size:11});
    // Resnap is offered only when the stage exposes it; the model
    // itself has no resnap operation, so the button is omitted then.
    if(finding.kind==='unsnapped'&&typeof api.resnapNote==='function'){
     b.button({key:'checkResnap:'+i,label:'スナップに合わせる',height:34,size:11,
      onClick:()=>{api.resnapNote?.(finding);api.repaint();}});
    }
   });
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='selection'){
   const count=model.selected?.size??0;
   b.line(`選択中 ${count} 件`,{size:13,color:theme.ink,weight:700});
   if(!count){b.note('ノーツを選択してください。');b.button({key:'close',label:'閉じる',onClick:closePanel});return;}
   b.buttonRow([
    {key:'selCopy',label:'コピー',width:1,onClick:async()=>{
      const clip=api.copySelection?.()??model.copyNotes();
      s.clipboard=clip??null;
      s.message=clip?'コピーしました。':'コピーできませんでした。';api.repaint();}},
    {key:'selPaste',label:'貼り付け',width:1,onClick:()=>{
      const clip=s.clipboard;
      if(!clip){s.message='先にコピーしてください。';api.repaint();return;}
      const anchor={beat:api.getCurrent().beat,lane:api.getCurrent().lane};
      const ok=api.pasteSelection?.(clip)??applyNotePanel(()=>model.pasteNotes(clip,anchor));
      if(ok!==undefined&&ok!==false)s.message='貼り付けました。';
      api.repaint();}},
    {key:'selDelete',label:'削除',kind:'danger',width:1,onClick:()=>{
      if(applyNotePanel(()=>model.removeSelected())===true){closePanel();}}},
   ],{height:38,size:12});
   b.buttonRow([
    {key:'selMirror',label:'ミラー',width:1,onClick:()=>{
      const before=new Map([...model.selected].map(n=>[n,n.lane]));
      const ok=applyNotePanel(()=>model.transformSelected(n=>({lane:5-n.lane})));
      if(ok!==undefined&&ok!==false)s.message=`左右を反転しました（${[...model.selected].filter(n=>before.get(n)!==n.lane).length}件）。`;api.repaint();}},
    {key:'selQuantize',label:'量子化',width:1,onClick:()=>{
      const divide=api.getDivide?.()??4;
      const before=new Map([...model.selected].map(n=>[n,n.beat]));
      const ok=applyNotePanel(()=>model.transformSelected(n=>({beat:quantizeBeatValue(n.beat,divide)})));
      if(ok!==undefined&&ok!==false)s.message=`スナップに合わせました（${[...model.selected].filter(n=>before.get(n)!==n.beat).length}件）。`;api.repaint();}},
   ],{height:38,size:12});
   // Slide, link-existing (refined delta 2, doc §B7): select exactly
   // two notes and link them. The Slide pill in the Note tool is the
   // other operation (slide-stamp: creates two notes + a link); this
   // action only ever links notes that already exist.
   b.buttonRow([
    {key:'selSlide',label:'スライド（リンク）',width:1,disabled:count!==2,onClick:()=>{
      const [a,b]=[...model.selected];
      const linked=model.connections.some(([x,y])=>(x===a&&y===b)||(x===b&&y===a));
      const ok=applyNotePanel(()=>model.toggleSelectionLinks());
      if(ok!==undefined&&ok!==false)s.message=linked?'スライドを外しました。':'スライドにしました。';api.repaint();}},
   ],{height:38,size:12});
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='craft'){
   const D=s.draft,def=craftParamDef(D.type)??CRAFT_PARAM_DEFS[0];
   const count=model.selected.size;
   b.note(count?`選択中 ${count} 件に適用します。`:'ノーツを選択してください。');
   b.buttonRow(CRAFT_PARAM_DEFS.map(d=>({key:'craftType'+d.id,label:d.label,width:1,
    kind:D.type===d.id?'primary':'normal',
    onClick:()=>{D.type=d.id;D.params=craftDefaultParams(d.id);api.repaint();}})),{height:34,size:11});
   if(showHalf){
    for(const p of def.params){
     if(p.options){
      b.heading(p.label);
      b.buttonRow(p.options.map(value=>({key:'craftOpt'+p.key+value,label:value,width:1,
       kind:String(D.params[p.key])===value?'primary':'normal',
       onClick:()=>{D.params[p.key]=value;api.repaint();}})),{height:34,size:11});
     }
    }
    const numeric=def.params.filter(p=>!p.options);
    for(let i=0;i<numeric.length;i+=2){
     const [p1,p2]=[numeric[i],numeric[i+1]];
     const fieldFor=p=>({key:'craftParam'+p.key,label:`${p.label} (${p.min}〜${p.max})`,aria:p.label,
      value:String(D.params[p.key]??p.def),inputmode:'decimal',
      onInput:v=>{D.params[p.key]=v;}});
     if(p2)b.twoFields(fieldFor(p1),fieldFor(p2));
     else b.text(fieldFor(p1));
    }
   }
   b.button({key:'craftApply',label:'適用',kind:'primary',onClick:()=>{
    if(!model.selected.size){s.message='ノーツを選択してください。';api.repaint();return;}
    const params=clampCraftParams(D.type,D.params);
    const ok=applyNotePanel(()=>{
     if(D.type==='subdivide'){
      const plan=subdividePlan(params,[...model.selected],api.getDivide?.()??4);
      let changed=false;
      for(const t of plan.toggles){if(model.toggle(t.beat,t.lane))changed=true;}
      return changed;
     }
     const mapper=craftMapper(D.type,params,[...model.selected]);
     if(!mapper)return false;
     return model.transformSelected(mapper);
    });
    if(ok!==undefined&&ok!==false)s.message='適用しました。';
    api.repaint();
   }});
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='mods'){
   const mods=model.mods??[];
   const busy=api.isModBusy?.()??false;
   const atLimit=mods.length>=MOD_SOURCE_COUNT_LIMIT;
   b.heading('Mapに同梱する');
   for(const [language,label] of MOD_FORMATS){
    b.button({key:'modAdd:'+language,label,aria:label,
     disabled:busy||atLimit,
     onClick:()=>api.pickModFile?.(language)});
   }
   if(mods.length){
    b.heading('このMapのMod');
    b.note('タップすると Map から削除します。再生には未対応です。');
    for(const source of mods){
     b.button({key:'modRemove:'+source.id,label:source.name,
      aria:source.name+' 再生未対応 · Mapから削除',
      disabled:busy,
      onClick:()=>api.removeMod?.(source.id)});
    }
   }
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='preview'){
   const base=api.getBase?.()??0;
   const metronome=api.isMetronomeOn?.()??false;
   b.heading('試聴');
   b.button({key:'previewMetronome',label:metronome?'メトロノーム: オン':'メトロノーム: オフ',
    aria:'メトロノーム',active:metronome,
    onClick:()=>api.toggleMetronome?.()});
   b.text({key:'previewJump',label:'拍へ移動',value:s.jumpValue??String(base),
    inputmode:'decimal',
    onInput:value=>{s.jumpValue=value;},
    onCommit:value=>{s.jumpValue=undefined;api.jumpToBeat?.(value);}});
   b.button({key:'previewJumpGo',label:'移動',
    onClick:()=>{const value=s.jumpValue??String(api.getBase?.()??0);s.jumpValue=undefined;api.jumpToBeat?.(value);}});
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='more'){
   // The compact top bar's overflow: Map info, note attributes,
   // Mods, export and audio live here instead of a second bar.
   // Opening one replaces this sheet; sheets never stack.
   b.button({key:'moreMeta',label:'Map情報',
    onClick:()=>api.openSheet?.('meta')});
   b.button({key:'moreInspect',label:'ノーツ属性・リンク',
    onClick:()=>api.openSheet?.('inspect')});
   b.button({key:'moreMods',label:'MapのMod',
    onClick:()=>api.openSheet?.('mods')});
   b.button({key:'moreExport',label:'書き出し',
    onClick:()=>api.openSheet?.('export')});
   b.button({key:'moreRecording',label:'音源を追加・変更',
    disabled:!api.isRecordingAvailable?.(),
    onClick:()=>api.pickRecording?.()});
   b.heading('表示と音量');
   // Delta 5 (kept): Linear grid — the lanes use linear time spacing
   // for editing, so SPEED 0 never stacks notes unselectably. The
   // Stance A grid is already constant px per beat; the toggle pins
   // that behaviour as a persisted preference.
   b.checkbox({key:'moreLinearGrid',label:'Linear grid（SPEEDを無視した等間隔表示）',
    checked:api.getLinearGrid?.()??true,
    onChange:checked=>api.setLinearGrid?.(checked)});
   // Delta 12 (§H4): waveform opacity, 0 = hidden.
   b.slider({key:'moreWaveOpacity',label:'波形',value:Math.round((api.getWaveformOpacity?.()??1)*100),min:0,max:100,
    onCommit:v=>api.setWaveformOpacity?.(v/100)});
   // Delta 12 (§H5): separate BGM / hitsound / metronome volumes,
   // Canvas-drawn sliders on the shared audio preferences store.
   const vols=api.getVolumes?.()??{bgm:20,hitsound:20,metronome:20};
   b.slider({key:'moreVolBgm',label:'BGM',value:vols.bgm,min:0,max:100,
    onCommit:v=>api.setVolume?.('bgm',v)});
   b.slider({key:'moreVolHit',label:'ヒット音',value:vols.hitsound,min:0,max:100,
    onCommit:v=>api.setVolume?.('hitsound',v)});
   b.slider({key:'moreVolMetro',label:'メトロノーム',value:vols.metronome,min:0,max:100,
    onCommit:v=>api.setVolume?.('metronome',v)});
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='confirm'){
   b.note('保存していない変更があります。');
   b.button({key:'confirm',label:'変更を保存して編集を続ける',kind:'primary',onClick:()=>api.confirmSave?.()});
   b.button({key:'discard',label:'保存せずに戻る',kind:'danger',onClick:()=>api.discardAndClose?.()});
   b.button({key:'outside',label:'編集を続ける',onClick:()=>api.cancelConfirm?.()});
   return;
  }
  if(s.kind==='save'){
   b.note('現在の編集中の内容を保存します。');
   const saveState=api.getSaveState?.()??{};
   if(saveState.saveFailed){
    // Delta 10 (refined): the failure state is persistent and
    // tappable — Retry (48 dp) re-saves, or dismiss it explicitly.
    b.note('保存できませんでした。もう一度保存するか、あとで保存します。');
    b.button({key:'saveRetry',label:'もう一度保存する',kind:'primary',height:48,
     onClick:()=>{closePanel();api.save(false);}});
    b.button({key:'saveFailureDismiss',label:'あとで保存する',
     onClick:()=>{api.dismissSaveFailure?.();closePanel();}});
   }
   b.button({key:'saveOverwrite',label:'上書き保存',kind:'primary',onClick:()=>{closePanel();api.save(false);}});
   b.button({key:'saveCopy',label:'コピーを保存',onClick:()=>{closePanel();api.save(true);}});
   const auto=api.getAutosaveState?.()??{};
   if(auto.hasBackup&&auto.differs){
    b.button({key:'saveRestore',label:'バックアップから復元',onClick:()=>{closePanel();api.restoreAutosave?.();}});
   }
   b.button({key:'saveCancel',label:'キャンセル',onClick:closePanel});
   b.note(`上書き保存: この編集コピーを更新します（元の譜面は変わりません）。`);
   b.note(`コピーを保存: 「${model.meta().title||'Map'} - cpy」として別の独立したMapに保存します（同名があれば連番）。`);
   return;
  }
  if(s.kind==='export'){
   const ex=api.getExportState?.()??{};
   const busy=Boolean(ex.busy);
   const form=s.exportForm??(s.exportForm={title:'',version:'1.0',description:'',license:''});
   b.heading('書き出し');
   b.button({key:'exportRlmap',label:'Ne:Laser (.rlmap)',disabled:busy,
    onClick:()=>api.exportSave?.('rlmap')});
   b.button({key:'exportSb3Pick',label:'テンプレートを選ぶ',disabled:busy,
    onClick:()=>api.exportPickTemplate?.()});
   if(ex.templateName)b.note('テンプレート: '+ex.templateName);
   b.checkbox({key:'exportTemplateRights',label:'同梱素材の再配布権限がある',
    checked:ex.templateApproved,disabled:busy,
    onChange:checked=>api.exportSetTemplateApproval?.(checked)});
   b.button({key:'exportSb3',label:'Scratch用に書き出す',
    disabled:busy||!ex.hasTemplate||!ex.templateApproved,
    onClick:()=>api.exportSave?.('sb3')});
   if(showHalf&&ex.canUpload){
    b.heading('Ne:Hub に投稿');
    b.button({key:'exportHub',label:'Ne:Hub に投稿',disabled:busy,
     onClick:()=>api.exportStartHub?.()});
    if(s.exportDraft){
     const draft=s.exportDraft;
     b.note(draft.user.displayName+' として投稿 ・ '+new Intl.NumberFormat('ja-JP').format(draft.fileBytes)+' B');
     b.text({key:'hubTitle',label:'作品名',value:form.title,inputmode:'text',maxlength:160,
      onInput:value=>{form.title=value;},onCommit:value=>{form.title=value;}});
     b.text({key:'hubVersion',label:'バージョン',value:form.version,inputmode:'text',maxlength:64,
      onInput:value=>{form.version=value;},onCommit:value=>{form.version=value;}});
     b.text({key:'hubDescription',label:'説明',value:form.description,inputmode:'text',maxlength:2000,
      onInput:value=>{form.description=value;},onCommit:value=>{form.description=value;}});
     b.text({key:'hubLicense',label:'ライセンス・配布条件',value:form.license,inputmode:'text',maxlength:250,
      onInput:value=>{form.license=value;},onCommit:value=>{form.license=value;}});
     b.checkbox({key:'exportHubRights',label:'譜面・音源・素材の配布権限がある',
      checked:ex.hubRights,disabled:busy,
      onChange:checked=>api.exportSetHubRights?.(checked)});
     b.button({key:'exportHubSubmit',label:'この内容で審査に送る',
      disabled:busy||!ex.hubRights||!form.title.trim()||!form.version.trim()||!form.license.trim(),
      onClick:()=>api.exportSubmit?.({...form})});
    }
   }
   if(s.exportStatus)b.note(s.exportStatus);
   if(s.exportReceipt)b.button({key:'exportReceipt',label:'Ne:Hubで提出した版を確認',
    onClick:()=>api.exportOpenReceipt?.()});
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
 }

 function buildTiming(b,s,model,api,showHalf,showFull){
  const {theme,contentW}=b;
  const t=s.timing;
  // Peek: one row — タイミング + BPM.
  if(!showHalf){
   b.peekRow({key:'timing:bpm',identity:t.confirmed?'タイミング確定済み':'タイミング',
    value:t.bpm,step:1,min:20,max:400,
    onCommit:v=>{t.bpm=v;api.repaint();}});
   return;
  }
  if(t.confirmed)b.line('タイミング確定済み',{size:12,color:theme.accent,weight:700});
  else b.line('タイミングを先に決めます',{size:12,color:theme.accent,weight:700});
  // Audio loading state (new P0, InferHub missing #6): decoding
  // progress, an unavailable state with Retry — the chart stays
  // editable while the waveform is missing.
  const audioState=api.getAudioState?.()??null;
  if(audioState){
   b.line(audioLoadLabel(audioState),{size:12,color:audioState.status==='unavailable'?theme.danger:theme.sub,weight:700});
   if(audioState.status==='unavailable'){
    b.button({key:'timingAudioRetry',label:'音源をもう一度読み込む',height:38,size:12,
     onClick:()=>api.retryAudioLoad?.()});
   }
  }
  // Half: BPM scrub + tap tempo + confirm.
  b.scrub({key:'timing:bpm',label:'BPM',value:t.bpm,step:1,min:20,max:400,
   onCommit:v=>{t.bpm=v;api.repaint();}});
  b.buttonRow([
   {key:'timingTap',label:`タップテンポ${t.taps.length>=2?` · ${tapTempoBpm(t.taps)??''} BPM`:''}`,width:1.4,
    onClick:()=>{
     const now=Date.now();
     t.taps.push(now);
     if(t.taps.length>9)t.taps=t.taps.slice(-9);
     const bpm=tapTempoBpm(t.taps);
     if(bpm!=null)t.bpm=bpm;
     api.repaint();}},
   {key:'timingConfirm',label:t.confirmed?'確定済み':'タイミングを確定',kind:'primary',width:1,
    onClick:async()=>{
     const payload={bpm:t.bpm,offset:t.offset};
     try{
      if(typeof api.confirmTiming==='function')await api.confirmTiming(payload);
      else applyPanel(()=>model.updateMeta(payload));
      t.confirmed=true;s.message='タイミングを確定しました。';
     }catch(error){s.message=error.message||'確定できませんでした。';}
     api.repaint();}},
  ],{height:44,size:12});
  // Delta 6: explicit skip — the legitimate workflows (variable-BPM
  // songs, silent intros, editing an existing chart, sketching
  // before final audio) get a skip + "Timing Unverified" badge
  // instead of a wall. No hard lock.
  if(!t.confirmed){
   b.button({key:'timingSkip',label:'タイミングはあとで決める',height:38,size:12,
    onClick:()=>api.skipTiming?.()});
   b.note('あとで決める場合、タイミング未確認のまま編集できます。');
  }
  // BPM detect (from audio): the stage's detector first, else a simple
  // onset/autocorrelation estimate on the waveform peaks.
  b.button({key:'timingDetect',label:t.detecting?'検出中…':'BPMを検出',height:38,size:12,
   onClick:async()=>{
    t.detecting=true;api.repaint();
    try{
     let found=null;
     if(typeof api.detectBpm==='function'){
      const r=await api.detectBpm();
      if(r&&Number.isFinite(Number(r.bpm??r)))found={bpm:Number(r.bpm??r)};
     }
     if(!found){
      const wave=readWaveform(api);
      if(wave)found=detectBpmFromPeaks(wave.peaks,wave.duration);
     }
     if(found&&Number.isFinite(found.bpm)){t.bpm=found.bpm;t.detected=found;s.message=`検出: ${found.bpm} BPM`;}
     else s.message='音源の波形がありません。タップテンポを使ってください。';
    }catch(error){s.message=error.message||'検出できませんでした。';}
    t.detecting=false;api.repaint();
   }});
  if(t.detected)b.note(`検出結果 ${t.detected.bpm} BPM（確信度 ${t.detected.confidence??'—'}）`);
  b.note('タップテンポ: 拍に合わせて8回までタップすると、その中央値がBPMになります。はずれたタップは除きます。');
  // Offset: drag the first-beat marker onto a waveform peak (H6).
  b.heading('オフセット');
  const wave=readWaveform(api);
  if(wave&&wave.duration>0){
   // Refined delta 6: zoomable waveform for offset drag. Pinch-zoom
   // is not feasible inside the sheet, so this is +/− zoom instead:
   // the window narrows around the first-beat marker (×1/×2/×4).
   const zoom=Math.max(1,Math.min(4,Number(t.waveZoom)||1));
   const win=waveformZoomWindow({durationSec:wave.duration,centerSec:t.offset/1000,zoom});
   const winSec=Math.max(0.001,win.endSec-win.startSec);
   b.buttonRow([
    {key:'timingWaveZoomOut',label:'波形 −',width:1,onClick:()=>{t.waveZoom=Math.max(1,zoom/2);api.repaint();}},
    {key:'timingWaveZoomIn',label:'波形 ＋',width:1,onClick:()=>{t.waveZoom=Math.min(4,zoom*2);api.repaint();}},
   ],{height:34,size:11});
   const stripH=72;
   const yy=b.y;
   b.draws.push(g=>{
    roundRect(g,0,yy,contentW,stripH,theme.fieldRadius);g.fillStyle=theme.field;g.fill();
    g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
    const peaks=wave.peaks,midY=yy+stripH/2;
    g.strokeStyle=theme.accent;g.lineWidth=1;
    for(let i=0;i<peaks.length;i++){
     const tSec=i/peaks.length*wave.duration;
     if(tSec<win.startSec||tSec>win.endSec)continue;
     const x=(tSec-win.startSec)/winSec*contentW;
     const h=Math.max(1,peaks[i]*(stripH-16));
     g.beginPath();g.moveTo(x,midY-h/2);g.lineTo(x,midY+h/2);g.stroke();
    }
    // Beat grid from the current BPM/offset, inside the window.
    const beatMs=60000/t.bpm;
    g.strokeStyle='#00000022';g.lineWidth=1;
    for(let ms=t.offset;ms<win.endSec*1000;ms+=beatMs){
     if(ms<win.startSec*1000)continue;
     const x=(ms/1000-win.startSec)/winSec*contentW;
     g.beginPath();g.moveTo(x,yy+4);g.lineTo(x,yy+stripH-4);g.stroke();
    }
    // First-beat marker (draggable).
    const mx=Math.max(0,Math.min(1,(t.offset/1000-win.startSec)/winSec))*contentW;
    g.strokeStyle=theme.danger;g.lineWidth=3;
    g.beginPath();g.moveTo(mx,yy+2);g.lineTo(mx,yy+stripH-2);g.stroke();
    fitText(g,'1拍目',Math.max(20,Math.min(contentW-20,mx)),yy+10,10,40,'center',theme.danger,700);
   });
   b.nodes.push({key:'timing:marker',kind:'slider',aria:'1拍目の位置',
    value:t.offset,min:0,max:Math.round(wave.duration*1000),
    x:b.body.x,y:b.body.y+yy-s.scrollTop,w:contentW,h:stripH,
    onDragAt:px=>{
     const frac=Math.max(0,Math.min(1,(px-b.body.x)/contentW));
     t.offset=Math.round((win.startSec+frac*winSec)*1000);paint();},
    onCommit:()=>{api.repaint();}});
   b.y=yy+stripH+8;
   b.note('波形の最初のピークに赤い線をドラッグすると、その位置が1拍目になります。');
  }else{
   b.note('波形がありません。オフセットは下のボタンで調整してください。');
  }
  b.buttonRow([
   {key:'timingNudge-10',label:'−10ms',width:1,onClick:()=>{t.offset-=10;api.repaint();}},
   {key:'timingNudge-5',label:'−5ms',width:1,onClick:()=>{t.offset-=5;api.repaint();}},
   {key:'timingNudge-1',label:'−1ms',width:1,onClick:()=>{t.offset-=1;api.repaint();}},
   {key:'timingNudge+1',label:'+1ms',width:1,onClick:()=>{t.offset+=1;api.repaint();}},
   {key:'timingNudge+5',label:'+5ms',width:1,onClick:()=>{t.offset+=5;api.repaint();}},
   {key:'timingNudge+10',label:'+10ms',width:1,onClick:()=>{t.offset+=10;api.repaint();}},
  ],{height:34,size:11});
  b.line(`オフセット ${t.offset} ms`,{size:12,color:theme.ink,weight:700});
  const metronome=api.isMetronomeOn?.()??false;
  b.button({key:'timingMetronome',label:metronome?'メトロノーム: オン':'メトロノーム: オフ',
   aria:'メトロノーム',active:metronome,height:38,size:12,
   onClick:()=>api.toggleMetronome?.()});
  if(showFull){
   b.gap(2);b.heading('詳細');
   b.note('遅れが曲全体で一定ならオフセット、後半ほど広がるならBPMがずれています。');
   b.buttonRow([
    {key:'timingHalf',label:'BPMを半分に',width:1,onClick:()=>{t.bpm=Math.round(t.bpm/2*10)/10;api.repaint();}},
    {key:'timingDouble',label:'BPMを倍に',width:1,onClick:()=>{t.bpm=Math.round(t.bpm*2*10)/10;api.repaint();}},
   ],{height:34,size:11});
   b.note('自動検出で倍・半分になったときの修正です。');
   b.text({key:'timing:offset',label:'オフセット (ms) を直接入力',value:String(t.offset),
    inputmode:'decimal',
    onInput:v=>{const n=Number(v);if(Number.isFinite(n))t.offset=n;},
    onCommit:v=>{const n=Number(v);if(Number.isFinite(n))t.offset=n;api.repaint();}});
  }
  b.button({key:'close',label:'閉じる',onClick:closePanel});
 }
 function readWaveform(api){
  try{
   const wave=api.getWaveform?.();
   if(wave&&Array.isArray(wave.peaks)&&wave.duration>0)return wave;
   const audio=api.getAudioData?.();
   if(audio?.samples?.length&&audio.sampleRate>0){
    return {peaks:waveformPeaks(audio.samples,256),duration:audio.samples.length/audio.sampleRate};
   }
  }catch{}
  return null;
 }

 // ---- public API (unchanged shape) -----------------------------------------
 const panels={
  open:openPanel,
  close:closePanel,
  isOpen:()=>open,
  kind:()=>state?.kind??null,
  details:()=>state?.details??null,
  state:()=>state,
  setBounds,
  paint,
  refresh(){
   if(!open)return;
   // Deselect collapses (§D6): an inspector sheet closes when the
   // selection it shows is gone — the note deleted, or the selection
   // cleared from the chart. A sheet opened with no selection never
   // closes from this check, and the events sheet never does (its
   // focus is sheet-internal navigation; see inspectorSelection).
   if(state){
    const had=state.hadSelection===true,has=inspectorSelection();
    state.hadSelection=has;
    if(had&&!has){closePanel();return;}
   }
   paint();
  },
  setMessage(text){if(state){state.message=text;if(open)paint();}},
  setExportState(next){if(state&&state.kind==='export'){Object.assign(state,next);if(open)paint();}},
 };
 // Test/debug hooks, deliberately non-enumerable so Object.keys(panels)
 // stays exactly the public API above.
 Object.defineProperties(panels,{
  debugNodes:{value:()=>lastFrame?.nodes??[]},
  debugHandle:{value:()=>lastFrame?.handleNode??null},
 });
 return panels;
}
