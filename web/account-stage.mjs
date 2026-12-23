// Account is a settings panel. Its status and controls are rendered by
// settings-stage.mjs with the same rail, tab focus, hit regions and scroll.
const outcomeText={linked:'連携が完了しました',denied:'連携がキャンセルされました',failed:'連携に失敗しました'};
export function mountAccountSettings(root,client,cloud=null){
 const link=root.querySelector('#account-link'),unlink=root.querySelector('#account-unlink');
 const status=root.querySelector('#account-status');
 const shared=client.sharedSession===true;
 let view='loading',profile=null,outcome=null,busy=null,error='',open=false,generation=0,inflight;
 // While the account check runs, the status line animates (… cycling) so
 // a slow check reads as working, not stuck; a check that never answers
 // is aborted after 15s and lands on the error state instead.
 let spinTimer=null,spinDots=0;
 function stopSpin(){if(spinTimer!==null){clearInterval(spinTimer);spinTimer=null;}}
 function startSpin(){stopSpin();spinDots=0;spinTimer=setInterval(()=>{if(view!=='loading'){stopSpin();return;}spinDots=(spinDots+1)%3;render();},450);}
 if(shared){
  link.textContent='Nyaitterでログイン';
  unlink.textContent='ログアウト';
  unlink.setAttribute('aria-label','Ne:LaserとNe:Hubからログアウト（Nyaitterとの連携は解除されません）');
 }
 function render(){
  if(view!=='loading')stopSpin();
  link.hidden=view!=='unlinked';unlink.hidden=view!=='linked';
  link.disabled=unlink.disabled=Boolean(busy);
  const stateText=view==='linked'?(shared?'Nyaitterでログイン中':'Nyaitterと連携済み')+(profile?.name?'：'+profile.name:'')+
   (profile?.handle?' ('+profile.handle+')':'')+
   (shared?'。Ne:LaserとNe:Hubからログアウトできます。Nyaitterとの連携は解除されません':''):({
    loading:'アカウント情報を確認しています'+['…','……','………'][spinDots],
    unavailable:shared?'Nyaitterログインはこの配信先では利用できません':'アカウント連携は未構成です',
    unlinked:shared?'Nyaitterアカウントにログインしていません':'Nyaitterアカウントは未連携です',
    error:'アカウント情報を取得できませんでした',
   })[view];
  const feedback=busy==='link'?(shared?'Nyaitterに接続しています…':'連携を開始しています…'):
   busy==='unlink'?(shared?'ログアウトしています…':'連携を解除しています…'):
   error||(outcome==='linked'&&view!=='linked'?'連携状態を確認できませんでした':outcome==='logged-out'?'ログアウトしました':outcomeText[outcome]??'');
  status.textContent=view==='loading'||!feedback?stateText:stateText+'。'+feedback;
 }
 function apply(session){
  view=session.available!==true?'unavailable':session.linked===true&&session.profile?'linked':'unlinked';
  profile=view==='linked'?session.profile:null;
  if(profile)void cloud?.observe(profile.id);else cloud?.leave();
 }
 function current(ticket){return open&&ticket===generation;}
 async function refresh(hint){
  const ticket=++generation;
  open=true;view='loading';profile=null;busy=null;error='';outcome=hint;render();startSpin();
  const watchdog=setTimeout(()=>{if(current(ticket)&&view==='loading')inflight?.abort();},15000);
  watchdog.unref?.();
  try{const session=await client.session((inflight=new AbortController()).signal);if(!current(ticket))return;apply(session);}
  catch{if(!current(ticket))return;cloud?.leave();view='error';}
  render();
 }
 link.addEventListener('click',async()=>{
  if(!open||busy||view!=='unlinked')return;
  const ticket=generation;
  busy='link';error='';outcome=null;render();
  try{
   const {authorizationUrl}=await client.start((inflight=new AbortController()).signal);
   if(current(ticket))globalThis.location.assign(authorizationUrl);
  }catch{if(current(ticket)){busy=null;error=shared?'ログインを開始できませんでした':'連携を開始できませんでした';render();}}
 });
 unlink.addEventListener('click',async()=>{
  if(!open||busy||view!=='linked')return;
  const ticket=generation;
  cloud?.leave();busy='unlink';error='';outcome=null;render();
  try{const session=await client.unlink((inflight=new AbortController()).signal);if(current(ticket)){apply(session);if(shared)outcome='logged-out';}}
  catch{if(current(ticket))error=shared?'ログアウトを確認できませんでした':'連携を解除できませんでした';}
  finally{if(current(ticket)){busy=null;render();}}
 });
 return {open({outcome=null}={}){if(!open)void refresh(outcome);},
  close(){if(open){open=false;generation++;inflight?.abort();inflight=undefined;profile=null;outcome=null;busy=null;error='';view='loading';stopSpin();render();}}};
}
