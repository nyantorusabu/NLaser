// Small WebM writer for exactly VP8 + Opus, no arbitrary tracks or metadata.
// All timestamps are measured on the same Web Audio sample clock. Emit split
// clusters (signed relative timestamps) and seek cues indexed to VP8 keyframes.
const utf=new TextEncoder(),bytes=(...v)=>new Uint8Array(v);
const num=n=>{
 if(!Number.isSafeInteger(n)||n<0)throw new RangeError('Invalid EBML integer');
 let s=[];do{s.unshift(n%256);n=Math.floor(n/256);}while(n);return new Uint8Array(s);
};
const id=n=>num(n);
function size(n){
 let k=1;while(n>=(2**(7*k)-1))k++;
 const r=new Uint8Array(k);for(let i=k-1;i>=0;i--){r[i]=n%256;n=Math.floor(n/256);}r[0]|=1<<(8-k);return r;
}
const piece=(tag,data)=>{const part=new Blob(Array.isArray(data)?data:[data]);return new Blob([id(tag),size(part.size),part]);};
const u=(tag,n)=>piece(tag,num(n)),s=(tag,str)=>piece(tag,utf.encode(str));
function f(tag,d){const b=new ArrayBuffer(8);new DataView(b).setFloat64(0,d);return piece(tag,b);}
function opusHeader(ch){
 return bytes(79,112,117,115,72,101,97,100,1,ch,0,0,128,187,0,0,0,0,0);
}
export function muxReplayWebM({video,audio,width,height,sampleRate,channels,durationUs,decoderConfig}){
 if(!video.length||!audio.length||!video[0].key)throw Error('音声または映像をエンコードできませんでした。');
 const hdr=piece(0x1a45dfa3,[u(0x4286,1),u(0x42f7,1),u(0x42f2,4),u(0x42f3,8),s(0x4282,'webm'),u(0x4287,4),u(0x4285,2)]);
 const info=piece(0x1549a966,[u(0x2ad7b1,1000000),s(0x4d80,'Ne:Laser'),s(0x5741,'Ne:Laser'),f(0x4489,durationUs/1000)]);
 const codec=decoderConfig||opusHeader(channels);
 const delayNs=Math.round((codec[10]+256*codec[11])/48000*1e9);
 const tracks=piece(0x1654ae6b,[
  piece(0xae,[u(0xd7,1),u(0x73c5,1),u(0x83,1),u(0x9c,0),s(0x86,'V_VP8'),piece(0xe0,[u(0xb0,width),u(0xba,height)])]),
  piece(0xae,[u(0xd7,2),u(0x73c5,2),u(0x83,2),u(0x9c,0),s(0x86,'A_OPUS'),piece(0x63a2,codec),u(0x56aa,delayNs),u(0x56bb,80000000),piece(0xe1,[f(0xb5,sampleRate),u(0x9f,channels)])]),
 ]);
 const packets=[...video,...audio].sort((a,b)=>a.t-b.t||a.track-b.track);
 let chunks=[],parts=[],cues=[],base=0,cued=false,position=info.size+tracks.size;
 function flush(){
  if(!parts.length)return;
  const c=piece(0x1f43b675,[u(0xe7,base),...parts]);chunks.push(c);
  if(cued)cues.push(piece(0xbb,[u(0xb3,base),piece(0xb7,[u(0xf7,1),u(0xf1,position)])]));
  position+=c.size;parts=[];cued=false;
 }
 for(const p of packets){
  const ms=Math.max(0,Math.round(p.t/1000));
  if(!parts.length||ms-base>=30000||p.track===1&&p.key&&ms>base){flush();base=ms;}
  const rel=ms-base;
  parts.push(piece(0xa3,[bytes(0x80|p.track,rel>>8,rel&255,p.key?128:0),p.data]));
  if(p.track===1&&p.key)cued=true;
 }
 flush();
 return new Blob([hdr,piece(0x18538067,[info,tracks,...chunks,piece(0x1c53bb6b,cues)])],{type:'video/webm'});
}
