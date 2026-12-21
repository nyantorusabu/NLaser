import {drawStageText as glyph,loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt} from './original-art.mjs';
import {scratchProjectID,studioTitleLines} from './studio.mjs';
import {MENU_ROUTE_MS,sampleMenuRoute,uiStageViewport} from './picker-stage.mjs';
import {roundedStroke} from './settings-stage.mjs';

const palette={white:'#fff',header:'#e6efff',blue:'#aaccff',purple:'#6666ff',ink:'#232064',
 yellow:'#ffcf35',muted:'#474470'};
const title={import:'Manage Package',store:'公式スタジオ',id:'ScratchプロジェクトURL',delete:'選択して削除',confirm:'削除の確認'};
const trim=(s,n)=>Array.from(s).length>n?Array.from(s).slice(0,Math.max(1,n-1)).join('')+'…':s;
export function nyaddonLayout(w,h,mode){
 const {width,height,sx,px,py}=uiStageViewport(w,h,mode);
 // Keep the original 480×360 tuning in logical units. Only the available
 // row width / scroll height change when Full exposes a different aspect.
 const unit=480/520,head=62*unit,gap=13*unit,margin=480*.03,status=32*unit;
 return {w:width,h:height,scale:sx,px,py,unit,head,margin,gap,status};
}

function scene(L,S,callbacks){
 const {w,unit:u,head,margin:m,gap:g}=L,width=w-2*m;
 const surface=[],content=[];
 let y=0, fieldBox=null,contentHeight=0;
 const block=(arr,id,name,rect,{detail='',fill=null,ink=palette.ink,act,disabled=false,selected}={})=>
   arr.push({id,name,rect,detail,fill,ink,act,disabled,selected});
 const label=(text,x,y,sw,level=1,ink=palette.ink)=>content.push({text,x,y,sw,level,ink});
 const rows=(id,name,detail,ac,extra={})=>{
  const rh=extra.short?Math.max(44,43*u):Math.max(48,52*u);
  block(content,id,name,[m,y,width,rh],{detail,act:ac,fill:palette.header,...extra});
  y+=rh+g/2;
 };
 const section=(name,id)=>{
  content.push({id,section:name,x:m,y:y+14*u,sw:width});
  y+=33*u;
 };
 block(surface,'back',title[S.page],[0,0,w,head],{fill:palette.blue,act:callbacks.back,disabled:S.deleting});
 if(S.page==='import'){
  y=g;
  section('追加する','add-heading');
  rows('file','ファイルを選ぶ','.rlmap / .rmpack / .zip / .sb3',callbacks.chooseFile,{disabled:S.importing});
  rows('store','公式スタジオ','',()=>callbacks.go('store'),{disabled:S.importing});
  rows('id','ScratchプロジェクトURL','',()=>callbacks.go('id'),{disabled:S.importing});
  y+=g;
  section('削除する','delete-heading');
  rows('reset','すべてリセット','すべてのPackageを削除し初期状態に戻します',()=>callbacks.confirm(null),{disabled:S.importing});
  rows('select-delete','選択して削除','選択したPackageを削除します',callbacks.selectDelete,{disabled:S.importing||!S.packs.length});
 }
 if(S.page==='delete'){
  y=g;
  for(const pack of S.packs){
   const selected=S.selection.has(pack.id);
   rows('installed-'+pack.id,pack.title,'',()=>callbacks.toggle(pack.id),{
    selected,fill:selected?palette.purple:palette.header,ink:selected?palette.white:palette.ink,
   });
  }
  rows('review-delete','削除','',()=>callbacks.confirm([...S.selection]),{disabled:!S.selection.size});
 }
 if(S.page==='confirm'){
  y=g;
  const reset=S.deletion===null;
  label(reset?'追加したPackageと保存データを削除します。':`${S.deletion.length}件のPackageと保存データを削除します。`,m,y+16*u,width);y+=31*u;
  if(reset){
   label('初期収録のPackageは残ります。',m,y+14*u,width);y+=29*u;
  }
  rows('apply-delete',reset?'リセットする':'削除する','',callbacks.apply,{disabled:S.deleting});
  rows('cancel-delete','キャンセル','',callbacks.cancelDelete,{disabled:S.deleting,short:true});
 }
 if(S.page==='store'){
  y=g;fieldBox=[m,y,width,Math.max(44,46*u)];y+=fieldBox[3]+g;
  const baseHeight=Math.max(74,97*u),pad=10*u,artworkH=baseHeight-2*pad;
  const titleWidth=width-artworkH*4/3-3*pad,lineHeight=17*u;
  for(const project of S.matches){
   const lines=studioTitleLines(project.title,titleWidth/(15*u));
   const cardHeight=Math.max(baseHeight,2*pad+lines.length*lineHeight+27*u);
   block(content,'project-'+project.id,project.title,[m,y,width,cardHeight],{fill:palette.header,
    act:()=>callbacks.import(project.id,project.title),disabled:S.importing});
   Object.assign(content.at(-1),{project,lines,artworkH,baseHeight,lineHeight});
   y+=cardHeight+g;
  }
  if(S.loading){label('読み込み中…',m,y+14*u,width);y+=32*u;}
  else if(S.error)rows('retry','再読み込み','',()=>callbacks.fetch(S.next===0),{short:true});
  else if(S.next!==null&&S.paused)rows('more','続きを見る','',callbacks.more,{short:true});
  else if(S.next===null&&S.exhausted){
   if(!S.matches.length){label(S.query?'一致するPackageがありません':'Packageがありません',m,y+14*u,width);y+=27*u;}
   label('すべてのPackageを読み込みました',m,y+14*u,width);y+=30*u;
  }else if(S.next===null){label('ここまでのPackageを読み込みました',m,y+14*u,width);y+=30*u;}
 }
 if(S.page==='id'){
  label(title.id,m,18*u,width);y=31*u;
  fieldBox=[m,y,width,Math.max(44,48*u)];
  y+=fieldBox[3]+g;
  rows('import-id','インポート','',callbacks.submit,{disabled:S.importing,fill:palette.yellow});
 }
 contentHeight=Math.max(1,y+g);
 return {surface,content,contentHeight,fieldBox};
}

export function mountBeatmapImport(root,{show,hide,fetchStore,importProject,chooseFile,getWasm,listBeatmaps=()=>[],deleteBeatmaps}){
 const canvas=root.querySelector('canvas'), scroller=root.querySelector('.nya-scroll');
 const top=root.querySelector('.nya-top'), lane=root.querySelector('.nya-lane'), input=root.querySelector('.nya-id');
 const controls=root.querySelector('.nya-controls');
 const heading=root.querySelector('h2'), live=root.querySelector('[role="status"]');
 const progress=root.querySelector('#beatmap-import-progress');
 const ctx=canvas.getContext('2d',{alpha:false});
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let selection=new Set(),deletion=null,deleting=false;
 let page='import',typing='',projects=[],next=0;
 let message='',error=false,loading=false,importing=false,generation=0,hover=null,waiting=false,contentMotion=0;
 let L,S,segments,formFault=false,exhausted=false,searchBudget=3,emptyPages=0,searchTimer,importJob=null;
 const normalized=text=>text.normalize('NFKC').toLowerCase();
 const cardImages=new Map();
 function artFor(url){
  if(!/^https:\/\/trampoline\.turbowarp\.org\/(?:thumbnails|avatars)\/[1-9]\d*\?width=\d+&height=\d+$/.test(url??''))return null;
  if(!cardImages.has(url)){
   if(cardImages.size>=144)cardImages.delete(cardImages.keys().next().value);
   const image=new Image();image.crossOrigin='anonymous';image.referrerPolicy='no-referrer';
   const entry={image,ready:false};cardImages.set(url,entry);
   image.onload=()=>{entry.ready=true;queue();};image.src=url;
  }
  const entry=cardImages.get(url);return entry.ready?entry.image:null;
 }
 function drawArt(url,x,y,w,h){
  const image=artFor(url);if(!image)return;
  const scale=Math.min(w/image.naturalWidth,h/image.naturalHeight);
  const dw=image.naturalWidth*scale,dh=image.naturalHeight*scale;
  ctx.drawImage(image,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
 }
 function maybeLoad(){
  if(!L||root.hidden||page!=='store'||loading||importing||error||!Number.isSafeInteger(next)||next<1
    ||emptyPages>=2||typing.trim()&&searchBudget<=0)return;
  if(scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight>Math.max(42,L.gap*2)*L.scale)return;
  if(typing.trim())searchBudget--;
  void actions.fetch();
 }
 function cancelImport(){
  importJob?.abort();importJob=null;
 }
 function startImport(){
  if(root.hidden||importing)return null;
  const token=generation,controller=new AbortController(),current=()=>token===generation&&!controller.signal.aborted;
  importing=true;message='取り込み中…';
  importJob={abort:()=>controller.abort(),value:null};
  render();
  return {signal:controller.signal,current,
   progress(done,total){if(current()){importJob.value={done,total};render();}},
   fail(text){if(current()){cancelImport();importing=false;message=text;render();}},
  };
 }
 const actions={
  back(){
   if(deleting)return;
   if(page==='import'){generation++;cancelImport();clearTimeout(searchTimer);root.hidden=true;hide();return;}
   if(page==='confirm'){actions.cancelDelete();return;}
   const selected=page==='delete'?'select-delete':page;
   actions.go('import');render(selected);
  },
  go(to){
   generation++;cancelImport();clearTimeout(searchTimer);page=to;message='';error=false;loading=false;importing=false;typing='';formFault=false;
   if(to==='store'){projects=[];next=0;exhausted=false;searchBudget=3;emptyPages=0;}
   scroller.scrollTop=0;contentMotion=to==='import'?-Infinity:performance.now();render('heading');
   if(to==='store')void actions.fetch(true);
   if(to==='id')input.focus({preventScroll:true});
  },
  selectDelete(){
   selection=new Set();
   actions.go('delete');
  },
  toggle(id){
   if(!listBeatmaps().some(pack=>pack.id===id))return;
   if(selection.has(id))selection.delete(id);else selection.add(id);
   render();
  },
  confirm(ids){
   if(importing||deleting||ids&&!ids.length)return;
   deletion=ids;
   actions.go('confirm');
  },
  cancelDelete(){
   if(deleting)return;
   const reset=deletion===null;
   actions.go(reset?'import':'delete');render(reset?'reset':'review-delete');
  },
  async apply(){
   if(deleting||!deleteBeatmaps)return;
   deleting=true;message='削除しています…';render();
   try{
    await deleteBeatmaps(deletion);
    deleting=false;selection.clear();
    actions.go('import');message='削除しました。';render();
   }catch{
    deleting=false;message='Packageを削除できませんでした。';render('apply-delete');
   }
  },
  chooseFile(){if(!importing)chooseFile();},
  more(){searchBudget=3;emptyPages=0;if(typing.trim())searchBudget--;void actions.fetch();},
  async fetch(reset=false){
   if(loading||(!reset&&!next))return;
   const token=generation,offset=reset?0:next;
   loading=true;error=false;message='';render();
   try{
    const data=await fetchStore(offset);
    if(token!==generation)return;
    const prior=reset?new Map():new Map(projects.map(x=>[x.id,x]));
    const before=prior.size;
    for(const project of data.projects)prior.set(project.id,{...project,
     search:normalized(project.title+' '+(project.author??'')+' '+project.id)});
    emptyPages=prior.size===before?emptyPages+1:0;
    projects=[...prior.values()];next=data.nextOffset;exhausted=data.exhausted===true;
   }catch{
    if(token!==generation)return;
    error=true;message='ストアを読み込めませんでした。';
   }finally{if(token===generation){loading=false;render();maybeLoad();}}
  },
  async import(id,label){
   const job=startImport();
   if(!job)return;
   try{await importProject(id,label,job);}
   catch(error){if(job.current()){formFault=true;job.fail(error?.name==='StudioGlyphError'?error.message:'公開PackageのMapまたは音源を取り込めませんでした。');}}
  },
  submit(){
   typing=input.value;
   const id=scratchProjectID(typing);
   if(!id){formFault=true;message='ScratchプロジェクトのURLを入力してください。';render();input.focus();return;}
   formFault=false;void actions.import(id);
  },
 };
 function spec(){
  const query=normalized(typing.trim()),terms=query.split(/\s+/).filter(Boolean);
  return {page,message,next,error,loading,importing,progress:importJob?.value,deleting,packs:listBeatmaps(),selection,deletion,
   exhausted,query,matches:terms.length?projects.filter(project=>terms.every(term=>project.search.includes(term))):projects,
   paused:emptyPages>=2||query&&searchBudget<=0};
 }
 const cssPx=value=>value*L.scale+'px';
 const positioned=(node,[x,y,w,h],px=0,py=0)=>Object.assign(node.style,{
  left:x*L.scale+px+'px',top:y*L.scale+py+'px',width:cssPx(w),height:cssPx(h),
 });
 const ariaName=item=>item.id==='back'?(page==='import'?'Package一覧に戻る':page==='confirm'?'削除の確認を閉じる':'Manage Packageに戻る'):item.name;
 function sync(node,items){
  const keys=new Set(),old=new Map([...node.children].map(btn=>[btn.dataset.nya,btn]));
  for(const item of items){
   if(item.section){
    keys.add(item.id);
    let h=old.get(item.id);
    if(!h){h=document.createElement('h3');h.className='sr-only';h.dataset.nya=item.id;node.append(h);}
    h.textContent=item.section;
    continue;
   }
   if(!item.act)continue;keys.add(item.id);
   let btn=old.get(item.id);
   if(!btn){
    btn=document.createElement('button');btn.type='button';btn.dataset.nya=item.id;
    btn.onclick=()=>btn.activate();node.append(btn);
   }
   btn.setAttribute('aria-label',ariaName(item));
   if(item.detail)btn.setAttribute('aria-description',item.detail);
   if(typeof item.selected==='boolean')btn.setAttribute('aria-pressed',String(item.selected));
   btn.disabled=item.disabled;btn.activate=item.act;positioned(btn,item.rect);
  }
  for(const [id,btn] of old)if(!keys.has(id))btn.remove();
 }
 function render(focusId){
  if(root.hidden)return;
  const {width,height}=root.getBoundingClientRect();
  if(!width||!height)return;
  const nextLayout=nyaddonLayout(width,height,document.body.dataset.screenMode);
  const scroll=L&&L.scale!==nextLayout.scale?scroller.scrollTop/L.scale:null;
  root.style.setProperty('--nya-unit',nextLayout.scale+'px');
  L=nextLayout;S=spec();if(!S.message)L.status=0;segments=scene(L,S,actions);
  heading.textContent=title[page];
  const studioStatus=page==='store'?
   loading?'読み込み中…':exhausted&&!error?'すべてのPackageを読み込みました':'':'';
  const announcement=message||studioStatus;
  if(live.textContent!==announcement)live.textContent=announcement;
  positioned(top,[0,0,L.w,L.head],L.px,L.py);
  positioned(scroller,[0,L.head,L.w,Math.max(0,L.h-L.head-L.status)],L.px,L.py);
  lane.style.height=cssPx(segments.contentHeight);
  if(scroll!==null)scroller.scrollTop=scroll*L.scale;
  sync(top,segments.surface);sync(controls,segments.content);
  progress.hidden=!importing;
  if(importJob?.value){
   progress.max=importJob.value.total;progress.value=importJob.value.done;
  }else progress.removeAttribute('value');
  const searching=page==='store';
  input.hidden=!segments.fieldBox;
  input.classList.toggle('is-studio-search',searching);
  input.setAttribute('aria-label',searching?'Packageを検索':title.id);
  input.setAttribute('placeholder',searching?'Search…':'https://scratch.mit.edu/projects/…');
  input.inputMode=searching?'search':'url';
  if(segments.fieldBox)positioned(input,segments.fieldBox);
  if(input.value!==typing)input.value=typing;
  input.disabled=importing;input.setAttribute('aria-invalid',String(formFault));
  if(focusId==='heading')heading.focus({preventScroll:true});
  else if(focusId)root.querySelector('[data-nya="'+CSS.escape(focusId)+'"]')?.focus({preventScroll:true});
  queue();
 }
 function drawItem(obj,offset){
  const {unit:u}=L;
  if(obj.section){
   const y=obj.y+offset,lineX=obj.x+66*u;
   glyph(ctx,obj.section,obj.x,y,12*u,61*u,'left',palette.ink);
   roundedStroke(ctx,lineX,obj.x+obj.sw,y,4,'#aaaaaa');return;
  }
  if(obj.text!==undefined){
   const center=obj.level==='center';
   glyph(ctx,trim(obj.text,Math.max(1,Math.floor(obj.sw/(11*u)))),obj.x,obj.y+offset,(center?1:obj.level)*12*u,obj.sw,
    center?'center':'left',obj.ink);
   return;
  }
  let [x,y,w,h]=obj.rect;y+=offset;
  const highlighted=hover===obj.id||document.activeElement?.matches(':focus-visible')&&document.activeElement.dataset.nya===obj.id;
  ctx.globalAlpha=obj.disabled ? .58 : 1;
  if(obj.fill){ctx.fillStyle=obj.fill;ctx.fillRect(x,y,w,h);}
  const header=obj.id==='back';
  if(header)drawOriginalArt(ctx,'back',29*u,y+h/2,275*u,{color:palette.ink});
  if(header){
   glyph(ctx,obj.name,54*u,y+h/2,18*u,w-65*u,'left',palette.ink);
   if(highlighted){ctx.strokeStyle=palette.purple;ctx.lineWidth=2;ctx.strokeRect(x+2,y+2,w-4,h-4);}
   ctx.globalAlpha=1;return;
  }
  if(obj.project){
   const project=obj.project,pad=10*u;
   const {lines,lineHeight,artworkH,baseHeight}=obj,artworkW=artworkH*4/3;
   drawArt(project.thumbnail,x+pad,y+pad,artworkW,artworkH);
   const left=x+artworkW+2*pad,avail=w-(left-x)-pad;
   const titleY=lines.length===1?y+baseHeight*.36:y+pad+lineHeight/2;
   const first=Math.max(0,Math.floor((L.head-titleY)/lineHeight)-1);
   const end=Math.min(lines.length,Math.ceil((L.h-L.status-titleY)/lineHeight)+1);
   for(let i=first;i<end;i++)glyph(ctx,lines[i],left,titleY+i*lineHeight,15*u,avail,'left',palette.ink);
   if(project.cardAuthor){
    const mini=18*u,authorY=lines.length===1?y+baseHeight*.64:titleY+lines.length*lineHeight+2*u;
    drawArt(project.avatar,left,authorY-mini/2,mini,mini);
    glyph(ctx,'@'+project.cardAuthor,left+(project.avatar?mini+5*u:0),authorY,11*u,avail-mini,'left',palette.muted);
   }
   if(highlighted&&!obj.disabled){ctx.strokeStyle=palette.purple;ctx.lineWidth=2;ctx.strokeRect(x+2,y+2,w-4,h-4);}
   ctx.globalAlpha=1;return;
  }
  const textSize=14*u,limit=w-12,labelY=y+h/2+(obj.detail?-7*u:0);
  glyph(ctx,trim(obj.name,Math.max(2,Math.floor(limit/(textSize*.63)))),x+w/2,labelY,
   textSize,limit,'center',obj.ink);
  if(obj.detail)glyph(ctx,obj.detail,x+w/2,y+h/2+10*u,10*u,w-16,'center',palette.muted);
  if(highlighted&&!obj.disabled){
   ctx.strokeStyle=palette.purple;ctx.lineWidth=2;ctx.strokeRect(x+2,y+2,w-4,h-4);
  }
  ctx.globalAlpha=1;
 }
 function paint(){
  if(root.hidden||!L||!segments||!ctx)return;
  const {w,h,head,status,scale,px,py,unit:u}=L,dpr=Math.min(2,devicePixelRatio||1);
  const bounds=canvas.getBoundingClientRect(),dw=Math.round(bounds.width*dpr),dh=Math.round(bounds.height*dpr);
  if(!dw||!dh)return;
  if(canvas.width!==dw||canvas.height!==dh){canvas.width=dw;canvas.height=dh;}
  setStageTextMode(ctx,document.body.dataset.screenMode);
  ctx.setTransform(dw/bounds.width*scale,0,0,dh/bounds.height*scale,
   dw/bounds.width*px,dh/bounds.height*py);
  ctx.fillStyle=palette.white;ctx.fillRect(0,0,w,h);
  ctx.fillStyle=palette.header;ctx.fillRect(0,0,w,head);
  const wasm=getWasm?.(),elapsed=performance.now()-contentMotion;
  const move=!reduce.matches&&wasm?.menu_route_frame&&elapsed<MENU_ROUTE_MS?
   sampleMenuRoute(wasm,true,elapsed,true):null;
  if(move)queue();
  const headerY=move?.top??0,rowsX=move?.rows??0;
  top.style.translate='0 '+cssPx(headerY);lane.style.translate=cssPx(rowsX)+' 0';
  ctx.save();ctx.translate(0,headerY);
  for(const item of segments.surface)drawItem(item,0);
  ctx.restore();
  ctx.save();ctx.beginPath();ctx.rect(0,head,w,h-head-status);ctx.clip();ctx.translate(rowsX,0);
  const topScroll=scroller.scrollTop/scale,offset=head-topScroll;
  if(segments.fieldBox){
   const [x,y,w,h]=segments.fieldBox;
   ctx.fillStyle=palette.header;ctx.fillRect(x,y+offset,w,h);
   ctx.strokeStyle=formFault?'#b62235':palette.purple;
   ctx.lineWidth=document.activeElement===input?2:1;ctx.strokeRect(x+1,y+offset+1,w-2,h-2);
   if(page==='store'){
    const mx=x+16,my=y+offset+h/2-2;
    ctx.strokeStyle=palette.ink;ctx.lineWidth=1.8;ctx.beginPath();ctx.arc(mx,my,5,0,2*Math.PI);ctx.stroke();
    ctx.beginPath();ctx.moveTo(mx+3.6,my+3.6);ctx.lineTo(mx+8.1,my+8.1);ctx.stroke();
   }
  }
  for(const item of segments.content){
   if(item.rect&&(item.rect[1]+offset>h-status||item.rect[1]+item.rect[3]+offset<head))continue;
   drawItem(item,offset);
  }
  ctx.restore();
  const visible=h-head-status,total=scroller.scrollHeight/scale;
  if(total>visible+2){
   const size=Math.max(18,(visible-8)*visible/total),at=head+4+(visible-8-size)*topScroll/(total-visible);
   ctx.fillStyle=palette.blue;ctx.fillRect(w-5,at,3,size);
  }
  if(S.message){
   ctx.fillStyle=palette.header;ctx.fillRect(0,h-status,w,status);
   glyph(ctx,S.message,L.margin,h-status/2-(S.importing?3:0),12*u,w-2*L.margin,'left',palette.ink);
   if(S.importing){
    const width=w-2*L.margin,y=h-5;
    ctx.fillStyle=palette.blue;ctx.fillRect(L.margin,y,width,3);
    if(S.progress){ctx.fillStyle=palette.purple;ctx.fillRect(L.margin,y,width*S.progress.done/S.progress.total,3);}
   }
  }
 }
 function queue(){if(waiting)return;waiting=true;requestAnimationFrame(()=>{waiting=false;paint();});}
 scroller.addEventListener('scroll',()=>{queue();maybeLoad();},{passive:true});
 root.addEventListener('focusin',queue);root.addEventListener('focusout',queue);
 root.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'){const id=e.target.dataset.nya;if(id!==hover){hover=id;queue();}}});
 root.addEventListener('pointerleave',()=>{hover=null;queue();});
 reduce.addEventListener('change',queue);
 input.addEventListener('input',()=>{
  typing=input.value;formFault=false;
  if(page==='store'){
   scroller.scrollTop=0;render();
   clearTimeout(searchTimer);searchTimer=setTimeout(maybeLoad,320);
  }else if(message){message='';render();}
 });
 input.addEventListener('keydown',e=>{
  if(page==='id'&&e.key==='Enter'&&!e.isComposing){e.preventDefault();actions.submit();}
 });
 new ResizeObserver(()=>render()).observe(root);
 loadOriginalArt().then(queue);loadGlyphAssets().then(queue);onGlyphAssets(queue);
 document.fonts?.load('16px MenuJapanese','追加').then(queue,queue);
 return {
  open(){root.hidden=false;show();actions.go('import');},
  close(){if(!root.hidden){generation++;cancelImport();clearTimeout(searchTimer);root.hidden=true;hide(true);}},
  startFile(){return page==='import'?startImport():null;},
  back:actions.back,
 };
}
