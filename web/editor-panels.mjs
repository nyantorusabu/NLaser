import {
 parseEventRow,serializeEventRow,validateEventRow,parseColorInput,serializeColorToken,
 intToHexRgb,hsvToInt,intToHsv,round3Value,
} from './editor-model.mjs';
import {CRAFT_PARAM_DEFS,craftParamDef,craftDefaultParams,clampCraftParams,craftMapper,subdividePlan} from './nodenote-craft.mjs';
import {MOD_SOURCE_COUNT_LIMIT} from './mod-sources.mjs';

// The Mod formats the editor can add to a chart, with the labels the
// panel shows. The bytes stay data-only here; nothing is executed.
const MOD_FORMATS=Object.freeze([
 ['sprite3','Sprite3 (.sprite3)'],
 ['tsmod','TSMod (.ts)'],
 ['rustlaser-ts','専用API (.ts)'],
]);

// ---------------------------------------------------------------------------
// Canvas-drawn editor panels with an invisible native DOM input layer.
// Every style (re013 = original Re:LASER inspector window, ne013 = modern
// workspace, nodenote = NODENOTE 1.0.2 ink window) uses this single module so
// all three expose the same features. No visible HTML modal exists here.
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
 // Keep Latin/number runs whole and never start a line with closing
 // punctuation or end one with an opening bracket.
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
 const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');
 const layer=document.createElement('div');layer.className='editor-panel-layer';
 const fixedLayer=document.createElement('div');fixedLayer.className='editor-panel-fixed';
 fixedLayer.style.cssText='position:absolute;inset:0;pointer-events:none';
 const scroll=document.createElement('div');scroll.className='editor-panel-scroll';
 const spacer=document.createElement('div');spacer.className='editor-panel-spacer';
 scroll.append(spacer);
 layer.append(scroll,fixedLayer);host.append(canvas,layer);

 let open=false,state=null,dom=new Map(),lastFrame=null;
 let bounds=null;
 const ctx=canvas.getContext('2d');
 // The inspector is a dock beside the chart, never a screen-covering modal.
 function setBounds(next){
  bounds=next&&next.w>0&&next.h>0?next:null;
  if(!bounds){host.style.cssText='';return;}
  host.style.left=bounds.x+'px';host.style.top=bounds.y+'px';
  host.style.width=bounds.w+'px';host.style.height=bounds.h+'px';
  host.dataset.dockSide=bounds.side??'';
 }

 function makeState(kind,details={}){
 const style=api.getStyle();
 const base={kind,details,style,message:'',tab:details.tab??'tempo',activeChannel:0};
 if(kind==='events')base.tab=details.type??'tempo';
 if(kind==='event'){
  const type=details.type;
  base.tab=type;
  const editing=Number.isInteger(details.index);
  const model=api.getModel();
  let obj;
  if(editing){
   const rows=model.events()[type];
   if(!rows[details.index])return null;
   obj=parseEventRow(type,rows[details.index]);
  }else{
   const cell=api.getCurrent();
   if(type==='tempo')obj={kind:'tempo',beat:cell.beat,bpm:model.meta().bpm??120};
   else if(type==='speed')obj={kind:'speed',beat:cell.beat,speed:1};
   else if(type==='camera')obj={kind:'camera',beat:cell.beat,length:round3Value(1/api.getDivide()),mode:'move',values:[0,0,0,0,0,0]};
   else if(type==='colors')obj={kind:'colors',beat:cell.beat,length:round3Value(1/api.getDivide()),
    bg:{kind:'null'},lane:{kind:'null'},notes:{kind:'null'}};
   else obj={kind:'guides',beat:cell.beat,lane:Math.max(.5,Math.min(4.5,cell.lane)),height:api.getGuideHeight(),links:[]};
  }
  base.eventType=type;base.index=details.index;base.editing=editing;base.returnTo=details.returnTo??null;
  base.draft={};
  if(type==='tempo'){base.draft.beat=String(obj.beat);base.draft.value=String(obj.bpm);}
  else if(type==='speed'){base.draft.beat=String(obj.beat);base.draft.value=String(obj.speed);}
  else if(type==='camera'){
   base.draft.beat=String(obj.beat);base.draft.length=String(obj.length);base.draft.mode=obj.mode;
   ['X','Y','Z','RX','RY','RZ'].forEach((name,i)=>base.draft['axis'+name]=String(obj.values[i]));
  }else if(type==='colors'){
   base.draft.beat=String(obj.beat);base.draft.length=String(obj.length);
   base.color={bg:obj.bg,lane:obj.lane,notes:obj.notes};
   base.copied=null;
   syncHsv(base);
  }else{
   base.draft.beat=String(obj.beat);base.draft.lane=String(obj.lane);base.draft.height=String(obj.height);
  }
 }
 if(kind==='meta'){
  const meta=api.getModel().meta();
  base.draft={title:String(meta.title??''),difficulty:String(meta.difficulty??''),
   level:String(meta.level??''),bpm:String(meta.bpm??''),offset:String(meta.offset??'')};
 }
 if(kind==='note'){
  const note=details.note;
  if(!note)return null;
  base.draft={beat:String(note.beat),lane:String(note.lane),width:String(note.width??1),height:String(note.height??0)};
 }
 if(kind==='craft'){
  // Parameterised craft: the type and its parameters. Applying re-rolls
  // the random craft from the output slot each time, like the real one.
  // The toolbar buttons open the panel with a preset (type + starting
  // parameters); without one the panel starts on resize at its defaults.
  const preset=details.preset??null;
  const type=preset?.type&&craftParamDef(preset.type)?preset.type:'resize';
  base.draft={type,params:clampCraftParams(type,{...craftDefaultParams(type),...(preset?.params??{})})};
 }
 return base;
 }
 function syncHsv(s){
  const key=CHANNELS[s.activeChannel].key;
  const token=s.color?.[key];
  s.hsv=token?.kind==='int'?intToHsv(token.value):{h:0,s:0,v:0,alpha:255};
 }
 function currentChannelColor(s){return s.color?.[CHANNELS[s.activeChannel].key]??{kind:'null'};}

 function openPanel(kind,details={}){
  const model=api.getModel();
  if(!model)return;
  const next=makeState(kind,details);
  if(!next)return;
  state=next;open=true;host.hidden=false;
  scroll.replaceChildren(spacer);fixedLayer.replaceChildren();
  scroll.scrollTop=0;
  dom=new Map();
  host.setAttribute('aria-label',titleFor(state));
  api.dockChanged?.();
  paint();
  // Focus the first useful control so keyboard users land inside the dock.
  queueMicrotask(()=>{
   if(!open)return;
   let target=null;
   if(state?.kind==='confirm')target=[...fixedLayer.querySelectorAll('button'),...scroll.querySelectorAll('button')].find(el=>el.getAttribute('aria-label')==='変更を保存して編集を続ける');
   target??=scroll.querySelector('input,button')??fixedLayer.querySelector('button');
   try{target?.focus({preventScroll:true});}catch{}
  });
 }
 function closePanel(){
  if(!open)return;
  const closedKind=state?.kind??null;
  open=false;state=null;host.hidden=true;
  dom=new Map();
  scroll.replaceChildren(spacer);fixedLayer.replaceChildren();
  api.dockChanged?.();
  api.repaint();
  api.focusAfterClose?.(closedKind);
 }
 function titleFor(s){
  if(!s)return '編集パネル';
  if(s.kind==='save')return '保存';
  if(s.kind==='confirm')return '未保存の変更';
  if(s.kind==='meta')return 'Map情報';
  if(s.kind==='note')return 'ノーツ属性・リンク';
  if(s.kind==='craft')return 'クラフト';
  if(s.kind==='mods')return 'MapのMod';
  if(s.kind==='preview')return '試聴';
  if(s.kind==='events')return 'イベント編集';
  if(s.kind==='event'){
   const type=s.eventType;
   if(s.style==='re013'){
    const name=type==='tempo'?'bpm':type==='speed'?'speed':type==='camera'?'camera':type==='colors'?'color':'guide';
    return `${name}(${s.editing?s.index:'+'})`;
   }
   return `${EVENT_SHORT[type]} · ${s.draft?.beat??''}拍`;
  }
  return '編集パネル';
 }
 host.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePanel();return;}
  if(e.key==='Tab'){
   const nodes=[...host.querySelectorAll('button,input')].filter(el=>!el.disabled&&el.tabIndex>=0&&el.getClientRects().length);
   if(!nodes.length)return;
   const i=nodes.indexOf(document.activeElement),next=i+(e.shiftKey?-1:1);
   if(next<0||next>=nodes.length){e.preventDefault();nodes.at(next<0?-1:0).focus();}
  }
 });
 scroll.addEventListener('scroll',()=>{if(open)api.panelsChanged?.();},{passive:true});
 scroll.addEventListener('wheel',e=>{e.stopPropagation();},{passive:true});

 // ---- panel layout builders ------------------------------------------------
 function cardFrame(style,W,H){
  if(style==='re013')return {w:W,maxH:H,headerH:28,padX:12,padY:10,radius:0,scale:1};
  if(style==='nodenote')return {w:W,maxH:H,headerH:30,padX:14,padY:10,radius:0,scale:1};
  return {w:W,maxH:H,headerH:42,padX:16,padY:12,radius:0,scale:1};
 }

 function buildScene(){
  if(!state)return null;
  const style=state.style,theme=themeOf(style),model=api.getModel();
  if(!model)return null;
  const W=host.clientWidth||1,H=host.clientHeight||1;
  const frame=cardFrame(style,W,H);
  const contentW=frame.w-frame.padX*2;
  const draws=[],nodes=[],fixed=[];
  let y=0;
  const b={
   theme,style,state,model,W,H,contentW,draws,nodes,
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
   text(text,x,yy,{size=12,color=theme.ink,weight=600,max=contentW,align='left'}={}){
    draws.push(g=>fitText(g,text,align==='center'?x:x,align==='center'?x:yy+size/2,size,max,align,color,weight));
   },
   // Field: small label above a drawn value box; the real input is invisible on top.
   field({key,label,aria,value,type='text',inputmode='decimal',maxlength,onInput,onChange,onEnter,x=0,width=contentW,labelSize=10.5,boxH=36}){
    const yy=y,labelY=yy+labelSize/2+1;
    draws.push(g=>fitText(g,label,x,labelY,labelSize,width,'left',theme.sub,700));
    const boxY=yy+labelSize+5;
    draws.push(g=>{
     roundRect(g,x,boxY,width,boxH,theme.fieldRadius);g.fillStyle=theme.field;g.fill();
     g.strokeStyle=theme.line;g.lineWidth=1.2;g.stroke();
     fitText(g,value,x+10,boxY+boxH/2,15,width-20,'left',theme.ink,600);
    });
    nodes.push({key:'input:'+(key),kind:'input',type,inputmode,maxlength,aria,value,
     x,y:boxY,w:width,h:boxH,onInput,onChange,onEnter});
    y=boxY+boxH+8;
   },
   twoFields(f1,f2,{gapX=8}={}){
    const half=(contentW-gapX)/2;const startY=y;
    const f=(f,x,width)=>{
     const keep=y;y=startY;
     this.field({...f,x,width});
     const nextY=y;y=keep;return nextY;
    };
    const n1=f(f1,0,half),n2=f(f2,half+gapX,half);
    y=Math.max(n1,n2)+2;
   },
   // Drawn button + invisible native button on top.
   button({key,label,aria=label,onClick,x=0,width=contentW,height=38,kind='normal',active=false,disabled=false,size=12,icon}){
    const yy=y;
    draws.push(g=>{
     const fill=disabled?theme.pale:active?(kind==='primary'?theme.primary:theme.active):
      kind==='primary'?theme.primary:kind==='danger'?'#ffffff':theme.button;
     const ink=disabled?theme.sub:active?(kind==='primary'?theme.primaryInk:(style==='nodenote'?'#ffffff':theme.ink)):
      kind==='primary'?theme.primaryInk:kind==='danger'?theme.danger:theme.buttonInk;
     const stroke=kind==='danger'?theme.danger:kind==='primary'?theme.primary:(style==='nodenote'?'#262626':theme.accent);
     roundRect(g,x,yy,width,height,theme.buttonRadius);g.fillStyle=fill;g.fill();
     g.strokeStyle=stroke;g.lineWidth=1.4;g.stroke();
     if(icon==='close'){
      g.strokeStyle=ink;g.lineWidth=2;g.lineCap='round';
      const cx=x+width/2,cy=yy+height/2,r=6;g.beginPath();g.moveTo(cx-r,cy-r);g.lineTo(cx+r,cy+r);g.moveTo(cx+r,cy-r);g.lineTo(cx-r,cy+r);g.stroke();
     }else fitText(g,label,x+width/2,yy+height/2,size,width-10,'center',ink,700);
    });
    if(!disabled)nodes.push({key:'button:'+key,kind:'button',aria,active:Boolean(active),x,y:yy,w:width,h:height,onClick});
    y=yy+height+(kind==='inline'?0:8);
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
   // Checkbox: drawn box + check + wrapped label; the real input is
   // invisible over the whole row, so the row is the touch target.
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
    if(!disabled)nodes.push({key:'checkbox:'+key,kind:'checkbox',aria,checked,x:0,y:yy,w:contentW,h,onChange});
    y=yy+h+8;
   },
  };
  try{ buildContent(b,state,model,api); }
  catch(error){ b.note('内容を表示できませんでした: '+(error.message||error),{color:theme.danger}); }
  const contentH=Math.max(20,y+4);
  // The dock fills the area the editor reserved for it.
  const card={x:0,y:0,w:W,h:H};
  const body={x:frame.padX,y:frame.headerH,w:contentW,h:Math.max(40,H-frame.headerH-frame.padY)};
  // Header close button (fixed, outside scroll).
  const closeSize=style==='re013'?24:28;
  fixed.push({key:'button:close',kind:'button',aria:'閉じる',
   x:card.w-frame.padX-closeSize-2,y:(frame.headerH-closeSize)/2,w:closeSize+4,h:closeSize+4,
   onClick:()=>{closePanel();}});
  return {W,H,frame,card,body,contentH,draws,nodes,fixed,theme,style,title:titleFor(state)};
 }

 function buildContent(b,s,model,api){
  const {theme,style,contentW}=b;
  if(s.kind==='confirm'){
   b.note('保存していない変更があります。');
   b.button({key:'confirm',label:'変更を保存して編集を続ける',kind:'primary',onClick:()=>api.confirmSave?.()});
   b.button({key:'discard',label:'保存せずに戻る',kind:'danger',onClick:()=>api.discardAndClose?.()});
   b.button({key:'outside',label:'編集を続ける',onClick:()=>api.cancelConfirm?.()});
   return;
  }
  if(s.kind==='save'){
   b.note('現在の編集中の内容を保存します。');
   b.button({key:'saveOverwrite',label:'上書き保存',kind:'primary',onClick:()=>{closePanel();api.save(false);}});
   b.button({key:'saveCopy',label:'コピーを保存',onClick:()=>{closePanel();api.save(true);}});
   // The autosave backup restores the chart as it was two seconds
   // after the last edit; it only shows while it differs from the
   // current chart.
   const auto=api.getAutosaveState?.()??{};
   if(auto.hasBackup&&auto.differs){
    b.button({key:'saveRestore',label:'バックアップから復元',onClick:()=>{closePanel();api.restoreAutosave?.();}});
   }
   b.button({key:'saveCancel',label:'キャンセル',onClick:closePanel});
   b.note(`上書き保存: この編集コピーを更新します（元の譜面は変わりません）。`);
   b.note(`コピーを保存: 「${model.meta().title||'Map'} - cpy」として別の独立したMapに保存します（同名があれば連番）。`);
   return;
  }
  if(s.kind==='meta'){
   // Meta edits happen here, in the editor, with undo — no trip to the picker.
   const D=s.draft;
   b.field({key:'title',label:'曲名',aria:'曲名',value:D.title,onInput:v=>{D.title=v;api.repaint();}});
   b.twoFields(
    {key:'difficulty',label:'難易度名',aria:'難易度名',value:D.difficulty,onInput:v=>{D.difficulty=v;api.repaint();}},
    {key:'level',label:'レベル',aria:'レベル',value:D.level,onInput:v=>{D.level=v;api.repaint();}});
   b.twoFields(
    {key:'bpm',label:'BPM',aria:'BPM',value:D.bpm,inputmode:'decimal',onInput:v=>{D.bpm=v;api.repaint();}},
    {key:'offset',label:'初期 offset (ms)',aria:'初期 offset',value:D.offset,inputmode:'decimal',onInput:v=>{D.offset=v;api.repaint();}});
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
   b.gap(4);
   const count=model.notes.length;
   b.button({key:'removeAll',label:`全ノーツを削除 (${count})`,kind:'danger',
    onClick:()=>{
     if(!model.notes.length){s.message='ノーツがありません。';api.repaint();return;}
     if(applyPanel(()=>model.removeAllNotes())!==undefined)s.message='すべてのノーツを削除しました。';
     api.repaint();
    }});
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='note'){
   const note=s.details.note;
   const current=model.notes.includes(note)?note:s.details.note;
   const outgoing=model.connections.filter(([a])=>a===current);
   const incoming=model.connections.filter(([,b2])=>b2===current);
   b.note(`#${current.id} (拍 ${current.beat} / レーン ${current.lane})${model.selected.size>1?` ・ 選択中 ${model.selected.size} 件`:''}`);
   b.twoFields(
    {key:'beat',label:'拍',aria:'拍',value:s.draft.beat,onInput:v=>{s.draft.beat=v;api.repaint();}},
    {key:'lane',label:'レーン',aria:'レーン',value:s.draft.lane,onInput:v=>{s.draft.lane=v;api.repaint();}});
   b.twoFields(
    {key:'width',label:'幅',aria:'幅',value:s.draft.width,onInput:v=>{s.draft.width=v;api.repaint();}},
    {key:'height',label:'高さ',aria:'高さ',value:s.draft.height,onInput:v=>{s.draft.height=v;api.repaint();}});
   b.buttonRow([
    {key:'noteApply',label:'適用',kind:'primary',width:1.4,onClick:()=>{
      const ok=applyPanel(()=>model.updateNote(current,{beat:s.draft.beat,lane:s.draft.lane,width:s.draft.width,height:s.draft.height}));
      if(ok!==undefined&&ok!==false)s.message='更新しました。';
      if(model.notes.includes(current)){s.draft.beat=String(current.beat);s.draft.lane=String(current.lane);s.draft.width=String(current.width??1);s.draft.height=String(current.height??0);}
      api.repaint();
    }},
    {key:'noteDelete',label:'削除',kind:'danger',width:1,onClick:()=>{
      if(applyPanel(()=>model.toggleNote(current))===true){closePanel();}
    }},
   ]);
   if(model.selected.size>1){
    b.button({key:'applySelected',label:`選択中の ${model.selected.size} 件に幅・高さを適用`,onClick:()=>{
      const ok=applyPanel(()=>model.updateSelected({width:s.draft.width,height:s.draft.height}));
      if(ok!==undefined&&ok!==false)s.message='選択中のノーツに適用しました。';api.repaint();
    }});
   }
   b.gap(2);b.heading('幅スナップ');
   const snapRow=[0.5,1,1.5,2,3];
   {
    const gap=6,unit=(contentW-gap*(snapRow.length-1))/snapRow.length;let x=0;const startY=b.y;let bottom=b.y;
    for(const value of snapRow){
     const keep=b.y;b.y=startY;
     b.button({key:'snap'+value,label:'幅 '+value,aria:'幅 '+value,x,width:unit,height:34,size:11,
      onClick:()=>{const ok=applyPanel(()=>model.updateNote(current,{width:value}));if(ok!==undefined&&ok!==false){s.message='更新しました。';s.draft.width=String(value);}api.repaint();}});
     bottom=Math.max(bottom,b.y);b.y=keep;x+=unit+gap;
    }
    b.y=bottom;
   }
   b.gap(2);b.heading(`リンク（${outgoing.length+incoming.length}）`);
   b.note('「ノードをリンク」ツールで、つなぐノーツを2回タップして切り替えます。同じノーツを2回タップすると全リンクを解除します。');
   let linkCount=0;
   for(const [a,b2] of outgoing){
    b.buttonRow([
     {key:'linkText'+linkCount,label:`→ #${b2.id} (拍 ${b2.beat} / レーン ${b2.lane})`,kind:'normal',width:3,onClick:()=>{}},
     {key:'unlink'+linkCount,label:'解除',kind:'danger',width:1,onClick:()=>{applyPanel(()=>model.unlinkNotes(a,b2));api.repaint();}},
    ],{height:34,size:11});linkCount++;
   }
   for(const [a,b2] of incoming){
    b.buttonRow([
     {key:'linkText'+linkCount,label:`← #${a.id} (拍 ${a.beat} / レーン ${a.lane})`,kind:'normal',width:3,onClick:()=>{}},
     {key:'unlink'+linkCount,label:'解除',kind:'danger',width:1,onClick:()=>{applyPanel(()=>model.unlinkNotes(a,b2));api.repaint();}},
    ],{height:34,size:11});linkCount++;
   }
   if(outgoing.length+incoming.length){
    b.button({key:'clearLinks',label:'リンクをすべて解除',kind:'danger',onClick:()=>{applyPanel(()=>model.clearLinks(current));api.repaint();}});
   }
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
     onInput:v=>{D.params[p.key]=v;api.repaint();}});
    if(p2)b.twoFields(fieldFor(p1),fieldFor(p2));
    else b.field(fieldFor(p1));
   }
   b.button({key:'craftApply',label:'適用',kind:'primary',onClick:()=>{
    if(!model.selected.size){s.message='ノーツを選択してください。';api.repaint();return;}
    const params=clampCraftParams(D.type,D.params);
    const ok=applyPanel(()=>{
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
   // Mod management lives in the editor screen, as a dock panel — no
   // separate dialog section. Add/remove stays here; the bytes are
   // data-only and never executed. The file itself is picked through the
   // browser-required file input (api.pickModFile).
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
   if(s.message)b.note(s.message,{color:theme.danger});
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='preview'){
   // Jump-to-beat and the metronome switch. The metronome applies to
   // the running preview at once (the editor restarts it from the
   // current position) or to the next one.
   const base=api.getBase?.()??0;
   const metronome=api.isMetronomeOn?.()??false;
   b.heading('試聴');
   b.button({key:'previewMetronome',label:metronome?'メトロノーム: オン':'メトロノーム: オフ',
    aria:'メトロノーム',active:metronome,
    onClick:()=>api.toggleMetronome?.()});
   b.field({key:'previewJump',label:'拍へ移動',value:s.jumpValue??String(base),
    type:'text',inputmode:'decimal',
    onChange:value=>{s.jumpValue=value;},
    onEnter:value=>{s.jumpValue=undefined;api.jumpToBeat?.(value);}});
   b.button({key:'previewJumpGo',label:'移動',
    onClick:()=>{const value=s.jumpValue??String(api.getBase?.()??0);s.jumpValue=undefined;api.jumpToBeat?.(value);}});
   b.button({key:'close',label:'閉じる',onClick:closePanel});
   return;
  }
  if(s.kind==='export'){
   // Export lives in the editor screen, as a dock panel — the Hub draft
   // and the Scratch template stay reachable here, nothing takes over
   // the screen. The transport state (busy, prepared draft, upload) is
   // owned by the editor (api.getExportState / setExportState); this
   // panel only shows it and calls back.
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
   if(ex.canUpload){
    b.heading('Ne:Hub に投稿');
    b.button({key:'exportHub',label:'Ne:Hub に投稿',disabled:busy,
     onClick:()=>api.exportStartHub?.()});
    if(s.exportDraft){
     const draft=s.exportDraft;
     b.note(draft.user.displayName+' として投稿 ・ '+new Intl.NumberFormat('ja-JP').format(draft.fileBytes)+' B');
     b.field({key:'hubTitle',label:'作品名',value:form.title,type:'text',inputmode:'text',maxlength:160,
      onChange:value=>{form.title=value;api.repaint?.();}});
     b.field({key:'hubVersion',label:'バージョン',value:form.version,type:'text',inputmode:'text',maxlength:64,
      onChange:value=>{form.version=value;api.repaint?.();}});
     b.field({key:'hubDescription',label:'説明',value:form.description,type:'text',inputmode:'text',maxlength:2000,
      onChange:value=>{form.description=value;api.repaint?.();}});
     b.field({key:'hubLicense',label:'ライセンス・配布条件',value:form.license,type:'text',inputmode:'text',maxlength:250,
      onChange:value=>{form.license=value;api.repaint?.();}});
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
  if(s.kind==='events'){
   buildEventsList(b,s,model,api);
   return;
  }
  if(s.kind==='event'){
   buildEventEditor(b,s,model,api);
   return;
  }
 }

 function eventSummary(type,row,model){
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
  if(type==='colors'){
   return {beat:obj.beat,length:obj.length,channels:[obj.bg,obj.lane,obj.notes]};
  }
  return `拍 ${obj.beat} · レーン ${obj.lane} · 高さ ${obj.height}${obj.links.length?' · リンク '+obj.links.join(','):''}`;
 }
 function buildEventsList(b,s,model,api){
  const {theme,contentW}=b;
  const data=model.events();
  // Tabs: 5 category buttons in one row.
  {
   const types=EVENT_TYPES,gap=5,unit=(contentW-gap*(types.length-1))/types.length;let x=0;const startY=b.y;
   for(const type of types){
    const keep=b.y;b.y=startY;
    const count=data[type].length;
    const label=`${EVENT_SHORT[type]} (${count})`;
    b.button({key:'tab:'+type,label,aria:`${EVENT_SHORT[type]} ${count}件`,x,width:unit,height:34,size:fitFontSize(ctx,label,10.5,unit-10,700),
     active:s.tab===type,kind:s.tab===type?'primary':'normal',
     onClick:()=>{s.tab=type;s.message='';scroll.scrollTop=0;api.repaint();}});
    x+=unit+gap;b.y=keep;
   }
   b.y=startY+34+10;
  }
  const rows=data[s.tab];
  if(!rows.length)b.note(`${EVENT_LABELS[s.tab]} のイベントはありません。`);
  rows.forEach((row,index)=>{
   const yy=b.y;
   const cardH=50;
   const summary=eventSummary(s.tab,row,model);
   const cardW=contentW-48;
   const hit=s.tab==='colors'?{...summary,beat:summary.beat,length:summary.length}:
    (typeof summary==='string'?{text:summary}:summary);
   b.draws.push(g=>{
    roundRect(g,0,yy,cardW,cardH,theme.fieldRadius);g.fillStyle=theme.field;g.fill();
    g.strokeStyle=theme.line;g.lineWidth=1.1;g.stroke();
    if(s.tab==='colors'){
     fitText(g,`拍 ${summary.beat} · 長さ ${summary.length}`,10,yy+15,12,cardW-20,'left',theme.ink,700);
     summary.channels.forEach((token,i)=>{
      const cx=10+i*54,cy=yy+26;
      drawColorSwatch(g,cx,cy,22,16,token,theme);
      fitText(g,CHANNELS[i].label,cx+27,cy+8,9,24,'left',theme.sub,600);
     });
    }else fitText(g,hit.text,10,yy+cardH/2,12.5,cardW-20,'left',theme.ink,700);
   });
   b.nodes.push({key:'event:'+s.tab+':'+index,kind:'button',aria:`${EVENT_SHORT[s.tab]} ${index+1} を編集`,
    x:0,y:yy,w:cardW,h:cardH,onClick:()=>{openPanel('event',{type:s.tab,index,returnTo:'events'});}});
   // Delete button at the right end of each card.
   const delW=42;
   b.draws.push(g=>{
    roundRect(g,cardW+6,yy+5,delW,cardH-10,theme.buttonRadius);g.fillStyle='#ffffff';g.fill();
    g.strokeStyle=theme.danger;g.lineWidth=1.3;g.stroke();
    fitText(g,'削除',cardW+6+delW/2,yy+cardH/2,10.5,delW-4,'center',theme.danger,700);
   });
   b.nodes.push({key:'del:'+s.tab+':'+index,kind:'button',aria:`${EVENT_SHORT[s.tab]} ${index+1} を削除`,
    x:cardW+6,y:yy+5,w:delW,h:cardH-10,onClick:()=>{applyPanel(()=>model.removeEvent(s.tab,index));api.repaint();}});
   b.y=yy+cardH+8;
  });
  b.gap(2);
  b.button({key:'addEvent',label:`＋ ${EVENT_SHORT[s.tab]} を追加`,kind:'primary',onClick:()=>{
    openPanel('event',{type:s.tab,returnTo:'events'});
  }});
  b.button({key:'close',label:'閉じる',onClick:closePanel});
 }

 function buildEventEditor(b,s,model,api){
  const {theme,style,contentW}=b;
  const type=s.eventType;
  const D=s.draft;
  b.gap(0);
  if(type==='tempo'||type==='speed'){
   b.twoFields(
    {key:'beat',label:'拍',aria:'拍',value:D.beat,onInput:v=>{D.beat=v;api.repaint();}},
    {key:type==='tempo'?'bpm':'speed',label:type==='tempo'?'BPM':'速度',aria:type==='tempo'?'BPM':'速度',value:D.value,onInput:v=>{D.value=v;api.repaint();}});
   b.note(type==='tempo'?'拍の位置からBPMが変わります（0 より大きく 1000 以下）。':'0 = 停止 / 負の値 = 逆走 / 99999・999999 = ジャンプ');
  }else if(type==='camera'){
   b.twoFields(
    {key:'beat',label:'拍',aria:'拍',value:D.beat,onInput:v=>{D.beat=v;api.repaint();}},
    {key:'length',label:'長さ（拍）',aria:'長さ',value:D.length,onInput:v=>{D.length=v;api.repaint();}});
   // 3 camera modes: move / abs / res
   {
    const modes=['move','abs','res'],gap=6,unit=(contentW-gap*2)/3;let x=0;const startY=b.y;
    b.line('方式',{size:10.5,color:theme.sub});
    const rowY=b.y;
    for(const mode of modes){
     const keep=b.y;b.y=rowY;
     b.button({key:'mode:'+mode,label:MODE_LABEL[mode],aria:MODE_LABEL[mode],x,width:unit,height:34,size:11.5,
      active:D.mode===mode,kind:D.mode===mode?'primary':'normal',
      onClick:()=>{D.mode=mode;api.repaint();}});
     x+=unit+gap;b.y=keep;
    }
    b.y=rowY+34+8;
   }
   b.line('位置',{size:10.5,color:theme.sub});
   {const gap=6,unit=(contentW-gap*2)/3;const startY=b.y;let bottom=b.y;
    ['X','Y','Z'].forEach((name,i)=>{
     const keep=b.y;b.y=startY;
     b.field({key:'axis'+name,label:name,aria:'位置 '+name,value:D['axis'+name],x:i*(unit+gap),width:unit,labelSize:10,boxH:34,
      onInput:v=>{D['axis'+name]=v;api.repaint();}});
     bottom=Math.max(bottom,b.y);b.y=keep;
    });b.y=bottom;}
   b.line('回転',{size:10.5,color:theme.sub});
   {const gap=6,unit=(contentW-gap*2)/3;const startY=b.y;let bottom=b.y;
    ['RX','RY','RZ'].forEach((name,i)=>{
     const keep=b.y;b.y=startY;
     b.field({key:'axis'+name,label:name,aria:'回転 '+name,value:D['axis'+name],x:i*(unit+gap),width:unit,labelSize:10,boxH:34,
      onInput:v=>{D['axis'+name]=v;api.repaint();}});
     bottom=Math.max(bottom,b.y);b.y=keep;
    });b.y=bottom;}
   b.note('うごく=相対移動 / そこにいく=絶対位置 / もどる=初期位置へ戻す（数値は無視されます）。値は -9999〜9999。');
  }else if(type==='colors'){
   b.twoFields(
    {key:'beat',label:'拍',aria:'拍',value:D.beat,onInput:v=>{D.beat=v;api.repaint();}},
    {key:'length',label:'長さ（拍）',aria:'長さ',value:D.length,onInput:v=>{D.length=v;api.repaint();}});
   // 3 channel rows: swatch + HEX input + palette copy button
   const rowH=44,swatchH=26,chipH=26;
   CHANNELS.forEach((channel,i)=>{
    const yy=b.y;const cy=yy+rowH/2;const active=s.activeChannel===i;const token=s.color[channel.key];
    b.draws.push(g=>{
     roundRect(g,0,yy,contentW,rowH,theme.fieldRadius);
     g.fillStyle=active?theme.pale:theme.field;g.fill();
     g.strokeStyle=active?theme.accent:theme.line;g.lineWidth=active?2:1.1;g.stroke();
     drawColorSwatch(g,10,yy+(rowH-swatchH)/2,34,swatchH,s.color[channel.key],theme);
     fitText(g,channel.label,52,cy,12,46,'left',theme.ink,700);
     const display=token.kind==='int'?intToHexRgb(token.value,{alpha:true}):token.kind;
     fitText(g,display,102,cy,13,contentW-102-58,'left',theme.ink,600);
     // copy-to-palette chip
     roundRect(g,contentW-52,yy+(rowH-chipH)/2,44,chipH,theme.buttonRadius);g.fillStyle=theme.button;g.fill();
     g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
     fitText(g,'コピー',contentW-30,cy,9.5,40,'center',theme.buttonInk,700);
    });
    // Select-channel button on the swatch + label area
    b.nodes.push({key:'channel:'+channel.key,kind:'button',aria:`${channel.label}を選ぶ`,
     x:0,y:yy,w:98,h:rowH,onClick:()=>{s.activeChannel=i;syncHsv(s);api.repaint();}});
    // HEX input
    b.nodes.push({key:'input:hex:'+channel.key,kind:'input',type:'text',inputmode:'text',
     aria:`${channel.label}の色コード`,value:token.kind==='int'?intToHexRgb(token.value,{alpha:true}):token.kind,
     x:102,y:yy+7,w:contentW-102-58,h:rowH-14,
     onInput:v=>{ /* committed on change / Enter */ },
     onChange:v=>{try{s.color[channel.key]=parseColorInput(v);s.activeChannel=i;syncHsv(s);s.message='';}catch(e){s.message=e.message;}api.repaint();},
     onEnter:v=>{try{s.color[channel.key]=parseColorInput(v);s.activeChannel=i;syncHsv(s);s.message='';}catch(e){s.message=e.message;}api.repaint();}});
    b.nodes.push({key:'copy:'+channel.key,kind:'button',aria:`${channel.label}の色をコピー`,
     x:contentW-52,y:yy+9,w:44,h:rowH-18,onClick:()=>{s.copied=s.color[channel.key];s.message='色をコピーしました。';api.repaint();}});
    b.y=yy+rowH+6;
   });
   // 30-colour palette + copy / paste cells (8 columns x 4 rows)
   b.gap(2);
   b.line('パレット',{size:10.5,color:theme.sub});
   const cols=8,gapC=4,cell=(contentW-gapC*(cols-1))/cols,cellH=30;
   const palY=b.y;
   PALETTE.forEach((hex,index)=>{
    const col=index%cols,row=Math.floor(index/cols);
    const cx=col*(cell+gapC),cy=palY+row*(cellH+gapC);
    b.draws.push(g=>{
     roundRect(g,cx,cy,cell,cellH,style==='re013'?2:6);g.fillStyle=hex;g.fill();
     g.strokeStyle=s.style==='nodenote'?'#5a5a5a':theme.line;g.lineWidth=1;g.stroke();
    });
    b.nodes.push({key:'pal:'+index,kind:'button',aria:`パレット色 ${index+1}`,x:cx,y:cy,w:cell,h:cellH,
     onClick:()=>{const value=parseInt(hex.slice(1),16);s.color[CHANNELS[s.activeChannel].key]={kind:'int',value:(((0xff<<24)>>>0)|value)>>>0};syncHsv(s);s.message='';api.repaint();}});
   });
   const lastRowY=palY+3*(cellH+gapC);
   // copy / paste slots occupy the two remaining cells of row 4
   {
    const cx=6*(cell+gapC),cy=lastRowY;
    b.draws.push(g=>{
     roundRect(g,cx,cy,cell,cellH,style==='re013'?2:6);g.fillStyle=theme.button;g.fill();
     g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
     fitText(g,'copy',cx+cell/2,cy+cellH/2,9.5,cell-4,'center',theme.buttonInk,700);
    });
    b.nodes.push({key:'palCopy',kind:'button',aria:'色をコピー',x:cx,y:cy,w:cell,h:cellH,
     onClick:()=>{s.copied=s.color[CHANNELS[s.activeChannel].key];s.message='色をコピーしました。';api.repaint();}});
    const px=cx+cell+gapC,py=cy;
    b.draws.push(g=>{
     roundRect(g,px,py,cell,cellH,style==='re013'?2:6);
     if(s.copied?.kind==='int'){g.fillStyle=intToHexRgb(s.copied.value)??'#fff';g.fill();}
     else{g.fillStyle=theme.button;g.fill();}
     g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
     if(!s.copied||s.copied.kind!=='int')fitText(g,'paste',px+cell/2,py+cellH/2,9.5,cell-4,'center',theme.buttonInk,700);
    });
    b.nodes.push({key:'palPaste',kind:'button',aria:'色を貼り付け',x:px,y:py,w:cell,h:cellH,
     onClick:()=>{if(!s.copied){s.message='先に色をコピーしてください。';}else{s.color[CHANNELS[s.activeChannel].key]=s.copied;syncHsv(s);s.message='';}api.repaint();}});
   }
   b.y=lastRowY+cellH+10;
   // HSV sliders for the selected channel.
   const channel=CHANNELS[s.activeChannel];
   b.line(`${channel.label}のHSV`,{size:10.5,color:theme.sub});
   const sliders=[
    {key:'h',label:'H',aria:'色相 H',min:0,max:360,step:30,value:s.hsv.h,text:String(Math.round(s.hsv.h))},
    {key:'s',label:'S',aria:'彩度 S',min:0,max:255,step:51,value:s.hsv.s,text:String(Math.round(s.hsv.s))},
    {key:'v',label:'V',aria:'明度 V',min:0,max:255,step:31.875,value:s.hsv.v,text:String(Math.round(s.hsv.v))},
   ];
   for(const slider of sliders){
    const yy=b.y;const trackH=30;
    b.draws.push(g=>{
     fitText(g,slider.label,0,yy+trackH/2,12,18,'left',theme.ink,800);
     fitText(g,slider.text,contentW,yy+trackH/2,12,44,'right',theme.ink,700);
     const x0=22,x1=contentW-50,tx=yy+trackH/2;
     if(slider.key==='h'){
      const grad=g.createLinearGradient(x0,0,x1,0);
      ['#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff','#ff0000'].forEach((c,i,arr)=>grad.addColorStop(i/(arr.length-1),c));
      g.fillStyle=grad;
     }else if(slider.key==='s'){
      const base=intToHexRgb(hsvToInt(s.hsv.h,255,s.hsv.v||255))??'#ff0000';
      const grad=g.createLinearGradient(x0,0,x1,0);grad.addColorStop(0,'#d0d0d0');grad.addColorStop(1,base);g.fillStyle=grad;
     }else{
      const base=intToHexRgb(hsvToInt(s.hsv.h,s.hsv.s,255))??'#ff0000';
      const grad=g.createLinearGradient(x0,0,x1,0);grad.addColorStop(0,'#101010');grad.addColorStop(1,base);g.fillStyle=grad;
     }
     roundRect(g,x0,tx-4,x1-x0,8,4);g.fill();
     const frac=(Number(slider.value)-slider.min)/(slider.max-slider.min);
     g.fillStyle='#ffffff';g.strokeStyle=theme.ink;g.lineWidth=1.6;
     g.beginPath();g.arc(x0+Math.max(0,Math.min(1,frac))*(x1-x0),tx,6.5,0,Math.PI*2);g.fill();g.stroke();
    });
    b.nodes.push({key:'input:slider:'+slider.key,kind:'input',type:'range',aria:slider.aria,
     min:slider.min,max:slider.max,step:slider.step,value:slider.value,
     x:22,y:yy,w:Math.max(40,contentW-72),h:trackH,
     onInput:v=>{
      const num=Number(v);
      if(slider.key==='h')s.hsv.h=num;else if(slider.key==='s')s.hsv.s=num;else s.hsv.v=num;
      s.color[channel.key]={kind:'int',value:hsvToInt(s.hsv.h,s.hsv.s,s.hsv.v)};
      s.message='';api.repaint();
     }});
    b.y=yy+trackH+4;
   }
   // live preview strip
   b.line('プレビュー（背景・レーン・ノーツ）',{size:10.5,color:theme.sub});
   {
    const yy=b.y;const hh=30;
    b.draws.push(g=>{
     const bg=s.color.bg.kind==='int'?intToHexRgb(s.color.bg.value):'#ffffff';
     const lane=s.color.lane.kind==='int'?intToHexRgb(s.color.lane.value):'#cccccc';
     const notes=s.color.notes.kind==='int'?intToHexRgb(s.color.notes.value):'#6666ff';
     roundRect(g,0,yy,contentW,hh,theme.fieldRadius);g.fillStyle=bg;g.fill();g.strokeStyle=theme.line;g.lineWidth=1;g.stroke();
     g.fillStyle=lane;for(let i=1;i<4;i++)g.fillRect(contentW*i/4-1,yy+4,2,hh-8);
     g.fillStyle=notes;for(let i=1;i<=4;i++){roundRect(g,contentW*(i-.5)/4-9,yy+hh/2-5,18,10,3);g.fill();}
    });
    b.y=yy+hh+8;
   }
   b.note('色は #rrggbb / #rrggbbaa、または null / clear / res で入力できます。');
  }else if(type==='guides'){
   b.twoFields(
    {key:'beat',label:'拍',aria:'拍',value:D.beat,onInput:v=>{D.beat=v;api.repaint();}},
    {key:'lane',label:'レーン (0.5〜4.5)',aria:'レーン',value:D.lane,onInput:v=>{D.lane=v;api.repaint();}});
   b.field({key:'height',label:'高さ (0〜100)',aria:'高さ',value:D.height,onInput:v=>{D.height=v;api.repaint();}});
   const obj=model.events().guides[s.index];
   const links=s.editing&&obj?parseEventRow('guides',obj).links:[];
   b.heading('リンク');
   b.note('ガイド同士は「ノーツ・ガイドをつなぐ」/「ノードをリンク」ツールで2回タップして切り替えます。');
   if(links.length){
    for(const [i,token] of links.entries()){
     const target=links[i]-1;
     b.button({key:'guideUnlink'+i,label:`リンク先 #${token} を解除`,kind:'danger',height:34,size:11,
      onClick:()=>{if(s.editing){applyPanel(()=>model.toggleClassicGuideLink(s.index,target));api.repaint();}}});
    }
   }else b.note('リンクなし');
  }
  // Status message
  if(s.message){
   {
    const msg=s.message;const color=/できません|不正|入力して|超え|ください|範囲|見つかり/.test(msg)?theme.danger:theme.accent;
    b.y+=0;const yy=b.y;b.draws.push(g=>fitText(g,msg,0,yy+9,11,contentW,'left',color,700));b.y=yy+22;
   }
  }
  // Apply / delete / cancel
  const submit=()=>{
   try{
    const obj=buildDraft(s);
    validateEventRow(type,obj);
    const row=serializeEventRow(type,obj);
    let changed;
    if(s.editing)changed=applyPanel(()=>model.updateEvent(type,s.index,row));
    else changed=applyPanel(()=>model.addEventObj(type,obj));
    if(changed===undefined)return false;
    if(s.returnTo==='events'){openPanel('events',{type,tab:type});}
    else{closePanel();}
    return true;
   }catch(error){s.message=error.message||'保存できませんでした。';api.repaint();return false;}
  };
  b.buttonRow([
   {key:'apply',label:'適用',kind:'primary',width:1.4,onClick:submit},
   ...(s.editing?[{key:'delete',label:'削除',kind:'danger',width:1,onClick:()=>{
     if(applyPanel(()=>model.removeEvent(type,s.index))===true){
      if(s.returnTo==='events')openPanel('events',{type,tab:type});else closePanel();
     }
   }}]:[]),
   {key:'close',label:'閉じる',width:1,onClick:closePanel},
  ]);
 }
 function buildDraft(s){
  const D=s.draft,type=s.eventType;
  if(type==='tempo')return {kind:'tempo',beat:D.beat,bpm:D.bpm??D.value};
  if(type==='speed')return {kind:'speed',beat:D.beat,speed:D.value};
  if(type==='camera')return {kind:'camera',beat:D.beat,length:D.length,mode:D.mode,
   values:['X','Y','Z','RX','RY','RZ'].map(name=>D['axis'+name])};
  if(type==='colors')return {kind:'colors',beat:D.beat,length:D.length,bg:s.color.bg,lane:s.color.lane,notes:s.color.notes};
  return {kind:'guides',beat:D.beat,lane:D.lane,height:D.height,links:s.editing?parseEventRow('guides',api.getModel().events().guides[s.index]).links:[]};
 }
 function applyPanel(action){
  const before=state?.message;
  let result;
  try{result=action();}catch(error){if(state)state.message=error.message||'編集できませんでした。';api.repaint();return undefined;}
  if(result){state.message='';api.changed?.();}
  else if(result===undefined){if(state)state.message=api.status()||'編集できませんでした。';}
  if(state&&before===null)state.message='';
  return result;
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

 // ---- DOM layer sync -------------------------------------------------------
 function createElement(node){
  if(node.kind==='checkbox'){
   const el=document.createElement('input');
   el.type='checkbox';
   el.addEventListener('change',()=>{const n=el.__node;n?.onChange?.(el.checked,el);});
   return el;
  }
  if(node.kind==='input'){
   const el=document.createElement('input');
   el.type=node.type??'text';
   if(node.type==='range'){
    el.addEventListener('input',()=>{const n=el.__node;n?.onInput?.(el.value,el);});
    el.addEventListener('change',()=>{const n=el.__node;n?.onChange?.(el.value,el);});
   }else{
    el.addEventListener('input',()=>{const n=el.__node;n?.onInput?.(el.value,el);});
    el.addEventListener('change',()=>{const n=el.__node;n?.onChange?.(el.value,el);});
    el.addEventListener('blur',()=>{const n=el.__node;n?.onChange?.(el.value,el);});
   }
   el.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();const n=el.__node;if(n?.onEnter)n.onEnter(el.value,el);else el.blur();}
   });
   return el;
  }
  const el=document.createElement('button');
  el.type='button';
  el.addEventListener('click',e=>{e.stopPropagation();el.__node?.onClick?.(e);});
  return el;
 }
 function syncNodes(list,parent,mapKeyPrefix=''){
  const seen=new Set();
  for(const node of list){
   const key=mapKeyPrefix+node.key;
   seen.add(key);
   let el=dom.get(key);
   if(!el){el=createElement(node);dom.set(key,el);parent.append(el);}
   el.__node=node;
   if(el.dataset.key!==node.key)el.dataset.key=node.key;
   if(node.kind==='button'&&node.active!==undefined)el.setAttribute('aria-pressed',String(Boolean(node.active)));
   const aria=node.aria??'';if(el.getAttribute('aria-label')!==aria)el.setAttribute('aria-label',aria);
   if(node.kind==='checkbox'){
    if(el.checked!==Boolean(node.checked))el.checked=Boolean(node.checked);
   }
   if(node.kind==='input'){
    if(el.type!==(node.type??'text'))el.type=node.type??'text';
    if(node.maxlength!=null&&el.maxLength!==node.maxlength)el.maxLength=node.maxlength;
    if(node.inputmode&&el.getAttribute('inputmode')!==node.inputmode)el.setAttribute('inputmode',node.inputmode);
    if(node.type==='range'){
     for(const attr of ['min','max','step'])if(node[attr]!=null&&el.getAttribute(attr)!==String(node[attr]))el.setAttribute(attr,String(node[attr]));
     const value=String(node.value??'');
     if(el.value!==value)el.value=value;
    }else{
     const value=String(node.value??'');
     if(document.activeElement!==el&&el.value!==value)el.value=value;
    }
    el.autocomplete='off';el.setAttribute('autocapitalize','off');el.spellcheck=false;
   }
   el.style.left=node.x+'px';el.style.top=node.y+'px';el.style.width=node.w+'px';el.style.height=node.h+'px';
  }
  for(const [key,el] of [...dom]){
   if(key.startsWith(mapKeyPrefix)&&!seen.has(key)){el.remove();dom.delete(key);}
  }
 }

 function paint(){
  if(!open||!state||host.hidden)return;
  const scene=buildScene();
  if(!scene)return;
  lastFrame=scene;
  const {W,H,card,body,contentH,theme,style,frame}=scene;
  const dpr=Math.min(globalThis.devicePixelRatio||1,2),dw=Math.round(W*dpr),dh=Math.round(H*dpr);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  ctx.setTransform(dw/W,0,0,dh/H,0,0);
  ctx.clearRect(0,0,W,H);
  // Dock surface: opaque, flat, sitting beside the chart (no backdrop/shadow).
  ctx.fillStyle=theme.cardBg;ctx.fillRect(card.x,card.y,card.w,card.h);
  // Header
  if(style==='nodenote'){
   ctx.fillStyle=theme.headerBg;ctx.fillRect(card.x,card.y,card.w,frame.headerH);
  }else if(style==='ne013'){
   ctx.fillStyle='#f2f2fb';ctx.fillRect(card.x,card.y,card.w,frame.headerH);
   ctx.fillStyle='#e3e3f5';ctx.fillRect(card.x+14,card.y+frame.headerH-1,card.w-28,1);
  }else{
   ctx.fillStyle='#e6efff';ctx.fillRect(card.x,card.y,card.w,frame.headerH);
   ctx.fillStyle=theme.accent;ctx.fillRect(card.x,card.y+frame.headerH-2,card.w,2);
  }
  const headerTextY=card.y+frame.headerH/2+(style==='nodenote'?0:1);
  fitText(ctx,scene.title,card.x+frame.padX+2,headerTextY,style==='re013'?14:style==='nodenote'?14:15.5,
   card.w-frame.padX*2-48,'left',theme.headerInk,800,theme.font);
  // Close x drawing (the hit target is the fixed invisible button)
  const closeRect=scene.fixed[0];
  {
   const cx=closeRect.x+closeRect.w/2,cy=closeRect.y+closeRect.h/2,r=6;
   ctx.strokeStyle=style==='nodenote'?'#ffffff':theme.headerInk;ctx.lineWidth=2;ctx.lineCap='round';
   ctx.beginPath();ctx.moveTo(cx-r,cy-r);ctx.lineTo(cx+r,cy+r);ctx.moveTo(cx+r,cy-r);ctx.lineTo(cx-r,cy+r);ctx.stroke();
  }
  // Body (clipped, scrolls internally)
  const scrollTop=scroll.scrollTop;
  ctx.save();
  ctx.beginPath();ctx.rect(body.x,body.y,body.w,body.h);ctx.clip();
  ctx.translate(body.x,body.y-scrollTop);
  for(const draw of scene.draws)draw(ctx);
  ctx.restore();
  // Scrollbar
  if(contentH>body.h+1){
   const trackX=card.w-7,trackY=body.y+4,trackH=body.h-8;
   ctx.fillStyle=style==='nodenote'?'#3a3a3a':theme.pale;roundRect(ctx,trackX,trackY,4,trackH,2);ctx.fill();
   const thumb=Math.max(20,trackH*body.h/contentH);
   const pos=trackY+(trackH-thumb)*(scrollTop/Math.max(1,contentH-body.h));
   ctx.fillStyle=style==='nodenote'?'#9a9a9a':theme.accent;roundRect(ctx,trackX,trackY,4,thumb,2);ctx.fill();
  }
  // Edge separators between the dock and the chart.
  ctx.strokeStyle=style==='nodenote'?'#262626':theme.accent;ctx.lineWidth=2;
  ctx.beginPath();
  if(host.dataset.dockSide==='bottom'){ctx.moveTo(0,1);ctx.lineTo(card.w,1);}
  else{ctx.moveTo(1,0);ctx.lineTo(1,card.h);}
  ctx.stroke();
  // Sync DOM scroll container
  Object.assign(scroll.style,{left:body.x+'px',top:body.y+'px',width:body.w+'px',height:body.h+'px'});
  spacer.style.height=Math.max(0,contentH)+'px';
  syncNodes(scene.nodes,scroll,'');
  syncNodes(scene.fixed,fixedLayer,'fixed:');
 }

// ---- public API -----------------------------------------------------------
 const panels={
  open:openPanel,
  close:closePanel,
  isOpen:()=>open,
  kind:()=>state?.kind??null,
  details:()=>state?.details??null,
  state:()=>state,
  setBounds,
  paint,
  refresh(){if(open)paint();},
  setMessage(text){if(state){state.message=text;if(open)paint();}},
  // The export panel's live state (prepared Hub draft, notice, receipt)
  // is owned by the editor, not the panel; the editor pushes it here
  // and the panel redraws. A no-op unless the export panel is open.
  setExportState(next){if(state&&state.kind==='export'){Object.assign(state,next);if(open)paint();}},
 };
 return panels;
}
