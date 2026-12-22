import {settingsMedia,initialCountKey} from './ne-settings-wire.mjs';
import {RANKED_GAME_ORIGIN as GAME_ORIGIN,RANKED_API_ORIGIN as API_ORIGIN} from './ranked-score-policy.mjs';
import {legacyEdit,neSettingKeys,normalizeNeSettings,readNeSettings} from './ne-settings-schema.mjs';
export const SETTINGS_ANCHOR='ne013-cloud-settings-v1';
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const sig=value=>JSON.stringify(neSettingKeys.filter(k=>k===initialCountKey||Object.hasOwn(value,k)).map(k=>[k,k===initialCountKey?(value[k]??'0'):value[k]]));
const prefs=storage=>readNeSettings(storage);
const anchor=(s,r)=>JSON.stringify({subject:s,revision:r});
const err=status=>Object.assign(Error('Settings request failed'),{status});
const mounted=loc=>loc?.origin===GAME_ORIGIN&&loc.pathname==='/play/013/';
export function createSettingsTransport({location=globalThis.location,fetchImpl=globalThis.fetch}={}){
 if(!mounted(location))return null;
 return async(method,data,signal)=>{
  if(!['GET','PUT'].includes(method))throw TypeError('Unsupported settings operation');
  const response=await fetchImpl(API_ORIGIN+'/api/hub/settings',{method,credentials:'include',mode:'cors',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal,headers:{accept:settingsMedia,...(method==='PUT'?{'content-type':'application/json'}:{})},...(method==='PUT'?{body:JSON.stringify(data)}:{})});
  if(!response.ok)throw err(response.status);
  return response.json();
 };
}
function remote(v){
 if(!v||!uuid(v.subject)||!(v.revision===null?v.settings===null:uuid(v.revision)&&v.settings!==null))throw err(502);
 return {subject:v.subject,revision:v.revision,settings:v.settings===null?null:normalizeNeSettings(v.settings)};
}
// Replace preferences only on an explicit user choice. Undo changes if local storage rejects a write.
export function replaceLocalSettings(storage,settings,subject,revision){
 const clean=normalizeNeSettings(settings);if(!uuid(subject)||!uuid(revision))throw err(400);
 const keys=[...neSettingKeys,legacyEdit,SETTINGS_ANCHOR],old=new Map(keys.map(k=>[k,storage.getItem(k)])),done=[];
 const target=k=>k===SETTINGS_ANCHOR?anchor(subject,revision):Object.hasOwn(clean,k)?clean[k]:null;
 const write=(k,v)=>v===null?storage.removeItem(k):storage.setItem(k,v);
 try{
  for(const k of [...keys.filter(k=>target(k)===null),...keys.filter(k=>target(k)!==null)]){const v=target(k);if(v===old.get(k))continue;write(k,v);done.push(k)}
 }catch(e){
  for(const k of done.reverse())write(k,old.get(k));throw e;
 }
}
export function createCloudSettings({storage,request,onState=()=>{},onRestore=()=>{},delay=450}){
 let mode='off',gen=0,ctrl=null,timer=0,head=null,bound=null,last='',choiceLocal='';
 function state(m){mode=m;onState({mode,hasCloud:head?.settings!=null});}
 function clear(){gen++;ctrl?.abort();ctrl=null;clearTimeout(timer);timer=0}
 function stop(){clear();head=null;bound=null;state('off')}
 function classify(error){if(error?.status===401||error?.status===403){stop();return}state(error?.status===409?'conflict':'error')}
 async function refresh(subject){
  clear();const ticket=gen;bound=subject??null;head=null;state('reading');ctrl=new AbortController();
  try{
   const r=remote(await request('GET',undefined,ctrl.signal));if(ticket!==gen)return;
   if(bound!==null&&r.subject!==bound){stop();return}
   const previous=storage.getItem(SETTINGS_ANCHOR), here=sig(prefs(storage));
   head=r;bound=r.subject;choiceLocal=here;
   let a;try{a=JSON.parse(previous)}catch{}
   if((a&&a.subject!==r.subject)||here!==sig(r.settings??{})){state('choose');return}
   storage.setItem(SETTINGS_ANCHOR,anchor(r.subject,r.revision));last=here;state('ready');
  }catch(e){if(ticket===gen)classify(e)}
 }
 async function send(chosen=false){
  if(!head||mode!==(chosen?'choose':'ready'))return;
  const ticket=gen,r=head;let local;
  try{local=prefs(storage);const now=sig(local);
   if((chosen&&now!==choiceLocal)||(!chosen&&storage.getItem(SETTINGS_ANCHOR)!==anchor(r.subject,r.revision))){state('conflict');return}
   if(!chosen&&now===last)return;
   state('saving');ctrl=new AbortController();
   // On an explicit selection of this device, missing means the new default OFF.
   // On old/implicit writes, absence is not permission to erase a newer preference.
   const outgoing=chosen&&!Object.hasOwn(local,initialCountKey)&&r.settings&&Object.hasOwn(r.settings,initialCountKey)?{...local,[initialCountKey]:'0'}:local;
   const ack=await request('PUT',{expectedSubject:r.subject,expectedRevision:r.revision,settings:outgoing},ctrl.signal);
   if(ticket!==gen)return;if(!uuid(ack?.revision))throw err(502);
   head={subject:r.subject,revision:ack.revision,settings:local};last=now;storage.setItem(SETTINGS_ANCHOR,anchor(r.subject,ack.revision));state('ready');changed();
  }catch(e){if(ticket===gen)classify(e)}
 }
 function changed(){
  if(mode!=='ready'||!head)return;
  try{if(sig(prefs(storage))===last)return;clearTimeout(timer);timer=setTimeout(()=>{timer=0;void send()},delay)}catch{state('error')}
 }
 async function restore(){
  if(mode!=='choose'||head?.settings==null)return;
  const ticket=gen,r=head;state('restoring');ctrl=new AbortController();
  try{
   const fresh=remote(await request('GET',undefined,ctrl.signal));if(ticket!==gen)return;
   if(fresh.subject!==r.subject||fresh.revision!==r.revision||sig(fresh.settings??{})!==sig(r.settings)||sig(prefs(storage))!==choiceLocal){state('conflict');return}
   replaceLocalSettings(storage,r.settings,r.subject,r.revision);last=sig(r.settings);state('ready');onRestore();
  }catch(e){if(ticket===gen)classify(e)}
 }
 return {refresh,stop,changed,save:()=>send(true),restore,get mode(){return mode}};
}
const labels={off:'',reading:'クラウド設定を確認中',ready:'ゲーム設定は同期されています',choose:'端末とクラウドの設定を比較して、使う方を選んでください',saving:'端末のゲーム設定を保存中',restoring:'クラウド設定を確認中',conflict:'アカウントか設定の版が変わりました。再確認してください',error:'同期できませんでした。端末の設定は保持されています'};
export function mountCloudSettings({root,client,win=globalThis.window,storage,request=createSettingsTransport(),delay}){
 if(!root||!client?.sharedSession||!request)return null;
 const el=id=>root.querySelector('#cloud-settings-'+id);
 const info=el('state'),local=el('save'),cloud=el('restore'),retry=el('check');
 if(!info||!local||!cloud||!retry)return null;
 try{storage??=win.localStorage}catch{return null}
 let ns=0,identity=null,probe;
 const c=createCloudSettings({storage,request,delay,onRestore:()=>win.location.reload(),onState:({mode,hasCloud})=>{
  info.hidden=mode==='off';info.textContent=labels[mode];local.hidden=mode!=='choose';cloud.hidden=mode!=='choose'||!hasCloud;retry.hidden=!['conflict','error'].includes(mode);
 }});
 function leave(){ns++;identity=null;probe?.abort();c.stop()}
 async function observe(user){
  leave();const ticket=ns;if(!uuid(user))return;identity=user;await c.refresh(user);if(ns!==ticket)return;
 }
 async function check(){const ticket=++ns;probe?.abort();probe=new AbortController();c.stop();try{const v=await client.session(probe.signal);if(ticket===ns&&v?.linked)await observe(v.profile.id);else if(ticket===ns)leave()}catch{if(ticket===ns)leave()}}
 local.addEventListener('click',()=>void c.save());cloud.addEventListener('click',()=>void c.restore());retry.addEventListener('click',()=>void check());
 // Run after handlers persist changes, including stopped-propagation keybinds and picker actions. No write for an unrelated interaction.
 let pending=0;function after(){if(pending)return;pending=win.setTimeout(()=>{pending=0;c.changed()},0)}
 for(const type of ['input','change','click','keydown','pointerup'])win.addEventListener(type,after,true);
 win.addEventListener('storage',ev=>{if(ev.key===SETTINGS_ANCHOR||ev.key===null)void check();else if(neSettingKeys.includes(ev.key))after()});
 win.addEventListener('pageshow',e=>{if(e.persisted)void check()});
 win.addEventListener('pagehide',leave);
 try{if(storage.getItem(SETTINGS_ANCHOR))void check()}catch{leave()}
 return {observe,leave,check};
}
