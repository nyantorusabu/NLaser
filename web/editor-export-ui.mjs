import {drawStageText,setStageTextMode} from './glyph-stage.mjs';
// The editor's transport choice, independent from canvas size and touch mapping.
export function mountEditorExport(root,{run,report,prepareUpload,canUpload}){
 const menu=root.querySelector('[data-editor-export]'),template=menu.querySelector('input[type=file]'),
  beforeScratch=menu.querySelector('[data-export-scratch]'),approval=menu.querySelector('[data-template-rights]');
 const title=menu.querySelector('summary'),panel=menu.querySelector('.editor-export-menu'),canvas=panel.querySelector('canvas'),
  nativeButton=menu.querySelector('[data-export-native]'),
  scratchButton=menu.querySelector('[data-export-download]');
 const hubButton=menu.querySelector('[data-export-hub]'),draftArea=menu.querySelector('[data-hub-draft]'),
  actor=menu.querySelector('[data-hub-actor]'),fields=[...menu.querySelectorAll('[data-hub-field]')],
  rights=menu.querySelector('[data-hub-rights]'),submit=menu.querySelector('[data-hub-submit]'),
  hubStatus=menu.querySelector('[data-hub-status]'),receipt=menu.querySelector('[data-hub-receipt]');
 const actions=[nativeButton,beforeScratch,scratchButton,hubButton,submit];
 let generation=0,busy=false,palette=null,upload=null,draft=null;
 const notice=message=>{hubStatus.textContent=message;hubStatus.hidden=!message;};
 function clearUpload(){
  if(upload){if(busy)busy=false;upload.abort();upload=null;}
  draft=null;draftArea.hidden=true;receipt.hidden=true;rights.checked=false;notice('');
 }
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
  hubButton.hidden=!canUpload?.();hubButton.disabled=busy;
  submit.disabled=busy||!draft||!rights.checked||fields.some(input=>!input.validity.valid||input.required&&!input.value.trim());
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
 hubButton.addEventListener('click',async()=>{
  if(busy||!canUpload?.())return;
  clearUpload();const ctrl=new AbortController();upload=ctrl;
  busy=true;update();notice('アカウントと同梱ファイルを確認しています…');
  try{
   const prepared=await prepareUpload(ctrl.signal);
   if(upload!==ctrl||!menu.open)return;
   draft=prepared;actor.textContent=draft.user.displayName+' として投稿 ・ '+new Intl.NumberFormat('ja-JP').format(draft.fileBytes)+' B';
   for(const input of fields)input.value=input.dataset.hubField==='title'?draft.title:input.dataset.hubField==='version'?'1.0':'';
   draftArea.hidden=false;notice('この譜面と音源を審査に送ります。');fields[0].focus();
  }catch(error){if(upload===ctrl)notice(error.message||'投稿を開始できません。');}
  finally{if(upload===ctrl){busy=false;update();}}
 });
 submit.addEventListener('click',async()=>{
  if(submit.disabled||!draft||!upload)return;
  const ctrl=upload,current=draft;
  const metadata=Object.fromEntries(fields.map(input=>[input.dataset.hubField,input.value]));
  busy=true;update();notice('審査に送信しています…');
  try{
   const item=await current.submit({...metadata,rightsConfirmed:rights.checked},ctrl.signal);
   if(upload!==ctrl)return;
   draft=null;draftArea.hidden=true;receipt.href='https://game.nyaitter.jp/#/maps/item/'+encodeURIComponent(item.id)+'/v/'+encodeURIComponent(item.version);
   receipt.hidden=false;notice('審査待ちです。まだ公開されていません。');receipt.focus();
  }catch(error){
   if(upload!==ctrl)return;
   notice(error.message||'提出結果を確認できません。Ne:Hubを確認してください。');
   if(['ACCOUNT_CHANGED','RECEIPT_UNCONFIRMED'].includes(error.code)){draft=null;draftArea.hidden=true;hubButton.focus();}
  }finally{if(upload===ctrl){busy=false;update();}}
 });
 draftArea.addEventListener('input',update);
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
 menu.addEventListener('toggle',()=>{if(!menu.open)clearUpload();update();});
 return {close,paint(next){palette=next;panel.style.setProperty('--editor-export-bg',next.background);panel.style.setProperty('--editor-export-ink',next.accent);panel.style.setProperty('--editor-export-border',next.subgrid);draw();},reset(){
  generation++;clearUpload();busy=false;menu.open=false;template.value='';approval.checked=false;
  menu.querySelector('[data-export-template]').hidden=true;update();
 }};
}
