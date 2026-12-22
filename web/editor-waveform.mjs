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
