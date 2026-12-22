// Shared immutable route contract, also shipped by Ne:Hub. No endpoint URL in
// the fragment or a server response is allowed to set the destination origin.
export const NDNT_GAME_ORIGIN='https://game.nyaitter.jp';
export const NDNT_GAME_PATH='/play/013/';
export const NDNT_API_ORIGIN='https://ne-api.nyaitter.jp';
const work=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const revision=v=>typeof v==='string'&&v.length>0&&v.length<=64&&v===v.trim()&&
 v!=='.'&&v!=='..'&&!/[\\/\x00-\x1f\x7f]/.test(v);
export const ndntVideoId=id=>typeof id==='string'&&id.length===11&&/^[a-zA-Z0-9_-]{11}$/.test(id);

export function ndntReleasePaths(id,version){
 if(typeof id!=='string'||!work.test(id)||!revision(version))return null;
 let encoded;
 try{encoded=encodeURIComponent(version)}catch{return null;}
 const detail='/api/hub/catalog/'+id+'/versions/'+encoded;
 return {id,version,detail,file:detail+'/file'};
}
export function ndntGameHref(id,version){
 const release=ndntReleasePaths(id,version);
 return release?NDNT_GAME_ORIGIN+NDNT_GAME_PATH+'#'+new URLSearchParams({ndnt:id,version}):null;
}
export function ndntLaunchIntent(location){
 if(location?.origin!==NDNT_GAME_ORIGIN||
    ![NDNT_GAME_PATH,NDNT_GAME_PATH+'index.html'].includes(location.pathname))return null;
 const fragment=new URLSearchParams(location.hash?.slice(1));
 if(!fragment.has('ndnt'))return null;
 if(fragment.size!==2||fragment.getAll('ndnt').length!==1||fragment.getAll('version').length!==1)return false;
 return ndntReleasePaths(fragment.get('ndnt'),fragment.get('version'))??false;
}
