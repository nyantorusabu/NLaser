import {tempoBeatSpanMs} from './playback-clock.mjs';

// Waveform helpers for the editor (pure, node-testable). The editor draws
// the recording's waveform as a faint vertical strip down the grid: time
// runs along the beat axis, amplitude across the lanes.

// Max-absolute amplitude per bucket, 0..1. channelData is one channel of
// decoded audio; buckets is how many columns the editor draws.
export function waveformPeaks(channelData,buckets=256){
 const peaks=new Array(Math.max(1,buckets)).fill(0);
 if(!channelData?.length)return peaks;
 const per=channelData.length/peaks.length;
 for(let b=0;b<peaks.length;b++){
  const start=Math.floor(b*per),end=Math.max(start+1,Math.floor((b+1)*per));
  let max=0;
  for(let i=start;i<end&&i<channelData.length;i++){
   const v=Math.abs(channelData[i]);
   if(v>max)max=v;
  }
  peaks[b]=Math.min(1,max);
 }
 return peaks;
}

// Milliseconds from beat 0 (the chart's beat clock), built on the same
// piecewise-constant BPM span the playback clock uses. Negative beats
// give negative spans, so the chart offset can be added on top.
export function beatToMs(bpm,tempo,beat){
 if(!(beat>=0))return -tempoBeatSpanMs(bpm,tempo,beat,-beat);
 return tempoBeatSpanMs(bpm,tempo,0,beat);
}

// Which peak bucket a recording time (seconds) falls in, or -1 when the
// time is outside the recording.
export function waveformBucketAt(peaks,durationSec,timeSec){
 if(!peaks?.length||!(durationSec>0))return -1;
 const bucket=Math.floor(timeSec/durationSec*peaks.length);
 return bucket>=0&&bucket<peaks.length?bucket:-1;
}

// ---- Audio loading / failure states (new P0, InferHub missing #6) -----
// The chart stays editable whatever happens to the audio: a failed
// waveform never blocks editing, it only falls back to no-waveform.
// States: idle → loading → ready | unavailable (retry → loading).
export const AUDIO_LOAD_STATES=Object.freeze(['idle','loading','ready','unavailable']);
export function createAudioLoadState(){
 return {status:'idle',progress:0,error:null};
}
export function nextAudioLoadState(state,event){
 const s={...(state??createAudioLoadState())};
 if(!event||typeof event!=='object')return s;
 if(event.type==='start')return {status:'loading',progress:0,error:null};
 if(event.type==='progress')return s.status==='loading'?{...s,progress:Math.max(0,Math.min(1,Number(event.progress)||0))}:s;
 if(event.type==='ready')return {status:'ready',progress:1,error:null};
 if(event.type==='fail')return {status:'unavailable',progress:0,error:String(event.error||'音源を読み込めませんでした。')};
 if(event.type==='retry')return {status:'loading',progress:0,error:null};
 if(event.type==='clear')return createAudioLoadState();
 return s;
}
export function audioLoadLabel(state){
 if(!state||state.status==='idle')return '音源なし';
 if(state.status==='loading')return state.progress>0?`音源を読み込み中… ${Math.round(state.progress*100)}%`:'音源を読み込み中…';
 if(state.status==='ready')return '音源あり';
 return state.error||'音源を利用できません';
}

// Waveform display (delta 12, §H4): opacity 0 hides the waveform
// entirely (toggleable); 1 is the faint strip as drawn today (alpha
// 0.15). The slider in the More sheet sets this 0..1 value.
export function clampWaveformOpacity(value,fallback=1){
 const n=Number(value);
 return Number.isFinite(n)?Math.max(0,Math.min(1,n)):fallback;
}
export function waveformAlpha(opacity){
 return clampWaveformOpacity(opacity,1)*0.15;
}

// Zoom window for the timing sheet's offset-drag waveform (refined
// delta 6): at zoom 1 the whole recording shows; at zoom 2/4 the
// window is duration/zoom wide, centred on the first-beat marker, so
// the marker can be dragged onto a peak precisely. Pinch-zoom is not
// feasible inside the sheet, so this is the +/− zoom control instead.
export function waveformZoomWindow({durationSec,centerSec,zoom=1}={}){
 const duration=Math.max(0,Number(durationSec)||0);
 if(!(duration>0))return {startSec:0,endSec:0};
 const z=Math.max(1,Math.min(8,Number(zoom)||1));
 const width=duration/z;
 const center=Math.max(0,Math.min(duration,Number(centerSec)||0));
 const start=Math.max(0,Math.min(duration-width,center-width/2));
 return {startSec:start,endSec:start+width};
}
