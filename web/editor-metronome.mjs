import {tempoBeatSpanMs} from './playback-clock.mjs';

// Metronome plan for the editor preview (pure, node-testable). The plan
// lists every click from the preview's starting beat until the recording
// runs out, with its offset from the preview start in seconds. The
// accent is every fourth beat — the editor assumes 4/4 here, which is a
// design choice, not something taken from the original.
export function metronomePlan(bpm,tempo,startBeat,durationSec){
 const plan=[];
 if(!(durationSec>0))return plan;
 const startMs=tempoBeatSpanMs(bpm,tempo,0,Math.max(0,startBeat));
 let beat=Math.ceil(Math.max(0,startBeat));
 for(;;){
  const offsetSec=(tempoBeatSpanMs(bpm,tempo,0,beat)-startMs)/1000;
  if(offsetSec>=durationSec)break;
  plan.push({beat,offsetSec,accent:beat%4===0});
  beat++;
  if(plan.length>100000)break;
 }
 return plan;
}
