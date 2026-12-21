import {loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt} from './original-art.mjs';
import {focus,glyph,stageViewport} from './picker-stage.mjs';

// Re:LASER's own menu palette (MENU.draw / OPTION / PAUSE): light-blue
// header, vivid blue action, white panel and pixel glyph lettering.
export const ACCOUNT_COLORS=Object.freeze({
 blue:'#6666ff',light:'#aaccff',white:'#ffffff',gray:'#aaaaaa',ink:'#25324d',
});
export const ACCOUNT_OUTCOME_TEXT=Object.freeze({
 linked:'連携が完了しました',
 denied:'連携がキャンセルされました',
 failed:'連携に失敗しました',
});

const HEADER=52;
// Capsule action row in the 480x360 stage box (matches PAUSE menu rows).
const ACTION={left:110,right:374,y:226,radius:24};

export function accountLayout(w,h,mode){
 const {width,height,sx,sy}=stageViewport(w,h,mode);
 const ox=(width-480)/2,oy=(height-360)/2;
 const action={centerX:ox+ACTION.left+ACTION.radius,right:ox+ACTION.right,y:oy+ACTION.y,radius:ACTION.radius};
 const actionRect=[action.centerX-action.radius,action.y-action.radius,
  action.right-(action.centerX-action.radius),action.radius*2];
 return {sx,sy,width,height,ox,oy,headerHeight:HEADER,action,
  controls:{'account-back':[0,0,58,HEADER],'account-link':actionRect,'account-unlink':actionRect}};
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

export function drawAccountStage(ctx,L,state){
 const {blue,light,white,gray,ink}=ACCOUNT_COLORS;
 const {width,height,ox,oy,headerHeight,action}=L;
 const view=state.view??'loading';
 setStageTextMode(ctx,state.mode??'scratch');
 ctx.fillStyle=white;ctx.fillRect(0,0,width,height);
 ctx.fillStyle=light;ctx.fillRect(0,0,width,headerHeight);
 drawOriginalArt(ctx,'back',30,26,420,{color:white});
 glyph(ctx,'ACCOUNT',62,27,18,width-84,'left',white);
 if(state.focus==='account-back')focus(ctx,...L.controls['account-back']);
 const cx=width/2;
 if(view==='loading'){
  glyph(ctx,'CHECKING...',cx,140+oy,16,320,'center',blue);
  glyph(ctx,'アカウント情報を確認しています',cx,168+oy,10,400,'center',gray);
 }else if(view==='unavailable'){
  glyph(ctx,'NOT CONFIGURED',cx,116+oy,20,360,'center',blue);
  glyph(ctx,'Nyaitterアカウント連携はこのサイトでは',cx,152+oy,11,400,'center',ink);
  glyph(ctx,'設定されていません',cx,170+oy,11,400,'center',ink);
  glyph(ctx,'ローカルプレイはそのまま遊べます',cx,198+oy,9,400,'center',gray);
 }else if(view==='unlinked'){
  glyph(ctx,'NOT LINKED',cx,112+oy,20,340,'center',blue);
  glyph(ctx,'Nyaitterアカウントは連携されていません',cx,148+oy,10,420,'center',ink);
  glyph(ctx,'読み取るのはプロフィール情報のみです',cx,168+oy,9,420,'center',gray);
 }else if(view==='linked'&&state.profile){
  const p=state.profile;
  glyph(ctx,'LINKED',cx,90+oy,20,340,'center',blue);
  glyph(ctx,p.name,cx,130+oy,18,420,'center',ink);
  if(p.handle)glyph(ctx,p.handle,cx,154+oy,11,420,'center',gray);
  glyph(ctx,'NYAITTER ID '+p.id,cx,174+oy,8.5,420,'center',gray);
 }else{
  glyph(ctx,'UNAVAILABLE',cx,124+oy,18,340,'center',blue);
  glyph(ctx,state.errorMessage||'アカウント情報を取得できませんでした',cx,158+oy,10,420,'center',ink);
 }
 if(view==='unlinked'||view==='linked'){
  const id=view==='linked'?'account-unlink':'account-link';
  const active=state.hover===id||state.focus===id;
  const shift=active?-8:0;
  const cy=action.y,arcX=action.centerX+shift,right=action.right+shift;
  ctx.fillStyle=active?blue:light;
  ctx.fillRect(arcX,cy-action.radius,Math.max(0,right-arcX),action.radius*2);
  ctx.beginPath();ctx.arc(arcX,cy,action.radius,0,Math.PI*2);ctx.fill();
  const label=state.busy==='start'?'CONNECTING...':state.busy==='unlink'?'UNLINKING...':
   view==='linked'?'UNLINK':'LINK NYAITTER';
  glyph(ctx,label,(arcX-action.radius+right)/2,cy,14,right-(arcX-action.radius)-10,'center',white);
  if(state.focus===id)focus(ctx,...L.controls[id]);
 }
 if(state.message)glyph(ctx,state.message,cx,330+oy,10,440,'center',blue);
}

export function mountAccountStage(root,canvas,client,{onBack}={}){
 const ctx=canvas.getContext('2d',{alpha:false});
 if(!ctx)return null;
 const query=id=>root.querySelector('#'+id);
 const back=query('account-back'),link=query('account-link'),unlink=query('account-unlink'),statusEl=query('account-status');
 let view='loading',profile=null,busy=null,hover=null,focus=null,outcome=null,errorMessage='';
 let opened=false,ticket=0,pending=false,liveLayout=null;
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
  if(session?.available!==true){view='unavailable';profile=null;}
  else if(session.linked===true&&session.profile){view='linked';profile=session.profile;}
  else {view='unlinked';profile=null;}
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
   view='error';profile=null;errorMessage='アカウント情報を取得できませんでした';sync();
  }
 }
 function open({outcome:next=null}={}){
  opened=true;root.hidden=false;outcome=next??null;errorMessage='';busy=null;hover=null;
  view='loading';profile=null;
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
  ctx.setTransform(dw/w*L.sx,0,0,dh/h*L.sy,0,0);
  drawAccountStage(ctx,L,{view,profile,busy,hover:hover?.id??null,focus,message:message(),mode:document.body.dataset.screenMode});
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
