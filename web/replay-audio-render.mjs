// Slice the exact Web Audio source starts observed during replay into short
// OfflineAudioContexts. No device clock/input, full-song PCM copy, or separate
// chart→sound implementation: seek offset, actual onset and gain are recorded
// by the same music/hit scheduling paths as the normal player.
export const REPLAY_SAMPLE_RATE=48000;
const blockFrames=2*REPLAY_SAMPLE_RATE,tick=960;
const stopped=()=>new DOMException('動画の書き出しをキャンセルしました。','AbortError');
export function boundedCodecWait(promise,signal,label){
 return new Promise((r,j)=>{
  const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',cancel);};
  const cancel=()=>{cleanup();j(signal.reason||stopped());};
  const timer=setTimeout(()=>{cleanup();j(new Error(label+'が応答していません。'));},20000);
  signal.addEventListener('abort',cancel,{once:true});
  Promise.resolve(promise).then(v=>{cleanup();r(v);},e=>{cleanup();j(e);});if(signal.aborted)cancel();
 });
}
export function replayAudioPlan(epoch){
 let sealed=false,music=0,events=[];
 function append(e,kind){
  if(sealed)return;
  const {buffer,when,gain,offset=0}=e||{};
  if(!buffer||!Number.isFinite(buffer.duration)||![when,gain,offset].every(Number.isFinite)||gain<0||offset<0||offset>buffer.duration)
   throw new Error('リプレイの音声スケジュールが無効です。');
  if(events.length>=200000)throw new Error('音声イベントが多すぎます。');
  if(kind==='music')music++;
  events.push({buffer,gain,start:when-epoch,offset,end:when-epoch+buffer.duration-offset});
 }
 function finish(duration){
  sealed=true;if(music!==1||!Number.isFinite(duration)||duration<=0||duration>21600)throw new Error('楽曲の再生範囲が無効です。');
  const ordered=events.filter(e=>e.start<duration&&e.end>0&&e.gain!==0).sort((a,b)=>a.start-b.start);
  events=[];return ordered;
 }
 return {setEpoch(v){if(!Number.isFinite(v)||events.length||sealed)throw Error('録画開始時刻が無効です。');epoch=v;},music:e=>append(e,'music'),effect:e=>append(e,'effect'),finish,clear(){sealed=true;events=[];}};
}
export async function encodeSoundtrack({events,duration,encoder,signal,onProgress,Offline}){
 const rate=REPLAY_SAMPLE_RATE,length=Math.max(1,Math.ceil(duration*rate));let next=0,active=[];
 const check=()=>{if(signal.aborted)throw signal.reason||stopped();};
 const pressure=async()=>{
  check();
  if(encoder.encodeQueueSize<12)return;
  await new Promise((r,j)=>{
   const tidy=()=>{clearTimeout(id);encoder.removeEventListener('dequeue',drain);signal.removeEventListener('abort',cancel);};
   const cancel=()=>{tidy();j(signal.reason||stopped());};
   const drain=()=>{if(encoder.encodeQueueSize<12){tidy();r();}};
   const id=setTimeout(()=>{tidy();j(new Error('音声エンコーダーが応答していません。'));},15000);
   signal.addEventListener('abort',cancel,{once:true});encoder.addEventListener('dequeue',drain);
   if(signal.aborted)cancel();else drain();
  });
 };
 for(let pos=0;pos<length;pos+=blockFrames){
  check();const n=Math.min(blockFrames,length-pos),lo=pos/rate,hi=(pos+n)/rate;
  active=active.filter(e=>e.end>lo);
  while(next<events.length&&events[next].start<hi){const e=events[next++];if(e.end>lo)active.push(e);}
  if(active.length>4096)throw new Error('同時に鳴る音声が多すぎます。');
  let left=null,right=null;
  if(active.length){
   // Web Audio itself does the sample-rate conversion, speaker downmix and
   // sub-frame source offset. Keep only this 2-second stereo output buffer.
   const offline=new Offline(2,n,rate);
   for(const e of active){
    const node=offline.createBufferSource(),amp=offline.createGain();node.buffer=e.buffer;node.connect(amp);amp.gain.value=e.gain;amp.connect(offline.destination);
    const at=Math.max(lo,e.start);node.start(at-lo,e.offset+at-e.start,Math.min(hi,e.end)-at);
   }
   const out=await boundedCodecWait(offline.startRendering(),signal,'音声ミキサー');check();left=out.getChannelData(0);right=out.getChannelData(1);
  }
  for(let i=0;i<n;i+=tick){
   await pressure();const count=Math.min(tick,n-i),data=new Float32Array(count*2);
   if(left){data.set(left.subarray(i,i+count));data.set(right.subarray(i,i+count),count);}
   const frame=new AudioData({format:'f32-planar',sampleRate:rate,numberOfFrames:count,numberOfChannels:2,timestamp:Math.round((pos+i)*1e6/rate),data});
   try{encoder.encode(frame);}finally{frame.close();}
  }
  onProgress?.((pos+n)/length);
 }
 check();await boundedCodecWait(encoder.flush(),signal,'音声エンコーダー');check();
}
