import {drawStageText,setStageTextMode} from './glyph-stage.mjs';
import {uiStageViewport} from './picker-stage.mjs';

// Replay history / replay export / export progress are drawn entirely on a
// single Canvas overlay. The DOM holds only the native scroll container
// (the list scrolls with the OS, never with custom physics) and sr-only
// text; every button, row, chip and footer action is painted on Canvas and
// hit-tested there. No visible HTML card, header or button is used.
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
  if(!(model.rows??[]).length&&!model.status&&model.loaded){
   // A deliberate empty state, not a lone small line in a bare panel:
   // the message is centred and larger, with a second line saying when
   // a replay appears.
   content.push({kind:'text',text:model.emptyText??'保存されたリプレイはありません。',rect:[0,y+6,innerW,22],size:12,color:C.ink,align:'center'});y+=28;
   content.push({kind:'text',text:'プレイが終わるとここに保存されます。',rect:[0,y+2,innerW,18],size:9.5,color:C.side,align:'center'});y+=24;
  }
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

// Pure hit test over a scene (layout coordinates, as drawOverlay paints
// them): the close button first, then the footer, then the viewport items.
// Returns the same key drawOverlay highlights ('close', 'play|<id>',
// 'download|<id>', 'more', '<group>|<option>', 'footer|<id>'), or null.
export function overlayHit(scene,x,y){
 const inRect=([rx,ry,rw,rh])=>x>=rx&&x<=rx+rw&&y>=ry&&y<=ry+rh;
 if(scene.close&&inRect(scene.close))return 'close';
 for(const button of scene.footer)if(inRect(button.rect))return 'footer|'+button.id;
 const [vx,vy,vw,vh]=scene.viewport;
 if(y<vy||y>vy+vh)return null;
 for(const item of scene.items){
  if(item.kind==='historyRow'){
   if(item.drawDownload&&inRect(item.drawDownload))return 'download|'+item.row.id;
   if(inRect(item.drawPlay))return 'play|'+item.row.id;
  }else if(item.kind==='more'){
   if(inRect(item.drawRect))return 'more';
  }else if(item.kind==='chip'){
   if(inRect(item.drawRect))return item.group+'|'+item.option.id;
  }
 }
 return null;
}
export function overlayFocusKeys(scene){
 const keys=[];
 if(scene.close)keys.push('close');
 for(const item of scene.items){
  if(item.kind==='historyRow'){
   keys.push('play|'+item.row.id);
   if(item.drawDownload)keys.push('download|'+item.row.id);
  }else if(item.kind==='more')keys.push('more');
  else if(item.kind==='chip')keys.push(item.group+'|'+item.option.id);
 }
 for(const button of scene.footer)keys.push('footer|'+button.id);
 return keys;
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
 let model=null,scene=null,L=null,hover=null,focus=null,raf=0,down=null;
 const scrolls=new Map();
 const containers={};
 function defineOpen(el){Object.defineProperty(el,'open',{configurable:true,get(){return !layer.hidden&&layer.dataset.dialog===el.dataset.dialog;}});}
 function container(kind,id){
  if(containers[kind])return containers[kind];
  const el=document.createElement('div');
  el.id=id;el.dataset.dialog=kind;el.className='canvas-dialog';
  // The container covers the screen so taps on the panel and the scrim
  // reach the layer handlers; the canvas itself stays pointer-transparent.
  el.style.cssText='position:absolute;inset:0;pointer-events:auto;';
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
  drawOverlay(ctx,L,{...model,uiStyle:document.body.dataset.uiStyle},scene,{hover,focus});
  ctx.restore();
  // Painted hit rects for the test fixture (layout coordinates, scroll
  // already applied): a tap point is px + x*sx, py + y*sy.
  const items=[];
  for(const item of scene.items){
   if(item.kind==='historyRow'){
    items.push({key:'play|'+item.row.id,rect:item.drawPlay});
    if(item.drawDownload)items.push({key:'download|'+item.row.id,rect:item.drawDownload});
   }else if(item.kind==='more')items.push({key:'more',rect:item.drawRect});
   else if(item.kind==='chip')items.push({key:item.group+'|'+item.option.id,rect:item.drawRect,selected:!!item.option.selected});
  }
  canvas.dataset.overlayScene=JSON.stringify({px:L.px,py:L.py,sx:L.sx,sy:L.sy,
   close:scene.close,footer:scene.footer.map(b=>({key:'footer|'+b.id,rect:b.rect})),items});
 }
 function queue(){if(!raf)raf=requestAnimationFrame(draw);}
 function currentScroll(){
  if(!model)return 0;
  const key=model.kind;
  const sc=containers[key]?.querySelector('.replay-overlay-scroll');
  return sc?sc.scrollTop:0;
 }
 function clearHover(){if(hover){hover=null;queue();}}

 function syncDom(){
  const el=containers[model.kind];
  layer.dataset.dialog=model.kind;layer.hidden=false;
  for(const [kind,node] of Object.entries(containers))if(kind!==model.kind)node.style.display='none';
  el.style.display='block';el.setAttribute('aria-label',model.title??'');
  // Scroll body: an empty lane whose height is the content height, so the
  // list scrolls natively. Rows, chips and footer actions are painted on
  // Canvas and hit-tested in the layer handlers, not DOM buttons.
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
  // Keep/restore scroll position per dialog.
  if(model.kind==='history'&&model.resetScroll){sc.scrollTop=0;model.resetScroll=false;scrolls.set(model.kind,0);}
  else{sc.scrollTop=scrolls.get(model.kind)??0;}
  if(!el._scrollBound){el._scrollBound=true;sc.addEventListener('scroll',()=>{scrolls.set(model.kind,sc.scrollTop);}, {passive:true});}
  // Hidden a11y text mirror for reader state.
  let detail=el.querySelector('#replay-export-detail');
  if(model.kind==='export'){
   if(!detail){detail=document.createElement('p');detail.id='replay-export-detail';detail.className='sr-only';el.append(detail);}
   detail.textContent=model.detail??'';
  }
 }
 function show(nextModel){
  model=nextModel;
  if(!model){layer.hidden=true;layer.style.display='none';layer.dataset.dialog='';canvas.style.display='none';focus=null;hover=null;return;}
  layer.hidden=false;layer.style.display='block';canvas.style.display='block';focus=null;hover=null;
  if(model.kind&&!containers[model.kind]){
   container(model.kind,model.kind==='history'?'replay-history-dialog':model.kind==='export'?'replay-export-dialog':'replay-export-progress');
  }
  L=layout();scene=overlayScene(L,model,currentScroll()/L.sy);
  syncDom();
  draw();
 }
 function close(){show(null);}
 function activate(key){
  if(!key||!model)return;
  if(key==='close'){model.onClose?.();return;}
  if(key.startsWith('footer|')){model.onAction?.(key.slice(7));return;}
  if(key==='more'){model.onAction?.('more');return;}
  if(key.startsWith('play|')){model.onAction?.('play',key.slice(5));return;}
  if(key.startsWith('download|')){model.onAction?.('download',key.slice(9));return;}
  model.onAction?.('toggle',key);
 }
 function hitAt(clientX,clientY){
  if(!model||!scene||!L)return null;
  return overlayHit(scene,(clientX-L.px)/L.sx,(clientY-L.py)/L.sy);
 }
 // Canvas-owned input on the layer (events bubble up from the container
 // and the scroll div): a tap activates the painted control, a drag scrolls
 // natively and cancels the tap. Tab cycles the virtual focus while the
 // overlay is open; Enter/Space activates it.
 layer.addEventListener('pointerdown',e=>{
  if(!model)return;
  down={x:e.clientX,y:e.clientY,at:performance.now(),id:e.pointerId};
 });
 layer.addEventListener('pointermove',e=>{
  if(!model||e.pointerType!=='mouse')return;
  const key=hitAt(e.clientX,e.clientY);
  if(key!==hover){hover=key;queue();}
 });
 layer.addEventListener('pointerup',e=>{
  if(!down||down.id!==e.pointerId)return;
  const was=down;down=null;
  if(!model)return;
  if(Math.hypot(e.clientX-was.x,e.clientY-was.y)>12||performance.now()-was.at>600)return;
  activate(hitAt(e.clientX,e.clientY));
 });
 layer.addEventListener('pointercancel',()=>{down=null;});
 layer.addEventListener('pointerleave',()=>{if(hover){hover=null;queue();}});
 window.addEventListener('resize',()=>{if(!model)return;L=layout();if(!L)return;scene=overlayScene(L,model,currentScroll()/L.sy);syncDom();queue();});
 document.addEventListener('keydown',e=>{
  if(!model||e.defaultPrevented)return;
  if(e.key==='Escape'){
   if(model.kind==='progress'){e.preventDefault();model.onAction?.('abort');return;}
   e.preventDefault();model.onClose?.();return;
  }
  if(e.key==='Tab'&&scene){
   e.preventDefault();
   const keys=overlayFocusKeys(scene);
   if(!keys.length)return;
   const at=keys.indexOf(focus);
   focus=keys[(at+(e.shiftKey?-1:1)+keys.length)%keys.length];
   queue();return;
  }
  if((e.key==='Enter'||e.key===' ')&&focus){
   e.preventDefault();activate(focus);
  }
 },true);
 return {show,close,render:show,get open(){return Boolean(model);},get kind(){return model?.kind??null;}};
}
