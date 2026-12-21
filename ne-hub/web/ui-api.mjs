export {SCOREBOARDS as BOARDS} from './scoreboard-client.mjs';
import {validRankedChartId} from './score-submission.mjs';
import {versionOk} from './versions.mjs';
export const CATALOG='/api/hub/catalog',SESSION='/api/hub/session';
export const formats={map:['rlmap','rlpack','ndnt'],plugin:['js']};
export const sources={ndnt:'NODENOTE',rlpack:'Ne:Laser',rlmap:'Ne:Laser',js:'Plugin'};
export const fmt=n=>new Intl.NumberFormat('ja-JP').format(n);
export const timeCode=ms=>{let s=Math.max(0,Math.floor(ms/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
export const seg=s=>encodeURIComponent(String(s));
export const boardId=validRankedChartId;
export const itemId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
export const subId=s=>/^[1-9]\d{0,15}$/.test(String(s))&&Number.isSafeInteger(Number(s));
export function query(path,values){const qs=new URLSearchParams();for(const [k,v] of Object.entries(values))if(v!==null&&v!==undefined&&v!=='')qs.set(k,String(v));return qs.size?path+'?'+qs:path;}
export class ApiError extends Error{constructor(status,code){super(code);this.status=status;this.code=code;}}
export async function read(path,init={},send=fetch){
 const resp=await send(path,{...init,credentials:'same-origin',redirect:'error',headers:{'Accept':'application/json',...init.headers}});
 if(!resp.headers.get('content-type')?.toLowerCase().includes('application/json'))throw new ApiError(resp.status===403?403:503,'API_NOT_CONNECTED');
 let body;try{body=await resp.json();}catch{throw new ApiError(502,'BAD_RESPONSE');}
 if(!resp.ok)throw new ApiError(resp.status,body?.error?.code||body?.code||'UNKNOWN');return body;
}
export function errorText(e){
 if(e?.name==='AbortError')return ['中断しました','もう一度お試しください。'];
 if(e?.code==='board_unavailable')return ['スコアサービスに接続できません','公開スコアを取得できていません。しばらくしてから再試行してください。'];
 if(e?.code==='NDNT_VIDEO_ID')return ['YouTube 動画を確認できません','指定した動画の URL または ID を確認してください。'];
 if(e?.code==='NDNT_AUDIO_NOT_APPROVED')return ['楽曲の取得が許可されていません','取得・同梱・配布が許可された公開楽曲を指定してください。'];
 if(e?.code==='NDNT_AUDIO_UNAVAILABLE'||e?.code==='NDNT_AUDIO_INVALID'||e?.code==='NDNT_AUDIO_TOO_SHORT')return ['楽曲を準備できませんでした','この版は未提出です。公開状況と動画が譜面に対応しているか確認してください。'];
 if(e?.code==='NDNT_AUDIO_BUSY'||e?.code==='NDNT_AUDIO_TIMEOUT')return ['楽曲の準備が完了しませんでした','この版は未提出です。しばらくしてからもう一度お試しください。'];
 if(e?.code==='AUTH_UNAVAILABLE')return ['アカウント連携が未接続です','Nyaitter の認証サービスが利用できるまで、投稿と評価はできません。'];
 if(e?.code==='STORAGE_UNAVAILABLE')return ['ストレージに接続できません','NyaitterUserStorage の容量やファイルを読み書きできません。'];
 if(e?.code==='not_configured'||e?.code==='API_NOT_CONNECTED')return ['サービス未接続','Ne:Server に接続できません。接続後にもう一度お試しください。'];
 if(e?.status===401)return ['ログインが必要です','連携済みの Nyaitter アカウントでログインしてください。'];
 if(e?.status===403)return ['この操作は許可されていません','アカウントや公開範囲を確認してください。'];
 if(e?.status===404)return ['見つかりません','非公開、または取り下げられた可能性があります。'];
 if(e?.status===413)return ['ファイルが大きすぎます','容量を減らしてから選び直してください。'];
 if(e?.status===429)return ['操作が集中しています','少し待ってから、もう一度お試しください。'];
 if(e?.status===415||e?.status===422||e?.status===400)return ['内容を受け付けられません','ファイル形式・中身・必須項目を確認してください。'];
 return ['読み書きできませんでした','接続を確認して、もう一度お試しください。'];
}
export function route(hash){
 const [path,qs='']=String(hash).replace(/^#\/?/,'').split('?'), p=path.split('/');try{for(let i=0;i<p.length;i++)p[i]=decodeURIComponent(p[i]);}catch{return {tab:'scores',page:'missing'};}
 const [tab='scores',action,id,play]=p;const q=new URLSearchParams(qs);
 if(!path)return {tab:'scores',page:'boards'};
 if(tab==='scores'&&p.length===1)return {tab,page:'boards'};
 if(tab==='scores'&&action==='board'&&boardId(id)&&(p.length===3||(p.length===4&&subId(play))))return {tab,page:p.length===4?'replay':'entries',id,play};
 if(tab==='maps'||tab==='plugins'){
   const kind=tab==='maps'?'map':'plugin';
   if(p.length===1)return {tab,kind,page:'catalog',q:(q.get('q')||'').slice(0,120),format:formats[kind].includes(q.get('format'))?q.get('format'):''};
   if(action==='upload'&&p.length===2)return {tab,kind,page:'upload'};
   if(action==='item'&&itemId(id)&&p.length===3)return {tab,kind,page:'item',id};
   if(action==='item'&&itemId(id)&&p.length===5&&p[3]==='v'&&versionOk(p[4]))return {tab,kind,page:'item',id,ver:p[4]};
   if(action==='item'&&itemId(id)&&p.length===4&&p[3]==='update')return {tab,kind,page:'upload',id};
 }
 return {tab:'scores',page:'missing'};
}
