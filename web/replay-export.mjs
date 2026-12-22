// Settings and timeline helpers for the fast replay video export.
// Aspect/quality choose the off-screen render size; HUD groups toggle the
// painted overlays; audio events reuse the same source schedule as playback.
import {webmDimensions,REPLAY_HEIGHTS} from './replay-webm.mjs';
import {skipIntroStart,playbackTimeMs} from './playback-clock.mjs';
import {replayAudioPlan} from './replay-audio-render.mjs';
import {defaultSfxOffsetMs} from './sfx.mjs';

export const REPLAY_ASPECTS=Object.freeze(['4:3','16:9','9:16','screen']);
export const REPLAY_ASPECT_LABELS=Object.freeze({'4:3':'4:3','16:9':'16:9','9:16':'9:16',screen:'現在画面'});
export const REPLAY_HUD_GROUPS=Object.freeze([
 {id:'titleDifficulty',label:'曲名・難易度'},
 {id:'scoreCombo',label:'スコア・コンボ'},
 {id:'justPercent',label:'Just%'},
 {id:'keyGuide',label:'キーガイド'},
 {id:'timingBar',label:'タイミングバー'},
]);
export const REPLAY_QUALITY_LABELS=Object.freeze({360:'軽量 360p',720:'標準 720p',1080:'高画質 1080p'});
const key='nelaser-replay-export-v1';
const even=n=>Math.max(2,Math.round(n/2)*2);

export function normalizeReplayExport(value){
 const aspect=REPLAY_ASPECTS.includes(value?.aspect)?value.aspect:'4:3';
 const hud={};
 for(const group of REPLAY_HUD_GROUPS)hud[group.id]=Boolean(value?.hud?.[group.id]??true);
 return {aspect,hud};
}
export function readReplayExportPrefs(storage){
 try{return normalizeReplayExport(JSON.parse((storage??globalThis.localStorage)?.getItem(key)??'null'));}
 catch{return normalizeReplayExport(null);}
}
export function writeReplayExportPrefs(prefs,storage){
 const value=normalizeReplayExport(prefs);
 try{(storage??globalThis.localStorage)?.setItem(key,JSON.stringify(value));}catch{}
 return value;
}

// Aspect ratio plus quality height → exact even codec dimensions and the HUD
// layout mode used for that frame. The default 4:3 keeps the authored stage;
// wide/tall frames use the Full viewport layout.
export function replayExportFrame({aspect='4:3',quality=360,currentWidth=480,currentHeight=360,screenMode='native'}={}){
 const height=REPLAY_HEIGHTS.includes(Number(quality))?Number(quality):360;
 const cw=Number.isFinite(currentWidth)&&currentWidth>0?currentWidth:480;
 const ch=Number.isFinite(currentHeight)&&currentHeight>0?currentHeight:360;
 if(aspect==='16:9')return {width:even(height*16/9),height,mode:'native',aspect,quality:height};
 if(aspect==='9:16')return {width:height,height:even(height*16/9),mode:'native',aspect,quality:height};
 if(aspect==='screen'){
  const size=webmDimensions(cw,ch,height);
  return {width:size.width,height:size.height,mode:screenMode==='scratch'?'scratch':'native',aspect,quality:height};
 }
 return {width:even(height*4/3),height,mode:'scratch',aspect:'4:3',quality:height};
}
export function replayExportFrameLabel({width,height,quality}){
 return width+'×'+height+' / '+(REPLAY_QUALITY_LABELS[quality]??quality+'p');
}

// Virtual export clock: epoch 0, same four-second preroll / skip / offset
// arithmetic as a live replay, with no real AudioContext playback.
export function replayExportTimeline({replay,chart,audioDurationMs=Infinity}){
 const clock=skipIntroStart(0,chart.offset,replay.options.skipMs,true,audioDurationMs);
 return {clock,skipMs:clock.skipMs>0?clock.skipMs:0,inputOffsetMs:replay.options.inputOffsetMs,sfxOffsetMs:replay.options.sfxOffsetMs};
}
export function replayExportJudgementTime(timeline,audioContextSeconds){
 return playbackTimeMs(audioContextSeconds,timeline.clock.audioOrigin,timeline.inputOffsetMs);
}
// Build the same scheduled music + hit-note events the live replay sends to
// the recorder, so OfflineAudioContext renders the identical soundtrack.
export function replayExportAudioPlan({replay,chart,buffer,noteTimes,hitBuffer,musicGain,sfxGain,audioDurationMs=Infinity}){
 const timeline=replayExportTimeline({replay,chart,audioDurationMs});
 const {clock,skipMs,sfxOffsetMs}=timeline;
 const plan=replayAudioPlan(0);
 plan.music({buffer,when:clock.startAt,epoch:0,offset:clock.audioStartMs/1000,gain:musicGain});
 if(sfxGain>0){
  if(!hitBuffer)throw new Error('ヒット音を読み込めませんでした。');
  const fromMs=skipMs>0?chart.offset+skipMs:0;
  const offsetMs=defaultSfxOffsetMs+sfxOffsetMs;
  const times=[...new Set((noteTimes??[]).filter(t=>Number.isFinite(t)&&t>=fromMs))].sort((a,b)=>a-b);
  for(const time of times)plan.effect({buffer:hitBuffer,when:clock.audioOrigin+(time+offsetMs)/1000,offset:0,gain:sfxGain});
 }
 return {timeline,plan};
}
