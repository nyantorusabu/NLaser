import {NE_API_ORIGIN} from './ne-api-origin.mjs';

export const ORIGINAL_SCRATCH_PROJECT=388537072;
export const SCRATCH_RELAY_PREFIX='/api/relay/scratch';
export const MAX_STUDIO_QUERY=120;
export const SCRATCH_RELAY_READ=Object.freeze({
 method:'GET',credentials:'omit',mode:'cors',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
});
export const scratchID=value=>Number.isSafeInteger(value)&&value>0;
const relayId='([1-9][0-9]{0,15})';
const imagePath=new RegExp('^'+SCRATCH_RELAY_PREFIX+'/(thumbnails|avatars)/'+relayId+'$');
const snapshotId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const isStudioSnapshot=value=>typeof value==='string'&&value.length===36&&snapshotId.test(value);
export const studioOffset=value=>Number.isSafeInteger(value)&&value>=0&&value<=1_000_000;
export const studioQuery=value=>Array.from(String(value??'').trim()).slice(0,MAX_STUDIO_QUERY).join('');
const assetId=/^[0-9a-f]{32}\.(?:wav|mp3|png)$/;

export function scratchProjectURL(id){
 if(!scratchID(id))throw new TypeError('作品IDが無効です。');
 return NE_API_ORIGIN+SCRATCH_RELAY_PREFIX+'/projects/'+id;
}

export function scratchAssetURL(id,asset){
 if(typeof asset!=='string'||asset.length!==36||!assetId.test(asset))throw new TypeError('Invalid Scratch asset');
 return scratchProjectURL(id)+'/assets/'+asset;
}

export function scratchStudioURL(q,offset,snapshot){
 if(!studioOffset(offset))throw new TypeError('ページが無効です。');
 if(snapshot!==undefined&&(offset===0||!isStudioSnapshot(snapshot)))throw new TypeError('検索カーソルが無効です。');
 const query=new URLSearchParams({q:studioQuery(q),offset:String(offset)});
 if(snapshot!==undefined)query.set('snapshot',snapshot);
 return NE_API_ORIGIN+SCRATCH_RELAY_PREFIX+'/studio?'+query;
}

// Only service-generated root-relative references are valid. The thumbnail
// has to belong to this project. An avatar is addressed by Scratch user ID.
export function scratchImagePath(raw,kind,project){
 if(typeof raw!=='string'||raw.length>128||!/^[^\s]+$/.test(raw))return null;
 const hit=imagePath.exec(raw);
 if(!hit||kind&&hit[1]!==kind||!scratchID(Number(hit[2]))||hit[1]==='thumbnails'&&project!==undefined&&Number(hit[2])!==project)return null;
 return raw;
}
export function scratchImageURL(raw){
 const path=scratchImagePath(raw);
 return path?NE_API_ORIGIN+path:null;
}
