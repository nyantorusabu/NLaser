// Recording is opt-in, happens during a replay (not the real attempt), and only
// observes the actual music and hit-sound starts on the game's own buses.
import {canEncode,encodeReplay} from './replay-webcodecs.mjs';
export const REPLAY_HEIGHTS=Object.freeze([360,720,1080]);
const qualityKey='nelaser-replay-webm-height-v1';
const abortError=()=>new DOMException('動画の書き出しをキャンセルしました。','AbortError');
const unsupported=()=>new DOMException('このブラウザーでは音声付きWebMを書き出せません。','NotSupportedError');
const validHeight=v=>REPLAY_HEIGHTS.includes(Number(v));
export function getReplayHeight(){
 try{const v=Number(localStorage.getItem(qualityKey));if(validHeight(v))return v;}catch{}
 return 360;
}
export function setReplayHeight(value){
 const v=Number(value);
 if(validHeight(v))try{localStorage.setItem(qualityKey,String(v));}catch{}
 return getReplayHeight();
}
export function bindReplayHeight(button){
 if(!button)return;
 let value=getReplayHeight();
 const show=()=>{button.textContent='リプレイ動画の画質：'+value+'p';};
 show();button.addEventListener('click',()=>{
  const next=REPLAY_HEIGHTS[(REPLAY_HEIGHTS.indexOf(value)+1)%REPLAY_HEIGHTS.length];
  try{localStorage.setItem(qualityKey,String(next));value=next;show();}
  catch{button.textContent='リプレイ動画の画質：'+value+'p（設定を保存できません）';}
 });
}
export function webmDimensions(w,h,height=360){
 if(!validHeight(height)||![w,h].every(n=>Number.isFinite(n)&&n>0))throw new RangeError('動画のサイズが無効です。');
 height=Number(height);
 const width=Math.max(2,Math.round((w/h)*height/2)*2);
 if(width>8192||width*height>8388608)throw new RangeError('画面の横幅が大きすぎます。ウィンドウの比率を変更してください。');
 return {width,height};
}
// Native encoders are allowed to choose or report a different actual format.
// Validate the header DocType (WebM, not generic Matroska or a renamed MP4).
export async function isWebM(blob){
 if(!blob?.size)return false;
 const b=new Uint8Array(await blob.slice(0,8192).arrayBuffer());
 if(b.length<8||b[0]!==0x1a||b[1]!==0x45||b[2]!==0xdf||b[3]!==0xa3)return false;
 const vint=(p,strip)=>{
  if(p>=b.length||!b[p])return null;
  let n=1,mask=128;
  while(!(b[p]&mask)){n++;mask>>=1;}
  if(n>6||p+n>b.length)return null;
  let v=strip?(b[p]&(mask-1)):b[p];for(let i=1;i<n;i++)v=v*256+b[p+i];return [v,p+n];
 };
 const size=vint(4,true);if(!size)return false;
 const end=size[0]+size[1];if(end>b.length)return false;
 for(let p=size[1];p<end;){
  const id=vint(p,false);if(!id)return false;
  const len=vint(id[1],true);if(!len||len[1]+len[0]>end)return false;
  if(id[0]===0x4282)return len[0]===4&&b[len[1]]===119&&b[len[1]+1]===101&&b[len[1]+2]===98&&b[len[1]+3]===109;
  p=len[1]+len[0];
 }
 return false;
}
export function downloadReplayWebM(blob,name='Ne-Laser-replay'){
 if(!blob?.size||!/^video\/webm(?:;|$)/i.test(blob.type))throw new TypeError('WebM動画がありません。');
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 try{
  const base=String(name).replace(/\.webm$/i,'').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').trim().slice(0,100)||'Ne-Laser-replay';
  a.href=url;a.download=base+'.webm';a.style.display='none';document.body.append(a);a.click();
 }finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),30_000);}
}
export async function startReplayWebM({canvas,audioContext,audioOutputs,effectsBus,height=360,signal,manualFrames=false,onProgress}){
 if(signal?.aborted)throw abortError();
 if(!canvas?.ownerDocument?.defaultView||!audioContext)throw unsupported();
 if(audioContext.state!=='running')throw new Error('音声の準備ができていません。もう一度お試しください。');
 if(!Array.isArray(audioOutputs)||audioOutputs.length!==2||audioOutputs[0]===audioOutputs[1]||
     audioOutputs.some(n=>!n||n.context!==audioContext||typeof n.connect!=='function'))throw new Error('楽曲とヒット音の両方が必要です。');
 // Convert the user-visible aspect to an even codec size exactly once.
 // Rounding the backing store first turns 393:800 at 1080p into 532, not 530.
 const css=canvas.clientWidth>0&&canvas.clientHeight>0;
 const {width,height:outH}=webmDimensions(css?canvas.clientWidth:canvas.width,css?canvas.clientHeight:canvas.height,height);
 // A native captureStream+MediaRecorder prototype intermittently lost the last
 // play frames despite successful onstop and contained no reliable duration.
 // Do not silently fall back to that lossy path or output renamed MP4.
 if(!await canEncode(audioContext,width,outH))throw unsupported();
 return encodeReplay({canvas,audioContext,audioOutputs,effectsBus,height:outH,width,signal,manualFrames,onProgress});
}

// The host owns deterministic replay and receives the same lifecycle as a
// normal viewer. No score submission, input sampling or simulation lives here.
export function exportReplayWebM(record,{startReplay,signal,filename='Ne-Laser-replay',onReady,onProgress}={}){
 return new Promise((resolve,reject)=>{
  if(!record||typeof startReplay!=='function'){reject(new TypeError('リプレイがありません。'));return;}
  if(signal?.aborted){reject(abortError());return;}
  let session,settled=false;const jobAbort=new AbortController();
  function end(error,value){
   if(settled)return;settled=true;signal?.removeEventListener('abort',abort);
   if(error){jobAbort.abort(error);session?.cancel();reject(error);}else resolve(value);
  }
  function abort(){end(abortError());}
  signal?.addEventListener('abort',abort,{once:true});
  const hooks={
   signal:jobAbort.signal,captureHeight:getReplayHeight(),
   waitFrame(){return session.ready();},
   onFrame(time){session?.frame?.(time);},
   onSound(event){session?.music(event);},
   async beforeStart({canvas,audioContext,audioOutputs,effectsBus,hasAudio}){
    if(settled)throw abortError();
    if(hasAudio!==true)throw new Error('リプレイの音源を読み込めませんでした。');
    session=await startReplayWebM({canvas,audioContext,audioOutputs,effectsBus,height:hooks.captureHeight,signal:jobAbort.signal,manualFrames:true,onProgress});
    if(settled){session.cancel();throw abortError();}
    session.done.catch(e=>end(e));
   },
   onEnd(){
    if(settled)return;
    if(!session){end(new Error('録画が開始されていません。'));return;}
    session.finish().then(async result=>{
     if(settled)return;
     if(!await isWebM(result.blob))throw unsupported();
     if(settled)return;
     if(onReady)await onReady({...result,filename});else downloadReplayWebM(result.blob,filename);
     end(null,result);
    }).catch(e=>end(e));
   },
   onAbort(error){end(error?.name?error:abortError());},
  };
  try{Promise.resolve(startReplay(record,hooks)).then(v=>{if(v===false)end(new Error('リプレイを開始できませんでした。'));},e=>end(e));}
  catch(e){end(e);}
 });
}
