// Scratch 2.17 used four wall-clock seconds before the chart target. Ne:Laser
// keeps that fixed preroll for starts; only resume from pause counts four
// musical beats. No Scratch-style pitch fast-forward.
export const RELASER_PREROLL_SECONDS = 4;
const SCHEDULE_AHEAD_SECONDS = .2;

// Resume from pause counts in four beats at the paused position's BPM.
export const LEAD_IN_BEATS = 4;
// Safety bounds for extreme BPM values: 4 beats at 240 BPM is 1 s and at
// 30 BPM is 8 s, so BPM outside [30, 240] still gets a usable count-in
// instead of collapsing to instantaneous playback or stalling for 24 s.
export const MIN_LEAD_IN_MS = 1000;
export const MAX_LEAD_IN_MS = 8000;
export const FALLBACK_BPM = 120;

const finiteBpm = value => {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : null;
};

function tempoEvents(tempo) {
  const events = [];
  if (Array.isArray(tempo)) {
    for (const row of tempo) {
      if (!Array.isArray(row) || row.length < 2) continue;
      const at = Number(row[0]);
      const value = finiteBpm(row[1]);
      if (Number.isFinite(at) && value !== null) events.push([at, value]);
    }
  }
  events.sort((a, b) => a[0] - b[0]);
  return events;
}

// Effective chart BPM at `beat` using the same marker semantics as the sorted
// WASM tempo markers: a marker at beat b applies from b onward, and the
// initial chart BPM applies before the first marker.
export function bpmAtBeat(bpm, tempo = [], beat = 0) {
  let value = finiteBpm(bpm) ?? FALLBACK_BPM;
  const at = Number.isFinite(Number(beat)) ? Number(beat) : 0;
  for (const [markerBeat, markerBpm] of tempoEvents(tempo)) {
    if (markerBeat <= at) value = markerBpm;
    else break;
  }
  return value;
}

// Duration of `beats` chart beats starting at `fromBeat`, integrating the
// authored tempo map (piecewise-constant BPM, the same clock as WASM).
export function tempoBeatSpanMs(bpm, tempo = [], fromBeat = 0, beats = LEAD_IN_BEATS) {
  const count = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  if (count === 0) return 0;
  const base = finiteBpm(bpm) ?? FALLBACK_BPM;
  const events = tempoEvents(tempo);
  const bpmAt = beat => {
    let value = base;
    for (const [markerBeat, markerBpm] of events) {
      if (markerBeat <= beat) value = markerBpm;
      else break;
    }
    return value;
  };
  const start = Number.isFinite(Number(fromBeat)) ? Number(fromBeat) : 0;
  const end = start + count;
  const points = [start];
  for (const [markerBeat] of events) if (markerBeat > start && markerBeat < end) points.push(markerBeat);
  points.push(end);
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += (points[i] - points[i - 1]) * 60000 / bpmAt(points[i - 1]);
  }
  return total;
}

// Precompute marker times once per preview. Chart time zero is beat zero,
// including when the first BPM change precedes the recording.
export function createBeatClock(bpm,tempo=[]){
 const events=tempoEvents(tempo);
 const initial=finiteBpm(bpm)??FALLBACK_BPM;
 let beat=Math.min(0,events[0]?.[0]??0),time=0,rate=initial;
 const segments=[{beat,time,rate}];
 for(const [at,next] of events){
  time+=(at-beat)*60000/rate;
  beat=at;rate=next;
  segments.push({beat,time,rate});
 }
 const zero=segments.findLast(s=>s.beat<=0);
 const origin=zero.time-zero.beat*60000/zero.rate;
 return (ms,{min=-10000,max=10000}={})=>{
  if(!Number.isFinite(Number(ms)))return 0;
  const target=origin+Number(ms);
  let lo=0,hi=segments.length;
  while(lo+1<hi){
   const mid=Math.floor((lo+hi)/2);
   if(segments[mid].time<=target)lo=mid;else hi=mid;
  }
  const s=segments[lo];
  return Math.max(min,Math.min(max,s.beat+(target-s.time)*s.rate/60000));
 };
}
export function beatAtTempoMs(bpm,tempo=[],ms=0,bounds){
 return createBeatClock(bpm,tempo)(ms,bounds);
}

// Duration of `beats` chart beats ending at beat 0 (kept for the tempo-clock
// agreement tests with WASM beat_time(0) - beat_time(-beats)).
export function tempoLeadInMs(bpm, tempo = [], beats = LEAD_IN_BEATS) {
  const count = Number.isFinite(beats) ? Math.max(0, beats) : 0;
  return tempoBeatSpanMs(bpm, tempo, -count, count);
}

// Four-beat resume count-in at `beat`, bounded to a usable preparation time.
export function resumeLeadInMs(bpm, tempo = [], beat = 0, beats = LEAD_IN_BEATS, { min = MIN_LEAD_IN_MS, max = MAX_LEAD_IN_MS } = {}) {
  const raw = tempoBeatSpanMs(bpm, tempo, beat, beats);
  if (!Number.isFinite(raw)) {
    const fallback = beats * 60000 / FALLBACK_BPM;
    return Math.min(max, Math.max(min, fallback));
  }
  return Math.min(max, Math.max(min, raw));
}

// Resume from pause uses four beats at the paused position's BPM.
export function leadInMs(bpm, tempo = [], beats = LEAD_IN_BEATS, options = {}) {
  return resumeLeadInMs(bpm, tempo, 0, beats, options);
}

// Keep the visual pips and audible cues on the same tempo marker boundaries.
export function resumeCountInPlan(bpm,tempo=[],beat=0){
  const totalMs=resumeLeadInMs(bpm,tempo,beat),raw=tempoBeatSpanMs(bpm,tempo,beat);
  const cueMs=Array.from({length:LEAD_IN_BEATS},(_,i)=>
    Number.isFinite(raw)&&raw>0?tempoBeatSpanMs(bpm,tempo,beat,i)*totalMs/raw:i*totalMs/LEAD_IN_BEATS);
  return {totalMs,cueMs};
}

// Music, note times and scheduled hit sounds use one audio-zero origin.
// Authored offset stays separate from both input calibration and SFX offset.
// Imported starts always reach the chart target (beat 0 or the SKIP target)
// four seconds after the context epoch, independent of BPM and tempo changes.
export function skipIntroStart(contextTime, chartOffsetMs, skipMs, imported = true, audioDurationMs = Infinity) {
  const offset = Number.isFinite(Number(chartOffsetMs)) ? Number(chartOffsetMs) : 0;
  const requested = Number.isFinite(Number(skipMs)) ? Math.max(0, Number(skipMs)) : 0;
  const duration = Number.isFinite(Number(audioDurationMs)) && audioDurationMs > 0 ? Number(audioDurationMs) : Infinity;
  const skip=imported&&requested>0&&offset+requested<=duration?requested:0;
  const targetAudioMs=offset+skip;
  // Early audio or the skipped passage occupies part of the four seconds. For
  // normal Play always start the recording at sample zero, never cut an intro
  // just because the chart puts beat 0 further into the audio.
  const audioStartMs=imported&&skip?Math.max(0,targetAudioMs-(RELASER_PREROLL_SECONDS-SCHEDULE_AHEAD_SECONDS)*1000):0;
  const startAt=imported
    ? contextTime+Math.max(SCHEDULE_AHEAD_SECONDS,RELASER_PREROLL_SECONDS-targetAudioMs/1000)
    : contextTime+SCHEDULE_AHEAD_SECONDS;
  return {startAt,audioStartMs,audioOrigin:startAt-audioStartMs/1000,skipMs:skip,
    prepareMs:imported?RELASER_PREROLL_SECONDS*1000:SCHEDULE_AHEAD_SECONDS*1000};
}

export function playbackTimeMs(adjustedContextTime, musicStart, inputOffsetMs) {
  return (adjustedContextTime - musicStart) * 1000 - inputOffsetMs;
}

// Original Scratch %PLAYER.fadein.ms and PLAYER.drawUI() record a linear
// white-to-clear veil, independent of the song offset / input offset.
export function playEntryOpacity(elapsedSeconds) {
  const progress = Math.max(0, Math.min(1, elapsedSeconds / .375));
  return Math.floor(255 * (1 - progress)) / 255;
}

// Output correlation may be absent or use a different epoch (observed WPE).
// In either case use the same native AudioContext clock, never an invented timer.
// Performance timestamps far in the future cannot identify a sample already presented.
export function presentedContextTime(contextNow,performanceNow,timestamp){
 const rendered=Number.isFinite(contextNow)&&contextNow>=0?contextNow:0;
 const {contextTime,performanceTime}=timestamp??{};
 if(!Number.isFinite(contextTime)||contextTime<=0||contextTime>rendered||
    !Number.isFinite(performanceTime)||performanceTime<=0||!Number.isFinite(performanceNow))return rendered;
 const age=performanceNow-performanceTime;
 if(age< -50||age>10_000)return rendered;
 return Math.max(0,Math.min(rendered,contextTime+age/1000));
}

// First actual input note on the judge's authored clock. No hit test, judgement,
// prediction from scroll distance, or beat-clock reimplementation here.
// `times` and `end` are display steps on the presented-audio timeline, so the
// judgement input calibration (`inputOffsetMs`) moves the digits with the note
// the player actually taps. The authored beat times stay recoverable by
// subtracting that offset for the hit-sound-aligned count cues.
export function firstNoteCountPlan(records,beatTime,isPlayable=()=>true,inputOffsetMs=0){
  let first;
  for(const n of records)if(Number.isFinite(n.beat)&&Number.isFinite(n.time)&&isPlayable(n)&&(!first||n.time<first.time))first=n;
  if(!first)return null;
  const authored=Array.from({length:LEAD_IN_BEATS},(_,i)=>Number(beatTime(first.beat-LEAD_IN_BEATS+i)));
  if(!authored.every((v,i)=>Number.isFinite(v)&&(i===0||authored[i-1]<v))||!(authored.at(-1)<first.time))return null;
  const offset=Number.isFinite(inputOffsetMs)?inputOffsetMs:0;
  return {times:authored.map(v=>v+offset),end:first.time+offset};
}

// Overlay the counts on the existing start timeline without moving it. Beats
// before `epoch` are dropped. Count cues use the authored beat times plus the
// same `defaultSfxOffsetMs + sfxTiming` lead as the chart's hit sounds, so the
// last count lands exactly one musical beat before the first note's hit sound.
export function initialCountSchedule(clock,plan,epoch,{sfxLeadMs=0,inputOffsetMs=0}={}){
 if(!plan)return {clock,display:null,cues:[]};
 const origin=clock.audioOrigin;
 const rawOffset=Number.isFinite(inputOffsetMs)?inputOffsetMs:0;
 const lead=Number.isFinite(sfxLeadMs)?sfxLeadMs:0;
 const steps=plan.times.map((ms,i)=>({digit:LEAD_IN_BEATS-i,when:origin+ms/1000}))
   .filter(c=>c.when>=epoch-1e-7);
 if(!steps.length)return {clock,display:null,cues:[]};
 const cues=steps.map(({digit})=>origin+(plan.times[LEAD_IN_BEATS-digit]-rawOffset+lead)/1000);
 return {clock,display:{steps,end:origin+plan.end/1000},cues};
}
export function firstCountDigit(display,at){
 if(!display||!Number.isFinite(at)||at>=display.end-1e-7)return 0;
 for(let i=display.steps.length-1;i>=0;i--)if(at>=display.steps[i].when-1e-7)return display.steps[i].digit;
 return 0;
}
