import {exportPackageTransfer,packageTransferProof} from './lib/package-migration.mjs';
import {exportProfileMigration} from './lib/profile-migration.mjs';
import {listLegacyPackages,readLegacyPackageSnapshot} from './legacy-pack-reader.mjs';
import {sourceOrigin,catalogueEdition} from './release.mjs';

const get=id=>document.getElementById(id),list=get('list'),profile=get('profile'),packs=get('packs'),
 status=get('status'),download=get('download'),missing=get('missing');
const selected=new Map();
let url=null,pending=false;
function say(text){status.textContent=text;}
function clearDownload(){
 if(url)URL.revokeObjectURL(url);
 url=null;download.hidden=true;download.removeAttribute('href');
}
function offer(blob,name,text){
 url=URL.createObjectURL(blob);download.download=name;download.href=url;download.hidden=false;
 say(text);download.focus();
}
async function run(operation){
 if(pending||location.origin!==sourceOrigin)return;
 pending=true;list.disabled=profile.disabled=true;clearDownload();
 try{await operation();}
 catch(error){say(error.message);}
 finally{pending=false;list.disabled=profile.disabled=false;}
}
function add(row){
 const li=document.createElement('li'),name=document.createElement('span');
 name.textContent=row.title;li.append(name);
 if(row.reason){
  const reason=document.createElement('small');reason.textContent=row.reason;li.append(reason);
 }else{
  const label=document.createElement('label'),input=document.createElement('input'),save=document.createElement('button');
  input.type='checkbox';input.checked=selected.get(row.id)??false;
  input.setAttribute('aria-label',row.title+' の記録を含める');
  label.append(input,' 記録を含める');
  input.addEventListener('change',()=>selected.set(row.id,input.checked));
  save.type='button';save.textContent='書き出す';save.setAttribute('aria-label',row.title+' を書き出す');
  save.addEventListener('click',()=>void run(async()=>{
   say('Packageを確認中…');
   const {blob,title}=await exportPackageTransfer(row.id,{readSnapshot:readLegacyPackageSnapshot});
   const safe=title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').trim().slice(0,80);
   offer(blob,(safe||'Ne013-package')+'.ne013package','割当音源を含むPackageを保存できます。');
  }));
  li.append(label,save);
 }
 packs.append(li);
}
if(location.origin===sourceOrigin){
 list.disabled=profile.disabled=false;
 list.addEventListener('click',()=>void run(async()=>{
  say('この端末のPackageを確認中…');
  const rows=await listLegacyPackages();packs.replaceChildren();
  const allowed=new Set(rows.filter(row=>!row.reason).map(row=>row.id));
  for(const key of selected.keys())if(!allowed.has(key))selected.delete(key);
  for(const row of rows)add(row);
  missing.hidden=!rows.some(row=>row.reason);
  say(rows.length?'対応するPackage・Mapを選んで書き出してください。':'このブラウザには追加したPackage・Mapがありません。');
 }));
 profile.addEventListener('click',()=>void run(async()=>{
  const chosen=new Set([...selected].filter(([,checked])=>checked).map(([id])=>id));
  say('設定・プレイ記録を確認中…');
  const bundle=new Map();
  for(const id of chosen){
   const proof=await packageTransferProof(id,{readSnapshot:readLegacyPackageSnapshot});
   if(!proof)throw Error('選んだPackageを確認できません。もう一度一覧を確認してください。');
   bundle.set(id,proof);
  }
  const blob=await exportProfileMigration({catalogueEdition,includeReplays:false,
   includePackageScore:id=>bundle.has(id),readPackageProof:id=>bundle.get(id)});
  offer(blob,'Ne013-local-profile.json','設定・プレイ記録ファイルを保存できます。');
 }));
 window.addEventListener('pagehide',clearDownload);
}else say('旧013.nyaitter.jpと同じオリジンで開いてください。保存データは読み込んでいません。');
