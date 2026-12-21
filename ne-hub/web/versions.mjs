export function versionOk(s){return typeof s==='string'&&s.length>=1&&s.length<=64&&s.trim()===s&&s!=='.'&&s!=='..'&&!/[\x00-\x1f\x7f/\\]/.test(s);}
export function itemFilePath(catalog,id,ver){
 if(!/^[\w-]+$/.test(id)||!versionOk(ver))return null;
 return catalog+'/'+encodeURIComponent(id)+'/versions/'+encodeURIComponent(ver)+'/file';
}
export function versionsView(value){
 if(!value||!Array.isArray(value.versions)||!value.versions.every(v=>v&&versionOk(v.version))||!versionOk(value.latestVersion))throw new Error('bad_version_history');
 const unique=new Set(value.versions.map(x=>x.version));if(unique.size!==value.versions.length)throw new Error('duplicate_version');
 return {versions:value.versions,latestVersion:value.latestVersion};
}
