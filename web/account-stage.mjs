import {loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt} from './original-art.mjs';
import {focus,glyph,stageViewport,easeOut} from './picker-stage.mjs';

// Re:LASER's own menu palette (MENU.draw / OPTION / PAUSE): light-blue
// header, vivid blue active row, white panel and pixel glyph lettering.
export const ACCOUNT_COLORS=Object.freeze({
 blue:'#6666ff',light:'#aaccff',white:'#ffffff',gray:'#aaaaaa',ink:'#25324d',card:'#f2f7ff',
});
export const ACCOUNT_OUTCOME_TEXT=Object.freeze({
 linked:'連携が完了しました',
 denied:'連携がキャンセルされました',
 failed:'連携に失敗しました',
});
const STATE_LABEL=Object.freeze({
 loading:'CHECKING...',unavailable:'NOT CONFIGURED',unlinked:'NOT LINKED',
 linked:'LINKED',error:'UNAVAILABLE',
});
const DEFAULT_FOOT={loading:'',unavailable:'',unlinked:'',linked:'',error:''};

const HEADER=88;
// One centered 480x360 composition, same as the picker rows and pause rows.
const BODY={left:48,right:432,stateY:134,cardY:172,cardH:116,actionY:320,radius:27,footerY:348};

function stateLines(view,state){
 const {gray,ink,blue}=ACCOUNT_COLORS;
 if(view==='loading')return [];
 if(view==='unavailable')return [
  {text:'Nyaitterアカウント連携はこのサイトでは',size:11,color:ink},
  {text:'設定されていません',size:11,color:ink},
  {text:'ローカルプレイはそのまま遊べます',size:9,color:gray},
 ];
 if(view==='unlinked')return [
  {text:'Nyaitterアカウントは連携されていません',size:11,color:ink},
  {text:'連携するのはプロフィール情報のみです',size:9,color:gray},
  {text:'ローカルプレイはそのまま遊べます',size:9,color:gray},
 ];
 if(view==='linked'&&state.profile){
  const p=state.profile;
  const rows=[];
  if(p.handle)rows.push({text:p.handle,size:12,color:ink});
  rows.push({text:'NYAITTER ID '+p.id,size:8.5,color:gray});
  return [{text:p.name,size:17,color:ink},...rows];
 }
 return [
  {text:state.errorMessage||'アカウント情報を取得できませんでした',size:11,color:ink},
  {text:'ローカルプレイはそのまま遊べます',size:9,color:gray},
 ];
}

export function accountLayout(w,h,mode){
 const {width,height,sx,sy}=stageViewport(w,h,mode);
 // Body composition is centered in the space below the top bar.
 const ox=Math.max(0,(width-480)/2),oy=Math.max(0,(height-360)/2);
 const r=BODY.radius,left=ox+BODY.left,right=ox+BODY.right;
 const centerX=left+r,actionY=oy+BODY.actionY;
 const actionRect=[centerX-r,actionY-r,right-(centerX-r),r*2];
 return {sx,sy,width,height,ox,oy,headerHeight:HEADER,
  body:{left,right,centerX,stateY:oy+BODY.stateY,cardY:oy+BODY.cardY,cardH:BODY.cardH,
   actionY,radius:r,footerY:oy+BODY.footerY},
  action:{centerX,right,y:actionY,radius:r},
  controls:{'account-back':[0,0,134,HEADER],'account-link':actionRect,'account-unlink':actionRect}};
}

export function accountStatusText({view='loading',profile=null,errorMessage=''}={}){
 switch(view){
  case 'loading':return 'アカウント情報を確認しています';
  case 'unavailable':return 'アカウント連携は未構成です';
  case 'unlinked':return 'Nyaitterアカウントは未連携です';
  case 'linked':{
   if(!profile?.name)return 'Nyaitterと連携済みです';
   return 'Nyaitterと連携済み: '+profile.name+(profile.handle?' ('+profile.handle+')':'');
  }
  default:return errorMessage||'アカウント情報を取得できませんでした';
 }
}

function roundRect(ctx,x,y,w,h,r){
 const radius=Math.max(0,Math.min(r,w/2,h/2));
 ctx.beginPath();ctx.moveTo(x+radius,y);
 ctx.arcTo(x+w,y,x+w,y+h,radius);ctx.arcTo(x+w,y+h,x,y+h,radius);
 ctx.arcTo(x,y+h,x,y,radius);ctx.arcTo(x,y,x+w,y,radius);ctx.closePath();
}
function pill(ctx,cx,cy,r,right){
 ctx.beginPath();ctx.moveTo(right,cy-r);ctx.lineTo(cx,cy-r);
 ctx.arc(cx,cy,r,-Math.PI/2,Math.PI/2,true);ctx.lineTo(right,cy+r);ctx.closePath();
}
function pillOutline(ctx,cx,cy,r,right,color){
 ctx.save();ctx.strokeStyle=color;ctx.lineWidth=2;pill(ctx,cx,cy,r-2,right-2);ctx.stroke();ctx.restore();
}

// k: 0 = idle light capsule, 1 = active vivid capsule shifted left like the
// picker's selected row. reveal: 0..1 content entrance opacity.
export function drawAccountStage(ctx,L,state){
 const {blue,light,white,gray,ink,card}=ACCOUNT_COLORS;
 const {width,height,headerHeight,body}=L;
 const view=state.view??'loading';
 const reveal=Math.max(0,Math.min(1,state.reveal??1));
 const k=Math.max(0,Math.min(1,state.actionK??0));
 setStageTextMode(ctx,state.mode??'scratch');
 ctx.fillStyle=white;ctx.fillRect(0,0,width,height);
 // Picker-style top bar: light-blue header, original back artwork, pixel title.
 ctx.fillStyle=light;ctx.fillRect(0,0,width,headerHeight);
 drawOriginalArt(ctx,'back',80,headerHeight/2,720,{color:white});
 glyph(ctx,'ACCOUNT',126,headerHeight/2,22,width-126-44,'left',white);
 if(state.focus==='account-back')focus(ctx,4,4,126,headerHeight-8);
 if(reveal<=0)return;
 const {left,right,centerX,stateY,cardY,cardH,actionY,radius,footerY}=body;
 ctx.save();ctx.globalAlpha=reveal;
 // State capsule row, same geometry as picker rows.
 const label=STATE_LABEL[view]??'UNAVAILABLE';
 ctx.fillStyle=view==='linked'?blue:light;
 pill(ctx,centerX,stateY,radius,right);ctx.fill();
 glyph(ctx,label,centerX-radius+24,stateY,15,right-(centerX-radius)-34,'left',white);
 // Information card.
 roundRect(ctx,left,cardY,right-left,cardH,14);
 ctx.fillStyle=card;ctx.fill();
 ctx.strokeStyle=light;ctx.lineWidth=1.5;ctx.stroke();
 ctx.fillStyle=view==='linked'?blue:light;
 roundRect(ctx,left+14,cardY+18,4,cardH-36,2);ctx.fill();
 const lines=stateLines(view,state);
 const gap=9;
 const total=lines.reduce((sum,line)=>sum+line.size,0)+gap*Math.max(0,lines.length-1);
 let y=cardY+(cardH-total)/2;
 for(const line of lines){
  glyph(ctx,line.text,left+34,y+line.size/2,line.size,right-left-56,'left',line.color);
  y+=line.size+gap;
 }
 // Action capsule (LINK NYAITTER / UNLINK): idle light, active vivid + shift.
 if(view==='unlinked'||view==='linked'){
  const id=view==='linked'?'account-unlink':'account-link';
  const active=state.hover===id||state.focus===id;
  const shift=-10*k;
  const arcX=centerX+shift,rightEdge=right+shift;
  ctx.fillStyle=light;pill(ctx,arcX,actionY,radius,rightEdge);ctx.fill();
  if(k>0){
   ctx.save();ctx.globalAlpha=reveal*k;ctx.fillStyle=blue;pill(ctx,arcX,actionY,radius,rightEdge);ctx.fill();ctx.restore();
  }
  const text=state.busy==='start'?'CONNECTING...':state.busy==='unlink'?'UNLINKING...':
   view==='linked'?'UNLINK':'LINK NYAITTER';
  glyph(ctx,text,(arcX-radius+rightEdge)/2,actionY,15,rightEdge-(arcX-radius)-14,'center',white);
  if(active)pillOutline(ctx,arcX,actionY,radius,rightEdge,'#373a97');
 }
 if(state.message)glyph(ctx,state.message,left+(right-left)/2,footerY,9.5,right-left,'center',blue);
 ctx.restore();
}

export function mountAccountStage(root,canvas,client,{onBack}={}){
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx)return null;
 const query=id=>root.querySelector('#'+id);
 const back=query('account-back'),link=query('account-link'),unlink=query('account-unlink'),statusEl=query('account-status');
 let view='loading',profile=null,busy=null,hover=null,focus=null,outcome=null,errorMessage='';
 let opened=false,ticket=0,pending=false,liveLayout=null;
 let revealFrom=0,revealTo=1,revealAt=0,revealK=1;
 let actionFrom=0,actionTo=0,actionAt=0,actionK=0;
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 function message(){
  if(busy==='start')return '連携を開始しています…';
  if(busy==='unlink')return '連携を解除しています…';
  if(errorMessage)return errorMessage;
  if(outcome){
   if(outcome==='linked'&&view!=='linked')return '連携状態を確認できませんでした';
   return ACCOUNT_OUTCOME_TEXT[outcome]??'';
  }
  return '';
 }
 function activeAction(){
  const id=view==='linked'?'account-unlink':view==='unlinked'?'account-link':null;
  return id&&(hover?.id===id||focus===id)?id:null;
 }
 function animateTo(target){
  const now=performance.now();
  actionFrom=actionK;actionTo=target;actionAt=now;
  if(reduce.matches){actionK=target;actionAt=0;}
 }
 function step(now){
  let more=false;
  if(revealAt){
   const t=Math.min(1,(now-revealAt)/200);
   revealK=reduce.matches?revealTo:revealFrom+(revealTo-revealFrom)*easeOut(t);
   if(t>=1)revealAt=0;else more=true;
  }
  if(actionAt){
   const t=Math.min(1,(now-actionAt)/180);
   actionK=reduce.matches?actionTo:actionFrom+(actionTo-actionFrom)*easeOut(t);
   if(t>=1)actionAt=0;else more=true;
  }
  return more;
 }
 function sync(){
  if(link){link.hidden=view!=='unlinked';link.disabled=busy!==null||view!=='unlinked';}
  if(unlink){unlink.hidden=view!=='linked';unlink.disabled=busy!==null||view!=='linked';}
  if(back){back.hidden=false;back.disabled=false;}
  if(statusEl){
   const stateText=accountStatusText({view,profile,errorMessage});
   const extra=message();
   statusEl.textContent=extra&&extra!==stateText?stateText+'。'+extra:stateText;
  }
  queue();
 }
 function applySession(session){
  const next=session?.available!==true?'unavailable':session.linked===true&&session.profile?'linked':'unlinked';
  if(next!==view&&next!=='loading'){
   revealFrom=0;revealTo=1;revealAt=performance.now();revealK=reduce.matches?1:0;
   if(reduce.matches)revealAt=0;
  }
  view=next;
  profile=view==='linked'?session.profile:null;
  animateTo(activeAction()?1:0);
 }
 async function refresh(){
  if(!client)return;
  const mine=++ticket;
  view='loading';profile=null;errorMessage='';busy=null;sync();
  try{
   const session=await client.session();
   if(mine!==ticket||!opened)return;
   applySession(session);sync();
  }catch{
   if(mine!==ticket||!opened)return;
   view='error';profile=null;errorMessage='アカウント情報を取得できませんでした';
   revealFrom=0;revealTo=1;revealK=reduce.matches?1:0;revealAt=reduce.matches?0:performance.now();
   sync();
  }
 }
 function open({outcome:next=null}={}){
  opened=true;root.hidden=false;outcome=next??null;errorMessage='';busy=null;hover=null;focus=null;
  revealFrom=0;revealTo=0;revealK=0;revealAt=0;
  view='loading';profile=null;
  actionK=0;actionAt=0;actionTo=0;
  sync();
  query('account-title')?.focus?.({preventScroll:true});
  void refresh();
  redraw();
 }
 function close(){
  if(!opened&&root.hidden)return;
  opened=false;root.hidden=true;busy=null;outcome=null;errorMessage='';hover=null;++ticket;
 }
 back?.addEventListener('click',()=>onBack?.());
 link?.addEventListener('click',async()=>{
  if(busy||view!=='unlinked'||!client)return;
  busy='start';outcome=null;errorMessage='';sync();
  try{
   const {authorizationUrl}=await client.start();
   if(!opened||root.hidden)return;
   globalThis.location.assign(authorizationUrl);
  }catch{
   if(!opened)return;
   busy=null;errorMessage='連携を開始できませんでした';sync();
  }
 });
 unlink?.addEventListener('click',async()=>{
  if(busy||view!=='linked'||!client)return;
  busy='unlink';outcome=null;errorMessage='';sync();
  try{
   const session=await client.unlink();
   if(!opened)return;
   busy=null;applySession(session);sync();
  }catch{
   if(!opened)return;
   busy=null;errorMessage='連携を解除できませんでした';sync();
  }
 });
 root.addEventListener('keydown',e=>{
  if(e.defaultPrevented||root.hidden)return;
  if(!['ArrowDown','KeyS','ArrowUp','KeyW'].includes(e.code))return;
  const order=[back,link,unlink].filter(el=>el&&!el.hidden&&!el.disabled);
  if(!order.length)return;
  e.preventDefault();
  const index=order.indexOf(document.activeElement);
  const step=e.code==='ArrowDown'||e.code==='KeyS'?1:-1;
  if(index<0)order[step>0?0:order.length-1].focus({preventScroll:true});
  else order[(index+step+order.length)%order.length].focus({preventScroll:true});
 });
 function queue(){if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;redraw();});}}
 function redraw(){
  if(root.hidden)return;
  const w=root.clientWidth,h=root.clientHeight;if(!w||!h)return;
  const L=liveLayout=accountLayout(w,h,document.body.dataset.screenMode);
  const scale=Math.min(window.devicePixelRatio||1,2);
  const dw=Math.round(w*scale),dh=Math.round(h*scale);
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  const coarse=window.matchMedia('(pointer: coarse)').matches;
  const place=(el,[x,y,bw,bh])=>{
   if(!el||el.hidden)return;
   let left=x*L.sx,top=y*L.sy,width=bw*L.sx,height=bh*L.sy;
   if(coarse){
    const min=44;
    if(width<min){left-=(min-width)/2;width=min;}
    if(height<min){top-=(min-height)/2;height=min;}
   }
   for(const [k,v] of Object.entries({left,top,width,height})){
    const px=v+'px';if(el.style[k]!==px)el.style[k]=px;
   }
  };
  for(const [id,rect] of Object.entries(L.controls))place(query(id),rect);
  const activeEl=document.activeElement?.matches(':focus-visible')?document.activeElement:null;
  focus=activeEl?.id&&L.controls[activeEl.id]?activeEl.id:null;
  const now=performance.now();
  const want=activeAction()?1:0;
  if(want!==actionTo&&!actionAt)animateTo(want);
  const more=step(now);
  ctx.setTransform(dw/w*L.sx,0,0,dh/h*L.sy,0,0);
  drawAccountStage(ctx,L,{view,profile,busy,hover:hover?.id??null,focus,message:message(),
   mode:document.body.dataset.screenMode,reveal:revealK,actionK});
  if(more)queue();
 }
 const observer=new MutationObserver(()=>{if(root.hidden)hover=null;else queue();});
 observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,
  attributeFilter:['hidden','disabled']});
 observer.observe(document.body,{attributes:true,attributeFilter:['data-phase','data-screen-mode']});
 const size=new ResizeObserver(redraw);size.observe(root);
 for(const type of ['focusin','focusout'])root.addEventListener(type,queue);
 root.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse')return;
  const next=e.target.closest?.('button[id]')??null;
  if(next!==hover){hover=next;queue();}
 });
 root.addEventListener('pointerleave',()=>{if(hover){hover=null;queue();}});
 loadOriginalArt().then(redraw);
 onGlyphAssets(queue);loadGlyphAssets();
 Promise.all([document.fonts.load('16px MenuPixel'),document.fonts.load('16px MenuJapanese','アカウント')]).then(redraw,redraw);
 sync();
 return {open,close,refresh,redraw,state:()=>({view,profile,busy,outcome,errorMessage})};
}
