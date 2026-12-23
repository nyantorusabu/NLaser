// Chart checker for the editor (pure, node-testable). The stage runs it
// and opens the check sheet with the findings; the sheet jumps to an
// issue with the stage's jumpToBeat. Beats are truth: a note is unsnapped
// when its beat is not on the current snap divisor grid.
import {beatToMs} from './editor-waveform.mjs';

const EPS=1e-6;
const onGrid=(beat,divide)=>Math.abs(beat*divide-Math.round(beat*divide))<1e-6;

// Beat at which the recording ends, from its duration in seconds. The
// chart offset shifts the recording against beat 0; tempo events make
// the beat clock piecewise, so the end beat is found by bisection on
// the same beatToMs the playback clock uses. Null when there is no
// usable duration.
export function audioEndBeat(chart,durationSec){
 const bpm=Number(chart?.bpm)||120;
 const tempo=Array.isArray(chart?.tempo)?chart.tempo:[];
 const offset=Number(chart?.offset)||0;
 if(!(durationSec>0))return null;
 const targetMs=durationSec*1000-offset;
 if(targetMs<=0)return 0;
 let lo=0,hi=1;
 while(beatToMs(bpm,tempo,hi)<targetMs&&hi<100000)hi*=2;
 for(let i=0;i<60;i++){
  const mid=(lo+hi)/2;
  if(beatToMs(bpm,tempo,mid)<targetMs)lo=mid;else hi=mid;
 }
 return lo;
}

// Pure: checkChart(chart, audioInfo, divide) -> findings.
// audioInfo is {durationSec} or null (no recording: the beyond-audio
// check is skipped). divide defaults to 1/4. Each finding is
// {beat, lane, kind, message}; kind is one of 'unsnapped' | 'duplicate' |
// 'zero-hold' | 'beyond-audio'. A zero-length hold is a note whose
// stored length is negative; a tap (height 0) is not a hold and is
// never flagged, and a linked tap is a slide, not a hold.
export function checkChart(chart,audioInfo={},divide=4){
 const findings=[];
 if(!chart||!Array.isArray(chart.notes))return findings;
 const div=Math.max(1,Math.min(16,Math.round(Number(divide)||4)));
 const seen=new Map();
 for(const note of chart.notes){
  if(!note||!Number.isFinite(note.beat)||!Number.isFinite(note.lane))continue;
  if(!onGrid(note.beat,div)){
   findings.push({beat:note.beat,lane:note.lane,kind:'unsnapped',
    message:`${note.beat}拍は 1/${div} のグリッドにありません`});
  }
  const key=note.lane+'@'+note.beat;
  if(seen.has(key)){
   findings.push({beat:note.beat,lane:note.lane,kind:'duplicate',
    message:`${note.beat}拍 ${note.lane}レーンにノーツが重なっています`});
  }else seen.set(key,note);
  if(Number.isFinite(note.height)&&note.height<0){
   findings.push({beat:note.beat,lane:note.lane,kind:'zero-hold',
    message:`${note.beat}拍のホールドの長さが負です`});
  }
 }
 const endBeat=audioEndBeat(chart,Number(audioInfo?.durationSec));
 if(endBeat!=null){
  for(const note of chart.notes){
   if(!note||!Number.isFinite(note.beat))continue;
   if(note.beat>endBeat+EPS){
    findings.push({beat:note.beat,lane:note.lane,kind:'beyond-audio',
     message:`${note.beat}拍は音源の終わり（約${Math.round(endBeat*100)/100}拍）を超えています`});
   }
  }
 }
 findings.sort((a,b)=>a.beat-b.beat||a.lane-b.lane);
 return findings;
}
