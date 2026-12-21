import {drawStageText,setStageTextMode} from './glyph-stage.mjs';
// The editor's transport choice, independent from canvas size and touch mapping.
export function mountEditorExport(root,{run,report}){
 const menu=root.querySelector('[data-editor-export]'),template=menu.querySelector('input[type=file]'),
  beforeScratch=menu.querySelector('[data-export-scratch]'),approval=menu.querySelector('[data-template-rights]');
 const title=menu.querySelector('summary'),panel=menu.querySelector('.editor-export-menu'),canvas=panel.querySelector('canvas'),
  nativeButton=menu.querySelector('[data-export-native]'),
  scratchButton=menu.querySelector('[data-export-download]');
 const actions=[nativeButton,beforeScratch,scratchButton];
 let generation=0,busy=false,palette=null;
 const draw=()=>{
  if(!menu.open||!palette)return;
  const width=panel.clientWidth,height=panel.scrollHeight;
  if(!width||!height)return;
  const ratio=Math.min(2,globalThis.devicePixelRatio||1);
  const w=Math.ceil(width*ratio),h=Math.ceil(height*ratio);
  if(canvas.width!==w)canvas.width=w;
  if(canvas.height!==h)canvas.height=h;
  canvas.style.height=height+'px';
  const ctx=canvas.getContext('2d');if(!ctx)return;
  setStageTextMode(ctx,document.body.dataset.screenMode);
  ctx.setTransform(w/width,0,0,h/height,0,0);ctx.clearRect(0,0,width,height);
  const origin=panel.getBoundingClientRect();
  for(const button of actions){
   if(!button.getClientRects().length)continue;
   const rect=button.getBoundingClientRect(),x=rect.left-origin.left-panel.clientLeft,y=rect.top-origin.top-panel.clientTop+panel.scrollTop;
   const active=button.matches(':hover,:focus-visible')&&!button.disabled;
   const radius=Math.min(9,rect.height/2-2),inset=2,w=rect.width-4,h=rect.height-4;
   const round=(rx,ry,rw,rh)=>{ctx.beginPath();ctx.moveTo(rx+radius,ry);
    ctx.arcTo(rx+rw,ry,rx+rw,ry+rh,radius);ctx.arcTo(rx+rw,ry+rh,rx,ry+rh,radius);
    ctx.arcTo(rx,ry+rh,rx,ry,radius);ctx.arcTo(rx,ry,rx+rw,ry,radius);ctx.closePath();};
   if(active){ctx.fillStyle=palette.accent;round(x+inset,y+inset,w,h);ctx.fill();}
   else if(button.matches(':hover')&&!button.disabled){ctx.fillStyle=palette.panel;round(x+inset,y+inset,w,h);ctx.fill();}
   if(button.matches(':focus-visible')){
    ctx.strokeStyle=palette.accent;ctx.lineWidth=2;round(x+1,y+1,rect.width-2,rect.height-2);ctx.stroke();
   }
   drawStageText(ctx,button.textContent,x+rect.width/2,y+rect.height/2,12,rect.width-20,'center',button.disabled?palette.soft:active?'#fff':palette.accent);
  }
 };
 const close=()=>{
  if(!menu.open)return;
  menu.open=false;title.focus({preventScroll:true});
 };
 function update(){
  nativeButton.disabled=busy;
  beforeScratch.disabled=busy;
  scratchButton.disabled=busy||!template.files?.length||!approval.checked;draw();
 }
 async function save(format){
  if(busy)return;
  const token=generation;
  try{
   busy=true;update();report('書き出し中…');
   await run(format,{template:template.files?.[0],approveTemplateArt:approval.checked});
   if(token===generation){report('');close();}
  }catch(error){if(token===generation)report(error.message||'書き出せませんでした。');}
  finally{if(token===generation){busy=false;update();}}
 }
 nativeButton.addEventListener('click',()=>void save('rlmap'));
 beforeScratch.addEventListener('click',()=>{
  const section=menu.querySelector('[data-export-template]');
  section.hidden=false;template.focus();draw();
 });
 scratchButton.addEventListener('click',()=>void save('sb3'));
 template.addEventListener('change',update);
 approval.addEventListener('change',update);
 menu.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&menu.open){e.preventDefault();e.stopPropagation();close();}
 });
 for(const e of ['focusin','focusout','pointerover','pointerout'])panel.addEventListener(e,()=>queueMicrotask(draw));
 const resize=new ResizeObserver(draw);resize.observe(panel);
 menu.addEventListener('toggle',draw);
 return {close,paint(next){palette=next;panel.style.setProperty('--editor-export-bg',next.background);panel.style.setProperty('--editor-export-ink',next.accent);panel.style.setProperty('--editor-export-border',next.subgrid);draw();},reset(){
  generation++;busy=false;menu.open=false;template.value='';approval.checked=false;
  menu.querySelector('[data-export-template]').hidden=true;update();
 }};
}
