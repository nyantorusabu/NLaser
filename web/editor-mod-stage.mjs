import {setStageTextMode} from './glyph-stage.mjs';
import {readModSource,MOD_SOURCE_COUNT_LIMIT} from './mod-sources.mjs';
import {drawOriginalArt} from './original-art.mjs';
import {focus,glyph,PICK_COLORS} from './picker-stage.mjs';
import {roundedStroke} from './settings-stage.mjs';

const formats=[
 ['sprite3','Sprite3 (.sprite3)'],
 ['hikkaku-ts','Hikkaku (.ts)'],
 ['rustlaser-ts','専用API (.ts)'],
];
const {blue,white,side,active}=PICK_COLORS;
const ink='#232064';

// The UI edits the current draft only. No global Mod catalog, toggles, or execution.
export function mountEditorMods(modal,{getChart,changed,onClose}){
 const canvas=modal.querySelector('canvas'),ctx=canvas.getContext('2d',{alpha:false});
 const list=modal.querySelector('.editor-mod-scroll'),back=modal.querySelector('button[data-mod-back]');
 const input=modal.querySelector('input'),live=modal.querySelector('[role=status]');
 const heading=modal.querySelector('h3');
 const controls=new Map();
 let generation=0,job=null,choice=null,frame=0;
 function box(child){
  const rect=child.getBoundingClientRect(),parent=modal.getBoundingClientRect();
  return [rect.left-parent.left,rect.top-parent.top,rect.width,rect.height];
 }
 function queue(){if(!frame)frame=requestAnimationFrame(draw);}
 function draw(){
  frame=0;
  if(modal.hidden||!ctx)return;
  const w=modal.clientWidth,h=modal.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
  if(!w||!h)return;
  const dw=Math.round(w*dpr),dh=Math.round(h*dpr);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  setStageTextMode(ctx,document.body.dataset.screenMode);
  ctx.setTransform(dw/w,0,0,dh/h,0,0);ctx.fillStyle=white;ctx.fillRect(0,0,w,h);
  const [,headY,,headH]=box(back);
  ctx.fillStyle=blue;ctx.fillRect(0,headY,w,headH);
  drawOriginalArt(ctx,'back',24,headY+headH/2,320,{color:white});
  glyph(ctx,'Mod',51,headY+headH/2,14,w-62,'left',white);
  if(back.matches(':focus-visible'))focus(ctx,2,2,w-4,headH-4);
  const [lx,ly,lw,lh]=box(list);
  ctx.save();ctx.beginPath();ctx.rect(lx,ly,lw,lh);ctx.clip();
  for(const [el,{kind,title,detail}] of controls){
   const [x,y,ew,eh]=box(el);
   if(eh===0||y+eh<ly||y>ly+lh)continue;
   if(kind==='heading'){
    glyph(ctx,title,x,y+eh/2+1,10.5,ew,'left',ink);
    continue;
   }
   roundedStroke(ctx,x+10,x+ew-10,y+eh/2,eh-6,el.matches(':focus-visible')?active:'#e6efff');
   glyph(ctx,title,x+12,y+(detail?eh*.34:eh/2),12,ew-25,'left',ink);
   if(detail)glyph(ctx,detail,x+12,y+eh*.70,9,ew-25,'left',side);
   if(el.matches(':focus-visible'))focus(ctx,x+1,y+1,ew-2,eh-2);
  }
  ctx.restore();
  if(live.textContent)glyph(ctx,live.textContent,12,h-18,10,w-24,'left',ink);
 }
 function row(kind,title,detail,action){
  const element=document.createElement(kind==='heading'?'h4':'button');
  if(kind!=='heading'){
   element.type='button';element.disabled=Boolean(job);
   element.onclick=action;
   element.setAttribute('aria-label',detail?title+' '+detail:title);
  }
  element.textContent=title;controls.set(element,{kind,title,detail});
  list.append(element);return element;
 }
 function render(preferred){
  controls.clear();list.replaceChildren();
  row('heading','Mapに同梱する');
  let selected;
  for(const [language,label] of formats){
   const button=row('add',label,'',()=>{
    choice=language;input.accept=language==='sprite3'?'.sprite3':'.ts';input.click();
   });
   button.disabled||=(getChart()?.mods.length??0)>=MOD_SOURCE_COUNT_LIMIT;
   if(preferred===language)selected=button;
  }
  const sources=getChart()?.mods??[];
  if(sources.length){
   row('heading','このMapのMod');
   for(const source of sources)row('remove',source.name,'再生未対応 · Mapから削除',()=>{
    if(getChart()?.removeMod(source.id)){changed();live.textContent='';render('back');back.focus();}
   });
  }
  queue();
  if(selected)selected.focus({preventScroll:true});
 }
 input.addEventListener('change',async()=>{
  const current=input.files?.[0],language=choice;input.value='';choice=null;
  const chart=getChart();
  if(!current||!language||!chart||modal.hidden||job)return;
  const ticket=generation;job={};live.textContent='読み込み中…';render();
  try{
   // ID only identifies the entry inside this one chart draft.
   const id=globalThis.crypto?.randomUUID?.()??'mod-'+Date.now()+'-'+Math.random().toString(36).slice(2);
   const source=await readModSource(language,current,id);
   if(generation!==ticket||modal.hidden||chart!==getChart())return;
   chart.addMod(source);changed();live.textContent='';
  }catch(error){if(generation===ticket)live.textContent=error.message||'Modを読み込めませんでした。';}
  finally{if(generation===ticket){job=null;render(language);}}
 });
 function hide(){
  if(modal.hidden)return false;
  modal.hidden=true;generation++;job=null;choice=null;input.value='';return true;
 }
 back.onclick=()=>{if(hide())onClose();};
 for(const event of ['focusin','focusout'])modal.addEventListener(event,queue);
 list.addEventListener('scroll',queue,{passive:true});
 modal.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();back.click();return;}
  if(event.key!=='Tab')return;
  const buttons=[back,...controls.keys()].filter(el=>el.tagName==='BUTTON'&&!el.disabled);
  const next=buttons.indexOf(document.activeElement)+(event.shiftKey?-1:1);
  if(next<0||next>=buttons.length){event.preventDefault();buttons.at(next<0?-1:0)?.focus();}
 });
 new ResizeObserver(queue).observe(modal);
 return {
  get visible(){return !modal.hidden;},hide,
  show(){modal.hidden=false;list.scrollTop=0;live.textContent='';render();heading.focus({preventScroll:true});}
 };
}
