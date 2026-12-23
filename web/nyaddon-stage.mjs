import {drawStageText as glyph,loadGlyphAssets,onGlyphAssets,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt,loadOriginalArt} from './original-art.mjs';
import {scratchProjectID,studioTitleLines} from './studio.mjs';
import {MAP_SEARCH_SOURCES,MAP_SEARCH_GAMES,MAP_SEARCH_SORTS,MAP_RECENT_ORDERS,mapImageURL,relayDifficultyLabel,relayCoverageNotices} from './map-relay.mjs';
import {MAX_STUDIO_QUERY,studioQuery} from './scratch-relay.mjs';
import {MENU_ROUTE_MS,sampleMenuRoute,uiStageViewport} from './picker-stage.mjs';
import {roundedStroke} from './settings-stage.mjs';

const palette={white:'#fff',header:'#e6efff',blue:'#aaccff',purple:'#6666ff',ink:'#232064',
 yellow:'#ffcf35',muted:'#474470'};
const sourceLabel={all:'すべて',scratch:'Scratch',ne:'Ne:Hub'};
const gameLabel={all:'すべて',relaser:'Re:Laser',nelaser:'Ne:Laser',nodenote:'NODENOTE'};
const orderLabel={latest:'新着',popular:'人気',relevance:'関連順',rating:'評価が高い順'};
const fmt=new Intl.NumberFormat('ja-JP');
const difficultyLabel=p=>p.difficulties.map(relayDifficultyLabel).join(' / ');
function activityLabel(project,order){
 const r=project.rating;
 const rating=r?'作品評価 '+r.average.toFixed(1)+' / 5（'+fmt.format(r.count)+'件）':'作品評価なし';
 const p=project.popularity;
 if(order==='popular'&&p)return rating+' ／ '+(p.metric==='scratch_loves'?'プロジェクトのいいね ':'作品の評価件数 ')+fmt.format(p.value);
 return rating;
}
const title={import:'Manage Package',store:'譜面を探す',id:'ScratchプロジェクトURL',delete:'選択して削除',confirm:'削除の確認'};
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
  rows('file','ファイルを選ぶ','.rlmap / .rmpack / .rlpack / .zip / .sb3',callbacks.chooseFile,{disabled:S.importing});
  rows('store','譜面を探す','Ne:Hub・Scratch',()=>callbacks.go('store'),{disabled:S.importing});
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
  const chipH=Math.max(44,45*u),chipGap=g/2,chipW=(width-2*chipGap)/3;
  for(const [i,source] of MAP_SEARCH_SOURCES.entries()){
   const selected=S.source===source;
   block(content,'source-'+source,sourceLabel[source],[m+i*(chipW+chipGap),y,chipW,chipH],
    {fill:selected?palette.purple:palette.header,ink:selected?palette.white:palette.ink,
     selected,disabled:S.importing,act:()=>callbacks.filter(source)});
  }
  y+=chipH+g/2;
  const optionW=(width-chipGap)/2;
  block(content,'game-menu','ゲーム：'+gameLabel[S.game],[m,y,optionW,chipH],{
   fill:palette.header,disabled:S.importing,selected:S.panel==='game',act:()=>callbacks.showFilter('game')});
  block(content,'order-menu','並び順：'+orderLabel[S.sortMode],[m+optionW+chipGap,y,optionW,chipH],{
   fill:palette.header,disabled:S.importing,selected:S.panel==='order',act:()=>callbacks.showFilter('order')});
  y+=chipH+g/2;
  if(S.panel){
   const options=S.panel==='game'?MAP_SEARCH_GAMES:S.queryMode?MAP_SEARCH_SORTS:MAP_RECENT_ORDERS;
   for(const [i,value] of options.entries()){
    const gameChoice=S.panel==='game',selected=value===(gameChoice?S.game:S.sortMode);
    block(content,'option-'+value,gameChoice?gameLabel[value]:orderLabel[value],
     [m+(i%2)*(optionW+chipGap),y+Math.floor(i/2)*(chipH+chipGap),optionW,chipH],
     {fill:selected?palette.purple:palette.header,ink:selected?palette.white:palette.ink,selected,disabled:S.importing,
      act:()=>callbacks.chooseFilter(value)});
   }
   y+=Math.ceil(options.length/2)*(chipH+chipGap);
  }
  y+=g/2;
  for(const notice of S.notices){label(notice,m,y+14*u,width,1,palette.muted);y+=23*u;}
  const baseHeight=Math.max(88,108*u),pad=10*u,artworkH=baseHeight-2*pad;
  const titleWidth=width-artworkH*4/3-3*pad,lineHeight=17*u;
  for(const project of S.matches){
   const lines=studioTitleLines(project.title,titleWidth/(15*u));
   const parent=project.parentTitle&&project.parentTitle!==project.title?project.parentTitle:null;
   const difficulty=difficultyLabel(project),summary=studioTitleLines(difficulty,titleWidth/(10*u));
   const cardHeight=Math.max(baseHeight,2*pad+lines.length*lineHeight+43*u+(parent?15*u:0)+summary.length*13*u);
   block(content,'project-'+project.key,project.title,[m,y,width,cardHeight],{fill:palette.header,
    detail:[parent,sourceLabel[project.source],gameLabel[project.game],'難易度 '+difficulty,activityLabel(project,S.sortMode)].filter(Boolean).join('、'),
    act:()=>callbacks.import(project),disabled:S.importing});
   Object.assign(content.at(-1),{project,lines,summary,parent,artworkH,baseHeight,lineHeight});
   y+=cardHeight+g;
  }
  if(S.loading){label(S.query?'検索中…':'読み込み中…',m,y+14*u,width);y+=32*u;}
  else if(S.error)rows('retry','再読み込み','',callbacks.fetch,{short:true});
  else if(S.next!==null&&S.next!==undefined&&S.paused)rows('more','続きを見る','',callbacks.more,{short:true});
  else if(S.next===null&&S.exhausted){
   if(!S.matches.length){label(S.emptyMessage,m,y+14*u,width);y+=27*u;}
   label(S.completeMessage,m,y+14*u,width);y+=30*u;
  }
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

// Pure hit test over a scene (layout coordinates, content already offset by
// the scroll position): the surface row first, then the visible content band.
export function nyaddonHit(L,segments,scrollTop,x,y){
 const offset=L.head-scrollTop/L.scale;
 for(const item of segments.surface){
  if(!item.act||item.disabled)continue;
  const [ix,iy,iw,ih]=item.rect;
  if(x>=ix&&x<=ix+iw&&y>=iy&&y<=iy+ih)return item;
 }
 if(y<L.head||y>L.h-L.status)return null;
 for(const item of segments.content){
  if(!item.act||item.disabled||!item.rect)continue;
  const [ix,iy,iw,ih]=item.rect;
  if(x>=ix&&x<=ix+iw&&y>=iy+offset&&y<=iy+offset+ih)return item;
 }
 return null;
}
export {scene as nyaddonScene};

export function mountBeatmapImport(root,{show,hide,fetchStore,importProject,chooseFile,getWasm,listBeatmaps=()=>[],deleteBeatmaps,sfx}={}){
 const canvas=root.querySelector('canvas'), scroller=root.querySelector('.nya-scroll');
 const lane=root.querySelector('.nya-lane'), input=root.querySelector('.nya-id');
 const heading=root.querySelector('h2'), live=root.querySelector('[role="status"]');
 const progress=root.querySelector('#beatmap-import-progress');
 const ctx=canvas.getContext('2d',{alpha:false});
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let selection=new Set(),deletion=null,deleting=false;
 let page='import',typing='',query='',source='all',game='all',sort='relevance',order='latest',panel=null,projects=[],next;
 let message='',error=false,loading=false,importing=false,generation=0,hover=null,waiting=false,contentMotion=0;
 let focusId=null,down=null;
 let L,S,segments,formFault=false,exhausted=false,emptyPages=0,searchTimer,importJob=null;
 let request=null,coverage={},debouncing=false,composing=false,retriedExpiry=false;
 const cardImages=new Map();
 function artFor(path){
  const url=mapImageURL(path);
  if(!url)return null;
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
  if(!L||root.hidden||page!=='store'||loading||debouncing||importing||error||typeof next!=='string'||emptyPages>=2)return;
  if(scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight>Math.max(42,L.gap*2)*L.scale)return;
  void actions.fetch();
 }
 function cancelSearch(){
  clearTimeout(searchTimer);searchTimer=undefined;debouncing=false;
  request?.abort();request=null;loading=false;
 }
 function resetSearch({preserveExpiry=false}={}){
  cancelSearch();projects=[];next=undefined;exhausted=false;emptyPages=0;error=false;
  coverage={};message='';if(!preserveExpiry)retriedExpiry=false;
  scroller.scrollTop=0;
 }
 function queueSearch(immediate=false){
  const value=studioQuery(typing);
  if(value===query&&!debouncing)return;
  if(value!==query){query=value;panel=null;resetSearch();}
  clearTimeout(searchTimer);debouncing=!immediate;render();
  if(immediate)void actions.fetch();
  else searchTimer=setTimeout(()=>{debouncing=false;void actions.fetch();},270);
 }
 function cancelImport(){
  importJob?.abort();importJob=null;
 }
 function startImport(){
  if(root.hidden||importing)return null;
  const token=generation,controller=new AbortController(),current=()=>token===generation&&importJob?.controller===controller&&!controller.signal.aborted;
  importing=true;message='取り込み中…';
  importJob={controller,abort:()=>controller.abort(),value:null};
  render();
  return {signal:controller.signal,current,
   progress(done,total){if(current()){importJob.value={done,total};render();}},
   finish(warning=''){
    if(!current())return;
    importJob=null;importing=false;formFault=false;message=warning;
    if(page==='id'&&!warning){typing='';input.value='';}
    render();maybeLoad();
   },
   fail(text){if(current()){cancelImport();importing=false;message=text;render();}},
  };
 }
 const actions={
  back(){
   if(deleting)return;
   if(page==='import'){generation++;cancelImport();cancelSearch();root.hidden=true;hide();return;}
   if(page==='confirm'){actions.cancelDelete();return;}
   const selected=page==='delete'?'select-delete':page;
   actions.go('import');render(selected);
  },
  go(to){
   generation++;cancelImport();cancelSearch();page=to;message='';error=false;loading=false;importing=false;typing='';formFault=false;composing=false;
   if(to==='store'){source='all';game='all';sort='relevance';order='latest';panel=null;query='';resetSearch();}
   scroller.scrollTop=0;contentMotion=to==='import'?-Infinity:performance.now();render('heading');
   if(to==='store')void actions.fetch();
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
  filter(value){
   if(source===value||!MAP_SEARCH_SOURCES.includes(value)||importing)return;
   source=value;panel=null;query=studioQuery(typing);resetSearch();render('source-'+source);void actions.fetch();
  },
  showFilter(which){
   if(importing)return;
   panel=panel===which?null:which;render(which+'-menu');
  },
  chooseFilter(value){
   if(!panel||importing)return;
   const menu=panel;panel=null;
   const before=menu==='game'?game:query?sort:order;
   if(value===before){render(menu+'-menu');return;}
   if(menu==='game')game=value;else if(query)sort=value;else order=value;
   resetSearch();render(menu+'-menu');void actions.fetch();
  },
  more(){emptyPages=0;void actions.fetch();},
  async fetch(){
   if(page!=='store'||root.hidden||loading||debouncing||next===null)return;
   const controller=new AbortController(),cursor=next,token=generation;
   const current=()=>request===controller&&token===generation&&!controller.signal.aborted;
   request=controller;loading=true;error=false;message='';render();
   let restart=false;
   try{
    const data=await fetchStore({source,game,sort,order,q:query,cursor,signal:controller.signal});
    if(!current())return;
    const unique=new Map(projects.map(x=>[x.key,x]));
    const before=unique.size;
    for(const project of data.projects)unique.set(project.key,project);
    if(data.nextCursor!==null&&data.nextCursor===cursor)throw Error('検索カーソルが進みません。');
    emptyPages=unique.size===before?emptyPages+1:0;
    projects=[...unique.values()];next=data.nextCursor;exhausted=data.exhausted===true;coverage={scratchState:data.scratchState,scratchCoverage:data.scratchCoverage,neCoverage:data.neCoverage};
   }catch(reason){
    if(!current())return;
    if(reason?.status===409&&cursor!==undefined&&!retriedExpiry){retriedExpiry=true;restart=true;}
    else{error=true;message=reason?.status===503&&source!=='ne'?
     '検索データを取得できません。再試行するかNe:Hubを選んでください。':'譜面を検索できませんでした。';}
   }finally{
    if(current()){
     request=null;loading=false;
     if(restart){resetSearch({preserveExpiry:true});void actions.fetch();}
     else{render();maybeLoad();}
    }
   }
  },
  async import(entry){
   const job=startImport();
   if(!job)return;
   const started=entry??{},id=started.id;
   try{await importProject(id,started.title,job,started);}
   catch(reason){
    if(job.current()){formFault=true;job.fail(reason?.name==='StudioGlyphError'||started.source==='ne'||started.revision&&reason?.message?.includes('版が検索結果と一致しません')?
     reason.message:'公開PackageのMapまたは音源を取り込めませんでした。');}
   }
  },
  submit(){
   typing=input.value;
   const id=scratchProjectID(typing);
   if(!id){formFault=true;message='ScratchプロジェクトのURLを入力してください。';render();input.focus();return;}
   formFault=false;void actions.import({source:'scratch',id});
  },
 };
 function spec(){
  const notices=relayCoverageNotices({...coverage,source,game});
  const emptyMessage=notices.length?'取得済みの範囲に該当する譜面がありません':query?'一致する譜面がありません':'公開譜面がありません';
  const completeMessage=notices.length?'取得済みの譜面を読み込みました':'すべての譜面を読み込みました';
  return {page,message,next,error,loading:loading||debouncing,importing,progress:importJob?.value,deleting,packs:listBeatmaps(),selection,deletion,
   exhausted,query,source,game,panel,queryMode:Boolean(query),sortMode:query?sort:order,notices,emptyMessage,completeMessage,matches:projects,paused:emptyPages>=2};
 }
 const cssPx=value=>value*L.scale+'px';
 const positioned=(node,[x,y,w,h],px=0,py=0)=>Object.assign(node.style,{
  left:x*L.scale+px+'px',top:y*L.scale+py+'px',width:cssPx(w),height:cssPx(h),
 });
 function render(nextFocus){
  if(root.hidden)return;
  const {width,height}=root.getBoundingClientRect();
  if(!width||!height)return;
  const nextLayout=nyaddonLayout(width,height,document.body.dataset.screenMode);
  const scroll=L&&L.scale!==nextLayout.scale?scroller.scrollTop/L.scale:null;
  root.style.setProperty('--nya-unit',nextLayout.scale+'px');
  L=nextLayout;S=spec();if(!S.message)L.status=0;segments=scene(L,S,actions);
  heading.textContent=title[page];
  const studioStatus=page!=='store'?'':S.loading?(query?'検索中…':'読み込み中…'):
   exhausted&&!error?(!projects.length?S.emptyMessage:S.completeMessage):'';
  const announcement=message||(page==='store'?[studioStatus,...S.notices].filter(Boolean).join('。'):'');
  if(live.textContent!==announcement)live.textContent=announcement;
  positioned(scroller,[0,L.head,L.w,Math.max(0,L.h-L.head-L.status)],L.px,L.py);
  lane.style.height=cssPx(segments.contentHeight);
  if(scroll!==null)scroller.scrollTop=scroll*L.scale;
  progress.hidden=!importing;
  if(importJob?.value){
   progress.max=importJob.value.total;progress.value=importJob.value.done;
  }else progress.removeAttribute('value');
  const searching=page==='store';
  input.hidden=!segments.fieldBox;
  input.classList.toggle('is-studio-search',searching);
  input.setAttribute('aria-label',searching?'譜面を検索':title.id);
  input.maxLength=searching?MAX_STUDIO_QUERY*2:160;
  input.setAttribute('placeholder',searching?'Search…':'https://scratch.mit.edu/projects/…');
  input.inputMode=searching?'search':'url';
  if(segments.fieldBox)positioned(input,segments.fieldBox);
  if(input.value!==typing)input.value=typing;
  input.disabled=importing;input.setAttribute('aria-invalid',String(formFault));
  if(nextFocus==='heading'){focusId=null;heading.focus({preventScroll:true});}
  else if(nextFocus)focusId=nextFocus;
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
  const highlighted=hover===obj.id||focusId===obj.id&&canvas.matches(':focus-visible');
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
   const {lines,summary,parent,lineHeight,artworkH}=obj,artworkW=artworkH*4/3;
   drawArt(project.thumbnail,x+pad,y+pad,artworkW,artworkH);
   const left=x+artworkW+2*pad,avail=w-(left-x)-pad;
   const titleY=y+pad+lineHeight/2;
   const first=Math.max(0,Math.floor((L.head-titleY)/lineHeight)-1);
   const end=Math.min(lines.length,Math.ceil((L.h-L.status-titleY)/lineHeight)+1);
   for(let i=first;i<end;i++)glyph(ctx,lines[i],left,titleY+i*lineHeight,15*u,avail,'left',palette.ink);
   if(project.cardAuthor||project.source){
    const mini=16*u;let authorY=titleY+lines.length*lineHeight;
    if(parent){glyph(ctx,parent,left,authorY,10*u,avail,'left',palette.muted);authorY+=15*u;}
    drawArt(project.avatar,left,authorY-mini/2,mini,mini);
    const author=(project.cardAuthor?'@'+project.cardAuthor+'  ':'')+sourceLabel[project.source]+' / '+gameLabel[project.game];
    glyph(ctx,author,left+(project.avatar?mini+5*u:0),authorY,11*u,avail-mini,'left',palette.muted);
    for(const [i,line] of summary.entries())glyph(ctx,line,left,authorY+16*u+i*13*u,10*u,avail,'left',palette.ink);
    glyph(ctx,activityLabel(project,S.sortMode),left,authorY+16*u+summary.length*13*u,10*u,avail,'left',palette.muted);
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
  // Painted item rects for the test fixture: layout coordinates with the
  // scroll offset already applied, so a tap point is px + x*scale. detail
  // and selected are published too (the old DOM rows carried them as
  // aria-description and aria-pressed); labels covers the section headings
  // and status lines, which have no hit region.
  const items=[];
  for(const item of segments.surface){
   if(!item.act)continue;
   const [x,y,w,h]=item.rect;items.push({id:item.id,x,y,w,h,disabled:!!item.disabled,detail:item.detail??null,selected:!!item.selected});
  }
  for(const item of segments.content){
   if(!item.act||!item.rect)continue;
   const [x,y,w,h]=item.rect;items.push({id:item.id,x,y:y+offset,w,h,disabled:!!item.disabled,detail:item.detail??null,selected:!!item.selected});
  }
  const labels=[];
  for(const item of segments.content){
   if(item.section)labels.push({id:item.id,text:item.section,x:item.x,y:item.y});
   else if(item.text!==undefined)labels.push({text:item.text,x:item.x,y:item.y});
  }
  canvas.dataset.nyaScene=JSON.stringify({px,py,scale,focus:focusId,items,labels});
 }
 function queue(){if(waiting)return;waiting=true;requestAnimationFrame(()=>{waiting=false;paint();});}
 function hitAt(clientX,clientY){
  if(!L||!segments)return null;
  const r=canvas.getBoundingClientRect();
  return nyaddonHit(L,segments,scroller.scrollTop,(clientX-r.left-L.px)/L.scale,(clientY-r.top-L.py)/L.scale);
 }
 const actionable=()=>[...segments.surface,...segments.content].filter(i=>i.act&&!i.disabled);
 scroller.addEventListener('scroll',()=>{queue();maybeLoad();},{passive:true});
 root.addEventListener('focusin',queue);root.addEventListener('focusout',queue);
 // Canvas-owned input: the scroller keeps native scrolling (a drag is a
 // scroll, pointercancel clears the pending tap); a tap on a painted row
 // activates it. The input keeps its own taps. Keyboard: the canvas is one
 // tab stop; arrows move the virtual focus, Enter/Space activates it.
 root.addEventListener('pointerdown',e=>{
  if(root.hidden||e.target===input||input.contains(e.target))return;
  down={x:e.clientX,y:e.clientY,at:performance.now(),id:e.pointerId};
  // The DOM buttons prepared (unlocked) the SFX mixer on pointerdown;
  // the Canvas rows report it through the sfx hooks instead.
  const hit=hitAt(e.clientX,e.clientY);
  if(hit?.act&&!hit.disabled)sfx?.prepare?.();
 });
 root.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse')return;
  const hit=hitAt(e.clientX,e.clientY),id=hit?.id??null;
  if(id!==hover){hover=id;queue();}
 });
 root.addEventListener('pointerup',e=>{
  if(!down||down.id!==e.pointerId)return;
  const was=down;down=null;
  if(Math.hypot(e.clientX-was.x,e.clientY-was.y)>12||performance.now()-was.at>600)return;
  const hit=hitAt(e.clientX,e.clientY);
  if(hit)try{hit.act();}finally{sfx?.push?.();}
 });
 root.addEventListener('pointercancel',()=>{down=null;});
 root.addEventListener('pointerleave',()=>{hover=null;queue();});
 canvas.addEventListener('keydown',e=>{
  if(root.hidden||!segments)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   const items=actionable();
   if(!items.length)return;
   e.preventDefault();
   const at=items.findIndex(i=>i.id===focusId);
   focusId=items[(at+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].id;
   queue();
  }else if((e.key==='Enter'||e.key===' ')&&focusId){
   const item=actionable().find(i=>i.id===focusId);
   if(item){e.preventDefault();sfx?.prepare?.();try{item.act();}finally{sfx?.push?.();}}
  }
 });
 canvas.addEventListener('focusin',()=>{if(!focusId){focusId=actionable()[0]?.id??null;queue();}});
 canvas.addEventListener('focusout',()=>{focusId=null;queue();});
 reduce.addEventListener('change',queue);
 input.addEventListener('compositionstart',()=>{if(page==='store'){composing=true;clearTimeout(searchTimer);searchTimer=undefined;}});
 input.addEventListener('compositionend',()=>{if(page==='store'){composing=false;typing=input.value;queueSearch();}});
 input.addEventListener('input',e=>{
  typing=input.value;formFault=false;
  if(page==='store'){if(!composing&&!e.isComposing)queueSearch();}
  else if(message){message='';render();}
 });
 input.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||composing)return;
  if(page==='id'){e.preventDefault();actions.submit();}
  if(page==='store'&&debouncing){e.preventDefault();queueSearch(true);}
 });
 new ResizeObserver(()=>render()).observe(root);
 loadOriginalArt().then(queue);loadGlyphAssets().then(queue);onGlyphAssets(queue);
 document.fonts?.load('16px MenuJapanese','追加').then(queue,queue);
 return {
  open(){root.hidden=false;show();actions.go('import');},
  close(){if(!root.hidden){generation++;cancelImport();cancelSearch();root.hidden=true;hide(true);}},
  startFile(){return page==='import'?startImport():null;},
  back:actions.back,
 };
}
