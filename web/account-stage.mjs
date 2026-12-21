// Account is a settings panel. Its status and controls are rendered by
// settings-stage.mjs with the same rail, tab focus, hit regions and scroll.
const outcomeText={linked:'連携が完了しました',denied:'連携がキャンセルされました',failed:'連携に失敗しました'};
export function mountAccountSettings(root,client){
 const link=root.querySelector('#account-link'),unlink=root.querySelector('#account-unlink');
 const status=root.querySelector('#account-status');
 let view='loading',profile=null,outcome=null,busy=null,error='',open=false,generation=0;
 function render(){
  link.hidden=view!=='unlinked';unlink.hidden=view!=='linked';
  link.disabled=unlink.disabled=Boolean(busy);
  const stateText=view==='linked'?'Nyaitterと連携済み'+(profile?.name?'：'+profile.name:'')+
   (profile?.handle?' ('+profile.handle+')':''):({
    loading:'アカウント情報を確認しています',
    unavailable:'アカウント連携は未構成です',
    unlinked:'Nyaitterアカウントは未連携です',
    error:'アカウント情報を取得できませんでした',
   })[view];
  const feedback=busy==='link'?'連携を開始しています…':busy==='unlink'?'連携を解除しています…':
   error||(outcome==='linked'&&view!=='linked'?'連携状態を確認できませんでした':outcomeText[outcome]??'');
  status.textContent=view==='loading'||!feedback?stateText:stateText+'。'+feedback;
 }
 function apply(session){
  view=session.available!==true?'unavailable':session.linked===true&&session.profile?'linked':'unlinked';
  profile=view==='linked'?session.profile:null;
 }
 function current(ticket){return open&&ticket===generation;}
 async function refresh(hint){
  const ticket=++generation;
  open=true;view='loading';profile=null;busy=null;error='';outcome=hint;render();
  try{const session=await client.session();if(!current(ticket))return;apply(session);}
  catch{if(!current(ticket))return;view='error';}
  render();
 }
 link.addEventListener('click',async()=>{
  if(!open||busy||view!=='unlinked')return;
  const ticket=generation;
  busy='link';error='';outcome=null;render();
  try{
   const {authorizationUrl}=await client.start();
   if(current(ticket))globalThis.location.assign(authorizationUrl);
  }catch{if(current(ticket)){busy=null;error='連携を開始できませんでした';render();}}
 });
 unlink.addEventListener('click',async()=>{
  if(!open||busy||view!=='linked')return;
  const ticket=generation;
  busy='unlink';error='';outcome=null;render();
  try{const session=await client.unlink();if(current(ticket))apply(session);}
  catch{if(current(ticket))error='連携を解除できませんでした';}
  finally{if(current(ticket)){busy=null;render();}}
 });
 return {open({outcome=null}={}){if(!open)void refresh(outcome);},
  close(){if(open){open=false;generation++;profile=null;outcome=null;busy=null;error='';view='loading';render();}}};
}
