import {drawStageText,setStageTextMode} from './glyph-stage.mjs';
import {uiStageViewport} from './picker-stage.mjs';

// Replay history / replay export / export progress are drawn entirely on a
// single Canvas overlay. The DOM holds only transparent native controls
// (same pattern as the picker rows and settings panels) for taps, focus and
// assistive technology; no visible HTML card, header or button is used.
const C={scrim:'#17153b8f',white:'#ffffff',blue:'#aaccff',active:'#6666ff',ink:'#25324d',side:'#aaaaaa',pale:'#e6efff',hover:'#dfeaff',inkSoft:'#25324db0'};
const HEAD=40,FOOT=50,PAD=12;
const txtWidth=(label,size)=>Array.from(String(label)).reduce((sum,ch)=>sum+(ch.charCodeAt(0)>0x2e7f?size:size*0.75),0);

function chipLayout(items,innerW,y,size=10,height=28,gap=6){
 const out=[];let x=0;
 for(const item of items){
  const w=Math.min(innerW,Math.max(44,Math.round(txtWidth(item.label,size)+20)));
  if(x>0&&x+w>innerW){x=0;y+=height+gap;}
  out.push({...item,rect:[x,y,w,height]});x+=w+gap;
 }
 return {items:out,nextY:y+height+gap};
}

export function overlayScene(L,model,scroll=0){
 const width=L.width,height=L.height;
 const narrow=model.kind==='progress';
 const panelW=Math.min(Math.max(240,width-(narrow?56:24)),narrow?320:410);
 const innerW=panelW-PAD*2;
 const content=[];let y=4;
 let viewportHeight=0;
 if(model.kind==='history'){
  if(model.status){content.push({kind:'text',text:model.status,rect:[0,y,innerW,18],size:9.5,color:C.active});y+=20;}
  for(const row of model.rows??[]){
   const h=44,dl=row.download?46:0;
   content.push({kind:'historyRow',row,rect:[0,y,innerW,h],play:[0,y,innerW-dl-(dl?6:0),h],download:row.download?[innerW-dl,y,dl,h]:null});
   y+=h+6;
  }
  if(model.more){content.push({kind:'more',label:model.moreLabel??'さらに表示',rect:[Math.round((innerW-112)/2),y+2,112,32]});y+=40;}
  if(!(model.rows??[]).length&&!model.status&&model.loaded){content.push({kind:'text',text:model.emptyText??'保存されたリプレイはありません。',rect:[0,y+6,innerW,20],size:10.5,color:C.ink});y+=32;}
 }else if(model.kind==='export'){
  for(const section of model.sections??[]){
   content.push({kind:'heading',text:section.title,rect:[0,y,innerW,22],size:10.5});y+=24;
   const laid=chipLayout(section.options??[],innerW,y);
   for(const option of laid.items)content.push({kind:'chip',group:section.id,option,rect:option.rect});
   y=laid.nextY+10;
  }
  if(model.detail){content.push({kind:'text',text:model.detail,rect:[0,y+2,innerW,22],size:9.5,color:C.active});y+=28;}
 }else if(model.kind==='progress'){
  content.push({kind:'progress',rect:[0,y+16,innerW,14],percent:Math.max(0,Math.min(1,(Number(model.percent)||0)/100))});
  y+=48;
  content.push({kind:'text',text:model.progressText??'0%',rect:[0,y,innerW,22],size:11,color:C.ink,align:'center'});y+=34;
 }
 const contentHeight=Math.max(1,y+4);
 const buttons=model.buttons??[];
 const hasFooter=buttons.length>0;
 const footH=hasFooter?FOOT:0;
 const headH=HEAD;
 const maxBody=Math.max(80,Math.min(height-24-headH-footH,560-headH-footH));
 const bodyH=model.kind==='history'?Math.min(contentHeight,maxBody):Math.min(contentHeight,maxBody);
 const panelH=headH+bodyH+footH;
 const panelX=Math.round((width-panelW)/2);
 const panelY=Math.max(8,Math.min(height-panelH-8,Math.round((height-panelH)*0.42)));
 const header=[panelX,panelY,panelW,headH];
 const close=model.kind==='progress'?null:[panelX+panelW-40,panelY+5,32,30];
 const viewport=[panelX+PAD,panelY+headH,innerW,bodyH];
 const footerY=panelY+headH+bodyH;
 const footer=[];
 let fx=panelX+panelW-PAD;
 for(const button of [...buttons].reverse()){
  const w=Math.min(120,Math.max(58,Math.round(txtWidth(button.label,10)+28)));
  fx-=w;footer.unshift({...button,rect:[fx,footerY+9,w,32]});fx-=8;
 }
 const items=content.map(item=>{
  if(item.kind==='historyRow')return {...item,drawPlay:[viewport[0]+item.play[0],viewport[1]+item.play[1]-scroll,item.play[2],item.play[3]],drawDownload:item.download?[viewport[0]+item.download[0],viewport[1]+item.download[1]-scroll,item.download[2],item.download[3]]:null,drawRect:[viewport[0]+item.rect[0],viewport[1]+item.rect[1]-scroll,item.rect[2],item.rect[3]]};
  return {...item,drawRect:[viewport[0]+item.rect[0],viewport[1]+item.rect[1]-scroll,item.rect[2],item.rect[3]]};
 });
 return {panel:[panelX,panelY,panelW,panelH],header,close,viewport,content,items,footer,contentHeight,panelW,bodyH,scroll};
}

function pill(ctx,x,y,w,h,r,fill){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();}
function drawClose(ctx,rect,hot){
 const [x,y,w,h]=rect;
 if(hot){ctx.fillStyle='#ffffff33';ctx.fillRect(x,y,w,h);}
 ctx.strokeStyle=C.white;ctx.lineWidth=2.6;ctx.lineCap='round';
 ctx.beginPath();ctx.moveTo(x+w/2-6,y+h/2-6);ctx.lineTo(x+w/2+6,y+h/2+6);ctx.moveTo(x+w/2+6,y+h/2-6);ctx.lineTo(x+w/2-6,y+h/2+6);ctx.stroke();
}
function drawDownloadGlyph(ctx,x,y,w,h,color){
 const cx=x+w/2,cy=y+h/2;
 ctx.save();ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2.2;ctx.lineCap='round';ctx.lineJoin='round';
 ctx.beginPath();ctx.moveTo(cx,cy-9);ctx.lineTo(cx,cy+3);ctx.stroke();
 ctx.beginPath();ctx.moveTo(cx-5,cy-1);ctx.lineTo(cx,cy+4);ctx.lineTo(cx+5,cy-1);ctx.stroke();
 ctx.beginPath();ctx.moveTo(cx-8,cy+7);ctx.lineTo(cx-8,cy+9);ctx.lineTo(cx+8,cy+9);ctx.lineTo(cx+8,cy+7);ctx.stroke();
 ctx.restore();
}

export function drawOverlay(ctx,L,model,scene,{hover=null,focus=null}={}){
 const flat=model.uiStyle==='nodenote';
 const S=scene;
 const [px,py,pw,ph]=S.panel;
 ctx.save();
 ctx.fillStyle=C.scrim;ctx.fillRect(0,0,L.width,L.height);
 ctx.fillStyle=C.white;ctx.fillRect(px,py,pw,ph);
 ctx.strokeStyle=C.ink;ctx.lineWidth=2;ctx.strokeRect(px+1,py+1,pw-2,ph-2);
 const [hx,hy,hw,hh]=S.header;
 ctx.fillStyle=C.active;ctx.fillRect(hx+1,hy+1,hw-2,hh-1);
 drawStageText(ctx,model.title??'',hx+15,hy+hh/2+1,12,hw-(S.close?62:24),'left',C.white);
 if(S.close)drawClose(ctx,S.close,hover==='close'||focus==='close');
 const [vx,vy,vw,vh]=S.viewport;
 ctx.save();ctx.beginPath();ctx.rect(vx-2,vy,vw+4,vh);ctx.clip();
 for(const item of S.items){
  if(item.kind==='text'){
   const [x,y,w,h]=item.drawRect;
   if(y+h<vy-2||y>vy+vh+2)continue;
   drawStageText(ctx,item.text,x+(item.align==='center'?w/2:0),y+h/2,item.size??10,w,item.align??'left',item.color??C.ink);
  }else if(item.kind==='heading'){
   const [x,y,w,h]=item.drawRect;
   if(y+h<vy-2||y>vy+vh+2)continue;
   drawStageText(ctx,item.text,x,y+h/2,item.size??10.5,w,'left',C.active);
   const lw=Math.min(w-4,Math.max(20,txtWidth(item.text,item.size??10.5)+10));
   ctx.strokeStyle=C.blue;ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x+lw,y+h/2);ctx.lineTo(x+w,y+h/2);ctx.stroke();
  }else if(item.kind==='historyRow'){
   const [x,y,w,h]=item.drawPlay;
   if(y+h<vy-2||y>vy+vh+2)continue;
   const id=item.row.id,hot=hover==='play|'+id,foc=focus==='play|'+id;
   pill(ctx,x,y,w,h,h/2,hot||foc?C.active:C.pale);
   const ink=hot||foc?C.white:C.ink;
   drawStageText(ctx,item.row.sub,x+14,y+h/2-8,8.5,w-24,'left',hot||foc?'#ffffffd8':'#25324da8');
   drawStageText(ctx,item.row.main,x+14,y+h/2+8,11.5,w-24,'left',ink);
   if(item.drawDownload){
    const [dx,dy,dw,dh]=item.drawDownload;
    const dhot=hover==='download|'+id,dfoc=focus==='download|'+id;
    pill(ctx,dx,dy,dw,dh,dh/2,dhot||dfoc?C.active:C.blue);
    drawDownloadGlyph(ctx,dx,dy,dw,dh,C.white);
   }
  }else if(item.kind==='more'){
   const [x,y,w,h]=item.drawRect;
   if(y+h<vy-2||y>vy+vh+2)continue;
   const hot=hover==='more'||focus==='more';
   pill(ctx,x,y,w,h,h/2,hot?C.active:C.blue);
   drawStageText(ctx,item.label,x+w/2,y+h/2+0.5,10,w-12,'center',C.white);
  }else if(item.kind==='chip'){
   const [x,y,w,h]=item.drawRect;
   if(y+h<vy-2||y>vy+vh+2)continue;
   const key=item.group+'|'+item.option.id,hot=hover===key,foc=focus===key;
   pill(ctx,x,y,w,h,flat?0:4,item.option.selected?C.active:hot||foc?C.hover:C.pale);
   drawStageText(ctx,item.option.label,x+w/2,y+h/2+0.5,10,w-12,'center',item.option.selected?C.white:C.ink);
   if(foc){ctx.strokeStyle=C.active;ctx.lineWidth=2;ctx.beginPath();ctx.roundRect(x+1,y+1,w-2,h-2,4);ctx.stroke();}
  }else if(item.kind==='progress'){
   const [x,y,w,h]=item.drawRect;
   pill(ctx,x,y,w,h,h/2,C.pale);
   if(item.percent>0)pill(ctx,x,y,Math.max(h,w*item.percent),h,h/2,C.active);
  }
 }
 ctx.restore();
 for(const button of S.footer){
  const [x,y,w,h]=button.rect,key='footer|'+button.id,hot=hover===key,foc=focus===key;
  pill(ctx,x,y,w,h,h/2,button.primary?C.active:hot||foc?C.active:C.blue);
  drawStageText(ctx,button.label,x+w/2,y+h/2+0.5,10,w-12,'center',C.white);
 }
 ctx.restore();
}

export function mountReplayOverlay(){
 if(typeof document==='undefined')return {render(){},close(){}};
 const canvas=document.createElement('canvas');
 canvas.id='replay-overlay-canvas';canvas.setAttribute('aria-hidden','true');
 Object.assign(canvas.style,{position:'fixed',inset:'0',width:'100vw',height:'100dvh',pointerEvents:'none',zIndex:'70',display:'none'});
 document.body.append(canvas);
 const layer=document.createElement('div');
 layer.id='replay-overlay-layer';
 Object.assign(layer.style,{position:'fixed',inset:'0',pointerEvents:'none',zIndex:'71',display:'none'});
 document.body.append(layer);
 const ctx=canvas.getContext('2d');
 let model=null,scene=null,L=null,hover=null,raf=0;
 const scrolls=new Map();
 const containers={};
 const hoverable=new WeakMap();
 function defineOpen(el){Object.defineProperty(el,'open',{configurable:true,get(){return !layer.hidden&&layer.dataset.dialog===el.dataset.dialog;}});}
 function container(kind,id){
  if(containers[kind])return containers[kind];
  const el=document.createElement('div');
  el.id=id;el.dataset.dialog=kind;el.className='canvas-dialog';
  el.style.cssText='position:absolute;inset:0;pointer-events:none;';
  if(kind!=='progress')el.setAttribute('role','dialog');
  el.setAttribute('aria-modal','true');
  defineOpen(el);
  layer.append(el);containers[kind]=el;return el;
 }
 const place=(el,[x,y,w,h])=>{
  Object.assign(el.style,{left:(L.px+x*L.sx)+'px',top:(L.py+y*L.sy)+'px',width:(w*L.sx)+'px',height:(h*L.sy)+'px'});
 };
 function layout(){
  const w=window.innerWidth,h=window.innerHeight;
  if(!w||!h)return null;
  return uiStageViewport(w,h,document.body.dataset.screenMode||'native');
 }
 function draw(){
  raf=0;
  if(!model||!L)return;
  const scale=Math.min(window.devicePixelRatio||1,2);
  const dw=Math.round(window.innerWidth*scale),dh=Math.round(window.innerHeight*scale);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const scroll=currentScroll();
  scene=overlayScene(L,model,scroll/L.sy);
  ctx.setTransform(dw/window.innerWidth,0,0,dh/window.innerHeight,0,0);
  ctx.fillStyle='#00000000';ctx.clearRect(0,0,window.innerWidth,window.innerHeight);
  ctx.save();ctx.translate(L.px,L.py);ctx.scale(L.sx,L.sy);
  setStageTextMode(ctx,document.body.dataset.screenMode||'native');
  const focusId=focusKey();
  drawOverlay(ctx,L,{...model,uiStyle:document.body.dataset.uiStyle},scene,{hover,focus:focusId});
  ctx.restore();
 }
 function focusKey(){const a=document.activeElement;if(!a||!layer.contains(a))return null;return a.dataset.hover||a.id||null;}
 function queue(){if(!raf)raf=requestAnimationFrame(draw);}
 function currentScroll(){
  if(!model)return 0;
  const key=model.kind;
  const sc=containers[key]?.querySelector('.replay-overlay-scroll');
  return sc?sc.scrollTop:0;
 }
 function clearHover(){if(hover){hover=null;queue();}}
 function makeButton(dataset,ariaLabel,onClick){
  const b=document.createElement('button');b.type='button';
  for(const [k,v] of Object.entries(dataset))b.dataset[k]=v;
  b.setAttribute('aria-label',ariaLabel);
  b.style.cssText='position:absolute;opacity:0;padding:0;margin:0;min-width:0;min-height:0;border:0;background:transparent;pointer-events:auto;z-index:1';
  b.addEventListener('click',onClick);
  b.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hover=b.dataset.hover;queue();}});
  b.addEventListener('pointerleave',()=>{if(hover===b.dataset.hover){hover=null;queue();}});
  b.addEventListener('focus',()=>{queue();});
  b.addEventListener('blur',()=>{queue();});
  hoverable.set(b,b.dataset.hover);return b;
 }
 function syncDom(){
  const el=containers[model.kind];
  layer.dataset.dialog=model.kind;layer.hidden=false;
  for(const [kind,node] of Object.entries(containers))if(kind!==model.kind)node.style.display='none';
  el.style.display='block';el.setAttribute('aria-label',model.title??'');
  // Close button. Keep the historic ids so existing hooks and tests can
  // find the overlay's close button the same way they found the dialog's.
  let close=el.querySelector('.replay-overlay-close');
  if(scene.close){
   if(!close){
    close=makeButton({hover:'close'},'閉じる',()=>model.onClose?.());
    close.className='replay-overlay-close';
    if(model.kind==='history')close.id='replay-history-dialog-close';
    else if(model.kind==='export')close.id='replay-export-close';
    el.append(close);
   }
   place(close,scene.close);close.style.display='';
  }else if(close)close.style.display='none';
  // Scroll body.
  let sc=el.querySelector('.replay-overlay-scroll'),lane=sc?.querySelector('.replay-overlay-lane');
  if(!sc){
   sc=document.createElement('div');sc.className='replay-overlay-scroll';
   if(model.kind==='history')sc.id='replay-history-dialog-list';
   sc.style.cssText='position:absolute;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:none;pointer-events:auto;z-index:1';
   lane=document.createElement('div');lane.className='replay-overlay-lane';lane.style.cssText='position:relative;width:100%';
   sc.append(lane);el.append(sc);
   sc.addEventListener('scroll',()=>queue(),{passive:true});
  }
  place(sc,scene.viewport);
  lane.style.height=scene.contentHeight*L.sy+'px';
  // Build lane children for the current scene (lists are small; rebuild keeps DOM simple).
  const keepScroll=scrolls.get(model.kind)??0;
  lane.replaceChildren();
  const [vx,vy]=scene.viewport;
  const placeLocal=(node,[x,y,w,h])=>{Object.assign(node.style,{left:x*L.sx+'px',top:y*L.sy+'px',width:w*L.sx+'px',height:h*L.sy+'px'});};
  for(const item of scene.content){
   if(item.kind==='historyRow'){
    const id=item.row.id;
    const play=makeButton({hover:'play|'+id,replayId:id},item.row.ariaPlay??('リプレイ '+(item.row.main??'')),()=>model.onAction?.('play',id));
    play.className='replay-history-play';
    placeLocal(play,item.play);lane.append(play);
    if(item.download){
     const dl=makeButton({hover:'download|'+id,replayId:id},item.row.ariaDownload??'リプレイを書き出す',()=>model.onAction?.('download',id));
     dl.className='replay-download-icon';dl.innerHTML='';
     placeLocal(dl,item.download);lane.append(dl);
    }
   }else if(item.kind==='more'){
    const more=makeButton({hover:'more'},'さらに表示',()=>model.onAction?.('more'));
    more.className='replay-history-more';more.id='replay-history-dialog-more';
    placeLocal(more,item.rect);lane.append(more);
   }else if(item.kind==='chip'){
    const key=item.group+'|'+item.option.id;
    const chip=makeButton({hover:key,exportGroup:item.group,exportValue:item.option.id},item.option.aria??item.option.label,()=>model.onAction?.('toggle',key));
    chip.className='replay-export-option';
    const attr=item.group==='aspect'?'data-export-aspect':item.group==='hud'?'data-export-hud':'data-export-quality';
    chip.setAttribute(attr,item.option.id);
    chip.setAttribute('aria-pressed',String(Boolean(item.option.selected)));
    placeLocal(chip,item.rect);lane.append(chip);
   }
  }
  // Footer buttons.
  let foot=el.querySelector('.replay-overlay-foot');
  if(scene.footer.length){
   if(!foot){foot=document.createElement('div');foot.className='replay-overlay-foot';foot.style.cssText='position:absolute;inset:0;pointer-events:none';el.append(foot);}
   foot.replaceChildren();
   for(const button of scene.footer){
    const b=makeButton({hover:'footer|'+button.id,action:button.id},button.aria??button.label,()=>model.onAction?.(button.id));
    if(button.id==='start')b.id='replay-export-start';else if(button.id==='cancel')b.id='replay-export-cancel';else if(button.id==='abort')b.id='replay-export-abort';
    b.className='replay-overlay-action'+(button.primary?' primary':'');b.dataset.hover='footer|'+button.id;
    place(b,button.rect);foot.append(b);
   }
  }else if(foot)foot.remove();
  // Keep/restore scroll position per dialog.
  if(model.kind==='history'&&model.resetScroll){sc.scrollTop=0;model.resetScroll=false;scrolls.set(model.kind,0);}
  else{sc.scrollTop=scrolls.get(model.kind)??0;}
  if(!el._scrollBound){el._scrollBound=true;sc.addEventListener('scroll',()=>{scrolls.set(model.kind,sc.scrollTop);}, {passive:true});}
  // Hidden a11y text mirrors for tests/reader state.
  let detail=el.querySelector('#replay-export-detail');
  if(model.kind==='export'){
   if(!detail){detail=document.createElement('p');detail.id='replay-export-detail';detail.className='sr-only';el.append(detail);}
   detail.textContent=model.detail??'';
   if(model.buttons?.some(b=>b.id==='start')){const start=el.querySelector('#replay-export-start');if(start)start.classList.add('primary');}
  }
 }
 function show(nextModel){
  model=nextModel;
  if(!model){layer.hidden=true;layer.style.display='none';layer.dataset.dialog='';canvas.style.display='none';return;}
  // The layer is created with inline display:none; hidden alone does not
  // undo it, so the overlay's DOM controls stayed inert while its canvas
  // painted. Clearing the inline display is what makes them clickable.
  layer.hidden=false;layer.style.display='';canvas.style.display='block';
  if(model.kind&&!containers[model.kind]){
   container(model.kind,model.kind==='history'?'replay-history-dialog':model.kind==='export'?'replay-export-dialog':'replay-export-progress');
  }
  L=layout();scene=overlayScene(L,model,currentScroll()/L.sy);
  syncDom();
  draw();
 }
 function close(){show(null);}
 window.addEventListener('resize',()=>{if(!model)return;L=layout();if(!L)return;scene=overlayScene(L,model,currentScroll()/L.sy);syncDom();queue();});
 document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!model||e.defaultPrevented)return;
  if(model.kind==='progress'){e.preventDefault();model.onAction?.('abort');return;}
  e.preventDefault();model.onClose?.();
 },true);
 return {show,close,render:show,get open(){return Boolean(model);},get kind(){return model?.kind??null;}};
}
