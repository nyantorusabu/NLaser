import {rankSourceLabel} from './rank-source.mjs';
import {drawStageText,setStageTextMode} from './glyph-stage.mjs';
import {uiStageViewport} from './picker-stage.mjs';
import {boardPageSize,createScoreboardClient} from './scoreboard-client.mjs';
import {exactScoreRevision,uploadMapScore,validMapHash} from './map-score-submission.mjs';
import {NOTE_REPLAY_JUDGE_VERSION} from './replay.mjs';
import {formatJustPercent} from './just-percent.mjs';

const label='オンライン記録';
function boardError(e){
 if(e?.status===401)return 'オンライン記録を表示するには、連携したアカウントでログインしてください。';
 if(e?.status===403)return 'このオンライン記録を閲覧する権限がありません。';
 if(e?.status===404)return 'この譜面のオンライン記録は公開されていません。';
 return 'オンライン記録に接続できませんでした。';
}
const fmt=new Intl.NumberFormat('ja-JP');
const txt=(el,v)=>{el.textContent=v;return el;};
const mk=(tag,cls)=>{const e=document.createElement(tag);if(cls)e.className=cls;return e;};
const control=(text,cls)=>{const el=txt(mk('button',cls),text);el.type='button';return el;};
export function mountResultBoard(container,config,{watch,returnFocus,onVisualChange,onClose,canInteract=()=>true}={}){
 // Existing public Pages/static Worker have no score service. No DOM, GET,
 // focus hooks or fake data exist in this default configuration.
 if(typeof config?.transport!=='function')return null;
 const client=createScoreboardClient(config.transport);
 // The launcher and submit pills are drawn on the result Canvas (draw()
 // below) and hit-tested there; no DOM buttons exist for them. The submit
 // status stays a screen-reader live region only.
 const submitStatus=mk('p','sr-only');submitStatus.setAttribute('role','status');
 container.append(submitStatus);
 // Non-modal panel: a plain div toggled with hidden, not a <dialog>.
 const dialog=mk('div','result-scoreboard');
 dialog.hidden=true;dialog.setAttribute('role','dialog');
 dialog.setAttribute('aria-labelledby','online-scores-heading');
 const header=mk('header'),heading=txt(mk('h2'),label),close=control('戻る');
 heading.id='online-scores-heading';heading.tabIndex=-1;
 header.append(heading,close);
 const chart=mk('p','scoreboard-chart');
 const status=mk('p','scoreboard-status');status.setAttribute('role','status');
 const list=mk('ol','scoreboard-entries');list.setAttribute('aria-label','オンライン記録の掲載順');
 const foot=mk('div','scoreboard-pagination'),prev=control('前のページ'),next=control('次のページ'),retry=control('再読み込み');
 foot.append(prev,retry,next);dialog.append(header,chart,status,list,foot);document.body.append(dialog);
 let target=null,offset=0,request=null,ink='#6666ff';
 let submitting=null,requestState='';
 async function submitScore(){
  const current=target;
  if(!canInteract()||!current?.record?.replay||submitting||requestState==='公開済み'||dialog.hidden)return;
  const ctrl=new AbortController();submitting=ctrl;requestState='公開中…';
  txt(submitStatus,requestState);onVisualChange?.();
  const outcome=await uploadMapScore(current.record.replay,{...current.board,configured:true,publishReplay:true,
    overview:current.overview,signal:ctrl.signal,fetcher:config.transport});
  if(submitting!==ctrl||target!==current)return;
  submitting=null;
  requestState=outcome.ok?'公開済み':outcome.code==='sign_in_required'?'ログインが必要です':
    outcome.code==='score_scope_required'?'公開する権限がありません':outcome.code==='partial_chart'||outcome.code==='incomplete_play'?
    '全編の記録が必要です':outcome.code==='chart_revision_unavailable'?'譜面の公開版を確認できません':
    outcome.code==='play_already_submitted'?'このプレイは公開済みです':'公開できませんでした';
  txt(submitStatus,requestState);onVisualChange?.();
 }
 function cancel(){request?.abort();request=null;}
 function closeBoard({focus=true}={}){
  cancel();
  const wasOpen=!dialog.hidden;
  if(wasOpen)dialog.hidden=true;
  if(focus&&wasOpen)onClose?.();
 }
 close.addEventListener('click',()=>closeBoard());
 dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();closeBoard();}});
 function openBoard(){
  if(!canInteract()||!target||!dialog.hidden)return;
  txt(chart,target.overview.title+' / '+target.overview.difficulty);
  dialog.hidden=false;
  heading.focus();void page(0);
 }
 async function page(desired){
  if(dialog.hidden||!target)return;
  cancel();
  const current=target,ctrl=new AbortController();request=ctrl;
  offset=desired;list.replaceChildren();
  list.setAttribute('aria-busy','true');list.scrollTop=0;
  prev.hidden=next.hidden=retry.hidden=true;txt(status,'オンライン記録を読み込んでいます…');
  try{
   const result=await client.entries(current.board.mapHash,desired,ctrl.signal,{note:current.board.replayJudgeVersion===NOTE_REPLAY_JUDGE_VERSION});
   if(request!==ctrl||target!==current||dialog.hidden)return;
   prev.hidden=desired===0;next.hidden=result.nextOffset===null;
   const overview=result.overview;
   txt(chart,[overview.title,overview.difficulty,overview.author].filter(Boolean).join(' / '));
   if(!result.entries.length)txt(status,'この譜面にはまだ公開された記録がありません。');
   else{
    txt(status,`掲載順 ${result.entries[0].position}–${result.entries.at(-1).position}`);
    for(const row of result.entries){
     const item=mk('li');
     const pos=txt(mk('span','scoreboard-position'),String(row.position));
     const score=txt(mk('strong','scoreboard-score'),fmt.format(row.score));
     const info=txt(mk('small','scoreboard-detail'),row.rank+' · Just '+formatJustPercent(row.justPercent));
     if(Object.keys(row.overviewDifferences).length){
      const desc=mk('span','scoreboard-variant');
      for(const k of ['title','difficulty','author'])if(Object.hasOwn(row.overviewDifferences,k)){
       const bdi=txt(mk('bdi'),row.overviewDifferences[k]||'（記載なし）');desc.append(bdi);
      }
      info.append(desc);
     }
     if(row.source?.title&&row.source?.version){
      const provenance=mk('span','scoreboard-variant');
      provenance.append(rankSourceLabel(row.source));info.append(provenance);
     }
     item.append(pos,score,info);
     if(watch){
      const play=control('再生');play.setAttribute('aria-label',row.position+'番のリプレイを再生');
      play.addEventListener('click',()=>void playEntry(current,row,play));item.append(play);
     }
     list.append(item);
    }
   }
  }catch(e){
   if(request!==ctrl||target!==current||dialog.hidden)return;
   txt(status,boardError(e));prev.hidden=desired===0;retry.hidden=e?.status===401||e?.status===403||e?.status===404;
  }finally{if(request===ctrl){request=null;list.removeAttribute('aria-busy');}}
 }
 async function playEntry(current,row,button){
  if(request||target!==current||dialog.hidden)return;
  const ctrl=new AbortController();request=ctrl;button.disabled=true;
  txt(status,'リプレイを読み込んでいます…');
  try{
   const shared=await client.replayRecord(current.board.mapHash,row.submissionId,ctrl.signal);
   if(request!==ctrl||target!==current||dialog.hidden)return;
   if(!exactScoreRevision(shared.revision,current.board.revision)){txt(status,'この譜面では記録された版のリプレイを再生できません。');return;}
   closeBoard();
   try{await watch(shared,current.board);}catch(e){returnFocus?.(e);}
  }catch(e){
   if(request===ctrl&&!dialog.hidden)txt(status,boardError(e));
  }finally{button.disabled=false;if(request===ctrl)request=null;}
 }
 prev.addEventListener('click',()=>{heading.focus();void page(Math.max(0,offset-boardPageSize));});
 next.addEventListener('click',()=>{heading.focus();void page(offset+boardPageSize);});
 retry.addEventListener('click',()=>{heading.focus();void page(offset);});
 return {
  get open(){return !dialog.hidden;},
  set(board,summary,record){
   closeBoard({focus:false});submitting?.abort();submitting=null;requestState='';txt(submitStatus,'');
   target=board&&summary&&record?.replay&&validMapHash(board.mapHash)?{board,overview:{
    title:summary.title,difficulty:summary.difficulty,author:summary.author,
   },record}:null;
   if(target)ink=getComputedStyle(container).getPropertyValue('--relaser-blue').trim()||'#6666ff';
  },
  // Canvas-space hit boxes for the two board pills, in canvas pixels. The
  // launcher is the 120x52 pill at the bottom-right; the submit pill is the
  // 200x100 disclosure centred on (width/2, height-92).
  layout(w,h,mode){
   if(!target)return {launcher:null,center:null};
   const {width,height,sx,sy,px,py}=uiStageViewport(w,h,mode);
   const bw=120,bh=52,x=width-9-bw,y=height-12-bh;
   const cx=width/2,cy=height-92;
   return {
    launcher:{id:'launcher',cx:px+(x+bw/2)*sx,cy:py+(y+bh/2)*sy,halfX:bw*sx/2,halfY:bh*sy/2},
    center:{id:'center',cx:px+cx*sx,cy:py+cy*sy,halfX:100*sx,halfY:50*sy},
   };
  },
  activate(id){
   if(!target)return;
   if(id==='launcher')openBoard();
   else if(id==='center')void submitScore();
  },
  draw(ctx,w,h,mode,{hoverId=null,focusId=null}={}){
   if(!target)return;
   const {width,height,sx,sy,px,py}=uiStageViewport(w,h,mode);
   const bw=120,bh=52,x=width-9-bw,y=height-12-bh;
   const high=hoverId==='launcher'||focusId==='launcher';
   const cy=height-92; // Scratch ^y: center x=0, y=-120+32; 200×100.
   const cx=width/2;
   ctx.save();ctx.translate(px,py);ctx.scale(sx,sy);setStageTextMode(ctx,mode);
   ctx.beginPath();ctx.roundRect(x+1,y+1,bw-2,bh-2,10);
   ctx.fillStyle=high?ink:'#ffffff';ctx.fill();
   ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.stroke();
   drawStageText(ctx,label,x+bw/2,y+bh/2,12,bw-16,'center',high?'#ffffff':ink);
   if(focusId==='launcher'){
    ctx.strokeStyle='#a8c9fa';ctx.lineWidth=2;
    ctx.strokeRect(x-3,y-3,bw+6,bh+6);
   }
   // Keep the existing score as the interaction surface. Touch has no hover:
   // a disclosure, not a floating upload button, is always readable.
   const hover=hoverId==='center'||focusId==='center';
   const status=requestState||'スコア＋リプレイ公開';
   const caption=requestState?'':'ゲーム / Ne:Hub';
   const ry=cy-33, rx=cx;
   ctx.beginPath();ctx.roundRect(rx-76,ry-15,152,caption?30:20,7);
   ctx.fillStyle=hover?'#aaaaaa':ink;ctx.fill();
   drawStageText(ctx,status,rx,ry-(caption?4:5),10.5,142,'center','#ffffff');
   if(caption)drawStageText(ctx,caption,rx,ry+8,8,142,'center','#ffffff');
   if(focusId==='center'){
    ctx.strokeStyle='#a8c9fa';ctx.lineWidth=2;
    ctx.strokeRect(rx-79,ry-18,158,caption?36:26);
   }
   ctx.restore();
  }
 };
}
