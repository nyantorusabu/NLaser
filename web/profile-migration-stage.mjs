import {applyProfileMigration,exportProfileMigration,planProfileMigration,readProfileMigration} from './profile-migration.mjs';

import {applyPackageTransfer,exportPackageTransfer,listPackageTransferCandidates,planPackageTransfer,readPackageTransfer} from './package-migration.mjs';

export function mountProfileMigration(panel,getSources){
 const get=id=>panel.querySelector('#'+id);
 const write=get('migration-profile-export'),choose=get('migration-profile-select'),file=get('migration-profile-file');
 const preview=get('migration-profile-summary'),detail=get('migration-profile-details');
 const apply=get('migration-profile-apply'),cancel=get('migration-profile-cancel'),restart=get('migration-profile-reload');
 const save=get('migration-profile-download'),packageWrite=get('migration-package-export');
 const packages=get('migration-package-choices');
 const hidePackages=()=>{packages.replaceChildren();packages.hidden=true;packageWrite.setAttribute('aria-expanded','false');};
 const listPackages=async()=>{
  if(pending)return;
  if(!packages.hidden){hidePackages();return;}
  clearStage();release();say('');
  const current=++generation;
  pending=true;controls();
  try{
   const candidates=await listPackageTransferCandidates();
   if(current!==generation)return;
   if(!candidates.length){say('書き出せるPackage・Mapが見つかりません。');return;}
   packages.replaceChildren(...candidates.map(({id,title,maps,format})=>{
    const choose=document.createElement('button');
    choose.type='button';choose.textContent=title+' · '+format+' · '+maps+' Map';
    if(candidates.filter(row=>row.title===title&&row.format===format&&row.maps===maps).length>1)
     choose.textContent+=' · '+id.slice(-6);
    choose.addEventListener('click',()=>void exportFile(id));
    return choose;
   }));
   packages.hidden=false;packageWrite.setAttribute('aria-expanded','true');
   packages.querySelector('button')?.focus({preventScroll:true});
  }catch(error){if(current===generation)say(error.message);}
  finally{pending=false;controls();}
 };
 let staged=null,pending=false,url=null,generation=0;
 function controls(){
  write.disabled=choose.disabled=packageWrite.disabled=pending;
  apply.disabled=cancel.disabled=pending;
 }
 function say(line,more=''){
  preview.textContent=line;preview.hidden=!line;
  detail.textContent=more;detail.hidden=!more;
 }
 function clearStage(){
  staged=null;apply.hidden=cancel.hidden=true;
  file.value='';
 }
 function release(){
  if(url)URL.revokeObjectURL(url);
  save.hidden=true;save.removeAttribute('href');url=null;
 }
 async function exportFile(selected=null){
  if(pending)return;
  release();hidePackages();clearStage();pending=true;controls();
  const current=++generation;say('書き出し準備中…');
  try{
   const isPack=Boolean(selected);
   const data=isPack?await exportPackageTransfer(selected):{blob:await exportProfileMigration(await getSources())};
   if(current!==generation)return;
   url=URL.createObjectURL(data.blob);save.href=url;save.hidden=false;
   save.download=isPack?'Ne013-package.ne013package':'Ne013-local-profile.json';
   say('「バックアップを保存」を押してください。',isPack?data.title+' とその割当音源。記録は別ファイルです。':'譜面・音源、アカウント情報は入りません。');
   save.focus({preventScroll:true});
  }catch(error){if(current===generation)say(error.message);}
  finally{pending=false;controls();}
 }
 write.addEventListener('click',()=>void exportFile());
 packageWrite.addEventListener('click',()=>void listPackages());
 choose.addEventListener('click',()=>{if(!pending)file.click();});
 file.addEventListener('change',async()=>{
  const selected=file.files?.[0];
  if(!selected||pending)return;
  clearStage();release();hidePackages();restart.hidden=true;pending=true;controls();
  const current=++generation;say('ファイルを確認中…');
  try{
   if(selected.name.toLowerCase().endsWith('.ne013package')){
    const transfer=await readPackageTransfer(selected),report=await planPackageTransfer(transfer);
    if(current!==generation)return;
    if(report.state==='duplicate'){say('同じ版のPackageがすでにあります。');return;}
    if(report.state==='conflict'){say('同じIDの別のPackageがあり、変更していません。');return;}
    staged={type:'package',data:transfer};apply.hidden=cancel.hidden=false;
    say(transfer.manifest.title+'：Map '+report.maps+'件 / 割当音源 '+report.audio+'件','既存Packageは上書きしません。');
   }else{
    const parsed=await readProfileMigration(selected),report=await planProfileMigration(parsed,await getSources());
    if(current!==generation)return;
    staged={type:'profile',data:parsed};apply.hidden=cancel.hidden=false;
    say('追加・更新：設定 '+report.settings+' / スコア '+report.scores+' / リプレイ '+report.replays,
      '保持：設定 '+report.kept+' / 履歴重複 '+report.duplicate+' / 履歴競合 '+report.conflicts+' / 未移行 '+report.unresolved);
   }
   apply.focus({preventScroll:true});
  }catch(error){if(current===generation)say(error.message);}
  finally{pending=false;controls();}
 });
 cancel.addEventListener('click',()=>{
  ++generation;clearStage();say('取り込んでいません。');choose.focus({preventScroll:true});
 });
 apply.addEventListener('click',async()=>{
  if(pending||!staged)return;
  pending=true;controls();const current=++generation;say('この端末に取り込み中…');
  try{
   const isPack=staged.type==='package';
   const result=isPack?await applyPackageTransfer(staged.data):await applyProfileMigration(staged.data,await getSources());
   if(current!==generation)return;
   clearStage();restart.hidden=false;
   if(isPack)say(result.state==='duplicate'?'同じ版のPackageがすでにあります。':'この端末にPackageと割当音源を保存しました。',
     '記録ファイルは続けて取り込めます。再読み込みでPackageが一覧に出ます。');
   else say('取込済み：設定 '+result.settings+' / スコア '+result.scores+' / リプレイ '+result.replays,
     result.unresolved?'譜面版を照合できなかった記録 '+result.unresolved+'件は元ファイルに残っています。':'再読み込みで新しい設定が反映されます。');
   restart.focus({preventScroll:true});
  }catch(error){if(current===generation)say(error.message);}
  finally{pending=false;controls();}
 });
 restart.addEventListener('click',()=>location.reload());
 new MutationObserver(()=>{
  if(!panel.hidden)return;
  ++generation;release();hidePackages();clearStage();say('');
 }).observe(panel,{attributes:true,attributeFilter:['hidden']});
}
