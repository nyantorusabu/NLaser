import {ndntLaunchIntent} from './ndnt-launch.mjs';
import {rankSourceLabel} from './rank-source.mjs';
import {createSongRecordingProofResolver,resolvedSongRecordingDigests,validatedSongRecordingBlob,verifiedSongRecordingDigest} from './song-audio-grouping.mjs';
import {relayMapPage} from './map-relay.mjs';
import {relayRevision,verifyRelayRevision,relayMapSong,narrowParsedToSong} from './map-release-proof.mjs';
import {beginMapScore,exactScoreRevision,rankReleaseSelection} from './map-score-submission.mjs';
import {mountResultBoard} from './scoreboard-result.mjs';
import {stylePreferences,UI_STYLES} from './style-preferences.mjs';
import {editorLabel} from './editor-model.mjs';
import {playRecordKey,readPlayRecord,recordCompletedPlay} from './play-records.mjs';
import {applyReplayInputs,NOTE_REPLAY_JUDGE_VERSION,createReplayPlayer,createReplayRecorder,loadReplayJudger,replayCanSubmitScore,replayChartDigest,replayJudgementSummary,replayReachedResult,replayResultsMatch,replayTouchTargetsFit} from './replay.mjs';
import {listReplayHistory,readReplay,readReplayRetention,replayHistoryItem,storeReplay,trimReplays,writeReplayRetention} from './replay-library.mjs';
import {nextPickerSortType,pickerSongRows,pickerDifficultyRows,pickerAllMapRows,packageKey,UNPACKAGED,uiStageViewport} from './picker-stage.mjs';
import {nodeSearchMatch,drawNodeWindowFrame} from './nodenote-style.mjs';
import {createTitleMusic} from './title-music.mjs';
import {createMenuPreview} from './menu-preview.mjs';
import {collectFilterDifficulties} from './filter-model.mjs';
import {mountReplayOverlay} from './replay-overlay.mjs';
import {audioPreferences,sfxTiming} from './audio-preferences.mjs';
import {bindSfxControls,createSfxBus,createNoteCues,createResumeCues,preloadSfxBank,defaultSfxOffsetMs} from './sfx.mjs';
import {approvedAudio,isScratchSoundAsset} from './original-audio.mjs';
import {drawStageText,importedGlyphsFrom,setImportedGlyphs,loadGlyphAssets} from './glyph-stage.mjs';
import {studioProject} from './studio.mjs';
import originalIndex,* as originalCatalogue from './original-index.mjs';
import {cataloguePlan,prepareCatalogue,preparePackAudio,preparePackageAudio,packagedRecordingKey,studioGlyphPlan,prepareStudioGlyphs,titleRecording} from './prepared-assets.mjs';
import {catalogueDownloadKey,readDownloaded,rememberDownloaded} from './download-cache.mjs';
import {demo,groupSongs,parseProject,projectText,readRustLaserMap,readScratchAudio,readScratchGlyph,readNativeModMember} from './charts.mjs';
import {readPacks,savePack,saveEditorPack,putPack,readPackArchive,readPackRecording,readPackGlyphs,readSongAudio,saveSongAudio,removeSongAudio,deleteBeatmapPacks,isImportedPackId,trackPackId,packTrackIdentity} from './pack-library.mjs';
import {chartCamera} from './camera-events.mjs';
import {compileGuides,createGuideTrack} from './chart-guides.mjs';
import {chartColors} from './color-events.mjs';
import {drawResultStage,resultMotion,resultBackLayout,resultActionLayout,hitResultButton} from './result-stage.mjs';
import {loadOriginalArt} from './original-art.mjs';
import {playbackTimeMs,playEntryOpacity,LEAD_IN_BEATS,bpmAtBeat,resumeCountInPlan,firstNoteCountPlan,initialCountSchedule,firstCountDigit,skipIntroStart,tempoBeatSpanMs,presentedContextTime} from './playback-clock.mjs';
import {waveformPeaks} from './editor-waveform.mjs';
import {metronomePlan} from './editor-metronome.mjs';
import {PRACTICE_FADE_MS,PRACTICE_LABELS,cyclePracticeMode,normalizeSkipIntroSeconds,practiceFadeAlpha,practiceFailure,practiceRestartTargetMs,readPracticeMode,readSkipIntroMs,writePracticeMode,writeSkipIntroMs} from './practice-mode.mjs';
import {cameraProjection, laneX, noteEdges, authoredNoteDepth, DEFAULT_SCROLL, normalizeScrollSpeed, LANE_START, LANE_END, drawPlayHud, formatScore, judgmentLife, playHudColor, drawPlaybackProgress, drawTimingErrorBar, formatTimingErrorMs, addPlaybackJudgment, progressHover, readTimingBarPreference, writeTimingBarPreference, addTimingTick, visitAuthoredNote, visitAuthoredLink, compileDrawableLinks, visitDrawableLinks, paintNotePen, paintNotePenClamped, touchLayoutBoundaries, normalizeTouchLayout, touchContactMask, sampleTouchRearm} from './playfield.mjs';
import {MAX_EXACT_TOUCH_IDS,NOTE_TOUCH_SLOT,indexTouchChains,jointTargets,coveredProjectedLinks,pickProjectedNote,pickLinkStart,chainRelayTargets,chainRelayTargetsFrom,touchCanvasPoint,touchLineRescue} from './note-touch.mjs';
import {drawPauseButton,hitPauseButton,pauseButtonLayout,drawPauseStage,drawResumeCountIn,pauseStageLayout,pauseOptionAt,PAUSE_OPTIONS,countInState,backButtonLayout,hitBackButton,drawBackButton,resetButtonLayout,hitResetButton,drawResetButton} from './pause-stage.mjs';
import {formatJustPercent,roundJustPercent,createJustPercentTracker,JUST_PERCENT_MISS_MS,readJustDisplayPreference,writeJustDisplayPreference} from './just-percent.mjs';
import {createNyaitterAccountClient,consumeNyaitterLinkOutcome} from './nyaitter-account.mjs';
import {readReplayExportPrefs,writeReplayExportPrefs,replayExportFrame,replayExportFrameLabel,replayExportTimeline,replayExportJudgementTime,replayExportAudioPlan} from './replay-export.mjs';
import {downloadReplayWebM,isWebM,getReplayHeight,setReplayHeight} from './replay-webm.mjs';
import {createFastReplayEncoder,canEncode} from './replay-webcodecs.mjs';
import {readJudgeDisplayPrefs,writeJudgeDisplayPrefs,nextJudgeDisplayMode,judgmentFeedback,isNJust,formatJudgeErrorMs,judgementTimingText,JUDGE_DISPLAY_LABELS} from './judge-display.mjs';

const builtInPlan=cataloguePlan(originalIndex,approvedAudio);
export const bootAssetCount=6+builtInPlan.total;

export async function mountGame({modFrames,onBootStep,replayExporter,scoreboards,hubPublication}={}) {
const modLayer=modFrames===undefined?null:(await import('./play-mod-layer.mjs')).createPlayModLayer(modFrames);
// Tutorial Mod (WS5): on — the browser frame-equality gate passed (Node
// and Chromium), and the user flipped it on 2026-12-23. The session lives
// only while a chart plays, only on the `start!` chart, and a Mod error
// disables only itself, never play. HOW2 has its own flag below, still off:
// its channels are wired and tested, but its own gate has not passed yet.
// The editor "再生未対応" label is about editor Mod preview, which is
// unchanged by this flip.
const MOD_PLAY_ENABLED=true;
// HOW2 Mod (WS5 continuation): wired but off until its own gate passes.
const MOD_HOW2_ENABLED=false;
let modSession=null, how2Session=null, modPointer=null;
const el=id=>document.getElementById(id);
const canvas=el('canvas'), fieldElement=el('game-field'), screenCtx=canvas.getContext('2d',{alpha:false});
let autoPlay=false, autoMask=0, autoNotes=null;
let autoSortKey=0;
// Safe-area insets are only available through CSS env(); read them from a
// hidden probe so Canvas-drawn Full HUD rows follow the same insets as the DOM.
const safeProbe=document.createElement('div');
safeProbe.setAttribute('aria-hidden','true');
safeProbe.style.cssText='position:fixed;inset:0;pointer-events:none;visibility:hidden;box-sizing:border-box;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
document.body.append(safeProbe);
const safeCss={top:0,right:0,bottom:0,left:0};
function syncSafeInsets(){const style=getComputedStyle(safeProbe);for(const side of ['top','right','bottom','left'])safeCss[side]=parseFloat(style.getPropertyValue('padding-'+side))||0;return safeCss;}
function safeCanvasInsets(w=canvas.width,h=canvas.height){
  const cw=canvas.clientWidth||w, ch=canvas.clientHeight||h;
  return {top:safeCss.top*(ch?h/ch:1),right:safeCss.right*(cw?w/cw:1),bottom:safeCss.bottom*(ch?h/ch:1),left:safeCss.left*(cw?w/cw:1)};
}
let beginPickerEntry;
if(el('picker-canvas')?.getContext&&globalThis.MutationObserver){
 const {mountPickerStage}=await import('./picker-stage.mjs');
 beginPickerEntry=mountPickerStage(el('song-picker'),el('picker-canvas'),()=>wasm,{filter:{
  getModel:()=>filterModel,
  onToggle:(group,value)=>toggleFilterDraft(group,value),
  onClear:()=>clearFilterDraft(),
  onCancel:()=>closeAllFilter(false),
  onApply:()=>closeAllFilter(true),
 },
 // WS4: the NODENOTE search field (songs/packs) and difficulty spanner.
 search:{
  getQuery:()=>pickerSearchQuery,
  onQuery:value=>{if(value===pickerSearchQuery)return;pickerSearchQuery=value;refreshPickerSearch();},
 },
 onSpanner:button=>{
  const index=[...pickList.children].indexOf(button);
  const chart=currentDifficultyRows?.[index];
  if(phase==='difficulty'&&currentDifficultySong&&chart&&pendingPickerLaunch===null){
   rememberPickerScroll();
   void launchChartEditor(currentDifficultySong,chart,'difficulty',{title:currentDifficultySong.title});
  }
 },
 });
}
let beginTitleExit, initTitleStage;
let titleStarting=false;
// The title canvas owns the PRESS START hit region now (no #start button):
// the canvas calls this on a tap or Enter/Space. The guard replaces the
// old start.disabled flag, which no longer has an element to live on.
async function onTitleStart(){
 if(phase!=='title'||titleStarting)return;
 titleStarting=true;
 try{
  if(beginTitleExit&&!await beginTitleExit())return;
  if(phase!=='title')return;
  showAll();
 }finally{titleStarting=false;}
}
if(el('title-canvas')?.getContext&&globalThis.MutationObserver){
 const {mountTitleStage}=await import('./title-stage.mjs');
 initTitleStage=wasm=>mountTitleStage(el('title-canvas').parentElement,el('title-canvas'),wasm,titleMusic.frame,onTitleStart,canvasSfx);
}
if(el('settings-canvas')?.getContext&&globalThis.MutationObserver){
 const {mountSettingsStage}=await import('./settings-stage.mjs');
 mountSettingsStage(el('settings'),el('settings-canvas'),()=>wasm,{getProfileSources});
}
const accountClient=createNyaitterAccountClient();
const {mountAccountSettings}=await import('./account-stage.mjs');
const {mountCloudSettings}=await import('./cloud-settings.mjs');
const accountPanel=el('settings-account-panel');
const settingsCloud=mountCloudSettings({root:accountPanel,client:accountClient});
const accountSettings=mountAccountSettings(accountPanel,accountClient,settingsCloud);
const keys=['KeyD','KeyF','KeyJ','KeyK'];
const allowedKey=code=>typeof code==='string'&&/^(?:Key[A-Z]|Digit[0-9]|Arrow(?:Left|Up|Right|Down)|Space)$/.test(code);
const shortKey=code=>({ArrowLeft:'←',ArrowUp:'↑',ArrowRight:'→',ArrowDown:'↓',Space:'SPACE'}[code]??code.slice(-1));
try{
 const saved=JSON.parse(globalThis.localStorage?.getItem('rustlaser-lane-keys')??'null');
 if(Array.isArray(saved)&&saved.length===4&&new Set(saved).size===4&&saved.every(allowedKey))keys.splice(0,4,...saved);
}catch{}
const labels=keys.map(shortKey);
const pauseStatus=el('pause-status'), settings=el('settings'), pickTitle=el('pick-title'), pickList=el('pick-list');
const practice=demo();
const pickerSort={all:{type:'pack',order:'min'},songs:{type:'ID',order:'min'},difficulty:{type:'ID',order:'min'}};
// WS4: the NODENOTE search query (songs/packs only; the difficulty screen
// is the ready panel and has no search) and the rows of the current
// difficulty screen, for the spanner's open-in-editor action.
let pickerSearchQuery='';
let currentDifficultyRows=[];
let currentDifficultySong=null;
function refreshPickerSearch(){
 if(phase==='songs'){if(allOpen)showAll();else showSongs();}
 else if(phase==='packs')showPacks();
 const searchEl=el('picker-search');
 if(searchEl&&!searchEl.hidden){
  searchEl.focus({preventScroll:true});
  const end=searchEl.value.length;searchEl.setSelectionRange(end,end);
 }
}
const pickerSearchActive=()=>pickerSearchQuery&&document.body.dataset.uiStyle==='nodenote';
const pickerSortType=el('picker-sort-type'),pickerSortOrder=el('picker-sort-order');
const pickerFilter=el('picker-filter');
const pickerPacks=el('picker-packs');
const pickerBackButton=el('picker-back');
// Unified FILTER state: Pack / difficulty / level / kind. Empty set = no filter.
const allFilter=new Set(),allDifficultyFilter=new Set(),allLevelFilter=new Set(),allTypeFilter=new Set();
let filterDraft=null,filterModel=null;
let allOpen=false,allKey=null;
// Each picker view keeps its own scroll offset: the cross-Pack Map list per
// Pack filter, each Pack's song list, each song's difficulty list and the
// Pack list. showPicker restores it before the view paints its first frame.
const pickerScroll=new Map();
let pickerScrollKey=null;
function pickerPhaseVisible(){return !el('song-picker').hidden&&['songs','difficulty','packs'].includes(phase);}
function rememberPickerScroll(){
 if(pickerScrollKey!==null&&pickerPhaseVisible())pickerScroll.set(pickerScrollKey,pickList.scrollTop);
}
function restorePickerScroll(){
 if(pickerScrollKey===null)return;
 const top=pickerScroll.get(pickerScrollKey)??0;
 if(pickList.scrollTop!==top)pickList.scrollTop=top;
}
pickList.addEventListener('scroll',()=>{
 if(pickerScrollKey!==null&&pickerPhaseVisible())pickerScroll.set(pickerScrollKey,pickList.scrollTop);
},{passive:true});
function rememberAll(){
 rememberPickerScroll();
 const key=document.activeElement?.dataset?.mapKey;
 if(key)allKey=key;
}
function restorePickerLaunch(launch){
  // The launch origin wins over the ALL list (2026-12-23 voice item 8):
  // a play launched from a difficulty screen returns to that screen even
  // when the ALL list is the default view — the old allOpen-first branch
  // skipped the difficulty screen entirely on exit.
  if(launch.origin==='songs')showSongs(launch.song,launch.entry,null);
  else if(launch.song)showDifficulties(launch.song,launch.entry,false);
  else if(allOpen)showAll(null);
  else showSongs();
}
// Exiting a play returns to the view it launched from (2026-12-23 voice
// item 8). pendingPickerLaunch is already cleared once play starts, so the
// return reads currentPlay before stops() clears it; the launch origin
// decides between the difficulty screen and the song list.
function restorePlayReturn(play,from=phase,replay=false){
 if(play.origin==='songs')showSongs(play.song,play.entry,from);
 else showDifficulties(play.song,play.entry,replay,from);
}
const fieldDefaults={accent:'#f4e28b',field:'#16132a'};
let audio, musicGain, activeSource, activeBuffer, audioOrigin=0, audioStartMs=0, activeSkipMs=0, wasm, chart, camera, colors, guides, records, drawOrder, zValues, drawableLinks, endTime, animation=0, phase='idle', mask=0, inputOffset=0, lastHUD='', drawnTime=0, songs=[], selectedSong=null, browsing=null, importRequest=0, startGeneration=0;
let backHover=false, resetHover=false, hudFocusId=null, resultHoverId=null, resultFocusId=null;
let pausedInfo=null, pauseGeneration=0, currentPlay=null, pauseFocus=0, pauseButtonHover=false;
let practiceFade=null, skipIntroMs=0, practiceMode='off';
try{skipIntroMs=readSkipIntroMs(globalThis.localStorage);}catch{}
try{practiceMode=readPracticeMode(globalThis.localStorage);}catch{}
let lastTimingError=null, timingTicks=[];
let judgeNJust=0;
const justTracker=createJustPercentTracker(JUST_PERCENT_MISS_MS);
let justDisplayEnabled=false, timingBarEnabled=false,initialCountEnabled=false,initialDisplay=null;
const countSetting='nelaser-initial-four-count',countOutput=el('play-start-count');
try{initialCountEnabled=globalThis.localStorage?.getItem(countSetting)==='1';}catch{}
try{justDisplayEnabled=readJustDisplayPreference(globalThis.localStorage);}catch{}
try{timingBarEnabled=readTimingBarPreference(globalThis.localStorage);}catch{}
let judgeDisplay={mode:'just',color:false};
try{judgeDisplay=readJudgeDisplayPrefs(globalThis.localStorage);}catch{}
// The finish URL is only a navigation hint; the account screen always reads
// the private session endpoint for the actual link state.
let accountOutcome=null;
try{accountOutcome=consumeNyaitterLinkOutcome();}catch{}
const fingers=new Map(), held=new Set(), fieldPointers=new Map(), exactPresses=new Set();
let noteTouchView=null;
let touchCounts=[0,0,0,0],touchInterrupted=0;
let beatmapImport=null,tapEnabled=true,tapLayout='fixed';

try{
 tapEnabled=globalThis.localStorage?.getItem('rustlaser-touch-enabled')!=='0';
 const saved=globalThis.localStorage?.getItem('rustlaser-touch-layout');
 tapLayout=normalizeTouchLayout(saved);
 if(saved==='dynamic')globalThis.localStorage?.setItem('rustlaser-touch-layout',tapLayout);
}catch{}
const packs=new Map(),sessionPacks=new Map();
let preparedCatalogue={charts:new Map(),audio:new Map()};
let selectionGeneration=0, pendingPickerLaunch=null, playEntryEpoch=null;
let chartEditor=null,editorOpening=null,editMode=false,pickerInfo=null;
const pickerEdit=el('picker-edit'),pickerPractice=el('picker-practice'),pickerSkipIntro=el('picker-skip-intro'),pickerAuto=el('picker-auto'),pickerReplayHistory=el('picker-replay-history');
let activePack=null, screenMode='native', scrollSpeed=4;
let settingsOrigin=null, pendingRebind=-1, selectedTrack=null, trackDecode=null;
const songAudio=new Map(), unreadableAudio=new WeakSet();
const recordingProofs=new WeakMap(),importProofResolver=createSongRecordingProofResolver();
function recordingProofState(owner,id){
 if(!owner)return null;
 if(!recordingProofs.has(owner))recordingProofs.set(owner,new Map());
 const tracks=recordingProofs.get(owner);
 if(!tracks.has(id))tracks.set(id,{token:null,epoch:0});
 return tracks.get(id);
}
function invalidateRecordingProof(track){
 const proof=recordingProofState(packs.get(track.packId),track.id);
 if(proof){proof.token=null;++proof.epoch;}
}
function publishRecordingProof(owner,track,epoch,digest){
 const state=recordingProofState(owner,track.id);
 if(packs.get(track.packId)!==owner||state.epoch!==epoch||(state.digest===digest&&state.token))return;
 const token=verifiedSongRecordingDigest(digest);
 if(!token)return;
 state.digest=digest;state.token=token;
}
function rememberImportedRecordings(pack,validated,{freshLocal}){
 const evidence=new Map(),owners=new Map();
 for(const [index,song] of pack.songs.entries()){
  const track=trackFor(song,pack.id,index);
  if(!track||songAudio.get(track.id)||(!freshLocal&&!songAudio.has(track.id)))continue;
  const file=validated.get(track.packaged?packagedRecordingKey(track.packaged):track.embedded??track.remote);
  const token=validatedSongRecordingBlob(file);
  if(!token)continue;
  const proof=recordingProofState(pack,track.id);
  evidence.set(track.id,token);owners.set(track.id,{track,epoch:proof.epoch});
 }
 if(!evidence.size)return;
 // Only bytes already decoded by the normal import. Never open an archive,
 // query IndexedDB or fetch a recording for the sake of an ALL list.
 void importProofResolver.resolve(evidence).then(receipt=>{
  for(const [id,digest] of resolvedSongRecordingDigests(evidence,receipt)){
   const owner=owners.get(id);
   publishRecordingProof(pack,owner.track,owner.epoch,digest);
  }
 },()=>{});
}
const menuPreview=createMenuPreview({
 engine:()=>wasm,audio:()=>audio,volume:()=>audioPreferences.get('music'),
 settings:()=>phase==='settings',decode:decodeTrack,discard:discardTrackDecode,
 blocked:()=>phase==='title',
});
// Replay history, export and export progress are drawn on one Canvas overlay
// (replay-overlay.mjs); no <dialog> is used for them.
const replayOverlay=mountReplayOverlay();
try {
 const saved=globalThis.localStorage?.getItem('rustlaser-screen-mode');
 if(saved==='scratch')screenMode='scratch';
 // The retired stretched choice now opens in Full, without stretching.
 else if(saved==='full')globalThis.localStorage?.setItem('rustlaser-screen-mode','native');
}catch{}
document.body.dataset.screenMode=screenMode;
for(const radio of document.querySelectorAll('input[name="screen-mode"]')){
 if(!radio.value)continue;
 radio.checked=radio.value===screenMode;
 radio.addEventListener('change',()=>{
  if(!radio.checked||!['scratch','native'].includes(radio.value))return;
  screenMode=radio.value;document.body.dataset.screenMode=screenMode;
  try {globalThis.localStorage?.setItem('rustlaser-screen-mode',screenMode);}catch{}
  resize();
 });
}
let resultSummary=null,resultEpoch=0,resultBackdrop=0,playerEpoch=0,recordingPlay=null,recordingFallback=null;
let recordAttempt=null,completedReplay=null,replayJob=null,replayView=null,replayExportJob=null,replayNotice='',historyLoad=0;
// The result screen's buttons are Canvas-drawn with Canvas-owned hit
// handling (no DOM buttons): visibility is plain state, and the disabled
// state (a replay job running) gates activation in the Canvas handler.
let replayActionState={replay:false,download:false};
const rankedArchivalDigests=new WeakMap();
const resultScores=mountResultBoard(el('results'),scoreboards,{
 watch:async(shared,board)=>{
  if(!completedReplay||!exactScoreRevision(shared.revision,board.revision))throw Error('記録された版のリプレイを再生できません。');
  return startReplay({replay:shared.replay,locator:completedReplay.locator},{publishedRevision:shared.revision});
 },
 returnFocus:error=>replayMessage(error.message),
 onClose:()=>{resultFocusId='launcher';if(phase==='ended')draw(drawnTime);},
 onVisualChange:()=>{if(phase==='ended')draw(drawnTime);},
 canInteract:()=>phase==='ended'&&!replayJob&&!replayExportJob,
});

let chartEndMs=0, progressPointer=null, backColor=null, touchDividers=[.25,.5,.75], noteCues, effectsBus;
const playbackJudgments=[];
const resumeCues=createResumeCues();
const canvasPoint=e=>{
  const rect=canvas.getBoundingClientRect();
  const ratio=rect.width>0&&rect.height>0?canvas.width/rect.width:1;
  return {x:(e.clientX-rect.left)*ratio,y:(e.clientY-rect.top)*(rect.height>0?canvas.height/rect.height:1),ratio};
};
const hudLayoutOpts=ratio=>({pixelRatio:ratio,safe:screenMode==='native'?safeCanvasInsets():{}});
const backButtonAt=(x,y,ratio)=>hitBackButton(x,y,backButtonLayout(canvas.width,canvas.height,screenMode,hudLayoutOpts(ratio)));
const resetButtonAt=(x,y,ratio)=>hitResetButton(x,y,resetButtonLayout(canvas.width,canvas.height,screenMode,hudLayoutOpts(ratio)));
const pauseButtonAt=(x,y,ratio)=>hitPauseButton(x,y,pauseButtonLayout(canvas.width,canvas.height,screenMode,hudLayoutOpts(ratio)));
const coarsePointer=()=>globalThis.matchMedia?.('(pointer:coarse)').matches??false;
const resultButtonAt=(x,y,ratio)=>{
  const opts={pixelRatio:ratio,coarse:coarsePointer()};
  if(hitResultButton(x,y,resultBackLayout(canvas.width,canvas.height,screenMode,opts)))return 'back';
  for(const L of resultActionLayout(canvas.width,canvas.height,screenMode,resultReplayActions(),opts))
    if(hitResultButton(x,y,L))return L.id;
  const board=resultScores?.layout?.(canvas.width,canvas.height,screenMode);
  if(board?.launcher&&hitResultButton(x,y,board.launcher))return 'launcher';
  if(board?.center&&hitResultButton(x,y,board.center))return 'center';
  return null;
};
const pauseOptionFromPoint=(x,y)=>pauseOptionAt(pauseStageLayout(canvas.width,canvas.height,screenMode),x,y);
canvas.addEventListener('pointermove',e=>{
  const {x,y,ratio}=canvasPoint(e);
  modPointer={x,y};
  if(phase==='starting'||phase==='playing'||phase==='replay'){
    const overBack=backButtonAt(x,y,ratio);
    const overReset=document.body.dataset.uiStyle==='nodenote'&&resetButtonAt(x,y,ratio);
    const overPause=phase==='playing'?pauseButtonAt(x,y,ratio):false;
    if(e.pointerType==='mouse'){
      if(overBack!==backHover||overReset!==resetHover||overPause!==pauseButtonHover){
        backHover=overBack;resetHover=overReset;pauseButtonHover=overPause;
        canvas.style.cursor=(overBack||overReset||overPause)?'pointer':'';
        // No animation loop runs while loading: repaint the one-shot
        // starting frame so the hover state shows.
        if(phase==='starting')draw(0);
      }
      if(phase==='playing')progressPointer=(overBack||overReset||overPause)?null:progressHover(e.clientX,e.clientY,canvas.getBoundingClientRect(),screenMode,screenMode==='native'?safeCss:{});
    }
  } else if(phase==='ended'){
    if(e.pointerType==='mouse'){
      const id=resultButtonAt(x,y,ratio);
      if(id!==resultHoverId){resultHoverId=id;canvas.style.cursor=id?'pointer':'';}
    }
  } else if(phase==='paused'&&pausedInfo&&!pausedInfo.resuming&&e.pointerType!=='touch'){
    const id=pauseOptionFromPoint(x,y);
    const index=id?PAUSE_OPTIONS.findIndex(option=>option.id===id):-1;
    if(index>=0&&index!==pauseFocus){pauseFocus=index;updatePauseStatus();draw(pausedInfo.t);}
    canvas.style.cursor=index>=0?'pointer':'';
  }
});
canvas.addEventListener('pointerleave',()=>{
  progressPointer=null;
  const hadHudHover=backHover||resetHover||pauseButtonHover;
  backHover=resetHover=pauseButtonHover=false;
  resultHoverId=null;
  canvas.style.cursor='';
  if(phase==='starting'&&hadHudHover)draw(0);
});
canvas.addEventListener('pointercancel',()=>{progressPointer=null;});
// The play HUD, pause menu and result buttons all live on the game Canvas:
// hit-test the same layouts that draw them, before the field's touch-lane
// handler runs.
let suppressTouchClickUntil=0;
canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'&&e.button!==0)return;
  const {x,y,ratio}=canvasPoint(e);
  if(phase==='starting'||phase==='playing'||phase==='replay'){
    if(backButtonAt(x,y,ratio)){e.preventDefault();e.stopPropagation();suppressTouchClickUntil=performance.now()+1000;leavePlay();return;}
    if(document.body.dataset.uiStyle==='nodenote'&&resetButtonAt(x,y,ratio)){e.preventDefault();e.stopPropagation();suppressTouchClickUntil=performance.now()+1000;retryPlay();return;}
    if(phase==='playing'&&pauseButtonAt(x,y,ratio)){e.preventDefault();e.stopPropagation();suppressTouchClickUntil=performance.now()+1000;pausePlay();}
  } else if(phase==='paused'&&pausedInfo&&!pausedInfo.resuming){
    const id=pauseOptionFromPoint(x,y);
    // The Canvas conversion (a4e36bc) dropped the pause menu's click
    // activation: the branch computed the option and did nothing with it,
    // so a mouse or touch tap on Resume/Retry/Exit did nothing and only
    // the keyboard worked. Activate on pointerdown, like the result
    // buttons below.
    if(id){e.preventDefault();e.stopPropagation();suppressTouchClickUntil=performance.now()+1000;activatePauseOption(id);}
  } else if(phase==='ended'){
    const id=resultButtonAt(x,y,ratio);
    if(id){e.preventDefault();e.stopPropagation();suppressTouchClickUntil=performance.now()+1000;activateResultButton(id);}
    if(id){e.preventDefault();e.stopPropagation();activatePauseOption(id);}
  }
});
// A touch tap on a Canvas button changes phase on pointerdown, but the
// browser still synthesises a click from the touch sequence — and that
// click lands on whatever control is now under the finger. Tapping the
// play back button used to open Settings right after the return, because
// the picker gear sits at the same top-left point. The pointerdown above
// arms this guard; the touchstart below (which fires after the phase has
// already changed, so it cannot re-test the phase) cancels the touch so
// no ghost click is synthesised.
canvas.addEventListener('touchstart',e=>{
  if(performance.now()<suppressTouchClickUntil){e.preventDefault();suppressTouchClickUntil=0;}
},{passive:false});
let pressed=0, effects=[];
let hud={combo:0,points:0,miss:0,far:0};
// The bottom toast (#status + change()) was deleted 2026-12-23: its content was
// never correct. Settings-phase feedback still goes to the sr-only
// #settings-status live region, which the settings Canvas draws (settings-stage).
const setSettingsStatus=t=>{el('settings-status').textContent=t;};
const setPhase=(p)=>{phase=p;document.body.dataset.phase=p;if(p==='title'){menuPreview.stop();
 // Every return to the title re-arms the title landing: the original runs
 // senkyoku_init_fromtitle (blue ring + row slide) on each title entry, not
 // just the first one per page load. Without this the ring was one-shot
 // because resetTitleLanding was defined but never called.
 beginPickerEntry?.resetTitleLanding?.();}else menuPreview.wake();};
// Keyboard access to the Canvas buttons: Tab (or Up/Down on the play HUD,
// Left/Right on the result row) cycles the visible buttons, Enter/Space
// activates the focused one. The pause menu keeps its own ArrowUp/Down +
// Enter handling; Tab is not hijacked while a replay overlay or the
// scoreboard panel is open, since those keep their own DOM focus.
function hudFocusItems(){
  const items=['back'];
  if(document.body.dataset.uiStyle==='nodenote')items.push('reset');
  if(phase==='playing')items.push('pause');
  return items;
}
function resultFocusItems(){
  const items=['back',...resultReplayActions().map(a=>a.id)];
  const board=resultScores?.layout?.(canvas.width,canvas.height,screenMode);
  if(board?.launcher)items.push('launcher');
  if(board?.center)items.push('center');
  return items;
}
function activateHudFocus(){
  if(hudFocusId==='back')leavePlay();
  else if(hudFocusId==='reset')retryPlay();
  else if(hudFocusId==='pause'&&phase==='playing')pausePlay();
}
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey)return;
  if(['INPUT','SELECT','TEXTAREA'].includes(e.target?.tagName))return;
  if(replayOverlay?.open||resultScores?.open)return;
  const cycle=(items,current,dir)=>{
    if(!items.length)return null;
    const i=items.indexOf(current);
    return items[(i<0?(dir>0?0:items.length-1):i+dir+items.length)%items.length];
  };
  if(phase==='playing'||phase==='starting'||phase==='replay'){
    if(e.code==='Tab'||e.code==='ArrowUp'||e.code==='ArrowDown'){
      e.preventDefault();
      hudFocusId=cycle(hudFocusItems(),hudFocusId,e.shiftKey||e.code==='ArrowUp'?-1:1);
      if(phase==='starting')draw(0);
    } else if((e.code==='Enter'||e.code==='NumpadEnter'||e.code==='Space')&&hudFocusId&&!e.repeat){
      e.preventDefault();activateHudFocus();
    }
  } else if(phase==='ended'){
    if(e.code==='Tab'||e.code==='ArrowLeft'||e.code==='ArrowRight'){
      e.preventDefault();
      resultFocusId=cycle(resultFocusItems(),resultFocusId,e.shiftKey||e.code==='ArrowLeft'?-1:1);
    } else if((e.code==='Enter'||e.code==='NumpadEnter'||e.code==='Space')&&resultFocusId&&!e.repeat){
      e.preventDefault();activateResultButton(resultFocusId);
    }
  }
});
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.code!=='Escape'||phase==='editor'||resultScores?.open)return;
  if(filterDraft){closeAllFilter(false);return;}
  if(phase==='settings'){if(pendingRebind>=0)cancelRebind();else closeSettings();return;}
  if(phase==='nyaddon'){beatmapImport?.back();return;}
  if(pendingPickerLaunch&&phase===pendingPickerLaunch.origin){
   const launch=pendingPickerLaunch;clearPickerLoading();
   restorePickerLaunch(launch);return;
  }
  if((phase==='difficulty'||phase==='songs'||phase==='packs')&&!e.repeat)pickerBack();
  else if(phase==='replay'){if(!e.repeat)cancelReplay();}
  else if(phase==='ended')leaveResult();
  else if(phase==='playing'&&!e.repeat)pausePlay();
  else if(phase==='paused'&&!e.repeat){if(pausedInfo?.resuming)cancelResume();else resumePlay();}
  else if(phase==='starting')leavePlay();
});
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||phase!=='paused'||!pausedInfo||pausedInfo.resuming||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='ArrowUp'||e.code==='KeyW'){
    e.preventDefault();pauseFocus=(pauseFocus+PAUSE_OPTIONS.length-1)%PAUSE_OPTIONS.length;
    updatePauseStatus();draw(pausedInfo.t);
  } else if(e.code==='ArrowDown'||e.code==='KeyS'){
    e.preventDefault();pauseFocus=(pauseFocus+1)%PAUSE_OPTIONS.length;
    updatePauseStatus();draw(pausedInfo.t);
  } else if((e.code==='Enter'||e.code==='NumpadEnter'||e.code==='Space')&&!e.repeat){
    e.preventDefault();activatePauseOption(PAUSE_OPTIONS[pauseFocus].id);
  }
});
const projectLimit=20*1024*1024;
function clearPickerLoading(){
 pendingPickerLaunch=null;
 menuPreview.cancelExit();
 beginPickerEntry?.cancelExit?.();
 document.body.removeAttribute?.('data-picker-exit');
 pickList.removeAttribute?.('aria-busy');
}
function clearHud(){judgeNJust=0;effects=[];playbackJudgments.length=0;progressPointer=null;backColor=null;hud={combo:0,points:0,miss:0,far:0};justTracker.reset();lastTimingError=null;timingTicks=[];el('combo').textContent='';el('play-score').textContent='';el('play-just-percent').textContent='';el('play-timing-error').textContent='';}
function stopPlayCues(){noteCues?.stop();resumeCues.stop();initialDisplay=null;if(countOutput)countOutput.textContent='';}
function stops(msg){autoMask=0;++startGeneration;cancelAnimationFrame(animation);++pauseGeneration;pausedInfo=null;pauseFocus=0;pauseButtonHover=false;backHover=resetHover=false;hudFocusId=resultFocusId=resultHoverId=null;currentPlay?.rankedController?.abort();currentPlay=null;resultScores?.set(null);stopPlayCues();stopTutorialMod();stopHow2Mod();resultSummary=null;recordingPlay=null;recordingFallback=null;recordAttempt=null;completedReplay=null;replayNotice='';playEntryEpoch=null;practiceFade=null;audioStartMs=0;activeSkipMs=0;canvas.style.cursor='';pauseStatus.textContent='';setPhase('idle');el('results').hidden=true;try{activeSource?.stop()}catch{}activeSource=null;activeBuffer=null;clearInput();camera?.reset();colors?.reset();clearHud();draw(0);}
function leavePlay(){
  if(phase==='replay'){cancelReplay();return;}
  if(phase!=='playing'&&phase!=='starting'&&phase!=='paused')return;
  const launch=pendingPickerLaunch;
  const play=currentPlay;
  if(launch)clearPickerLoading();
  stops();
  if(launch)restorePickerLaunch(launch);
  else if(play?.song)restorePlayReturn(play);
  else if(allOpen)showAll(null);
  else if(selectedSong)showDifficulties(selectedSong,chart);
  else {setPhase('title');el('title-canvas').focus({preventScroll:true});}
}
function contextTimeNow(){
  if(!audio)return 0;
  const ts=audio.getOutputTimestamp?.();
  return presentedContextTime(audio.currentTime,performance.now(),ts);
}
function resumeRemainingMs(info,presentedAt=contextTimeNow()){
  return info.resumeAt?Math.max(0,(info.resumeAt-presentedAt)*1000):info.resumeMs;
}
function updatePauseStatus(presentedAt){
  if(phase==='paused'&&pausedInfo){
    if(pausedInfo.resuming){
      const remainingMs=resumeRemainingMs(pausedInfo,presentedAt);
      const state=countInState(remainingMs,pausedInfo.resumeMs,pausedInfo.resumeBeats,pausedInfo.cueMs);
      pauseStatus.textContent=`再開準備中 残り${state.remainingBeats}拍`;
    }else{
      const option=PAUSE_OPTIONS[pauseFocus]??PAUSE_OPTIONS[0];
      pauseStatus.textContent=`一時停止中: ${option.aria}`;
    }
  }else pauseStatus.textContent='';
}
function activatePauseOption(id){
  if(phase!=='paused'||!pausedInfo||pausedInfo.resuming)return;
  if(id==='resume')resumePlay();
  else if(id==='retry')retryPlay();
  else if(id==='exit')leavePlay();
}
function pausePlay(){
  if(phase!=='playing'||practiceFade)return;
  const t=playbackTimeMs(contextTimeNow(),audioOrigin,inputOffset);
  recordAttempt?.recorder.pause(t);
  ++pauseGeneration;
  cancelAnimationFrame(animation);
  stopPlayCues();
  try{activeSource?.stop()}catch{}
  activeSource=null;
  clearInput();
  playEntryEpoch=null;pauseButtonHover=false;canvas.style.cursor='';
  pausedInfo={t,resuming:false,generation:pauseGeneration,resumeAt:0,resumeMs:0,resumeBeats:LEAD_IN_BEATS,beat:0,bpm:chart.bpm};
  pauseFocus=0;
  setPhase('paused');
  draw(t);
  updatePauseStatus();
}
function cancelResume(){
  if(phase!=='paused'||!pausedInfo?.resuming)return;
  cancelAnimationFrame(animation);
  try{activeSource?.stop()}catch{}
  activeSource=null;
  stopPlayCues();
  pausedInfo.resuming=false;pausedInfo.resumeAt=0;pausedInfo.resumeMs=0;
  if(tapLayout==='note')clearInput();
  pauseFocus=0;canvas.style.cursor='';
  draw(pausedInfo.t);
  updatePauseStatus();
}
function finishResume(info,presentedAt){
  if(phase!=='paused'||pausedInfo!==info||!info.resuming)return;
  info.resuming=false;pausedInfo=null;
  setPhase('playing');
  updatePauseStatus();
  // The first judgement uses the same presentation sample that opened the
  // gate. A second timestamp read must not jump behind the frozen chart.
  frame(undefined,info.t+(presentedAt-info.resumeAt)*1000);
}
function resumePlay(){
  if(phase!=='paused'||!pausedInfo||pausedInfo.resuming)return;
  const info=pausedInfo,attempt=++pauseGeneration;
  let cuesArmed=false;
  info.resuming=true;canvas.style.cursor='';
  // Four-beat count-in at the paused position's BPM (bounded, tempo-aware).
  const pausedBeat=wasm?.chart_beat?wasm.chart_beat(info.t+inputOffset):0;
  const beat=Number.isFinite(pausedBeat)?pausedBeat:0;
  const bpm=bpmAtBeat(chart.bpm,chart.tempo,beat);
  const plan=resumeCountInPlan(chart.bpm,chart.tempo,beat);
  info.beat=beat;info.bpm=bpm;info.resumeMs=plan.totalMs;info.cueMs=plan.cueMs;
  info.resumeBeats=LEAD_IN_BEATS;info.resumeAt=0;
  const active=()=>phase==='paused'&&pausedInfo===info&&info.resuming&&pauseGeneration===attempt;
  const armCues=()=>{
    if(cuesArmed)return;
    cuesArmed=true;
    if(!noteCues||!effectsBus)return;
    const cues=noteCues,bus=effectsBus,origin=audioOrigin,adjustment=sfxTiming.get(),ticket=startGeneration;
    void bus.preload().then(ready=>{
      if(!ready||ticket!==startGeneration||noteCues!==cues||pauseGeneration!==attempt||
         (!active()&&phase!=='playing'))return;
      cues.start(audio,origin,bus.schedule,adjustment,info.t+inputOffset,info.resumeAt);
    });
  };
  const begin=()=>{
    if(!active())return;
    // Count-in: the chart clock stays frozen at info.t while the new audio
    // source is scheduled one four-beat span later from the same audio
    // position, so nothing is skipped, replayed twice or judged early.
    const countStart=audio.currentTime;
    const resumeAt=countStart+info.resumeMs/1000;
    const pos=(info.t+inputOffset)/1000;
    audioOrigin=resumeAt-pos;audioStartMs=0;activeSkipMs=0;
    if(activeBuffer){
      const source=audio.createBufferSource();
      source.buffer=activeBuffer;source.connect(musicOutput());
      if(pos>=0){if(pos<activeBuffer.duration){source.start(resumeAt,pos);activeSource=source;}}
      else{source.start(audioOrigin);activeSource=source;}
    }
    info.resumeAt=resumeAt;
    resumeCues.start(effectsBus?.schedule,countStart,plan.cueMs);
    armCues();
    updatePauseStatus();
    if(typeof requestAnimationFrame==='function')animation=requestAnimationFrame(waitResume);
    else{armCues();finishResume(info,info.resumeAt);}
  };
  const waitResume=()=>{
    if(!active())return;
    // Scheduling uses the render clock; presentation/judgement uses the
    // same output clock (and the same fallback) as the pause snapshot.
    const presentedAt=contextTimeNow();
    if(presentedAt>=info.resumeAt){armCues();finishResume(info,presentedAt);return;}
    updatePauseStatus(presentedAt);
    draw(info.t,undefined,presentedAt);
    animation=requestAnimationFrame(waitResume);
  };
  const pending=audio?.state==='suspended'&&audio.resume?audio.resume():null;
  if(pending&&typeof pending.then==='function')pending.then(begin,begin);else begin();
}
function retryPlay(){
  if(phase!=='paused')return;
  const previous=currentPlay;
  stops();
  if(previous?.entry&&previous?.song){
    const launch={song:previous.song,entry:previous.entry,origin:'player',retry:true,
      audioReady:ensureAudio().then(()=>true,()=>false),recordKey:previous.recordKey,recordFallback:previous.recordFallback,exit:null};
    pendingPickerLaunch=launch;
    setPhase('starting');
    void startPlay(launch);
  }
}
function routeChart(c){
  stops();chart=c;loadReplayJudger(wasm,c);
  guides=createGuideTrack(compileGuides(wasm,c.guides??[]));
  camera=chartCamera(wasm,c.camera??[]);
  colors=chart!==practice ? chartColors(wasm,c.colors??[]) : null;
  records=c.notes.map((n,i)=>({...n,index:i,z:wasm.note_z(i),time:wasm.note_time(i),edges:[]}));
  noteCues=c===practice?null:createNoteCues(records);
  c.edges.forEach(([i,j],link)=>{records[i].longHead=true;records[i].edges.push([j,link]);records[j].edges.push([i,link]);});
  indexTouchChains(records,c.edges);
  drawableLinks=compileDrawableLinks(c.edges,records);
  drawOrder=records.slice().sort((a,b)=>a.z-b.z);
  zValues=drawOrder.map(n=>n.z);
  autoNotes=records.slice().sort((a,b)=>a.time-b.time);
  ++autoSortKey;
  const lastNoteTime=records.reduce((m,n)=>Math.max(m,n.time),-Infinity);
  endTime=Math.max(0,lastNoteTime);
  chartEndMs=Math.max(0,lastNoteTime-c.offset);
  el('title').textContent=c.title;
  el('play-title').textContent=`${c.title} / ${c.difficulty}`;
  el('meta').textContent=chart===practice?`${c.bpm} BPM · オリジナル練習Map`:`${c.bpm} BPM · ${c.difficulty} · ${c.notes.length} ノーツ`;
  lastHUD='';clearHud();
  draw(0);
}
let canvasGeometryReady=false;
function syncCanvasGeometry(){
  const width=canvas.clientWidth,height=canvas.clientHeight;
  canvasGeometryReady=width>0&&height>0;
  if(!canvasGeometryReady)return false;
  const capture=phase==='replay'?replayJob?.captureHeight??0:0;
  const displayScale=Math.min(devicePixelRatio||1,2);
  const dpr=Math.max(displayScale,Math.min(capture/height,4096/Math.max(width,height)));
  const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(height*dpr));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  return true;
}
function resize(){
  syncSafeInsets();
  const w=canvas.width,h=canvas.height;
  if(syncCanvasGeometry()&&(phase!=='playing'||tapLayout==='note'&&(w!==canvas.width||h!==canvas.height)))draw(drawnTime);
}
function depthBound(a,x,inclusive=false){let l=0,r=a.length;while(l<r){const m=(l+r)>>>1;if(a[m]<x||inclusive&&a[m]===x)l=m+1;else r=m;}return l;}
// Re-sample the projected note view at the latest played clock (pointerdown or
// a held contact) instead of reusing the previous animation frame's depth.
function refreshNoteTouchView(at=now()){
 const view=noteTouchView;
 if(!view||!records||!camera||!wasm||!Number.isFinite(at))return view;
 const w=canvas.width,h=canvas.height;
 if(view.w!==w||view.h!==h)return view;
 const base=wasm.position(at),scroll=DEFAULT_SCROLL*scrollSpeed/4;
 const zOf=n=>(n.z-base)*scroll;
 const lo=depthBound(zValues,base+LANE_START/scroll),hi=depthBound(zValues,base+LANE_END/scroll,true);
 const visible=[];
 for(let j=hi-1;j>=lo;j--){
  const n=drawOrder[j],z=authoredNoteDepth(zOf(n),n.edges.length!==0);
  if(z!==null&&!wasm.note_state(n.index))visible.push([n,z]);
  else if(touchLineRescue(n,z,at,wasm.touch_note_window_ms(),wasm.touch_note_candidate))visible.push([n,0]);
 }
 // The depth slice above is the draw range; a note more than ~71 ms past
 // the line (or far up-field under a fast scroll) falls outside it even
 // though it is inside the 133 ms tap window. Scan the in-window notes
 // directly so the rescue is bounded by time, not by draw depth.
 const windowMs=wasm.touch_note_window_ms(),seen=new Set(visible.map(([n])=>n.index));
 for(const n of records){
  if(seen.has(n.index)||Math.abs(n.time-at)>windowMs)continue;
  if(touchLineRescue(n,authoredNoteDepth(zOf(n),n.edges.length!==0),at,windowMs,wasm.touch_note_candidate))visible.push([n,0]);
 }
 const spans=[];
 visitDrawableLinks(wasm,drawableLinks,base,scroll,link=>{
  const [i,k]=chart.edges[link],first=records[i],second=records[k];
  spans.push([link,first,zOf(first),second,zOf(second)]);
 });
 noteTouchView={...view,projection:cameraProjection(camera.sample(at),w,h),visible,spans};
 return noteTouchView;
}
function noteTouchSlot(view,rect){
 const unit=view?.unit??0,width=rect?.width??0;
 if(!(unit>0&&width>0&&canvas.width>0))return NOTE_TOUCH_SLOT;
 // NOTE_TOUCH_SLOT is expressed at the 480-wide stage; scale it like a CSS
 // pixel slot so high-DPR phones keep the same finger tolerance.
 return NOTE_TOUCH_SLOT*(canvas.width/width)/unit;
}
function draw(t,palette,presentedAt,target=null){
  const scene=target?.scene??phase;
  const mode=target?.mode??screenMode;
  const ctx=target?.ctx??screenCtx;
  const w=target?.width??canvas.width, h=target?.height??canvas.height;
  const hudOptions=target?.hud??null;
  const safe=target?.safe??(mode==='native'?safeCanvasInsets(w,h):{top:0,right:0,bottom:0,left:0});
  if(!target)noteTouchView=null;
  const active=scene==='playing'||scene==='paused'||scene==='ended'||scene==='replay';
  // The frozen chart (including a resume count-in) keeps its authored
  // palette. A clear note face must not reappear in the idle colors.
  if(palette===undefined)palette=active&&colors ? colors.sample(t) : null;
  if(!target)drawnTime=t;
  if(!target&&!canvasGeometryReady)return;
  ctx.fillStyle=palette?.background??fieldDefaults.field;ctx.fillRect(0,0,w,h);
  for(const {y,color} of palette?.circles??[]){
    const scale=Math.min(w/480,h/360);
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(w/2,h/2-y*scale,600*scale,0,2*Math.PI);ctx.fill();
  if(scene==='starting'&&!target){
    // The loading screen is the field background plus the back button: the
    // canvas is no longer hidden while audio loads, so the button is drawn
    // here in stage-ink, exactly as the old HTML #stop showed it. No lane
    // grid: the loading screen stays the plain dark field. The caller paints
    // this once on entering 'starting' (no animation loop runs while loading).
    const ratio=canvas.width/(canvas.clientWidth||canvas.width);
    drawBackButton(ctx,w,h,{mode,color:'#25324d',hovered:backHover,focused:hudFocusId==='back',pixelRatio:ratio,safe});
    if(document.body.dataset.uiStyle==='nodenote')drawResetButton(ctx,w,h,{mode,hovered:resetHover,focused:hudFocusId==='reset',pixelRatio:ratio,safe});
    return;
  }
  }
  if(!camera)return;
  const base=active?wasm.position(t):0;
  const screenProjection=cameraProjection(active?camera.sample(t):camera.home,w,h,modSession?.lens??how2Session?.lens);
  const projection=screenProjection;
  if(active&&!target)touchDividers=touchLayoutBoundaries(tapLayout,w,h,mode);
  if(scene==='playing'&&!target&&tapEnabled&&tapLayout!=='note'&&globalThis.matchMedia?.('(pointer:coarse)').matches){
    ctx.save();ctx.fillStyle=playHudColor(palette?.background??fieldDefaults.field);ctx.globalAlpha=.12;
    for(const ratio of touchDividers)ctx.fillRect(ratio*w,0,Math.max(1,w/900),h);
    ctx.restore();
  }
  const line=(a,b,color,thickness=3)=>{
    if(!color)return;
    const segment=projection.segment(a,b);
    if(!segment)return;
    const [[x,y,z],[u,v,q]]=segment;
    const length=Math.hypot(u-x,v-y);
    if(length===0)return;
    const nx=(v-y)/length*thickness/2, ny=(x-u)/length*thickness/2;
    ctx.fillStyle=color;
    ctx.beginPath();
    ctx.moveTo(x+nx*z,y+ny*z);ctx.lineTo(u+nx*q,v+ny*q);
    ctx.lineTo(u-nx*q,v-ny*q);ctx.lineTo(x-nx*z,y-ny*z);
    ctx.closePath();ctx.fill();
  };
  ctx.save();
  const laneColor=palette?palette.lane:'#a397ba';
  const noteColor=palette?palette.notes:'#ede7fb';
  const lanePressed=palette?palette.lanePressed:fieldDefaults.accent;
  const scroll=DEFAULT_SCROLL*scrollSpeed/4;
  const scrollDepth=base*scroll;
  if(active&&guides?.hasGuides){
    if(laneColor){
      const height=guides.visit(scrollDepth,(a,b)=>line(a,b,laneColor));
      if(height>0)line([-100,height,0],[100,height,0],laneColor);
    }
  }else{
    for(let x=-100;x<=100;x+=50)line([x,0,LANE_START],[x,0,LANE_END],laneColor);
    for(const x of [-100,100]){
      line([x,75,LANE_START],[x,75,LANE_END],laneColor);
      const scroll=((-scrollDepth%200)+200)%200;
      for(let z=LANE_START+scroll;z<=LANE_END;z+=200){
        line([x,0,z],[x,37.5,z+50],laneColor);
        line([x,37.5,z+50],[x,75,z],laneColor);
      }
    }
    line([-100,75,0],[100,75,0],laneColor);
  }
  const shownMask=scene==='replay'?(target?.held??replayView?.held??0):(autoPlay&&scene==='playing'?autoMask:(mask&~touchInterrupted));
  // The judgment line is the y=0 row: it is drawn twice as thick as the
  // y=75 top rail so the two horizontal lines cannot be mistaken for each
  // other. The per-lane pressed colour still shows which lanes are held.
  for(let k=0;k<4;k++)line([-100+50*k,0,0],[-50+50*k,0,0],shownMask>>k&1?lanePressed:laneColor,6);
  if(active && records){
    const lo=depthBound(zValues,base+LANE_START/scroll),hi=depthBound(zValues,base+LANE_END/scroll,true);
    const zOf=n=>(n.z-base)*scroll;
    const visible=[];
    for(let j=hi-1;j>=lo;j--){
      const n=drawOrder[j],z=authoredNoteDepth(zOf(n),n.edges.length!==0);
      if(z!==null&&!wasm.note_state(n.index))visible.push([n,z]);
    }
    const spans=[];
    visitDrawableLinks(wasm,drawableLinks,base,scroll,link=>{
      const [i,k]=chart.edges[link], first=records[i], second=records[k];
      spans.push([link,first,zOf(first),second,zOf(second)]);
    });
    const unit=Math.min(w/480,h/360);
    const edge=(from,to)=>paintNotePen(ctx,projection,unit,from,to);
    // The arrival outline (depth 0) of a very high note projects above the
    // screen; clamp it to the top edge so the player can see where the note
    // arrives — and tap it there (the pick tests the same clamped point).
    const outlineEdge=(from,to)=>paintNotePenClamped(ctx,projection,unit,from,to);
    const drawNoteLayer=(shadow,color)=>{
      if(!color)return;
      ctx.save();ctx.lineCap='round';ctx.fillStyle=ctx.strokeStyle=color;
      for(const [,from,a,to,b] of spans)visitAuthoredLink(from,a,to,b,shadow,edge);
      for(const [note,depth] of visible)visitAuthoredNote(note,depth,shadow,edge);
      ctx.restore();
    };
    drawNoteLayer(true,laneColor);
    if(tapEnabled&&tapLayout==='note'&&noteColor&&scene==='playing'){
      // The outline marks the tap target itself: the note's face at the
      // judgment line (depth 0), so the drawn set is the set a discrete tap
      // can pick. The ground shadow is not the target — a high note's face
      // sits above it and a tap on the shadow must stay a miss.
      ctx.save();ctx.globalAlpha*=.24;ctx.fillStyle=ctx.strokeStyle=noteColor;ctx.lineCap='round';
      const windowMs=wasm.touch_note_window_ms();
      for(const [note] of visible){
        if(note.height>0&&Math.abs(note.time-t)<=windowMs)visitAuthoredNote(note,0,false,outlineEdge);
      }
      for(const n of records){
        if(n.height<=0||Math.abs(n.time-t)>windowMs)continue;
        const z=authoredNoteDepth((n.z-base)*scroll,n.edges.length!==0);
        if(!touchLineRescue(n,z,t,windowMs,wasm.touch_note_candidate))continue;
        visitAuthoredNote(n,0,false,outlineEdge);
      }
      ctx.restore();
    }
    drawNoteLayer(false,noteColor);
    if(!target&&noteColor&&tapEnabled&&tapLayout==='note'&&(scene==='playing'||pausedInfo?.resuming)&&!practiceFade&&
      (playEntryEpoch===null||playEntryOpacity(audio.currentTime-playEntryEpoch)<.99)){
      noteTouchView={w,h,projection,unit,visible,spans};
    }
  }
  ctx.restore();
  if(scene==='idle') {
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=laneColor;
    for(let i=0;i<keys.length;i++){
      const p=screenProjection.point([laneX(i+1),15,0]);
      if(p){ctx.font=`700 ${p[2]*8}px system-ui`;ctx.fillText(labels[i],p[0],p[1]);}
    }
  }
  if(scene==='playing'||scene==='paused'||scene==='replay'){
    const uiColor=playHudColor(palette?.background??fieldDefaults.field);
    if(!target&&backColor!==uiColor){backColor=uiColor;}
    // WS4 (B2): the NODENOTE play window is a window inside the screen.
    // Drawn first so the HUD and progress draw over its edges.
    if(document.body.dataset.uiStyle==='nodenote'){
     const stage=uiStageViewport(w,h,mode);
     ctx.save();ctx.translate(stage.px,stage.py);ctx.scale(stage.sx,stage.sy);
     drawNodeWindowFrame(ctx,0,0,stage.width,stage.height);ctx.restore();
    }
    drawPlayHud(ctx,projection,w,h,chart,hud,effects,t,uiColor,chart===practice ? undefined : {labels,mask:shownMask},mode,(justDisplayEnabled||judgeDisplay.mode==='per'||target)?{justPercent:justTracker.percent()}:undefined,{safe,hud:hudOptions??{}});
    if(chart!==practice)drawPlaybackProgress(ctx,w,h,t-chart.offset,chartEndMs,uiColor,progressPointer,playbackJudgments,mode,safe);
    if(timingBarEnabled&&(!hudOptions||hudOptions.timingBar!==false))drawTimingErrorBar(ctx,w,h,uiColor,lastTimingError,{ticks:timingTicks,nowMs:t,mode,safe,njust:Boolean(judgeDisplay.njust)});
    modLayer?.draw(t,ctx,w,h,screenProjection);
    modSession?.draw(ctx,w,h,screenProjection);
    how2Session?.draw(ctx,w,h,screenProjection);
    const unit=Math.min(w/480,h/360);
    const topInset=mode==='native'?(Number.isFinite(safe.top)?safe.top:0):0;
    if(scene==='replay'){
      drawStageText(ctx,'REPLAY',w/2,topInset+(mode==='native'?66:23)*unit,12*unit,w/3,'center',uiColor);
    }
    if(autoPlay&&scene==='playing'){
      // AUTO follows the title column so it never collides with the title or
      // the top progress bar on narrow Full viewports; it shares the title
      // column's flush-right edge now that the Pause button no longer
      // reserves the top-right gutter.
      ctx.save();ctx.globalAlpha=.55;
      const hudRight=mode==='native'?w-(Number.isFinite(safe.right)?safe.right:0):w/2+240*unit;
      const hudTop=mode==='native'?topInset+4*unit:h/2-180*unit;
      const autoY=hudTop+((justDisplayEnabled||judgeDisplay.mode==='per')?60:45)*unit;
      drawStageText(ctx,'AUTO PLAY',hudRight,autoY,11*unit,120*unit,'right',uiColor);
      ctx.restore();
    }
    if(scene==='playing'&&!target&&!practiceFade){
      const ratio=canvas.clientWidth>0?canvas.width/canvas.clientWidth:1;
      drawPauseButton(ctx,w,h,{mode,color:uiColor,hovered:pauseButtonHover,pixelRatio:ratio,safe});
    if((scene==='playing'||scene==='replay')&&!target){
      // The back button (and the NODENOTE ↻ beside it) are Canvas-drawn in
      // the playfield colour, like the old HTML #stop which took uiColor.
      // Hidden while paused, as the old display rule hid #stop then; the
      // white entry veil below draws over them, as the old opacity fade did.
      const ratio=canvas.clientWidth>0?canvas.width/canvas.clientWidth:1;
      drawBackButton(ctx,w,h,{mode,color:uiColor,hovered:backHover,focused:hudFocusId==='back',pixelRatio:ratio,safe});
      if(document.body.dataset.uiStyle==='nodenote')drawResetButton(ctx,w,h,{mode,hovered:resetHover,focused:hudFocusId==='reset',pixelRatio:ratio,safe});
    }
    }
    if(scene==='paused'&&pausedInfo){
      if(pausedInfo.resuming){
        const remainingMs=resumeRemainingMs(pausedInfo,presentedAt);
        drawResumeCountIn(ctx,w,h,{mode,remainingMs,totalMs:pausedInfo.resumeMs,beats:pausedInfo.resumeBeats,cueMs:pausedInfo.cueMs});
      }else drawPauseStage(ctx,w,h,{mode,chart,focus:pauseFocus,uiStyle:document.body.dataset.uiStyle});
    }
    if(!target&&playEntryEpoch!==null){
      // Original PLAYER.drawUI() draws one white veil over its first 375ms.
      // The same AudioContext epoch starts the chart preroll: no second phase
      // or animation end callback is allowed to start audio or judgement.
      const opacity=playEntryOpacity(audio.currentTime-playEntryEpoch);
      if(opacity>0){
        ctx.save();ctx.globalAlpha=opacity;ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.restore();
      }else{
        playEntryEpoch=null;
      }
    }
    if(scene==='playing'&&initialDisplay){
      // Read the same presented audio sample as the note graphics; user input
      // calibration changes judgement only, not this announcement's clock.
      const at=presentedAt??audioOrigin+(t+inputOffset)/1000;
      const n=firstCountDigit(initialDisplay,at);
      if(at>=initialDisplay.end)initialDisplay=null;
      const label=n?String(n):'';
      if(countOutput&&countOutput.textContent!==label)countOutput.textContent=label;
      if(n){
        const unit=Math.min(w/480,h/360);
        // Full places the count on the real viewport height below the top HUD;
        // 4:3 keeps its authored fraction of the centered stage.
        const y=mode==='native'
          ?Math.max(topInset+56*unit,topInset+Math.max(0,h-topInset-(Number.isFinite(safe.bottom)?safe.bottom:0))*.26)
          :h*.26;
        // A white glyph alone disappears on the original white playfield.
        // Use the HUD's palette rule, plus a contrasting edge for changing chart art.
        const light=uiColor==='#000000'||(playEntryEpoch!==null&&playEntryOpacity(audio.currentTime-playEntryEpoch)>.5);
        const ink=light?'#22243e':'#ffffff',edge=light?'#ffffff':'#22243e',r=1.5*unit;
        for(const [dx,dy] of [[-r,0],[r,0],[0,-r],[0,r]])drawStageText(ctx,label,w/2+dx,y+dy,42*unit,60*unit,'center',edge);
        drawStageText(ctx,label,w/2,y,42*unit,60*unit,'center',ink);
      }
    }
  }
  if(scene==='ended'&&resultSummary){
    const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    drawResultStage(ctx,w,h,resultSummary,resultMotion(wasm,t-chart.offset,reduced),{
      gameMs:performance.now()-playerEpoch,reduced,mode,
      showJustPercent:resultSummary.showJustPercent??(justDisplayEnabled||judgeDisplay.mode==='per'),justPercent:resultSummary.justPercentText,
      replayActions:resultReplayActions(),
      hudHover:resultHoverId,hudFocus:resultFocusId,
      pixelRatio:canvas.width/(canvas.clientWidth||canvas.width),coarse:coarsePointer(),
      replayNotice,uiStyle:document.body.dataset.uiStyle,
    });
    resultScores?.draw(ctx,w,h,mode,{hoverId:resultHoverId,focusId:resultFocusId});
    // The original result keeps the completed seekbar and judgement marks
    // above the blue title bar. It is not a new seek control.
    if(chart!==practice){
      drawPlaybackProgress(ctx,w,h,chartEndMs,chartEndMs,
        playHudColor(palette?.background??fieldDefaults.field),null,playbackJudgments,mode,safe);
    }
  }
  if(practiceFade){
    const alpha=practiceFadeAlpha(practiceFade.fade);
    if(alpha>0){ctx.save();ctx.globalAlpha=alpha;ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.restore();}
  }
}

function now(){
  if(phase==='paused'&&pausedInfo)return pausedInfo.t;
  if(practiceFade)return practiceFade.t;
  if(!audio) return 0;
  return playbackTimeMs(contextTimeNow(),audioOrigin,inputOffset);
}
function updateKeys(){
  const previous=mask;
  mask=0;
  for(const k of held)mask|=1<<k;
  for(const bits of fingers.values())mask|=bits;
  if(phase==='playing')pressed|=mask&~previous;
}
function clearInput(){
  held.clear();fingers.clear();fieldPointers.clear();exactPresses.clear();noteTouchView=null;pressed=0;
  touchCounts=[0,0,0,0];touchInterrupted=0;updateKeys();
}
document.addEventListener('keydown',e=>{
  if(phase==='settings'){if(pendingRebind>=0)captureRebind(e);return;}
  const i=keys.indexOf(e.code);if(i<0||e.ctrlKey||e.altKey||e.metaKey||['INPUT','SELECT','TEXTAREA'].includes(e.target?.tagName))return;
  if(phase!=='playing')return;
  e.preventDefault();
  if(!held.has(i)&&!e.repeat){held.add(i);updateKeys();}
});
document.addEventListener('keyup',e=>{held.delete(keys.indexOf(e.code));updateKeys();});
function updateTouchLane({pointerId,clientX,clientY},rect){
  const insideY=rect.height>0&&clientY>=rect.top&&clientY<rect.bottom;
  const bits=insideY?touchContactMask(clientX,rect,touchDividers,tapLayout,screenMode):0;
  if(!bits)return fingers.delete(pointerId);
  if(fingers.get(pointerId)===bits)return false;
  fingers.set(pointerId,bits);
  return true;
}
function setFieldTouch({pointerId,clientX,clientY},down=false){
  const point=fieldPointers.get(pointerId)??{note:null,link:null};
  Object.assign(point,{pointerId,clientX,clientY});
  fieldPointers.set(pointerId,point);
  const rect=canvas.getBoundingClientRect();
  if(tapLayout==='note'){
   // A pointerdown must project the current clock (not the last painted
   // frame's z), and a held contact that missed can still pick one note as it
   // enters the slot and timing window (delayed pick, once per contact).
   if((down||phase==='playing'&&point.note===null)&&noteTouchView&&noteTouchView.w===canvas.width&&noteTouchView.h===canvas.height&&exactPresses.size<MAX_EXACT_TOUCH_IDS){
    const at=now(),view=refreshNoteTouchView(at);
    const screen=touchCanvasPoint(point,rect,canvas.width,canvas.height);
    if(screen&&view){
     const reserved=new Set(exactPresses);
     for(const other of fieldPointers.values())if(other.note!==null)reserved.add(other.note);
     let id=pickProjectedNote(screen,view,at,wasm.touch_note_window_ms(),wasm.touch_note_candidate,reserved,noteTouchSlot(view,rect),down);
     // No face matched: a tap on a link stroke claims the stroke's start
     // point (head within horizontal range, height ignored) and its relays.
     let linkPick=false;
     if(id===null){
      id=pickLinkStart(screen,view,records,at,wasm.touch_note_window_ms(),wasm.touch_note_candidate,reserved,noteTouchSlot(view,rect));
      linkPick=id!==null;
     }
     if(id!==null){
      point.note=id;
      if(records[id].joint)point.jointChain=records[id].chain;
      // A face tap on a chain member claims that member and its downstream
      // relays with it (the head is only the first case): a tap on the head
      // used to claim the head alone, so the whole chain missed the moment
      // the finger lifted or traced on. A non-chain note keeps the joint
      // neighbour claim.
      point.pending=linkPick?chainRelayTargets(id,records,wasm.touch_note_candidate,reserved)
       :records[id].chain!==undefined?chainRelayTargetsFrom(id,records,wasm.touch_note_candidate,reserved)
       :jointTargets(id,screen,view,records,at,wasm.touch_note_window_ms(),wasm.touch_note_candidate,reserved,noteTouchSlot(view,rect),down);
      for(const target of point.pending)if(exactPresses.size<MAX_EXACT_TOUCH_IDS)exactPresses.add(target);
     }
    }
   }
   return;
  }
  if(updateTouchLane(point,rect))updateKeys();
}
function sampleExactTouch(at=now()){
 const notes=[...exactPresses];exactPresses.clear();
 let view=noteTouchView;
 if(!view||view.w!==canvas.width||view.h!==canvas.height||!fieldPointers.size)return {notes,links:[]};
 const rect=canvas.getBoundingClientRect();
 view=refreshNoteTouchView(at)??view;
 const reserved=new Set(notes),windowMs=wasm.touch_note_window_ms(),slot=noteTouchSlot(view,rect);
 for(const point of fieldPointers.values()){
  if(point.note!==null)reserved.add(point.note);
 }
 for(const point of fieldPointers.values()){
  if(point.note!==null||notes.length>=MAX_EXACT_TOUCH_IDS)continue;
  const screen=touchCanvasPoint(point,rect,canvas.width,canvas.height);
  if(!screen)continue;
  let id=pickProjectedNote(screen,view,at,windowMs,wasm.touch_note_candidate,reserved,slot);
  let linkPick=false;
  if(id===null){
   id=pickLinkStart(screen,view,records,at,windowMs,wasm.touch_note_candidate,reserved,slot);
   linkPick=id!==null;
  }
  if(id!==null){
   point.note=id;
   if(records[id].joint)point.jointChain=records[id].chain;
   for(const target of linkPick?chainRelayTargets(id,records,wasm.touch_note_candidate,reserved)
    :records[id].chain!==undefined?chainRelayTargetsFrom(id,records,wasm.touch_note_candidate,reserved)
    :jointTargets(id,screen,view,records,at,windowMs,wasm.touch_note_candidate,reserved,slot)){
    if(notes.length>=MAX_EXACT_TOUCH_IDS)break;
    reserved.add(target);notes.push(target);
   }
  }
 }
 const active=new Set();
 for(let i=0;i<wasm.active_link_count();i++){
  const id=wasm.active_link_index(i);if(wasm.touch_link_active(id))active.add(id);
 }
 const links=active.size?coveredProjectedLinks(fieldPointers.values(),view,active,rect,view.w,view.h,slot):[];
 return {notes,links};
}
fieldElement.addEventListener('pointerdown',e=>{
  const playing=phase==='playing',recontact=tapLayout==='note'&&phase==='paused'&&pausedInfo?.resuming;
  if(!tapEnabled||(!playing&&!recontact)||!['touch','pen'].includes(e.pointerType))return;
  e.preventDefault();fieldElement.setPointerCapture(e.pointerId);
  setFieldTouch(e,playing);
});
fieldElement.addEventListener('pointermove',e=>{
  if(fieldPointers.has(e.pointerId))setFieldTouch(e);
});
for(const type of ['pointerup','pointercancel','lostpointercapture']) {
 fieldElement.addEventListener(type,e=>{
  if(type==='pointercancel')for(const id of fieldPointers.get(e.pointerId)?.pending??[])exactPresses.delete(id);
  fieldPointers.delete(e.pointerId);
  if(fingers.delete(e.pointerId))updateKeys();
 });
}
addEventListener('blur',()=>{
  clearInput();
  if(phase==='playing')pausePlay();
  else if(phase==='paused'&&pausedInfo?.resuming)cancelResume();
});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)return;
  if(phase==='replay'||replayExportJob)cancelReplay();
  else if(phase==='playing')pausePlay();
  else if(phase==='paused'&&pausedInfo?.resuming)cancelResume();
});
const meterAudio=(c,seconds,bpm)=>{
  const rate=c.sampleRate, out=c.createBuffer(1,Math.ceil(rate*seconds),rate), data=out.getChannelData(0);
  for(let beat=0;beat<seconds*bpm/60;beat++){
    const start=Math.round(beat*60*rate/bpm),strong=beat%4===0,note=[196,246.94,293.66,329.63][Math.floor(beat/4)%4];
    for(let n=0;n<rate*.29&&start+n<data.length;n++){
      const t=n/rate, pulse=Math.sin(2*Math.PI*(strong?96:145)*t)*Math.exp(-t*(strong?23:41))*.20;
      const tone=(Math.sin(2*Math.PI*note*t)+.27*Math.sin(4*Math.PI*note*t))*Math.exp(-t*14)*.12;
      const fade=Math.min(1,t*800);data[start+n]+=(pulse+tone)*fade;
    }
  }
  return out;
}
const titleMusic=createTitleMusic({context:()=>audio,volume:()=>audioPreferences.gain('music'),
 load(){const recording=preparedCatalogue.audio.get(titleRecording);if(!recording)throw Error('Title audio not prepared');return recording.arrayBuffer();},
});
audioPreferences.subscribe((channel,value)=>{
 if(channel==='music'){titleMusic.sync();menuPreview.wake();}
 if(channel==='music'&&musicGain)musicGain.gain.setTargetAtTime(value/100,audio.currentTime,.012);
});
function musicOutput(){
 if(!musicGain){
  musicGain=audio.createGain();
  musicGain.gain.value=audioPreferences.gain('music');
  musicGain.connect(audio.destination);
 }
 return musicGain;
}
async function ensureAudio(){
 if(!audio){
  audio=new (window.AudioContext||window.webkitAudioContext)();
  audio.addEventListener?.('statechange',menuPreview.wake);
 }
 const start=audio.state==='running'?null:audio.resume();
 try{
  effectsBus??=createSfxBus(audio);
  void effectsBus.preload();
 }catch{} // An unavailable SFX mixer must not stop chart audio.
 await start;
 titleMusic.sync();
 menuPreview.wake();
}
const playSfx=name=>effectsBus?.play(name);
// Canvas-drawn controls have no DOM node for bindSfxControls to match, so
// the title and nyaddon stages report their activations through these hooks
// instead (pointerdown prepares, a completed tap or keyboard activation
// pushes, mouse entry over a title pill hovers).
const canvasSfx={
 prepare:()=>{void ensureAudio().catch(()=>{});},
 push:()=>playSfx('button_push'),
 over:()=>playSfx('button_over'),
};
const unlockTitleAudio=event=>{
 if(event.isTrusted&&phase==='title')void ensureAudio().catch(()=>{});
};
document.addEventListener('pointerdown',unlockTitleAudio,{capture:true});
document.addEventListener('keydown',unlockTitleAudio,{capture:true});
// Tap-through guard: a touch that starts on one screen must not activate a
// control on another. When a pointerdown changes the phase (e.g. the play
// back arrow returns to the picker), the touchstart target (.field) is hidden
// by CSS while the finger is still down, and Chrome retargets the synthesized
// click to the element now under the finger — the picker gear sits at the
// same top-left spot, so Settings opened on its own. Record the phase at
// pointerdown; drop pointer clicks whose down belonged to another phase.
// Keyboard/AT clicks (detail 0) and programmatic clicks carry no pointerdown
// and are never dropped. The record is consumed by the click itself, so a
// later click always answers for its own pointerdown.
let tapThroughDown=null;
document.addEventListener('pointerdown',()=>{tapThroughDown={phase:document.body.dataset.phase};},true);
document.addEventListener('pointercancel',()=>{tapThroughDown=null;},true);
document.addEventListener('click',e=>{
  const down=tapThroughDown;tapThroughDown=null;
  if(!down||!e.detail)return;
  if(down.phase!==document.body.dataset.phase){e.preventDefault();e.stopPropagation();}
},true);
if(document.addEventListener)bindSfxControls(document,{
 prepare:()=>{void ensureAudio().catch(()=>{});},play:playSfx,
});
// Auto play uses the same WASM judge as manual input: each note is pressed at
// its authored time (all JUST) and active links keep their lane span covered.
// No input is recorded, so it can never create a replay or a best score.
function autoPlayMasks(t){
  let held=0,pressed=0;
  const links=wasm.active_link_count?.()??0;
  for(let i=0;i<links;i++){
    const link=wasm.active_link_index(i),edge=chart?.edges?.[link];
    if(!edge)continue;
    const a=records[edge[0]],b=records[edge[1]];
    if(!a||!b)continue;
    const span=b.time-a.time,f=span>0?Math.max(0,Math.min(1,(t-a.time)/span)):(t>=b.time?1:0);
    const lane=a.lane+(b.lane-a.lane)*f;
    // AUTO presses the same reach the judge uses: the pressable width
    // (NODENOTE hit width) when the chart carries one, else the visual one.
    const width=Math.max(.12,(Number(a.hitWidth??a.width)||1)+((Number(b.hitWidth??b.width)||1)-(Number(a.hitWidth??a.width)||1))*f);
    const reach=(width+1)/2-0.00001;
    for(let k=0;k<4;k++)if(Math.abs(lane-(k+1))<reach)held|=1<<k;
  }
  if(autoNotes)for(const n of autoNotes){
    if(n.time>t+22)break;
    if(n.time<t-58)continue;
    if(wasm.note_state(n.index)!==0)continue;
    const width=Math.max(.12,Number(n.hitWidth??n.width)||1),reach=(width+1)/2-0.00001;
    const near=Math.round(Number(n.lane)||1)-1;
    let bit=0;
    for(const k of [near,...[0,1,2,3].filter(x=>x!==near)]){
      if(k>=0&&k<4&&Math.abs(n.lane-(k+1))<reach){bit=1<<k;break;}
    }
    if(bit){pressed|=bit;held|=bit;}
  }
  return {held,pressed};
}
function frame(stamp,firstPlaybackTime){
  if(phase!=='playing')return;
  const frameStamp=Number.isFinite(stamp)?stamp:performance.now();
  if(practiceFade){
    const elapsed=Math.max(0,frameStamp-practiceFade.lastAt);
    practiceFade.lastAt=frameStamp;
    practiceFade.fade+=elapsed/PRACTICE_FADE_MS;
    if(practiceFade.fade>1){
      const target=practiceFade.targetMs;
      practiceFade=null;
      restartPractice(target);
      return;
    }
    draw(practiceFade.t,practiceFade.palette);
    animation=requestAnimationFrame(frame);
    return;
  }
  const t=firstPlaybackTime??now();
  const tap=sampleTouchRearm(fingers.values(),touchCounts,touchInterrupted);
  touchCounts=tap.counts;
  let keyMask=0;
  for(const lane of held)keyMask|=1<<lane;
  touchInterrupted=tap.release&~keyMask;
  let heldMask=mask&~touchInterrupted, pressedMask=(pressed|(tap.repress&~keyMask))&~touchInterrupted;
  let exact=tapEnabled&&tapLayout==='note'?sampleExactTouch(t):null;
  if(autoPlay){
    const auto=autoPlayMasks(t);
    autoMask=auto.held|auto.pressed;
    heldMask=auto.held;pressedMask=auto.pressed;exact=null;
  }else autoMask=0;
  recordAttempt?.recorder.frame(t,heldMask,pressedMask,exact);
  pressed=0;
  if(modSession){
    // The Mod ticks on the same chart clock the judgments use, after the
    // frame's input masks are settled. Mouse is canvas pixels converted to
    // Scratch stage units; mouseDown is not tracked, so it stays false.
    const scale=Math.min(canvas.width/480,canvas.height/360);
    modSession.tick({chartMs:t,heldLanes:[0,1,2,3].filter(lane=>heldMask>>lane&1),
      mouseX:modPointer?(modPointer.x-canvas.width/2)/scale:0,
      mouseY:modPointer?(canvas.height/2-modPointer.y)/scale:0,mouseDown:false});
  }
  if(how2Session){
    // HOW2 additionally reads the sampled palette and the ids of the notes
    // not yet judged (note_state 0). Both are computed only while a HOW2
    // session exists, so non-Mod play pays nothing for them.
    const scale=Math.min(canvas.width/480,canvas.height/360);
    const heldLanes=[0,1,2,3].filter(lane=>heldMask>>lane&1);
    const remainingNoteIds=[];
    for(const n of records)if(!wasm.note_state(n.index))remainingNoteIds.push(n.index);
    how2Session.tick({chartMs:t,heldLanes,palette:colors?.sample(t)??null,remainingNoteIds,
      mouseX:modPointer?(modPointer.x-canvas.width/2)/scale:0,
      mouseY:modPointer?(canvas.height/2-modPointer.y)/scale:0,mouseDown:false});
  }
  const {count,palette}=judgeAndPresent(t,heldMask,pressedMask,true,exact);
  // Re:LASER PRACTICE: FC restarts on MISS, AJ on any non-JUST judgement.
  let practiceFail=null;
  if(practiceMode!=='off'&&count){
    const judged=[];
    for(let i=0;i<count;i++){
      const note=wasm.judgment_note(i);
      judged.push({kind:wasm.judgment_kind(i),chartMs:Math.max(0,records[note].time-chart.offset)});
    }
    practiceFail=practiceFailure(practiceMode,judged);
  }
  if(replayReachedResult(wasm,t,endTime)){
    showResult();
    return;
  }
  if(practiceFail){
    const targetMs=practiceRestartTargetMs(practiceFail.chartMs);
    ++startGeneration;
    stopPlayCues();
    try{activeSource?.stop()}catch{}
    activeSource=null;
    clearInput();
    recordingPlay=null;
    recordAttempt=null;
    practiceFade={t,fade:0,lastAt:frameStamp,targetMs,palette};
    draw(t,palette);
    animation=requestAnimationFrame(frame);
    return;
  }
  animation=requestAnimationFrame(frame);
}

function judgeAndPresent(t,heldMask,pressedMask,paint,exact){
  const points=wasm.score_points(0),palette=colors?.sample(t)??null;
  applyReplayInputs(wasm,t,heldMask,pressedMask,exact);
  const combo=wasm.stat(3);hud={combo,points,miss:wasm.stat(2),far:wasm.stat(1)};
  const count=wasm.judgment_count();
  const feedback=wasm.feedback_count();
  // Judgements first so the Per display / Just% tracker already includes the
  // current frame's events before the popup labels are built.
  const entries=[];
  for(let i=0;i<count;i++){
    const kind=wasm.judgment_kind(i), errorMs=wasm.judgment_error_ms(i);
    const source=wasm.judgment_source?.(i)??1;
    const note=wasm.judgment_note(i);
    justTracker.add(kind,errorMs);
    if(judgeDisplay.njust&&isNJust(kind,errorMs))judgeNJust++;
    if(source===1&&(kind===1||kind===2||kind===3)&&Number.isFinite(errorMs))lastTimingError={kind,ms:errorMs};
    addTimingTick(timingTicks,{kind,errorMs,at:t,source});
    entries.push({note,kind,errorMs,source});
  }
  if(feedback){
    const baseColor=playHudColor(palette?.background??fieldDefaults.field);
    const percent=justTracker.percent();
    for(let i=Math.max(0,feedback-80);i<feedback;i++){
      const fromIndex=wasm.feedback_from(i),from=records[fromIndex],to=records[wasm.feedback_to(i)];
      const kind=wasm.feedback_kind(i);
      if(kind!==4&&from.longHead)continue; // Keep Long MISS, hide successful Long labels without changing score/timing.
      const f=wasm.feedback_fraction(i);
      let errorMs=0;
      if(kind!==4){
        const match=entries.find(entry=>entry.note===fromIndex&&entry.kind===kind&&entry.source===1);
        errorMs=match?match.errorMs:0;
      }
      const style=judgmentFeedback(kind,errorMs,{mode:judgeDisplay.mode,color:judgeDisplay.color,njust:judgeDisplay.njust,percent,baseColor});
      if(!style)continue;
      effects.push({kind,lane:from.lane+(to.lane-from.lane)*f,height:from.height+(to.height-from.height)*f,at:t,
        color:style.color,label:style.label??undefined,group:style.group});
    }
  }
  if(effects.length)effects=effects.filter(e=>e.at+judgmentLife(e.kind)>=t).slice(-80);
  if(paint)draw(t,palette);
  // The original draws the bar before loading the current frame's judgment log.
  if(chart!==practice)for(let i=0;i<count;i++){
    const kind=wasm.judgment_kind(i);
    if(kind!==1)addPlaybackJudgment(playbackJudgments,kind,records[wasm.judgment_log_note(i)].time-chart.offset,chartEndMs);
  }
  const percentVisible=justDisplayEnabled||judgeDisplay.mode==='per';
  const justText=percentVisible?`Just% ${formatJustPercent(justTracker.percent())}`:'';
  const timingText=judgementTimingText(lastTimingError,{mode:judgeDisplay.mode,njust:judgeDisplay.njust,percent:justTracker.percent()});
  const key=`${combo}:${points}:${justText}:${timingText}`;
  if(key!==lastHUD){
    lastHUD=key;el('combo').textContent=combo?`${combo} COMBO`:'';
    el('play-score').textContent=`スコア ${formatScore(points)}`;
    el('play-just-percent').textContent=justText;
    el('play-timing-error').textContent=timingText;
  }
  return {count,palette};
}
function resultFrame(){
  if(phase!=='ended'||!resultSummary)return;
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  draw(resultBackdrop+(reduced?0:performance.now()-resultEpoch));
  if(!reduced)animation=requestAnimationFrame(resultFrame);
}
function showResult(){
  // PLAYER.result keeps the current recording alive. Back still runs stops().
  stopTutorialMod();
  stopHow2Mod();
  clearInput();
  const delta=wasm.recommended_offset_delta();
  const published=replayJudgementSummary(wasm,justTracker.percent());
  const {score,rank,justPercent}=published;
  const auto=Boolean(currentPlay?.auto);
  const replay=auto?null:recordAttempt?.recorder.finish(published);
  completedReplay=replay?{replay,locator:recordAttempt.locator}:null;
  replayNotice=auto?'オートプレイ — 記録は保存されません。':!replay&&(recordAttempt||currentPlay?.replayUnavailable)?'このプレイのリプレイは記録できませんでした。':'';
  el('result-replay-status').textContent=replayNotice;
  if(completedReplay&&!sessionPacks.has(completedReplay.locator.packId)){
   const locator=completedReplay.locator;
   void Promise.resolve().then(()=>storeReplay(replayHistoryItem(replay,locator),replay)).catch(()=>{
    if(completedReplay?.replay===replay){replayNotice='履歴へ保存できませんでした。この画面では再生できます。';if(phase==='ended')draw(drawnTime);}
   });
  }
  recordAttempt=null;
  refreshReplayButtons();
  const justPercentText=formatJustPercent(justPercent);
  if(!auto&&recordingPlay)recordCompletedPlay(recordingPlay,score,rank,undefined,justPercent==null?undefined:roundJustPercent(justPercent,2),recordingFallback);
  recordingPlay=null;recordingFallback=null;
  const judgeMode=judgeDisplay.mode, judgeColor=Boolean(judgeDisplay.color);
  const njustOn=Boolean(judgeDisplay.njust);
  const njust=njustOn?judgeNJust:0;
  const showJustPercentOption=justDisplayEnabled||judgeMode==='per';
  resultSummary={
    recommendedOffset:Number.isFinite(delta)?{value:inputOffset+delta,delta}:null,
    title:chart.title,difficulty:chart.difficulty,author:typeof chart.author==='string'?chart.author:'',
    rank,score:formatScore(score),
    counts:published.counts,njust,judgeMode:njustOn?'eljust':'just',judgeColor,showJustPercent:showJustPercentOption,
    justPercent,justPercentText,auto,
  };
  syncResultSource();
  el('result-just-row').hidden=!showJustPercentOption;
  el('result-just-percent').textContent=showJustPercentOption?justPercentText:'';
  resultBackdrop=drawnTime;resultEpoch=performance.now();
  for(const field of ['title','difficulty','rank','score'])el('result-'+field).textContent=resultSummary[field];
  el('result-just').textContent=String(njustOn?Math.max(0,published.counts[0]-njust):published.counts[0]);
  el('result-far').textContent=String(published.counts[1]);
  el('result-miss').textContent=String(published.counts[2]);
  el('result-njust-row').hidden=!njustOn;
  el('result-njust').textContent=njustOn?String(njust):'';
  const recommendation=resultSummary.recommendedOffset;
  el('result-offset').textContent=recommendation
    ?`${recommendation.value} (${recommendation.delta>=0?'+':''}${recommendation.delta})`
    :'-';
  setPhase('ended');
  el('results').hidden=false;
  showOnlineResult();
  el('result-title').focus({preventScroll:true});
  resultFrame();
}
function leaveResult(){
  if(phase!=='ended')return;
  cancelReplay();
  const play=currentPlay;
  stops();
  if(play?.song)restorePlayReturn(play,'result',true);
  else if(allOpen)showAll('result');
  else if(selectedSong)showDifficulties(selectedSong,chart,true,'result');
  else {setPhase('title');el('title-canvas').focus({preventScroll:true});}
}
// One audio epoch for the recording, hit-sound cues and judgement clock.
// Normal starts schedule the recording from audio zero for the original
// four-second preroll. SKIP INTRO / PRACTICE restarts start the recording
// directly at the audio position that reaches the skip target at launch+4 s;
// notes before that target are passed without judging (WASM skip_before) and
// past hit cues are never scheduled.
function eligibleReplayLocator(launch,track){
 if(chart===practice||practiceMode!=='off'||!track||!launch.entry)return null;
 const ordinal=launch.song?.charts.indexOf(launch.entry);
 if(!Number.isSafeInteger(ordinal)||ordinal<0)return null;
 return {packId:track.packId,row:track.row,ordinal,title:launch.song.title,difficulty:launch.entry.difficulty,
  originalId:launch.entry.originalId??null,audioDigest:null};
}
async function replayAudioDigest(track){
 if(trackDecode?.id!==track?.id||!trackDecode?.file)return null;
 const found=trackDecode;
 found.digest??=found.file.arrayBuffer().then(async bytes=>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join(''));
 return found.digest;
}
function syncResultSource(confirmed=null){
 if(!resultSummary)return;
 const localName=currentPlay?.localPackTitle;
 const sourceLabel=rankSourceLabel(confirmed)||(localName?'Pack：'+localName:'');
 resultSummary.sourceLabel=sourceLabel;
 const elSource=el('result-source');
 elSource.textContent=sourceLabel;elSource.hidden=!sourceLabel;
}
function showOnlineResult(){
 const board=currentPlay?.ranked;
 if(phase!=='ended'||!resultScores||!board||!replayCanSubmitScore(completedReplay?.replay,{allowNote:board.replayJudgeVersion===NOTE_REPLAY_JUDGE_VERSION})||
    completedReplay.replay.judgeVersion!==board.replayJudgeVersion||completedReplay.replay.chartDigest!==board.revision.chartDigest||completedReplay.locator.audioDigest!==board.revision.audioDigest)return;
 syncResultSource(board.source);
 resultScores.set(board,resultSummary,completedReplay);
 draw(drawnTime);
}
async function beginOnlinePlay(play,locator,chartDigest){
 // The regular game's boot does not opt in. Only a known local archive, its
 // actual decoded recording and its chart are eligible, never a title guess.
 if(!resultScores||!locator?.audioDigest||!chartDigest||skipIntroMs!==0)return;
 const pack=packs.get(locator.packId);
 if(!isImportedPackId(locator.packId)||!['rlmap-v2','rmpack-v1'].includes(pack?.sourceFormat)||
    pack.nativeMods?.length||chart.modReferences?.length)return;
 const controller=new AbortController();
 play.rankedController=controller;
 try{
  let digest=rankedArchivalDigests.get(pack);
  if(!digest){
   digest=(async()=>{
    const archive=sessionPacks.get(locator.packId)?.archive??await readPackArchive(locator.packId);
    if(!archive||archive.size>64*1024*1024)return null;
    const hash=await crypto.subtle.digest('SHA-256',await archive.arrayBuffer());
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
   })();
   rankedArchivalDigests.set(pack,digest);
   void digest.catch(()=>rankedArchivalDigests.delete(pack));
  }
  const assetRevision=await digest;
  if(!assetRevision||currentPlay!==play||controller.signal.aborted)return;
  const release=pack.publicRelease&&pack.publicRelease.assetRevision===assetRevision?
   rankReleaseSelection({itemId:pack.publicRelease.itemId,itemVersion:pack.publicRelease.itemVersion,ordinal:play.entry?.publicSourceOrdinal}):null;
  if(pack.publicRelease&&!release)return;
  const board=await beginMapScore({assetRevision,chartDigest,audioDigest:locator.audioDigest,...release&&{release}},{noteTouch:play.noteTouch,allowNote:scoreboards.noteEnabled===true,fetcher:scoreboards.transport,signal:controller.signal});
  if(!board||currentPlay!==play||controller.signal.aborted)return;
  play.ranked=board;
  showOnlineResult();
 }catch{}finally{if(play.rankedController===controller)play.rankedController=null;}
}
async function loadReplayTarget(locator){
 const pack=packs.get(locator.packId);
 const song=pack?.songs.find((s,i)=>s.title===locator.title&&trackFor(s,pack.id,i)?.row===locator.row);
 const entry=song?.charts[locator.ordinal];
 if(!entry||entry.difficulty!==locator.difficulty||(entry.originalId??null)!==locator.originalId)
  throw Error('記録した版の譜面がありません。');
 const score=Number.isSafeInteger(entry.originalId)?preparedCatalogue.charts.get(entry.originalId):entry;
 if(!score)throw Error('記録した版の譜面がありません。');
 return {score,track:trackFor(song,pack.id,pack.songs.indexOf(song)),song,pack};
}
function resultReplayActions(){
 if(phase!=='ended')return [];
 return [{id:'history'},replayActionState.replay?{id:'replay'}:null,replayActionState.download?{id:'download'}:null].filter(Boolean);
}
function refreshReplayButtons(){
 replayActionState={replay:Boolean(completedReplay),download:Boolean(completedReplay)&&typeof replayExporter==='function'};
 if(phase==='ended')draw(drawnTime);
}
function activateResultButton(id){
 if(id==='back'){leaveResult();return;}
 if(id==='history'){openReplayHistoryDialog();return;}
 if(id==='launcher'||id==='center'){resultScores?.activate?.(id);return;}
 // The old HTML replay/download buttons were disabled while a replay job
 // ran; the Canvas handler gates the same way.
 if(replayJob||replayExportJob)return;
 if(id==='replay')void requestReplay(completedReplay);
 else if(id==='download'&&completedReplay)openReplayExportDialog(completedReplay);
}
function replayMessage(text){
 if(phase==='ended'){
  replayNotice=text;el('result-replay-status').textContent=text;draw(drawnTime);
 }
}
async function requestReplay(record,download=false){
 if(!record||replayJob||replayExportJob)return;
 let exportJob=null;
 try{
  if(download&&replayExporter){
   exportJob=new AbortController();replayExportJob=exportJob;refreshReplayButtons();
   replayMessage('動画を書き出しています…');
   await replayExporter(record,{startReplay,signal:exportJob.signal});
   if(phase==='ended'||phase==='settings')replayMessage('リプレイ動画を書き出しました。');
  }else await startReplay(record);
 }catch(error){
  if(error?.name!=='AbortError')replayMessage(error.message||'リプレイを開始できませんでした。');
  else if(download&&(phase==='ended'||phase==='settings'))replayMessage('動画の書き出しを取り消しました。');
 }finally{
  if(exportJob&&replayExportJob===exportJob){replayExportJob=null;refreshReplayButtons();}
 }
}
// All viewers use the same entry point. An exporter observes the Canvas and
// game audio buses at the boundaries, not a second replay implementation.
async function startReplay(record,{beforeStart,onFrame,onSound,onEnd,onAbort,signal,captureHeight,waitFrame,publishedRevision}={}){
 const origin=phase;
 if(replayJob||!record||!['ended','settings','songs','difficulty','packs'].includes(origin))throw new DOMException('Replay cancelled','AbortError');
 const controller=new AbortController(),job={origin,controller,onAbort,onEnd,onFrame,onSound,waitFrame,
  captureHeight:[360,720,1080].includes(captureHeight)?captureHeight:0};
 const externalAbort=()=>{if(replayJob===job)cancelReplay();};
 if(signal?.aborted)throw new DOMException('Replay cancelled','AbortError');
 signal?.addEventListener('abort',externalAbort,{once:true});
 job.disconnect=()=>signal?.removeEventListener('abort',externalAbort);
 const check=()=>{if(replayJob!==job||controller.signal.aborted)throw new DOMException('Replay cancelled','AbortError');};
 replayJob=job;
 replayNotice='';el('result-replay-status').textContent='';refreshReplayButtons();
 try{
  const playback=createReplayPlayer(record.replay);
  await ensureAudio();check();
  let buffer=activeBuffer,target=null;
  let direct=origin==='ended'&&completedReplay?.replay===record.replay;
  // Scoreboard replays carry the revision of the exact attempt shown on the
  // current result; every other saved/history item loads its own chart/audio.
  if(origin==='ended'&&!direct&&completedReplay&&publishedRevision&&buffer&&
     exactScoreRevision(publishedRevision,currentPlay?.ranked?.revision)&&
     record.replay.chartDigest===completedReplay.replay.chartDigest&&
     publishedRevision.audioDigest===completedReplay.locator.audioDigest)direct=true;
  if(!direct){
   target=await loadReplayTarget(record.locator);check();
   if(await replayChartDigest(target.score)!==record.replay.chartDigest)throw Error('譜面が編集されています。記録した版では再生できません。');
   check();buffer=await decodeTrack(target.track);check();
   if(await replayAudioDigest(target.track)!==record.locator.audioDigest)throw Error('音源が変更されています。記録した音源では再生できません。');
  }
  check();
  if(!replayTouchTargetsFit(record.replay,target?.score??chart))throw Error('リプレイの入力が譜面と一致しません。');
  if(beforeStart&&audioPreferences.gain('sfx')>0){
   if(!await effectsBus?.preload())throw Error('ヒット音を読み込めないため、動画を書き出せません。');
   check();
  }
  if((target?.score??chart).offset+record.replay.options.skipMs!==record.replay.options.skipBeforeMs&&record.replay.options.skipMs)
   throw Error('記録したスキップ位置を再現できません。');
  if(record.replay.options.skipBeforeMs!==null&&buffer&&record.replay.options.skipBeforeMs>buffer.duration*1000)
   throw Error('記録したスキップ位置を再現できません。');
  try{activeSource?.stop();}catch{}
  activeSource=null;stopPlayCues();menuPreview.stop({keepBuffer:true});
  const audioOutputs=[musicOutput(),effectsBus?.output].filter(Boolean);
  // Arrange the destination surface before an exporter inspects its size.
  job.returnState={
   origin,chart,selectedSong,selectedTrack,activePack,songs,pickerHidden:el('song-picker').hidden,
  };
  cancelAnimationFrame(animation);
  if(target){
   activatePack(target.pack.id);selectedSong=target.song;selectedTrack=target.track;
   usePackageMapGlyphs(target.song);routeChart(target.score);
   settings.hidden=true;el('song-picker').hidden=true;
  }
  el('results').hidden=true;
  setPhase('replay');syncCanvasGeometry();
  replayView={playback,record,job,held:0,last:record.replay.frames[0][0],ready:false};
  clearInput();clearHud();lastHUD='';wasm.reset();camera.reset();colors?.reset();
  draw(replayView.last);
  await beforeStart?.({canvas,audioContext:audio,audioOutputs,effectsBus,hasAudio:Boolean(buffer),signal:controller.signal});check();
  ++startGeneration;
  activeBuffer=buffer??null;
  inputOffset=record.replay.options.inputOffsetMs;
  replayView.epoch=audio.currentTime;replayView.frameIndex=0;
  scheduleAttempt(replayView.epoch,record.replay.options.skipMs,startGeneration,record.replay.options.sfxOffsetMs);
  replayView.ready=true;
  animation=requestAnimationFrame(replayFrame);
 }catch(error){
  if(replayJob===job)cancelReplay(error,false);
  throw error;
 }
}
async function replayFrame(){
 const view=replayView;
 if(phase!=='replay'||!view?.ready)return;
 let target=now();
 if(view.job.waitFrame){
  // A slow encoder may take longer than the song. Iterate every recorded
  // picture time without advancing the exported timeline during a stall.
  // Never run ahead of the music scheduler (long charts enqueue cues lazily).
  const at=view.epoch+view.frameIndex/30;
  if(at>contextTimeNow()){animation=requestAnimationFrame(replayFrame);return;}
  try{await view.job.waitFrame();}catch(error){if(replayView===view){cancelReplay(error,false);replayMessage(error.message);}return;}
  if(replayView!==view||phase!=='replay')return;
  view.frameIndex++;target=playbackTimeMs(at,audioOrigin,inputOffset);
 }
 view.playback.advance(target,(t,held,pressed,exact)=>{
  view.held=held;view.last=t;judgeAndPresent(t,held,pressed,false,exact);
 });
 const drawnJudgeTime=view.playback.done?view.last:target;
 draw(drawnJudgeTime);
 // Invert playbackTimeMs for precisely the scene we drew. Encoder startup,
 // output-device latency and a late final RAF are not part of the replay.
 try{view.job.onFrame?.(audioOrigin+(drawnJudgeTime+inputOffset)/1000);}catch(error){cancelReplay(error,false);replayMessage(error.message);return;}
 if(replayView!==view)return;
 if(!view.playback.done){animation=requestAnimationFrame(replayFrame);return;}
 const result=replayJudgementSummary(wasm,justTracker.percent());
 if(!replayReachedResult(wasm,view.last,endTime)||!replayResultsMatch(result,view.record.replay.result)){
  const error=Error('記録と再生の判定が一致しません。');
  cancelReplay(error,false);replayMessage(error.message);return;
 }
 finishReplay();
}
function finishReplay(error=null){
 const job=replayJob;if(!job)return;
 const started=phase==='replay';
 replayJob=null;replayView=null;job.disconnect();
 if(started){++startGeneration;cancelAnimationFrame(animation);stopPlayCues();}
 if(error)job.controller.abort(error);
 // Export observers must see the final gameplay pixels before the menus.
 try{
  const callback=error?job.onAbort:job.onEnd;
  const value=callback?.(error??undefined);
  value?.catch?.(()=>{});
 }catch{}
 if(started){
  try{activeSource?.stop();}catch{}
  activeSource=null;clearInput();
 }
 if(!started){refreshReplayButtons();return;}
 if(job.origin==='ended'){
  const from=job.returnState;
  // A history replay from the result may have swapped the loaded chart;
  // restore the completed attempt's chart before resuming its animation.
  if(from?.chart&&from.chart!==chart){
   selectedSong=from.selectedSong;selectedTrack=from.selectedTrack;
   routeChart(from.chart);
   if(from.activePack)activatePack(from.activePack);
   else {activePack=null;songs=from.songs??[];}
   usePackageMapGlyphs(selectedSong);
  }
  resultBackdrop=drawnTime;resultEpoch=performance.now();setPhase('ended');el('results').hidden=false;syncCanvasGeometry();
  refreshReplayButtons();
  resultFocusId=replayActionState.replay?'replay':'back';resultHoverId=null;resultFrame();
 }else if(job.origin==='settings'){
  const from=job.returnState;
  selectedSong=from?.selectedSong??null;selectedTrack=from?.selectedTrack??null;
  if(from?.chart)routeChart(from.chart);else stops();
  if(from?.activePack)activatePack(from.activePack);
  else {activePack=null;songs=from?.songs??[];setImportedGlyphs([]);}
  usePackageMapGlyphs(selectedSong);
  el('song-picker').hidden=from?.pickerHidden??false;
  setPhase('settings');settings.hidden=false;
  el('replay-history-toggle').focus({preventScroll:true});
 }else{
  // History replay started from the picker: return to the same selection view.
  const from=job.returnState;
  selectedSong=from?.selectedSong??null;selectedTrack=from?.selectedTrack??null;
  if(from?.chart)routeChart(from.chart);else stops();
  if(from?.activePack)activatePack(from.activePack);
  else {activePack=null;songs=from?.songs??[];setImportedGlyphs([]);}
  usePackageMapGlyphs(selectedSong);
  el('song-picker').hidden=from?.pickerHidden??false;
  setPhase(from?.origin??'songs');
 }
}
function cancelReplay(error=new DOMException('Replay cancelled','AbortError'),report=false){
 if(replayJob)finishReplay(error);
 if(replayExportJob&&!replayExportJob.signal.aborted)replayExportJob.abort(error);
 if(report)replayMessage(error.message);
}
function syncReplayRetention(){
 const keep=readReplayRetention(),input=el('option-replay-keep');
 input.value=String(keep);
 el('option-replay-keep-label').textContent='リプレイの保存数：'+keep+' 件';
}
function historyOpen(){
 return phase==='settings'&&!el('settings-system-panel').hidden&&el('replay-history-toggle').getAttribute('aria-expanded')==='true';
}
function clearReplayHistory(){
 ++historyLoad;el('replay-history-toggle').setAttribute('aria-expanded','false');
 el('replay-history-list').replaceChildren();el('replay-history-more').hidden=true;el('replay-history-more').dataset.cursor='';
}
const DOWNLOAD_ICON='<span class="replay-download-glyph" aria-hidden="true">↓</span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v11m0 0-4.5-4.5M12 14l4.5-4.5M4 16.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5"/></svg>';
function replayHistoryStamp(item){
 return new Date(item.finishedMs).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'});
}
async function readHistoryRecord(item){
 const replay=await readReplay(item.id);
 if(!replay)throw Error('このリプレイは履歴にありません。');
 return {replay,locator:item.locator};
}
function replayHistoryRow(item,{onPlay,onDownload}){
 const wrap=document.createElement('div');wrap.className='replay-history-row';
 const stamp=replayHistoryStamp(item);
 const row=document.createElement('button');row.type='button';row.className='replay-history-play';
 const stampLine=document.createElement('span');stampLine.className='replay-history-stamp';stampLine.textContent=stamp+' · '+item.score;
 const mainLine=document.createElement('span');mainLine.className='replay-history-main';
 mainLine.textContent=item.locator.title+' / '+item.locator.difficulty;
 row.append(stampLine,mainLine);
 row.setAttribute('aria-label','リプレイ '+item.locator.title+' / '+item.locator.difficulty+' '+item.score+' '+stamp);
 row.addEventListener('click',()=>void onPlay());
 wrap.append(row);
 if(replayExporter){
  const download=document.createElement('button');download.type='button';download.className='replay-download-icon';
  download.innerHTML=DOWNLOAD_ICON;
  download.setAttribute('aria-label','リプレイを書き出す '+item.locator.title+' / '+item.locator.difficulty);
  download.title='リプレイを書き出す';
  download.addEventListener('click',e=>{e.stopPropagation();void onDownload();});
  wrap.append(download);
 }
 return wrap;
}
async function renderReplayHistory(cursor=null){
 if(!historyOpen())return;
 const generation=++historyLoad,more=el('replay-history-more'),list=el('replay-history-list');
 if(cursor===null)list.replaceChildren();
 more.hidden=true;
 try{
  const items=await listReplayHistory(13,cursor);if(generation!==historyLoad||!historyOpen())return;
  if(!items.length&&!list.childElementCount){
   const text=document.createElement('p');text.className='option-readout';text.textContent='保存されたリプレイはありません。';list.append(text);
   const hint=document.createElement('p');hint.className='option-readout';hint.textContent='プレイが終わるとここに保存されます。';list.append(hint);
  }
  for(const item of items.slice(0,12)){
   const play=async()=>{
    if(replayJob||!historyOpen())return;
    try{const record=await readHistoryRecord(item);if(!historyOpen())return;await requestReplay(record);}
    catch(error){replayMessage(error.message);}
   };
   const download=async()=>{
    if(replayJob||replayExportJob||!historyOpen())return;
    try{const record=await readHistoryRecord(item);if(!historyOpen())return;openReplayExportDialog(record);}
    catch(error){replayMessage(error.message);}
   };
   list.append(replayHistoryRow(item,{onPlay:play,onDownload:download}));
  }
  if(items.length>12){more.dataset.cursor=items[11].id;more.hidden=false;}
 }catch{
  if(generation===historyLoad&&historyOpen())setSettingsStatus('リプレイの履歴を読み込めませんでした。');
 }
}
el('option-replay-keep').addEventListener('change',async e=>{
 if(!e.target.value||!e.target.checkValidity()){syncReplayRetention();return;}
 const keep=writeReplayRetention(e.target.valueAsNumber);syncReplayRetention();
 try{await trimReplays(keep);if(historyOpen())await renderReplayHistory();}
 catch{if(phase==='settings')setSettingsStatus('保存数は変更しましたが、履歴の整理に失敗しました。');}
});
el('replay-history-toggle').addEventListener('click',()=>{
 if(historyOpen()){clearReplayHistory();return;}
 el('replay-history-toggle').setAttribute('aria-expanded','true');void renderReplayHistory();
});
el('replay-history-more').addEventListener('click',e=>void renderReplayHistory(e.currentTarget.dataset.cursor));

// ---------------------------------------------------------------------------
// Direct replay history on the Canvas overlay (picker and result shortcuts
// share this list). The settings-panel inline list above stays as it is.
// ---------------------------------------------------------------------------
let historyDialogLoad=0,historyDialogItems=[],historyDialogCursor='',historyDialogStatus='',historyDialogLoaded=false;
function historyOverlayOpen(){
 return replayOverlay.open&&replayOverlay.kind==='history';
}
function closeReplayHistoryDialog(){
 ++historyDialogLoad;historyDialogStatus='';
 if(historyOverlayOpen())replayOverlay.close();
}
function showHistoryOverlay(){
 const rows=historyDialogItems.map(item=>{
  const stamp=replayHistoryStamp(item);
  return {id:item.id,sub:stamp+' · '+item.score,main:item.locator.title+' / '+item.locator.difficulty,
   ariaPlay:'リプレイ '+item.locator.title+' / '+item.locator.difficulty+' '+item.score+' '+stamp,
   ariaDownload:'リプレイを書き出す '+item.locator.title+' / '+item.locator.difficulty,
   download:Boolean(replayExporter)};
 });
 replayOverlay.show({kind:'history',title:'リプレイ履歴',rows,
  more:historyDialogCursor!=='',moreLabel:'さらに表示',
  status:historyDialogStatus,emptyText:'保存されたリプレイはありません。',loaded:historyDialogLoaded,
  onClose:closeReplayHistoryDialog,
  onAction:(action,id)=>{
   if(action==='more'){void renderDialogHistory(historyDialogCursor);return;}
   const item=historyDialogItems.find(entry=>entry.id===id);if(!item)return;
   if(action==='play')void playDialogHistory(item);
   else if(action==='download')void downloadDialogHistory(item);
  }});
}
function openReplayHistoryDialog(){
 historyDialogStatus='';historyDialogItems=[];historyDialogCursor='';historyDialogLoaded=false;
 showHistoryOverlay();
 void renderDialogHistory();
}
async function playDialogHistory(item){
 if(replayJob||replayExportJob)return;
 try{
  const record=await readHistoryRecord(item);
  if(!historyOverlayOpen())return;
  closeReplayHistoryDialog();await requestReplay(record);
 }catch(error){historyDialogStatus=error.message;showHistoryOverlay();}
}
async function downloadDialogHistory(item){
 if(replayJob||replayExportJob)return;
 try{
  const record=await readHistoryRecord(item);
  if(!historyOverlayOpen())return;
  openReplayExportDialog(record);
 }catch(error){historyDialogStatus=error.message;showHistoryOverlay();}
}
async function renderDialogHistory(cursor=null){
 if(!historyOverlayOpen())return;
 const generation=++historyDialogLoad;
 if(cursor===null){historyDialogItems=[];historyDialogCursor='';}
 try{
  const items=await listReplayHistory(13,cursor);
  if(generation!==historyDialogLoad||!historyOverlayOpen())return;
  historyDialogItems.push(...items.slice(0,12));
  historyDialogCursor=items.length>12?items[11].id:'';
  historyDialogLoaded=true;
  showHistoryOverlay();
 }catch{
  if(generation===historyDialogLoad&&historyOverlayOpen()){
   historyDialogLoaded=true;
   historyDialogStatus='リプレイの履歴を読み込めませんでした。';
   showHistoryOverlay();
  }
 }
}

// ---------------------------------------------------------------------------
// Replay export settings on the Canvas overlay + background fast export.
// ---------------------------------------------------------------------------
let exportChoice={aspect:'4:3',hud:{titleDifficulty:true,scoreCombo:true,justPercent:true,keyGuide:true,timingBar:true},quality:360};
let pendingExport=null;
function exportOverlayModel(){
 const frame=replayExportFrame({aspect:exportChoice.aspect,quality:exportChoice.quality,
  currentWidth:canvas.clientWidth||canvas.width,currentHeight:canvas.clientHeight||canvas.height,screenMode});
 const hudLabels=[['titleDifficulty','曲名・難易度'],['scoreCombo','スコア・コンボ'],['justPercent','Just%'],['keyGuide','キーガイド'],['timingBar','タイミングバー']];
 return {kind:'export',title:'リプレイを書き出す',
  sections:[
   {id:'aspect',title:'画面の比率',options:[
    {id:'4:3',label:'4:3',selected:exportChoice.aspect==='4:3'},
    {id:'16:9',label:'16:9',selected:exportChoice.aspect==='16:9'},
    {id:'9:16',label:'9:16',selected:exportChoice.aspect==='9:16'},
    {id:'screen',label:'現在画面',selected:exportChoice.aspect==='screen'}]},
   {id:'hud',title:'HUD 表示',options:hudLabels.map(([id,label])=>({id,label,selected:exportChoice.hud[id]!==false}))},
   {id:'quality',title:'画質',options:[
    {id:'360',label:'軽量 360p',selected:exportChoice.quality===360},
    {id:'720',label:'標準 720p',selected:exportChoice.quality===720},
    {id:'1080',label:'高画質 1080p',selected:exportChoice.quality===1080}]},
  ],
  detail:'出力サイズ：'+replayExportFrameLabel(frame)+'・WebM（VP8 + Opus）',
  buttons:[{id:'cancel',label:'キャンセル'},{id:'start',label:'書き出す',primary:true}],
  onClose:()=>{pendingExport=null;replayOverlay.close();},
  onAction:(action,key)=>{
   if(action==='toggle'){
    const [group,value]=String(key).split('|');
    if(group==='aspect')exportChoice.aspect=value;
    else if(group==='hud')exportChoice.hud[value]=!(exportChoice.hud[value]!==false);
    else if(group==='quality')exportChoice.quality=Number(value);
    replayOverlay.show(exportOverlayModel());
    return;
   }
   if(action==='cancel'){pendingExport=null;replayOverlay.close();return;}
   if(action==='start'){
    const record=pendingExport;if(!record)return;
    const choice={aspect:exportChoice.aspect,hud:{...exportChoice.hud},quality:exportChoice.quality};
    pendingExport=null;replayOverlay.close();
    void startExportFromDialog(record,choice);
   }
  }};
}
function openReplayExportDialog(record){
 if(!record?.replay||!record.locator||typeof replayExporter!=='function')return;
 if(replayJob||replayExportJob)return;
 pendingExport=record;
 const prefs=readReplayExportPrefs();
 exportChoice={aspect:prefs.aspect,hud:{...prefs.hud},quality:getReplayHeight()};
 replayOverlay.show(exportOverlayModel());
}
async function startExportFromDialog(record,choice){
 if(replayJob||replayExportJob)return;
 const job=new AbortController();replayExportJob=job;refreshReplayButtons();
 writeReplayExportPrefs({aspect:choice.aspect,hud:choice.hud});
 setReplayHeight(choice.quality);
 const abort=()=>{if(replayExportJob)replayExportJob.abort(new DOMException('動画の書き出しをキャンセルしました。','AbortError'));};
 let lastPercent=-1;
 const showProgress=percent=>{
  percent=Math.max(0,Math.min(100,Math.round(percent)));
  if(percent===lastPercent)return;lastPercent=percent;
  replayOverlay.show({kind:'progress',title:'リプレイを書き出しています…',
   percent,progressText:percent+'%',
   buttons:[{id:'abort',label:'キャンセル'}],
   onClose:abort,
   onAction:action=>{if(action==='abort')abort();}});
 };
 showProgress(0);
 const onProgress=value=>showProgress((Number.isFinite(value)?value:0)*100);
 try{
  const result=await exportReplayOffscreen(record,choice,{signal:job.signal,onProgress});
  if(!await isWebM(result.blob))throw new Error('このブラウザーでは音声付きWebMを書き出せません。');
  const name=[record.locator?.title,record.locator?.difficulty,'Replay'].filter(Boolean).join('-');
  downloadReplayWebM(result.blob,name);
  showProgress(100);
  replayMessage('リプレイ動画を書き出しました。');
 }catch(error){
  if(error?.name==='AbortError')replayMessage('動画の書き出しを取り消しました。');
  else replayMessage(error?.message||'リプレイを書き出せませんでした。');
 }finally{
  if(replayOverlay.open&&replayOverlay.kind==='progress')replayOverlay.close();
  if(replayExportJob===job)replayExportJob=null;
  refreshReplayButtons();
 }
}
// Off-screen fixed-step replay renderer: steps the same WASM judge and the
// same draw() at 30 fps without real-time playback or a full-screen take-over,
// feeds WebCodecs VP8 frames, mixes the soundtrack with OfflineAudioContext
// and muxes the WebM. Progress is cancellable.
async function exportReplayOffscreen(record,choice,{signal,onProgress}={}){
 const abort=()=>new DOMException('動画の書き出しをキャンセルしました。','AbortError');
 if(signal?.aborted)throw abort();
 const replay=record.replay;
 if(!record.locator||!replay?.frames?.length)throw new Error('リプレイがありません。');
 const origin=phase;
 const frame=replayExportFrame({aspect:choice.aspect,quality:choice.quality,
  currentWidth:canvas.clientWidth||canvas.width,currentHeight:canvas.clientHeight||canvas.height,screenMode});
 await ensureAudio();
 if(!await canEncode(audio,frame.width,frame.height,frame.quality))
  throw new DOMException('このブラウザーでは音声付きWebMを書き出せません。','NotSupportedError');
 const direct=origin==='ended'&&completedReplay?.replay===replay;
 let target=null,buffer=activeBuffer??null;
 if(!direct){
  target=await loadReplayTarget(record.locator);
  if(await replayChartDigest(target.score)!==replay.chartDigest)throw new Error('譜面が編集されています。記録した版では再生できません。');
  buffer=await decodeTrack(target.track);
  if(!buffer)throw new Error('リプレイの音源を読み込めませんでした。');
  if(await replayAudioDigest(target.track)!==record.locator.audioDigest)throw new Error('音源が変更されています。記録した音源では再生できません。');
 }else if(!buffer&&selectedTrack)buffer=await decodeTrack(selectedTrack);
 if(!buffer)throw new Error('リプレイの音源を読み込めませんでした。');
 if(signal?.aborted)throw abort();
 const targetChart=target?.score??chart;
 if(!replayTouchTargetsFit(replay,targetChart))throw new Error('リプレイの入力が譜面と一致しません。');
 if((targetChart.offset+replay.options.skipMs)!==replay.options.skipBeforeMs&&replay.options.skipMs)
  throw new Error('記録したスキップ位置を再現できません。');
 if(replay.options.skipBeforeMs!==null&&replay.options.skipBeforeMs>buffer.duration*1000)
  throw new Error('記録したスキップ位置を再現できません。');
 const sfxGain=audioPreferences.gain('sfx'),musicGain=audioPreferences.gain('music');
 let hitBuffer=null;
 if(sfxGain>0){
  const ready=await effectsBus?.preload();
  if(!ready)throw new Error('ヒット音を読み込めないため、動画を書き出せません。');
  hitBuffer=effectsBus.getBuffer?.('hitnotes')??null;
  if(!hitBuffer)throw new Error('ヒット音を読み込めないため、動画を書き出せません。');
 }
 if(signal?.aborted)throw abort();
 const saved={
  chart,guides,camera,colors,records,drawOrder,zValues,drawableLinks,endTime,chartEndMs,autoNotes,
  selectedSong,selectedTrack,activePack,songs,inputOffset,drawnTime,lastHUD,progressPointer,backColor,
  hud:{...hud},effects:effects.slice(),timingTicks:timingTicks.slice(),
  playbackJudgments:playbackJudgments.slice(),lastTimingError,
 };
 const switched=Boolean(target)&&target.score!==chart;
 if(switched){
  routeChart(target.score);
  activatePack(target.pack.id);selectedSong=target.song;selectedTrack=target.track;
  usePackageMapGlyphs(target.song);
  el('song-picker').hidden=true;settings.hidden=true;el('results').hidden=true;
 }
 try{
  try{activeSource?.stop();}catch{}
  activeSource=null;stopPlayCues();menuPreview.stop({keepBuffer:true});
  cancelAnimationFrame(animation);
  clearInput();clearHud();lastHUD='';wasm.reset();camera.reset();colors?.reset();
  progressPointer=null;pausedInfo=null;pausedInfo;practiceFade=null;playEntryEpoch=null;initialDisplay=null;
  const timeline=replayExportTimeline({replay,chart:targetChart,audioDurationMs:buffer.duration*1000});
  const skip=timeline.skipMs;if(skip>0)wasm.skip_before(targetChart.offset+skip);
  inputOffset=timeline.inputOffsetMs;
  const {plan}=replayExportAudioPlan({replay,chart:targetChart,buffer,noteTimes:records.map(r=>r.time),hitBuffer,musicGain,sfxGain,audioDurationMs:buffer.duration*1000});
  const exportCanvas=document.createElement('canvas');exportCanvas.width=frame.width;exportCanvas.height=frame.height;
  const exportCtx=exportCanvas.getContext('2d',{alpha:false});
  if(!exportCtx)throw new Error('動画画面を準備できません。');
  const encoder=createFastReplayEncoder({canvas:exportCanvas,width:frame.width,height:frame.height,quality:frame.quality,signal});
  try{
   const target2={ctx:exportCtx,width:frame.width,height:frame.height,mode:frame.mode,scene:'replay',
    hud:choice.hud??{},safe:{top:0,right:0,bottom:0,left:0},held:0};
   const playback=createReplayPlayer(replay);
   let held=0,last=replay.frames[0][0],i=0,lastStamp=0;
   const endFrame=replay.frames.at(-1)?.[0]??0;
   const maxFrames=Math.max(1,Math.ceil((timeline.clock.audioOrigin*1000+endFrame+timeline.inputOffsetMs)/1000*30)+4);
   for(;;){
    if(signal?.aborted)throw abort();
    const at=i/30;
    const targetTime=replayExportJudgementTime(timeline,at);
    playback.advance(targetTime,(t,h,p,exact)=>{held=h;last=t;judgeAndPresent(t,h,p,false,exact);});
    const drawn=playback.done?last:targetTime;
    draw(drawn,undefined,undefined,{...target2,held});
    const presented=Math.max(0,timeline.clock.audioOrigin+(drawn+timeline.inputOffsetMs)/1000);
    lastStamp=Math.max(1,Math.round(presented*1e6));
    await encoder.encodeFrame(lastStamp);
    onProgress?.(0.03+0.52*Math.min(1,i/Math.max(1,maxFrames)));
    if(playback.done)break;
    i++;
    if(i>250000)throw new Error('リプレイが長すぎます。');
    if(i%3===0)await new Promise(resolve=>setTimeout(resolve,0));
   }
   onProgress?.(0.56);
   const durationSec=Math.max(1,lastStamp)/1e6;
   const events=plan.finish(durationSec);
   const result=await encoder.finish({durationUs:lastStamp+33333,events,onProgress:p=>onProgress?.(0.56+0.44*p)});
   onProgress?.(1);
   return result;
  }finally{
   // Safe to call after finish too: a closed writer ignores the abort.
   try{encoder.abort?.();}catch{}
  }
 }finally{
  // Restore the visible screen and its state exactly as before the export.
  try{
   clearHud();
   if(switched){
    selectedSong=saved.selectedSong;selectedTrack=saved.selectedTrack;
    if(saved.chart)routeChart(saved.chart);
    if(saved.activePack)activatePack(saved.activePack);
    else {activePack=null;songs=saved.songs??[];}
    usePackageMapGlyphs(selectedSong);
   }
   el('song-picker').hidden=saved.pickerHidden??el('song-picker').hidden;
   settings.hidden=saved.settingsHidden??settings.hidden;
   el('results').hidden=saved.resultsHidden??el('results').hidden;
   hud=saved.hud;effects=saved.effects;
   playbackJudgments.length=0;playbackJudgments.push(...saved.playbackJudgments);
   timingTicks.length=0;timingTicks.push(...saved.timingTicks);
   lastTimingError=saved.lastTimingError;inputOffset=saved.inputOffset;progressPointer=saved.progressPointer;
   backColor=saved.backColor;lastHUD=saved.lastHUD;drawnTime=saved.drawnTime;
   if(origin==='ended'){
    setPhase('ended');el('results').hidden=false;syncCanvasGeometry();
    resultBackdrop=drawnTime;resultEpoch=performance.now();
    draw(drawnTime);resultFrame();
   }else if(origin==='settings'){
    setPhase('settings');settings.hidden=false;draw(drawnTime);
   }else if(['songs','difficulty','packs'].includes(origin)){
    setPhase(origin);el('song-picker').hidden=false;
   }
  }catch{}
 }
}

function scheduleAttempt(epoch,requestedSkipMs,ticket,adjustment=sfxTiming.get(),announce=false){
  const imported=chart!==practice;
  const requested=imported?Math.max(0,Math.round(Number(requestedSkipMs)||0)):0;
  const durationMs=activeBuffer?activeBuffer.duration*1000:Infinity;
  const targetBeat=requested?wasm.chart_beat(chart.offset+requested):0;
  let clock=skipIntroStart(epoch,chart.offset,requested,imported,durationMs,{bpm:chart.bpm,tempo:chart.tempo,targetBeat});
  const skip=clock.skipMs>0?clock.skipMs:0;
  if(skip>0)wasm.skip_before(chart.offset+skip);
  if(announce&&initialCountEnabled){
    const plan=firstNoteCountPlan(records,b=>wasm.beat_time(b),n=>wasm.note_state(n.index)===0,inputOffset);
    // Overlay the counts on the original start timeline. Never move the
    // transport; beats before this epoch are simply dropped.
    const count=initialCountSchedule(clock,plan,epoch,{sfxLeadMs:defaultSfxOffsetMs+adjustment,inputOffsetMs:inputOffset});
    initialDisplay=count.display;
    if(initialDisplay){
      // Keep the count audible on the note hit-sound basis and never schedule
      // a cue in the past (a beat sitting exactly on the epoch).
      const cues=count.cues.map(when=>Math.max(when,epoch));
      const begin=cues[0];
      resumeCues.start(effectsBus?.schedule,begin,cues.map(w=>(w-begin)*1000));
    }
  }
  audioOrigin=clock.audioOrigin;audioStartMs=clock.audioStartMs;activeSkipMs=skip;
  if(activeBuffer){
    const output=musicOutput();
    activeSource=audio.createBufferSource();activeSource.buffer=activeBuffer;activeSource.connect(output);
    const offset=clock.audioStartMs/1000;
    if(offset>0)activeSource.start(clock.startAt,offset);
    else activeSource.start(clock.startAt);
    replayJob?.onSound?.({buffer:activeBuffer,when:clock.startAt,epoch,offset,gain:output.gain.value});
  }
  if(noteCues&&effectsBus){
    const cues=noteCues,bus=effectsBus,origin=audioOrigin;
    const fromMs=skip>0?chart.offset+skip:0;
    void bus.preload().then(ready=>{
      if(!ready||ticket!==startGeneration||noteCues!==cues)return;
      cues.start(audio,origin,bus.schedule,adjustment,fromMs);
    });
  }
  return {skipMs:skip,audioStartMs:clock.audioStartMs,startAt:clock.startAt,audioOrigin};
}
function restartPractice(targetMs){
  if(phase!=='playing'||!activeBuffer)return;
  const ticket=++startGeneration;
  try{activeSource?.stop()}catch{}
  activeSource=null;
  stopPlayCues();
  wasm.reset();
  clearHud();
  clearInput();
  pressed=0;
  practiceFade=null;
  const epoch=audio.currentTime;
  scheduleAttempt(epoch,targetMs,ticket);
  playEntryEpoch=null;
  lastHUD='';
  syncCanvasGeometry();
  frame();
}
// Tutorial Mod session for this play. Creating it never blocks or breaks
// play: a failed import or a chart without 'how2play' simply leaves no
// session, and the loader disables itself on any runtime error.
async function startTutorialMod(){
  modSession=null;
  if(!MOD_PLAY_ENABLED)return;
  try{
    const {createTutorialModSession}=await import('./mod-play.mjs');
    modSession=await createTutorialModSession({chart,wasm,keyCodes:keys,enabled:true});
    modSession?.start();
  }catch{modSession=null;}
}
function stopTutorialMod(){
  if(!modSession)return;
  try{modSession.stop();}catch{}
  modSession=null;
}
// HOW2 Mod session for this play, same shape as the tutorial one: off
// (MOD_HOW2_ENABLED) until its own gate passes. A failed import or a chart
// without 'how2mod' simply leaves no session.
async function startHow2Mod(){
  how2Session=null;
  if(!MOD_HOW2_ENABLED)return;
  try{
    const {createHow2ModSession}=await import('./mod-play.mjs');
    how2Session=await createHow2ModSession({chart,wasm,keyCodes:keys,enabled:true});
    how2Session?.start();
  }catch{how2Session=null;}
}
function stopHow2Mod(){
  if(!how2Session)return;
  try{how2Session.stop();}catch{}
  how2Session=null;
}
async function startPlay(launch){
 if(phase==='playing'||phase==='paused'||pendingPickerLaunch!==launch)return;
 const ticket=++startGeneration;setPhase('starting');
 try{
   if(!await launch.audioReady)throw Error('Audio could not start');
   if(ticket!==startGeneration||pendingPickerLaunch!==launch)return;
   const track=selectedTrack;
   let buffer;
   try{buffer=chart===practice?meterAudio(audio,(endTime+1000)/1000,chart.bpm):await decodeTrack(track);}
   catch(error){if(ticket===startGeneration)menuPreview.loadFailed(track);throw error;}
   if(ticket!==startGeneration)return;
   if(launch.exit&&!await launch.exit)return;
   if(ticket!==startGeneration||pendingPickerLaunch!==launch)return;
   // The network bank is already at boot; finish context-local decode before
   // issuing the shared music/hit schedule rather than omitting early cues.
   if(effectsBus)await effectsBus.preload();
   if(ticket!==startGeneration||pendingPickerLaunch!==launch)return;
   const locator=eligibleReplayLocator(launch,track);
   let chartDigest=null;
   if(locator){
    try{[chartDigest,locator.audioDigest]=await Promise.all([replayChartDigest(chart),replayAudioDigest(track)]);}
    catch{chartDigest=null;}
   }
   if(ticket!==startGeneration||pendingPickerLaunch!==launch)return;
   el('song-picker').hidden=true;clearPickerLoading();
   wasm.reset();camera.reset();colors?.reset();pressed=0;inputOffset=Math.max(-500,Math.min(500,Number(el('offset').value)||0));
   pausedInfo=null;++pauseGeneration;pauseFocus=0;pauseButtonHover=false;canvas.style.cursor='';pauseStatus.textContent='';practiceFade=null;
   const noteTouch=tapEnabled&&tapLayout==='note';
   const playPack=track?.packId&&packs.get(track.packId);
   const localPackTitle=chart!==practice&&(playPack?.id==='original'||playPack?.sourceFormat==='rmpack-v1')&&typeof playPack.title==='string'?
    playPack.title.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,160):'';
   const auto=autoPlay;
   currentPlay={noteTouch,song:launch.song??null,entry:launch.entry??null,origin:launch.origin,recordKey:launch.recordKey??null,recordFallback:launch.recordFallback??null,
    replayUnavailable:Boolean(locator&&!chartDigest),localPackTitle,auto};
   menuPreview.stop({keepBuffer:true});
   const epoch=audio.currentTime;
   activeBuffer=buffer??null;
   const start=scheduleAttempt(epoch,chart===practice?0:skipIntroMs,ticket,sfxTiming.get(),true);
   recordAttempt=!auto&&chartDigest?{locator,recorder:createReplayRecorder({chartDigest,noteTouch,options:{
    inputOffsetMs:inputOffset,skipMs:start.skipMs,skipBeforeMs:start.skipMs?chart.offset+start.skipMs:null,sfxOffsetMs:sfxTiming.get(),
   }})}:null;
   playEntryEpoch=chart!==practice&&!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches?epoch:null;
   playerEpoch=performance.now();
   recordingPlay=auto||chart===practice||practiceMode!=='off'?null:launch.recordKey;
   recordingFallback=recordingPlay?launch.recordFallback??null:null;
   setPhase('playing');clearHud();lastHUD='';
   if(!auto)void beginOnlinePlay(currentPlay,locator,chartDigest);
   // The playing phase exposes the canvas before its ResizeObserver runs.
   await startTutorialMod();
   await startHow2Mod();
   syncCanvasGeometry();
   frame();
 }catch(e){if(ticket===startGeneration)leavePlay();}
}
function trackFor(song,packId=activePack,songIndex=songs.indexOf(song)){
  const track=packTrackIdentity(packId,song,songIndex);
  if(!track)return null;
  const {row,audioAsset}=track;
  const pack=packs.get(packId),approved=approvedAudio(packId,song.title);
  const remote=pack?.remoteAudio?.[row]??audioAsset??approved?.asset;
  return {...track,title:song.title,packId,packaged:pack?.packageMaps?.[row]?.media,embedded:pack?.embeddedAudio?.[row],remote:isScratchSoundAsset(remote)?remote:null,approved};
}
async function audioRecord(id){
  if(songAudio.has(id))return songAudio.get(id);
  const record=await readSongAudio(id).catch(()=>null);
  if(isImportedPackId(trackPackId(id))&&!packs.has(trackPackId(id)))return null;
  if(!songAudio.has(id))songAudio.set(id,record);
  return songAudio.get(id);
}
// Keep one resolved/in-flight recording. Preview and game both use this path,
// including the locally-assigned file and the fallback when it is unreadable.
function discardTrackDecode(id,{pendingOnly=false}={}){
 if(!trackDecode||trackDecode.id===id||pendingOnly&&trackDecode.complete)return;
 const stale=trackDecode;trackDecode=null;stale.controller.abort();
}
function decodeTrack(track){
 if(!track)return Promise.resolve(null);
 if(trackDecode?.id===track.id)return trackDecode.promise;
 discardTrackDecode();
 const controller=new AbortController(),load={id:track.id,controller,promise:null,complete:false};
 const {signal}=controller;
 const owner=packs.get(track.packId),proof=recordingProofState(owner,track.id),epoch=proof?.epoch;
 const check=()=>{if(signal.aborted)throw new DOMException('Audio selection changed','AbortError');};
 const decode=async file=>{
  check();
  const buffer=await audio.decodeAudioData(await file.arrayBuffer());
  check();
  if(!(buffer.duration>0))throw Error('音源が空です。');
  load.file=file;
  if(proof&&!proof.token&&validatedSongRecordingBlob(file)){
   // Share the already-owned positive decode and replay digest, with the
   // vendor audio/override epoch captured before any async work began.
   void replayAudioDigest(track).then(digest=>publishRecordingProof(owner,track,epoch,digest),()=>{});
  }
  return buffer;
 };
 load.promise=(async()=>{
  const assigned=await audioRecord(track.id);check();
  if(assigned&&!unreadableAudio.has(assigned)){
   try{return await decode(assigned.file);}
   catch(e){check();unreadableAudio.add(assigned);}
  }
  let recording;
  if(track.packId==='original'){
   recording=preparedCatalogue.audio.get(track.remote);
   if(!recording)throw Error('内蔵音源がありません。再読み込みしてください。');
  }else if(track.packaged){
   const {readPackagedAudio}=await import('./package-formats.mjs');
   const archive=sessionPacks.get(track.packId)?.archive??await readPackArchive(track.packId);
   recording=archive?await readPackagedAudio(archive,track.packaged,signal):null;
   if(!recording)throw Error('Packageの音源が見つかりません。');
  }else if(track.embedded){
   const archive=sessionPacks.get(track.packId)?.archive??await readPackArchive(track.packId);
   recording=archive?await readScratchAudio(archive,track.embedded):null;
   if(!recording)throw Error('Packageの音源が見つかりません。');
  }else if(track.remote){
   recording=sessionPacks.get(track.packId)?.recordings.get(track.remote)??await readPackRecording(track.packId,track.remote);
   if(!recording)throw Error('Packageの音源がありません。譜面を取り込み直してください。');
  }else if(track.packId.startsWith('studio:')&&packs.get(track.packId)?.remoteAudio===undefined){
   throw Error('旧形式のパックです。譜面を取り込み直してください。');
  }else return null;
  check();
  return decode(recording);
 })().then(buffer=>{
  if(!buffer&&trackDecode===load)trackDecode=null;
  load.complete=true;
  return buffer;
 }).catch(error=>{
  if(trackDecode===load)trackDecode=null;
  throw error;
 });
 trackDecode=load;
 return load.promise;
}
async function renderAudioChoice(){
  const track=settingsOrigin?.track;
  const context=el('music-context'), actions=el('music-actions'), name=el('music-name'), remove=el('music-remove');
  context.textContent=track?[track.title,settingsOrigin.trackSource].filter(Boolean).join(' · '):'設定を閉じて選曲画面で曲を選び、音源を指定します';
  actions.hidden=!track;name.textContent='';remove.hidden=true;
  if(!track)return;
  const record=await audioRecord(track.id);
  if(phase!=='settings'||settingsOrigin?.track!==track)return;
  name.textContent=record?(unreadableAudio.has(record)?'読み込めない音源: ':'')+record.name:(track.packaged?'Package収録音源':track.embedded?'SB3収録音源':(track.approved?.credit??(track.remote?'Scratchの原曲':'音源なし')));
  remove.hidden=!record;
}
function pickerButton(label,action,level,detail){
  const button=document.createElement('button');
  if(level){
    const badge=document.createElement('span');badge.className='pick-level';
    const caption=document.createElement('span');caption.className='pick-level-caption';caption.textContent='LEVEL';
    const value=document.createElement('strong');value.textContent=level;
    badge.append(caption,value);button.append(badge);
  }
  const name=document.createElement('span');
  name.className='pick-name';name.textContent=label;button.append(name);
  if(detail){const sub=document.createElement('span');sub.className='pick-detail';sub.textContent=detail;button.append(sub);}
  button.setAttribute?.('aria-label',[label,detail,level].filter(Boolean).join(' '));
  button.addEventListener('click',action);
  return button;
}
function addPickerInfo(button,onInfo,label='情報を編集'){
 const info=document.createElement('span');
 info.className='pick-info';info.setAttribute('role','button');info.tabIndex=0;info.setAttribute('aria-label',label);
 const activate=e=>{e.preventDefault();e.stopPropagation();onInfo();};
 info.addEventListener('click',activate);
 info.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){activate(e);}});
 button.append(info);return button;
}
// ---- Picker EDIT-mode info dialogs (song / difficulty metadata) ------------
const pickerInfoDialog=el('picker-info-dialog'),pickerInfoForm=el('picker-info-form'),pickerInfoTitle=el('picker-info-title');
const pickerInfoFields=el('picker-info-fields'),pickerInfoMessage=el('picker-info-message'),pickerInfoDuplicate=el('picker-info-duplicate');
function infoField(label,id,value,attrs={}){
 const wrap=document.createElement('label');
 wrap.textContent=label;
 const input=document.createElement('input');input.id=id;input.value=value==null?'':String(value);
 for(const [k,v] of Object.entries(attrs))input.setAttribute(k,v);
 wrap.append(input);return wrap;
}
function openPickerInfo(song,chart,kind='song',packId=activePack){
 if(!song)return;
 pickerInfo={kind,song,chart:chart??song.charts[0],packId:packId??activePack};
 pickerInfoMessage.textContent='';
 pickerInfoFields.replaceChildren();
 if(kind==='song'||kind==='map'){
  if(kind==='map'){
   pickerInfoTitle.textContent='曲と難易度の情報';
   pickerInfoFields.append(
    infoField('曲名','picker-info-title-input',song.title,{type:'text',maxlength:'240',autocomplete:'off'}),
    infoField('BPM','picker-info-bpm-input',song.charts[0]?.bpm??song.bpm??120,{type:'number',step:'any',min:'0.001',max:'1000',inputmode:'decimal'}),
    infoField('初期 offset (ms)','picker-info-offset-input',song.charts[0]?.offset??song.offset??0,{type:'number',step:'1',inputmode:'numeric'}),
    infoField('難易度名','picker-info-difficulty-input',chart.difficulty,{type:'text',maxlength:'240',autocomplete:'off'}),
    infoField('レベル','picker-info-level-input',chart.level??'',{type:'text',maxlength:'64',autocomplete:'off'}));
   pickerInfoDuplicate.textContent='難易度を複製';
  }else{
   pickerInfoTitle.textContent='曲の情報';
   pickerInfoFields.append(
    infoField('曲名','picker-info-title-input',song.title,{type:'text',maxlength:'240',autocomplete:'off'}),
    infoField('BPM','picker-info-bpm-input',song.charts[0]?.bpm??song.bpm??120,{type:'number',step:'any',min:'0.001',max:'1000',inputmode:'decimal'}),
    infoField('初期 offset (ms)','picker-info-offset-input',song.charts[0]?.offset??song.offset??0,{type:'number',step:'1',inputmode:'numeric'}));
   pickerInfoDuplicate.textContent='曲を複製';
  }
 }else{
  pickerInfoTitle.textContent='難易度の情報';
  pickerInfoFields.append(
   infoField('難易度名','picker-info-difficulty-input',chart.difficulty,{type:'text',maxlength:'240',autocomplete:'off'}),
   infoField('レベル','picker-info-level-input',chart.level??'',{type:'text',maxlength:'64',autocomplete:'off'}));
  pickerInfoDuplicate.textContent='難易度を複製';
 }
 pickerInfoDialog.hidden=false;
 queueMicrotask(()=>pickerInfoFields.querySelector('input')?.focus({preventScroll:true}));
}
// Non-modal panel: hide the panel and clear the edit state (replaces the
// old <dialog> close() and its 'close' event).
function closePickerInfo(){
 pickerInfo=null;pickerInfoMessage.textContent='';
 if(pickerInfoDialog)pickerInfoDialog.hidden=true;
}
function readPickerInfoValues(){
 const get=id=>pickerInfoFields.querySelector('#'+id)?.value??'';
 if(pickerInfo.kind==='song'){
  const title=editorLabel(get('picker-info-title-input'));
  const bpm=Number(get('picker-info-bpm-input'));
  if(!Number.isFinite(bpm)||!(bpm>0&&bpm<=1000))throw Error('BPMは 0 より大きく 1000 以下にしてください。');
  const offset=Number(get('picker-info-offset-input'));
  if(!Number.isFinite(offset)||Math.abs(offset)>120000)throw Error('初期 offset は数値で入力してください。');
  return {title,bpm,offset};
 }
 if(pickerInfo.kind==='map'){
  const title=editorLabel(get('picker-info-title-input'));
  const bpm=Number(get('picker-info-bpm-input'));
  if(!Number.isFinite(bpm)||!(bpm>0&&bpm<=1000))throw Error('BPMは 0 より大きく 1000 以下にしてください。');
  const offset=Number(get('picker-info-offset-input'));
  if(!Number.isFinite(offset)||Math.abs(offset)>120000)throw Error('初期 offset は数値で入力してください。');
  const difficulty=editorLabel(get('picker-info-difficulty-input'));
  const level=get('picker-info-level-input').trim();
  if(level.length>64||/[/\r\n]/.test(level))throw Error('レベルにはスラッシュや改行を含められません。');
  return {title,bpm,offset,difficulty,level};
 }
 const difficulty=editorLabel(get('picker-info-difficulty-input'));
 const level=get('picker-info-level-input').trim();
 if(level.length>64||/[/\r\n]/.test(level))throw Error('レベルにはスラッシュや改行を含められません。');
 return {difficulty,level};
}
function applyInfoValues(song,chart,kind,values){
 if(kind==='song'||kind==='map'){
  song.title=values.title;song.sortTitle=values.title;
  for(const c of song.charts){c.title=values.title;c.bpm=values.bpm;c.offset=values.offset;delete c.sortTitle;}
 }
 if(kind==='difficulty'||kind==='map'){
  if(chart){chart.difficulty=values.difficulty;chart.level=values.level;delete chart.sortDifficulty;}
 }
}
async function forkSongPack(song,title){
 const newId='local:edit:'+(globalThis.crypto?.randomUUID?.()??String(Date.now()+Math.random()));
 const charts=structuredClone(song.charts);
 const row=charts[0]?.songRow??0;
 const track=trackFor(song);
 const asset=track?.remote??null;
 const blob=asset?preparedCatalogue.audio?.get?.(asset):null;
 const next={id:newId,title,edited:true,songs:groupSongs(charts),glyphs:[],sourceKind:'standalone-map',sourceFormat:'editor-copy'};
 if(asset)next.remoteAudio={[row]:asset};
 try{await saveEditorPack(next,{recording:asset&&blob?[asset,blob]:null});}catch{}
 packs.set(newId,next);activePack=newId;songs=next.songs;
 return next;
}
async function savePickerInfo(){
 if(!pickerInfo)return;
 let {kind,song,chart}=pickerInfo;
 let values;
 try{values=readPickerInfoValues();}catch(error){pickerInfoMessage.textContent=error.message;return;}
 const pack=packs.get(pickerInfo.packId??activePack);
 if(!pack){pickerInfoMessage.textContent='編集するPackageが見つかりません。';return;}
 try{
  if(isImportedPackId(pack.id)){
   applyInfoValues(song,chart,kind,values);
   await putPack(pack);
   if(activePack===pack.id)songs=pack.songs;
  }else{
   // Built-in package is immutable: save the edited song as an editable copy.
   const cloned=structuredClone(song);
   const index=song.charts.indexOf(chart);
   applyInfoValues(cloned,cloned.charts[Math.max(0,index)],kind,values);
   const next=await forkSongPack(cloned,kind==='song'||kind==='map'?values.title:song.title);
   song=next.songs[0];chart=song.charts[Math.max(0,index)];
  }
  closePickerInfo();
  if(phase==='songs'&&allOpen)showAll(null);
  else if(phase==='difficulty'&&browsing)showDifficulties(song,null,false,null);
  else if(phase==='songs')showSongs(song,song.charts[0],null);
 }catch(error){pickerInfoMessage.textContent=error.message||'保存できませんでした。';}
}
function uniqueLabel(base,used){
 if(!used.has(base))return base;
 for(let n=2;;n++){const candidate=`${base} ${n}`;if(!used.has(candidate))return candidate;}
}
async function duplicatePickerInfo(){
 if(!pickerInfo)return;
 const {kind,song,chart}=pickerInfo;
 const packId=pickerInfo.packId??activePack;
 try{
  if(kind==='song'){
   const title=uniqueLabel(`${song.title} コピー`,new Set([...packs.values()].map(p=>p.title)));
   const next=await forkSongPack(song,title);
   closePickerInfo();
   activePack=next.id;songs=next.songs;
   showSongs(next.songs[0],next.songs[0].charts[0],null);
  }else{
   const used=new Set(song.charts.map(c=>c.difficulty));
   const name=uniqueLabel(`${chart.difficulty} コピー`,used);
   const pack=packs.get(packId);
   if(pack&&isImportedPackId(pack.id)){
    const clone={...structuredClone(chart),difficulty:name};delete clone.sortDifficulty;
    song.charts.push(clone);
    await putPack(pack);
    closePickerInfo();
    if(phase==='difficulty'&&browsing)showDifficulties(song,null,false,null);
    else if(phase==='songs'){if(allOpen)showAll(null);else showSongs(song,song.charts[0],null);}
   }else{
    const cloned=structuredClone(song);
    const clone={...structuredClone(chart),difficulty:name};delete clone.sortDifficulty;
    cloned.charts.push(clone);
    const next=await forkSongPack(cloned,song.title);
    closePickerInfo();
    activePack=next.id;songs=next.songs;
    showDifficulties(next.songs[0],null,false,null);
   }
  }
 }catch(error){pickerInfoMessage.textContent=error.message||'複製できませんでした。';}
}
pickerInfoForm?.addEventListener('submit',e=>e.preventDefault());
el('picker-info-save')?.addEventListener('click',()=>void savePickerInfo());
el('picker-info-cancel')?.addEventListener('click',()=>closePickerInfo());
pickerInfoDuplicate?.addEventListener('click',()=>void duplicatePickerInfo());
pickerInfoDialog?.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();closePickerInfo();}});
function showPicker(heading,buttons,step,from=phase,focusTarget=pickTitle,scrollKey=null){
  ++selectionGeneration;
  clearPickerLoading();
  // Keep the outgoing view's position before its DOM is replaced; the
  // scroll listener covers normal scrolling, this covers an immediate switch.
  rememberPickerScroll();
  if(pickerEdit)pickerEdit.hidden=false;
  pickTitle.textContent=heading;
  pickList.setAttribute('aria-label',({packs:'Package一覧',songs:allOpen?'すべてのMap':'曲一覧',difficulty:'Map一覧'})[step]);
  pickList.replaceChildren(...buttons);
  // The view's scroll key is set here; the offset itself is restored
  // after the picker is unhidden below (see there).
  pickerScrollKey=scrollKey;
  const isAll=step==='songs'&&allOpen;
  el('song-picker').dataset.all=String(isAll);
  const filterTotal=activeFilterCount();
  pickerFilter.hidden=!isAll;pickerFilter.dataset.count=String(filterTotal);
  pickerFilter.setAttribute('aria-label',filterTotal?`絞り込み（${filterTotal}件の条件を適用中）`:'絞り込み');
  const sort=pickerSort[isAll?'all':step];
  if(pickerSortType&&pickerSortOrder){
   pickerSortType.hidden=pickerSortOrder.hidden=!sort;
   if(sort){
    pickerSortType.textContent=sort.type==='level'?'Lv':sort.type==='pack'?'Pack順':sort.type;
    pickerSortOrder.textContent=sort.order==='min'?'↑':'↓';
    pickerSortType.setAttribute('aria-label','並び順の基準: '+({ID:'ID',level:'レベル',name:'名前',pack:'Pack順'}[sort.type]));
    pickerSortOrder.setAttribute('aria-label','並び順の方向: '+(sort.order==='min'?'昇順':'降順'));
   }
  }
  // Pack rail chip (2026-12-23 voice decision): songs and difficulty only.
  if(pickerPacks)pickerPacks.hidden=!(step==='songs'||step==='difficulty');
  // Difficulty header back control (2026-12-23 voice item 4): difficulty only.
  if(pickerBackButton)pickerBackButton.hidden=step!=='difficulty';
  setPhase(step);
  const picker=el('song-picker');picker.hidden=false;
  // Restore this view's saved scroll before its first frame is painted.
  // The list has no layout while the picker is hidden ([hidden] is
  // display:none), so a scrollTop set before the unhide clamps to 0 —
  // that is what threw every return from play to the top of the list.
  pickList.scrollTop=scrollKey===null?0:(pickerScroll.get(scrollKey)??0);
  beginPickerEntry?.(step,from);
  focusPicker(focusTarget);
}
function focusPicker(target){
  if(!beginPickerEntry?.deferFocus?.(target))target?.focus?.({preventScroll:true});
}
function usePackageMapGlyphs(song){
 const owner=activePack,pack=packs.get(owner);if(!pack?.packageMaps)return;
 const map=pack.packageMaps[song?.charts?.[0]?.songRow];
 if(!map?.entry||!map.glyphs.length){setImportedGlyphs();return;}
 setImportedGlyphs(map.glyphs,{kind:'sb3',archive:async()=>{
  const {readPackageMapArchive}=await import('./package-formats.mjs');
  return readPackageMapArchive(sessionPacks.get(owner)?.archive??await readPackArchive(owner),map.entry);
 }});
}
function showSongs(restoreSong,restoreChart=null,from=phase,focusTarget=pickTitle){
  usePackageMapGlyphs(null);
  browsing=null;
  let rows=pickerSongRows(songs,pickerSort.songs);
  if(pickerSearchActive())rows=rows.filter(({song,entry})=>nodeSearchMatch({title:song.title,author:song.author??'',level:entry?.level},pickerSearchQuery));
  const items=rows.map(({song,entry},chosen)=>{
   const preview=()=>{if(phase==='songs')menuPreview.request(trackFor(song));};
   const button=pickerButton(song.title,()=>{
    if(phase!=='songs'||pendingPickerLaunch!==null||beginPickerEntry?.betweenBusy?.())return;
    rememberPickerScroll();
    if(entry)return launchDifficulty(song,entry,chosen,'songs');
    void ensureAudio().catch(()=>{});
    preview();
    const open=()=>showDifficulties(song);
    if(!beginPickerEntry?.between?.('difficulty',chosen,open))open();
   },entry?.level,entry?.difficulty);
   button.dataset.editId=String(songs.indexOf(song)+1);
   if(editMode)addPickerInfo(button,()=>openPickerInfo(song,song.charts[0],'song',activePack));
   // Layout under a stationary pointer is not a new song selection.
   button.addEventListener('pointermove',e=>{
    if((e.pointerType==='mouse'||e.pointerType==='pen')&&!e.buttons)preview();
   });
   button.addEventListener('focus',()=>{if(button.matches(':focus-visible'))preview();});
   return button;
  });
  if(editMode){
   const add=pickerButton('+ 新しい曲',()=>{
    if(phase!=='songs'||allOpen||pendingPickerLaunch!==null||beginPickerEntry?.betweenBusy?.())return;
    const chart=blankEditorChart({title:'新しい曲'});
    const blankSong={title:'新しい曲',charts:[chart]};
    return launchChartEditor(blankSong,chart,'songs',{blank:true,title:'新しい曲'});
   });
   add.dataset.editId='add';items.push(add);
  }
  showPicker(packs.get(activePack)?.title??'曲を選ぶ',items,'songs',from,focusTarget,'pack|'+activePack);
  const restored=rows.findIndex(row=>row.song===restoreSong&&(!restoreChart||row.entry===restoreChart));
  if(restored>=0)focusPicker(items[restored]);
}
function previewOnChoice(button,preview){
 button.addEventListener('pointermove',event=>{
  if((event.pointerType==='mouse'||event.pointerType==='pen')&&!event.buttons)preview();
 });
 button.addEventListener('focus',()=>{if(button.matches(':focus-visible'))preview();});
 return button;
}
function activeFilterCount(){return allFilter.size+allDifficultyFilter.size+allLevelFilter.size+allTypeFilter.size;}
function allFilterKey(){
 const part=(prefix,set)=>prefix+'='+[...set].map(value=>String(value)).sort().join('\u0001');
 return ['maps',part('pack',[...allFilter].map(filterPackValue)),part('diff',allDifficultyFilter),part('level',allLevelFilter),part('type',allTypeFilter)].join('|');
}
// The initial selection screen: one row per Map across every Pack, in the
// selected order. A row launches its own Map directly; Pack browsing stays
// available through the header's Pack list.
function showAll(from=phase,trigger=null){
 allOpen=true;browsing=null;
 setImportedGlyphs();
 const rows=pickerAllMapRows(packs,{...pickerSort.all,sources:allFilter,difficulties:allDifficultyFilter,levels:allLevelFilter,types:allTypeFilter});
 let filtered=rows;
 if(pickerSearchActive())filtered=rows.filter(row=>nodeSearchMatch({title:row.song.title,author:[row.sourceLabel,...row.charts.map(c=>c.difficulty)].filter(Boolean).join(' '),level:row.charts.map(c=>c.level).join(' ')},pickerSearchQuery));
 const items=filtered.map((row,index)=>{
  const open=()=>{
   if(!allOpen||phase!=='songs'||filterDraft||pendingPickerLaunch||beginPickerEntry?.betweenBusy?.())return;
   allKey=row.key;rememberPickerScroll();
   if(!activatePack(row.packId))return;
   // One Map stays one row: picking it opens the existing difficulty screen
   // for all of this Map's charts instead of splitting them into rows.
   showDifficulties(row.song,null,false,'songs',pickTitle);
  };
  const charts=row.charts,single=charts.length===1?charts[0]:null;
  const nums=charts.map(c=>Number(c.level)).filter(Number.isFinite);
  const lo=nums.length?Math.min(...nums):null,hi=nums.length?Math.max(...nums):null;
  const levelText=single?String(single.level??''):(lo!==null?(lo===hi?String(lo):`${lo}-${hi}`):'–');
  const detail=single?(single.difficulty??''):`${charts.length} DIFFS`;
  const button=pickerButton(row.song.title,open,levelText,detail);
  const chartLabels=charts.map(c=>[c.difficulty,c.level].filter(Boolean).join(' '));
  button.setAttribute('aria-label',[row.song.title,...chartLabels,row.sourceLabel].filter(Boolean).join(' '));
  button.dataset.mapKey=row.key;button.dataset.packageTitle=row.sourceLabel;
  button.dataset.subline=row.sourceLabel+(charts.length>1?' · '+charts.map(c=>c.difficulty).join('/'):'');
  button.dataset.editId=String(index+1);
  if(editMode&&single)addPickerInfo(button,()=>openPickerInfo(row.song,single,'map',row.packId));
  return previewOnChoice(button,()=>{if(phase==='songs'&&allOpen)menuPreview.request(trackFor(row.song,row.packId,row.songIndex));});
 });
 if(editMode){
  const add=pickerButton('+ 新しい曲',()=>{
   if(phase!=='songs'||!allOpen||filterDraft||pendingPickerLaunch||beginPickerEntry?.betweenBusy?.())return;
   const chart=blankEditorChart({title:'新しい曲'});
   return launchChartEditor({title:'新しい曲',charts:[chart]},chart,'songs',{blank:true,title:'新しい曲'});
  });
  add.dataset.editId='add';items.push(add);
  // Package management (import / delete / store) stays reachable from EDIT
  // mode; normal play only shows Map rows.
  const manage=pickerButton('Manage Package',()=>{
   if(phase!=='songs'||!allOpen||filterDraft||pendingPickerLaunch||beginPickerEntry?.betweenBusy?.())return;
   rememberAll();beatmapImport?.open();
  });
  manage.dataset.editId='manage';manage.setAttribute('aria-label','Manage Package');items.push(manage);
 }
 const restored=items.find(button=>button.dataset.mapKey===allKey);
 showPicker('ALL',items,'songs',from,trigger??restored??pickTitle,allFilterKey());
}
// ---- Unified FILTER overlay model (Pack / difficulty / level / kind) ----
const FILTER_PACK_SENTINEL='@unpackaged';
const filterPackValue=key=>key===UNPACKAGED?FILTER_PACK_SENTINEL:String(key);
const parseFilterPack=value=>value===FILTER_PACK_SENTINEL?UNPACKAGED:value;
const filterTypeOf=pack=>packageKey(pack)===UNPACKAGED?'standalone':pack.id==='original'?'original':'pack';
const FILTER_TYPE_LABELS=[['original','内蔵'],['pack','追加Pack'],['standalone','単体Map']];
function filterModelDraft(){
 return filterDraft??{packs:allFilter,difficulties:allDifficultyFilter,levels:allLevelFilter,types:allTypeFilter};
}
function buildFilterModel(){
 const draft=filterModelDraft();
 const packItems=[];
 for(const pack of packs.values()){
  if(packageKey(pack)===UNPACKAGED)continue;
  packItems.push([filterPackValue(pack.id),pack.title]);
 }
 if([...packs.values()].some(pack=>packageKey(pack)===UNPACKAGED))packItems.push([FILTER_PACK_SENTINEL,'Unpackaged']);
 const difficulties=new Set(),levels=new Set(),kinds=new Set();
 for(const pack of packs.values()){
  kinds.add(filterTypeOf(pack));
  for(const song of pack.songs??[])for(const entry of song.charts??[]){
   if(entry?.level!=null&&String(entry.level)!=='')levels.add(String(entry.level));
  }
 }
 for(const value of collectFilterDifficulties([...packs.values()]))difficulties.add(value);
 const sortLevels=(a,b)=>{const na=Number(a),nb=Number(b);return Number.isFinite(na)&&Number.isFinite(nb)?na-nb:String(a).localeCompare(String(b));};
 const checkedPacks=new Set([...draft.packs].map(filterPackValue));
 return {open:Boolean(filterDraft),title:'FILTER',sections:[
  {id:'pack',label:'PACK',kind:'check',items:packItems.map(([value,label])=>({id:'pack:'+value,value,label,checked:checkedPacks.has(value)}))},
  {id:'difficulty',label:'難易度',kind:'chip',items:[...difficulties].sort((a,b)=>a.localeCompare(b)).map(value=>({id:'difficulty:'+value,value,label:value,checked:draft.difficulties.has(value)}))},
  {id:'level',label:'レベル',kind:'chip',items:[...levels].sort(sortLevels).map(value=>({id:'level:'+value,value,label:value,checked:draft.levels.has(value)}))},
  {id:'type',label:'種類',kind:'chip',items:FILTER_TYPE_LABELS.filter(([key])=>kinds.has(key)).map(([value,label])=>({id:'type:'+value,value,label,checked:draft.types.has(value)}))},
 ]};
}
function bumpFilterVersion(){
 const picker=el('song-picker');
 picker.dataset.filterVersion=String((Number(picker.dataset.filterVersion)||0)+1);
}
function toggleFilterDraft(group,value){
 if(!filterDraft)return;
 if(group==='pack'){const key=parseFilterPack(value);filterDraft.packs.has(key)?filterDraft.packs.delete(key):filterDraft.packs.add(key);}
 else if(group==='difficulty')filterDraft.difficulties.has(value)?filterDraft.difficulties.delete(value):filterDraft.difficulties.add(value);
 else if(group==='level')filterDraft.levels.has(value)?filterDraft.levels.delete(value):filterDraft.levels.add(value);
 else if(group==='type')filterDraft.types.has(value)?filterDraft.types.delete(value):filterDraft.types.add(value);
 filterModel=buildFilterModel();bumpFilterVersion();
}
function clearFilterDraft(){
 if(!filterDraft)return;
 filterDraft.packs.clear();filterDraft.difficulties.clear();filterDraft.levels.clear();filterDraft.types.clear();
 filterModel=buildFilterModel();bumpFilterVersion();
}
function openAllFilter(){
 if(!allOpen||phase!=='songs'||filterDraft||pendingPickerLaunch||beginPickerEntry?.betweenBusy?.())return;
 rememberAll();
 filterDraft={packs:new Set(allFilter),difficulties:new Set(allDifficultyFilter),levels:new Set(allLevelFilter),types:new Set(allTypeFilter)};
 filterModel=buildFilterModel();bumpFilterVersion();
}
function closeAllFilter(applied){
 if(!filterDraft)return;
 const draft=filterDraft;filterDraft=null;
 if(applied){
  allFilter.clear();for(const key of draft.packs)allFilter.add(key);
  allDifficultyFilter.clear();for(const key of draft.difficulties)allDifficultyFilter.add(key);
  allLevelFilter.clear();for(const key of draft.levels)allLevelFilter.add(key);
  allTypeFilter.clear();for(const key of draft.types)allTypeFilter.add(key);
  if(allKey&&!pickerAllMapRows(packs,{...pickerSort.all,sources:allFilter,difficulties:allDifficultyFilter,levels:allLevelFilter,types:allTypeFilter}).some(row=>row.key===allKey))allKey=null;
  filterModel=null;showAll(null,pickerFilter);
 }else{
  filterModel=null;bumpFilterVersion();pickerFilter.focus({preventScroll:true});
 }
}
pickerFilter.addEventListener('click',openAllFilter);
function recordKeysOf(song,entry,packId=activePack){
  const originalRevision=packId==='original'?originalCatalogue.revision:null;
  const edited=Boolean(packs.get(packId)?.edited);
  const key=playRecordKey(packId,song,entry,originalRevision,{edited});
  const fallback=edited?playRecordKey(packId,song,entry,originalRevision):null;
  return {key,fallback};
}
function recordKeyOf(song,entry){return recordKeysOf(song,entry).key;}
function readDifficultyRecord(button,song,entry,packId=activePack){
  const {key,fallback}=recordKeysOf(song,entry,packId);
  if(!key)return button;
  const data=readPlayRecord(key,undefined,fallback);
  const just=justDisplayEnabled&&data?.just!=null?data.just.toFixed(2)+'%':null;
  button.dataset.record=data?`${data.best} ${data.rank} · ${data.plays}回`+(just?` · Just ${just}`:''):'NODATA';
  button.setAttribute('aria-description',data?`ハイスコア ${data.best}、ランク ${data.rank}、プレイ回数 ${data.plays}回`+(just?`、Just% ${just}`:''):'プレイ記録なし');
  return button;
}
function refreshRecordLabels(){
  if(!browsing)return;
  const rows=browsing.charts;
  for(const button of pickList.children){
    const index=Number(button.dataset?.editId)-1;
    if(rows[index])readDifficultyRecord(button,browsing,rows[index]);
  }
}
function showDifficulties(song,replayChart=null,replay=phase==='idle',from=replayChart?'player':phase,focusTarget=pickTitle){
  browsing=song;
  usePackageMapGlyphs(song);
  menuPreview.request(trackFor(song),{replay});
  const sorted=pickerDifficultyRows(song,pickerSort.difficulty);
  const matching=allOpen?sorted.filter(c=>
    (!allDifficultyFilter.size||allDifficultyFilter.has(String(c.difficulty)))&&
    (!allLevelFilter.size||allLevelFilter.has(String(c.level)))):sorted;
  // Keep direct launches and newly created difficulties accessible.
  const rows=matching.length?matching:sorted;
  currentDifficultyRows=rows;currentDifficultySong=song;
  const items=rows.map((c,i)=>{
    const button=pickerButton(c.difficulty,()=>{
      if(phase!=='difficulty'||browsing!==song||pendingPickerLaunch!==null||beginPickerEntry?.betweenBusy?.())return;
      return launchDifficulty(song,c,i);
    },c.level);
    button.dataset.editId=String(song.charts.indexOf(c)+1);
    if(editMode)addPickerInfo(button,()=>openPickerInfo(song,c,'difficulty',activePack));
    return readDifficultyRecord(button,song,c);
  });
  if(editMode&&browsing===song){
   const base=song.charts[0]??{};
   const add=pickerButton('+ 難易度を追加',()=>{
    if(phase!=='difficulty'||browsing!==song||pendingPickerLaunch!==null||beginPickerEntry?.betweenBusy?.())return;
    const chart=blankEditorChart({title:song.title,difficulty:'NEW LEVEL',level:'1',bpm:base.bpm,offset:base.offset,songRow:base.songRow});
    return launchChartEditor(song,chart,'difficulty',{title:song.title,fresh:true});
   });
   add.dataset.editId='add';items.push(add);
  }
  showPicker(song.title,items,'difficulty',from,focusTarget,'difficulty|'+activePack+'|'+songs.indexOf(song));
  menuPreview.prepare();
   const restored=rows.findIndex(entry=>entry===replayChart||(Number.isSafeInteger(entry.originalId)&&preparedCatalogue.charts.get(entry.originalId)===replayChart));
  if(restored>=0&&!beginPickerEntry?.deferFocus?.(items[restored]))items[restored].focus({preventScroll:true});
}
function sortPicker(kind,button){
  const route=phase==='songs'&&allOpen?'all':phase;
  const sort=pickerSort[route];
  if(!sort||pendingPickerLaunch||beginPickerEntry?.betweenBusy?.())return;
  if(kind==='type')sort.type=nextPickerSortType(route,sort.type);
  else sort.order=sort.order==='min'?'max':'min';
  if(route==='all'){rememberAll();showAll(null,button);}
  else if(phase==='songs')showSongs(null,null,null,button);
  else if(browsing)showDifficulties(browsing,null,false,null,button);
}
pickerSortType?.addEventListener('click',()=>sortPicker('type',pickerSortType));
pickerSortOrder?.addEventListener('click',()=>sortPicker('order',pickerSortOrder));
// Difficulty header back control (2026-12-23 voice item 4): the whole
// bar goes back to the song list, the same route as pickerBack/Escape.
pickerBackButton?.addEventListener('click',()=>{
 if(phase==='difficulty'&&pendingPickerLaunch===null&&!beginPickerEntry?.betweenBusy?.())pickerBack();
});
// Pack manager from the left rail (2026-12-23 voice decision): the same
// showPacks opening the Settings Pack entry uses, from songs or difficulty.
pickerPacks?.addEventListener('click',()=>{
 if(phase!=='songs'&&phase!=='difficulty'||pendingPickerLaunch||beginPickerEntry?.betweenBusy?.())return;
 rememberPickerScroll();
 const open=()=>showPacks(activePack);
 if(!beginPickerEntry?.between?.('packs',null,open))open();
});
function leavePicker(){
  ++selectionGeneration;
  clearPickerLoading();
  el('song-picker').hidden=true;
  setPhase('idle');
}
function pickerBack(){
  if(phase==='songs'){
    // B1 (user decision 2026-12-22 22:44 JST): no return from song select
    // to title at all — no button and no Escape route. In-picker
    // navigation below (difficulty→songs, packs→songs, songs→packs) stays.
    if(allOpen)return;
    rememberPickerScroll();
    const open=()=>showPacks(activePack);
    if(!beginPickerEntry?.between?.('packs',null,open))open();
    return;
  }
  if(phase==='packs'){
    rememberPickerScroll();
    const open=()=>showAll();
    if(!beginPickerEntry?.between?.('songs',null,open))open();
    return;
  }
  if(phase==='difficulty'){
    const song=browsing;
    if(allOpen){
      rememberPickerScroll();
      const open=()=>showAll();
      if(pendingPickerLaunch||!beginPickerEntry?.between?.('songs',null,open))open();
      return;
    }
    const open=()=>showSongs(song);
    if(pendingPickerLaunch||!beginPickerEntry?.between?.('songs',null,open))open();
  }
}
function selectDifficulty(song,c){
  selectedSong=song;
  selectedTrack=trackFor(song);
  leavePicker();
  routeChart(c);
}
function activatePack(id){
  const pack=packs.get(id);
  if(!pack)return;
  if(activePack!==id)menuPreview.stop();
  activePack=id;songs=pack.songs;
  const options=id.startsWith('local:')&&pack.localGlyphs?
   {kind:'sb3',archive:()=>sessionPacks.get(id)?.archive??readPackArchive(id)}:pack.preparedGlyphs?
   {kind:'stored',read:()=>sessionPacks.get(id)?.glyphs??readPackGlyphs(id)}:{kind:'none'};
  setImportedGlyphs(pack.glyphs,options);
  return pack;
}
function choosePack(id){
  const pack=packs.get(id);
  if(!pack)return;
  if(packageKey(pack)===UNPACKAGED){
   if(allFilter.size&&!allFilter.has(UNPACKAGED))allFilter.clear();
   const row=pickerAllMapRows(packs,{...pickerSort.all,sources:allFilter}).find(row=>row.packId===id);
   allKey=row?.key??null;showAll();return;
  }
  allOpen=false;
  if(!activatePack(id))return;
  showSongs();
}
function showPacks(restorePack=null,{focusAdd=false,focusAll=false}={}){
  if(phase==='settings')closeSettings(false);
  allOpen=false;
  menuPreview.stop();
  setImportedGlyphs();
  const rows=[...packs].filter(([,pack])=>packageKey(pack)!==UNPACKAGED).filter(([,pack])=>!pickerSearchActive()||nodeSearchMatch({title:pack.title,author:'',level:''},pickerSearchQuery));
  const all=pickerButton('ALL',()=>{
    if(phase!=='packs')return;
    const open=()=>showAll();
    if(!beginPickerEntry?.between?.('songs',0,open))open();
  });
  const add=pickerButton('Manage Package',()=>{if(phase==='packs')beatmapImport?.open();});
  const buttons=rows.map(([id,pack],index)=>pickerButton(pack.title,()=>{
    if(phase!=='packs')return;
    const open=()=>choosePack(id);
    if(!beginPickerEntry?.between?.('songs',index+2,open))open();
  }));
  showPicker('Package一覧',[all,add,...buttons],'packs',phase,pickTitle,'packs');
  const restored=rows.findIndex(([id])=>id===restorePack);
  if(focusAll)focusPicker(all);
  else if(focusAdd)focusPicker(add);
  else if(restored>=0)focusPicker(buttons[restored]);
}
async function load(parsed,label,id=label,file,job,{remoteProject=null,wantedMap=null,freshLocal=false,ephemeral=false}={}){
  if(!parsed?.charts?.length)throw Error('対応する4キーMapがありません。');
  const isCurrent=()=>!job||job.current();
  const nativeMods=parsed.nativeMods??[];
  const exactRelease=wantedMap?.source==='ne'&&['rlpack','rlmap'].includes(wantedMap.format)&&relayRevision(wantedMap.revision)&&
    rankReleaseSelection({itemId:wantedMap.id,itemVersion:wantedMap.version,ordinal:0});
  const charts=nativeMods.length||exactRelease?parsed.charts.map((chart,index)=>({...chart,
    ...(nativeMods.length?{nativeSourceIndex:index}:{}),...(exactRelease?{publicSourceOrdinal:index}:{})})):parsed.charts;
  const sourceFormat=parsed.packageFormat==='ndnt-audio-v1'?'ndnt-audio-v1':parsed.packageFormat==='ndnt-chart-v1'?'ndnt-chart-v1':parsed.packageFormat==='rmpack'?'rmpack-v1':parsed.packageFormat==='legacy'?'legacy-zip':
   file?.name.toLowerCase().endsWith('.rlmap')?(parsed.nativeArchive?'rlmap-v2':'rlmap-v1'):
   file?.name.toLowerCase().endsWith('.sb3')?'sb3':'scratch-studio';
  const sourceKind=sourceFormat.startsWith('rlmap')||sourceFormat.startsWith('ndnt')?'standalone-map':'package';
  const allSongs=groupSongs(charts);
  const wantedSong=wantedMap?relayMapSong(allSongs,wantedMap):null;
  // A single-Map import keeps only that Map — its charts, its audio and
  // its per-Map metadata — instead of storing the whole Package. The
  // whole Package stays importable only via the import-all path, which
  // passes wantedMap null and never narrows.
  const singleParsed=wantedSong?narrowParsedToSong(parsed,wantedSong):parsed;
  const pack={id,title:label,songs:wantedSong?[wantedSong]:allSongs,glyphs:parsed.glyphs??[],modRefsKnown:true,nativeMods,sourceKind,sourceFormat};
  if(parsed.scratchSource)pack.scratchSource=parsed.scratchSource;
  if(exactRelease)pack.publicRelease={itemId:exactRelease.itemId,itemVersion:exactRelease.itemVersion,assetRevision:wantedMap.revision};
  const edition=wantedMap?.source==='ne'?wantedMap.version:null;
  const uploader=wantedMap?.author;
  if(typeof edition==='string'&&edition.trim())pack.sourceVersion=edition;
  if(typeof uploader==='string'&&uploader.trim())pack.sourceUploader=uploader;
  if(parsed.packageFormat)pack.packageMaps=singleParsed.maps;
  const localArchive=id.startsWith('local:')&&Boolean(file?.name.toLowerCase().endsWith('.sb3')||parsed.nativeArchive);
  if(localArchive&&pack.glyphs.length)pack.localGlyphs=true;
  const archive=parsed.packageFormat||localArchive&&(pack.localGlyphs||nativeMods.length||Object.keys(parsed.embeddedAudio??{}).length)?file:null;
  const remote=remoteProject!==null;
  if(archive)pack.embeddedAudio=singleParsed.embeddedAudio;
  if(remote)pack.remoteAudio=singleParsed.embeddedAudio;
  const glyphPlan=remote?studioGlyphPlan(pack.glyphs):[];
  const {recordings,validated,total,done}=parsed.packageFormat?
   await preparePackageAudio(singleParsed,archive,{job}):
   await preparePackAudio(singleParsed,{archive,remoteProject,builtin:preparedCatalogue.audio,job,extra:glyphPlan.length});
  const {files:glyphs,missing:missingGlyphs}=await prepareStudioGlyphs(glyphPlan,{projectId:remoteProject,job,done,total});
  if(remote){
   pack.preparedGlyphs=true;
   // Keep only known good refs so warming/editing the stored pack never fetches a
   // failed resource. Its characters naturally use the normal local font chain.
   pack.glyphs=pack.glyphs.filter(([,id])=>!missingGlyphs.has(id));
  }
  if(!isCurrent())return;
  let persisted=false;
  if(!ephemeral)try{await savePack(pack,archive,{recordings,glyphs,signal:job?.signal});persisted=true;}
  catch{}
  if(!isCurrent())return;
  if(persisted)sessionPacks.delete(id);
  else sessionPacks.set(id,{archive,recordings,glyphs});
  job?.progress(total,total);
  const inManager=phase==='nyaddon'&&job?.finish;
  if(phase==='settings')closeSettings(false);
  if(trackPackId(trackDecode?.id)===id)discardTrackDecode();
  packs.set(id,pack);
  rememberImportedRecordings(pack,validated,{freshLocal});
  menuPreview.stop();
  // A store import stays in the Hub (phase nyaddon): routing the practice
  // chart here would leave the picker (leavePicker sets phase idle) and
  // the Hub's CSS hides it whenever the phase is not nyaddon, so the
  // user would land on a blank playfield with no way back except a
  // reload. Only route the practice chart when the import leaves the Hub.
  if(!inManager)selectDifficulty(null,practice);
  const message=persisted?`${label}: Map ${singleParsed.charts.length}件。${parsed.mods.length?' Mod検出: '+parsed.mods.length+'件（未実行）。':''}`:
    ephemeral?'この公開版は今回のプレイで利用できます。':'このPackageは今回だけ利用できます。端末への保存に失敗しました。';
  const eventWarnings=parsed.scratchSource?.eventWarnings?.total??0;
  const warnings=(eventWarnings?' 読み飛ばした未対応または不正なイベント '+eventWarnings+' 件。':'')+(missingGlyphs.size?' 読み込めなかったフォント画像 '+missingGlyphs.size+' 件は代替フォントで表示します。':'');
  if(inManager){
   job.finish((persisted?'':message)+warnings);
   // The manager never closes itself after a file import (no caller of
   // beatmapImport.close() exists): without this the app strands the user
   // on an empty playfield at phase idle. Close it and refresh the list.
   // A store import stays in the Hub instead, so the user can keep
   // browsing; only a file import lands on the song select screen.
   if(!job.store){beatmapImport?.close();showAll();}
   return;
  }
  allOpen=true;activatePack(id);
  if(wantedSong)showDifficulties(wantedSong,null,false,'songs');else showAll();
}
el('project').addEventListener('change',async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file)return;
 const job=phase==='nyaddon'?beatmapImport?.startFile():null;
 if(phase==='nyaddon'&&!job)return;
 const req=++importRequest,isCurrent=()=>req===importRequest&&(!job||job.current());
 try{
  const suffix=file.name.toLowerCase();
  let parsed,label=file.name;
  if(suffix.endsWith('.rlmap')){
   parsed=await readRustLaserMap(file);label=parsed.title;
  }else if(suffix.endsWith('.sb3')){
   const project=JSON.parse(await projectText(file));
   parsed={...parseProject(project),glyphs:importedGlyphsFrom(project)};
  }else if(suffix.endsWith('.rmpack')||suffix.endsWith('.rlpack')||suffix.endsWith('.zip')||suffix.endsWith('.ndnt')){
   const {readBeatmapPackage}=await import('./package-formats.mjs');
   parsed=await readBeatmapPackage(file,{signal:job?.signal});label=parsed.title;
  }else throw Error('.rlmap、.rmpack、.rlpack、.zip、.sb3、.ndnt のいずれかを選んでください。');
  if(isCurrent())await load(parsed,label,'local:'+(globalThis.crypto?.randomUUID?.()??Date.now()+':'+req),file,job,{freshLocal:true});
 }catch(error){
  if(isCurrent()&&job)job.fail(error.message);
 }
});
el('music').addEventListener('change',async e=>{
 const file=e.target.files?.[0],track=settingsOrigin?.track;
 e.target.value='';
 if(!file||!track)return;
 if(!file.size||file.size>64*1024*1024)return;
 const record={name:file.name,file};
 songAudio.set(track.id,record);
 invalidateRecordingProof(track);
 menuPreview.invalidate(track);
 void renderAudioChoice();
 try{await saveSongAudio(track.id,file);}
 catch{if(phase==='settings'&&settingsOrigin?.track===track&&songAudio.get(track.id)===record)
  setSettingsStatus('端末に保存できず、今回だけ利用できます。');}
});
el('music-remove').addEventListener('click',async()=>{
 const track=settingsOrigin?.track;
 if(!track)return;
 const prior=songAudio.get(track.id);
 songAudio.set(track.id,null);
 invalidateRecordingProof(track);
 menuPreview.invalidate(track);
 void renderAudioChoice();
 try{await removeSongAudio(track.id);}
 catch{if(songAudio.get(track.id)===null){
  songAudio.set(track.id,prior??null);
  invalidateRecordingProof(track);
  menuPreview.invalidate(track);
  if(phase==='settings'&&settingsOrigin?.track===track){void renderAudioChoice();setSettingsStatus('音源を外せませんでした。');}
 }}
});
async function getJson(url,limit,timeout=15000,{signal,expectedDigest,...options}={}){
 if(expectedDigest!==undefined&&!relayRevision(expectedDigest))throw Error('譜面の版情報が無効です。');
 const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),timeout);
 const abort=()=>controller.abort(signal.reason);
 if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
 try{
 const r=await fetch(url,{...options,signal:controller.signal});if(!r.ok)throw Object.assign(Error(`接続エラー (${r.status})`),{status:r.status});
 const rd=r.body.getReader();const d=new TextDecoder();let size=0,text='';
 const raw=expectedDigest===undefined?null:[];
 try{
  for(;;){const a=await rd.read();if(a.done)break;size+=a.value.length;if(size>limit){await rd.cancel();throw Error('データが大きすぎます。')}if(raw)raw.push(a.value);else text+=d.decode(a.value,{stream:true});}
 }finally{rd.releaseLock();}
 if(raw){const blob=new Blob(raw);await verifyRelayRevision(blob,expectedDigest,controller.signal);return JSON.parse(await blob.text());}
 return JSON.parse(text+d.decode());
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
async function readOriginalCatalogue(entries,signal){
 if(!entries.length)return []; // Empty source index (e.g. portable test mount) needs no catalogue fetch.
 const revision=originalCatalogue.revision,key=catalogueDownloadKey(revision);
 const valid=scores=>Array.isArray(scores)&&scores.length===entries.length&&entries.every((entry,i)=>{
  const score=scores[i];
  return entry.originalId===i&&score?.notes?.length&&score.title===entry.title&&score.difficulty===entry.difficulty&&
   score.bpm===entry.bpm&&score.offset===entry.offset&&score.songRow===entry.songRow&&score.catalogueRevision===revision;
 });
 const saved=await readDownloaded(key,signal,5000);
 if(saved){
  try{
   const scores=JSON.parse(new TextDecoder().decode(saved));
   if(valid(scores))return scores;
  }catch{} // An unreadable stored catalogue is an ordinary cache miss.
 }
 const scores=await getJson(new URL('./api/original-catalogue',import.meta.url).href,projectLimit,12000,{cache:'no-cache',signal});
 if(!valid(scores))throw Error('内蔵Mapデータを読み込めません。');
 const bytes=new TextEncoder().encode(JSON.stringify(scores)).buffer;
 await rememberDownloaded(key,bytes,signal);
 return scores;
}
function setEditMode(value){
 editMode=Boolean(value);pickerEdit?.setAttribute('aria-pressed',String(editMode));
}
pickerEdit?.addEventListener('click',()=>{
 if((phase==='songs'||phase==='difficulty'||phase==='packs')&&editorOpening?.generation!==selectionGeneration&&!pendingPickerLaunch&&!beginPickerEntry?.betweenBusy?.()){
  setEditMode(!editMode);
  if(phase==='packs'){showPacks(activePack);pickerEdit.focus({preventScroll:true});}
  else if(phase==='songs'&&!allOpen)showSongs(null,null,null,pickerEdit);
  else if(phase==='songs'&&allOpen)showAll(null,pickerEdit);
  else if(phase==='difficulty'&&browsing)showDifficulties(browsing,null,false,null,pickerEdit);
 }
});
// Original OPTION.skipMs and PRACTICE live in the game menu. Their visible
// drawing is on the picker Canvas; these native controls are the input layer.
function renderPracticeOptions(){
 if(pickerPractice){
  pickerPractice.dataset.mode=practiceMode;
  pickerPractice.textContent='PRACTICE '+PRACTICE_LABELS[practiceMode];
  pickerPractice.setAttribute('aria-pressed',String(practiceMode!=='off'));
  pickerPractice.setAttribute('aria-label',`PRACTICE：${practiceMode==='off'?'オフ':practiceMode==='fc'?'FC（MISSで即リスタート）':'AJ（JUST以外で即リスタート）'}`);
 }
 if(pickerSkipIntro){pickerSkipIntro.value=String(skipIntroMs/1000);pickerSkipIntro.setAttribute('aria-label',`SKIP INTRO ${skipIntroMs/1000}秒（曲の先頭からスキップする秒数）`);}
}
pickerPractice?.addEventListener('click',()=>{
 if(phase!=='songs'&&phase!=='difficulty'&&phase!=='packs')return;
 practiceMode=cyclePracticeMode(practiceMode);
 writePracticeMode(globalThis.localStorage,practiceMode);
 renderPracticeOptions();
});
pickerSkipIntro?.addEventListener('input',()=>{
 const seconds=normalizeSkipIntroSeconds(pickerSkipIntro.value===''?0:pickerSkipIntro.value);
 skipIntroMs=seconds*1000;
 writeSkipIntroMs(globalThis.localStorage,skipIntroMs);
 // The picker Canvas redraws from the input value on the bubbled input
 // event, but the accessible label only changed on 'change', so it kept
 // showing the previous value until blur.
 pickerSkipIntro.setAttribute('aria-label',`SKIP INTRO ${seconds}秒（曲の先頭からスキップする秒数）`);
});
pickerSkipIntro?.addEventListener('change',()=>{
 const seconds=normalizeSkipIntroSeconds(pickerSkipIntro.value);
 skipIntroMs=seconds*1000;
 pickerSkipIntro.value=String(seconds);
 writeSkipIntroMs(globalThis.localStorage,skipIntroMs);
 pickerSkipIntro.setAttribute('aria-label',`SKIP INTRO ${seconds}秒（曲の先頭からスキップする秒数）`);
});
pickerSkipIntro?.addEventListener('keydown',e=>{
 if(e.code==='Escape'||e.code==='Enter'){e.preventDefault();e.stopPropagation();pickerSkipIntro.blur();}
});
function renderAutoOption(){
 if(!pickerAuto)return;
 pickerAuto.textContent='AUTO '+(autoPlay?'ON':'OFF');
 pickerAuto.setAttribute('aria-pressed',String(autoPlay));
 pickerAuto.setAttribute('aria-label',autoPlay?'AUTO：オン（自動プレイ）':'AUTO：オフ');
}
pickerAuto?.addEventListener('click',()=>{
 if(!['songs','difficulty','packs'].includes(phase))return;
 autoPlay=!autoPlay;
 renderAutoOption();
});
pickerReplayHistory?.addEventListener('click',()=>{
 if(!['songs','difficulty','packs'].includes(phase))return;
 openReplayHistoryDialog();
});
renderPracticeOptions();
renderAutoOption();
function resolvedEditorScore(entry){
 return Number.isSafeInteger(entry.originalId)?preparedCatalogue.charts.get(entry.originalId):entry;
}
// Check the bytes with the same decoder that will play the editor copy.
async function validateEditorRecording(file){
 if(!file.size||file.size>64*1024*1024)throw Error('64 MB以下の音源を選んでください。');
 // decodeAudioData can decode while suspended; don't start menu audio from input.change.
 if(!audio)await ensureAudio();
 let decoded;
 try{decoded=await audio.decodeAudioData(await file.arrayBuffer());}
 catch{throw Error('この音源を読み込めませんでした。');}
 if(!(decoded.duration>0))throw Error('音源が空です。');
}
function blankEditorChart(base={}){
 return {title:base.title??'新しい曲',difficulty:base.difficulty??'NORMAL',level:base.level??'1',
  bpm:Number.isFinite(base.bpm)?base.bpm:120,offset:Number.isFinite(base.offset)?base.offset:0,
  songRow:Number.isSafeInteger(base.songRow)?base.songRow:0,
  notes:[],tempo:[],speed:[],colors:[],camera:[],guides:[],edges:[],missingLinks:0};
}
async function launchChartEditor(song,entry,origin,options={}){
 if(editorOpening?.generation===selectionGeneration)return;
 const baseId=activePack,basePack=packs.get(baseId);
 const blankStart=Boolean(options.blank);
 let draftTrack=blankStart?null:trackFor(song);
 const job={generation:selectionGeneration};editorOpening=job;
 pickList.setAttribute('aria-busy','true');
 try{
  const [{mountChartEditor},score,priorRecording]=await Promise.all([
    import('./editor-stage.mjs'),resolvedEditorScore(entry),draftTrack?audioRecord(draftTrack.id):null,
  ]);
  const currentEditor=()=>job.generation===selectionGeneration&&phase===origin&&packs.get(baseId)===basePack;
  if(!currentEditor())return;
  let source=score;
  const packageMap=blankStart?null:basePack.packageMaps?.[score?.songRow];
  const ownedArchive=()=>sessionPacks.get(baseId)?.archive??readPackArchive(baseId);
  if(score&&!blankStart&&(Number.isSafeInteger(score.nativeSourceIndex)||packageMap?.modSources.length)){
   const sources=packageMap?.modSources??(basePack.nativeMods??[]).filter(mod=>mod.chartIndex===score.nativeSourceIndex);
   let archive=sources.length?await ownedArchive():null;
   if(archive&&packageMap?.entry)archive=await (await import('./package-formats.mjs')).readPackageMapArchive(archive,packageMap.entry);
   const modSources=[];
   if(sources.length){
    const {readModSource}=await import('./mod-sources.mjs');
    for(const {id,name,language,entry:member} of sources){
     const bytes=archive?await readNativeModMember(archive,member):null;
     if(!bytes)throw Error('この譜面のModソースを読み込めません。');
     // Stored archives keep their exact bytes even when outside the safe subset.
     modSources.push(await readModSource(language,new File([bytes],name),id,{rejectUnsupported:false}));
    }
   }
   source={...score};delete source.nativeSourceIndex;
   if(modSources.length)source.modSources=modSources;
  }
  if(!currentEditor())return;
  const modRefsKnown=baseId==='original'||basePack.modRefsKnown===true;
  chartEditor??=mountChartEditor(el('chart-editor'));
  if(!source)throw Error('編集できる譜面がありません。');
  clearInput();menuPreview.stop();
  usePackageMapGlyphs(blankStart?null:song);
  el('song-picker').hidden=true;setPhase('editor');
  let saved=blankStart||options.fresh?false:Boolean(basePack.edited),destination=saved?basePack:null,closed=false;
  let forkId=saved?baseId:'local:edit:'+(globalThis.crypto?.randomUUID?.()??String(Date.now()+Math.random()));
  let draftSongTitle=blankStart?(options.title??song.title):song.title;
  let blankDraft=blankStart,prior=draftTrack?priorRecording:null;
  const defaultRecordingName=()=>draftTrack?.packaged?'Package収録音源':draftTrack?.embedded?'SB3収録音源':(draftTrack?.approved?.credit??(draftTrack?.remote?'Scratchの原曲':''));
  let savedTrackId=saved?draftTrack?.id:null;
  const close=()=>{
   closed=true;chartEditor.hide();setEditMode(false);
   if(destination&&saved){
    activePack=destination.id;songs=destination.songs;
    const glyphOptions=destination.localGlyphs?{kind:'sb3',archive:()=>readPackArchive(destination.id)}:destination.preparedGlyphs?
     {kind:'stored',read:()=>readPackGlyphs(destination.id)}:{kind:'none'};
    setImportedGlyphs(destination.glyphs,glyphOptions);
   }
   const nextSong=destination&&saved?destination.songs[0]:song;
   const nextEntry=destination&&saved?nextSong.charts[0]:entry;
   if(allOpen&&origin==='songs')showAll(null);
   else if(origin==='songs')showSongs(nextSong,nextEntry,null);
   else showDifficulties(nextSong,nextEntry,false,null);
  };
  // The editor's waveform peaks, decoded once per recording file.
  let waveformCache={file:null,result:null};
  const resolveEditorAudio=async recording=>{
   const current=destination??basePack,currentId=current.id,local=sessionPacks.get(currentId);
   const assignedId=savedTrackId??draftTrack?.id;
   let audioFile=recording??(assignedId?(await audioRecord(assignedId))?.file:null),raw=null;
   if(current.localGlyphs||(!audioFile&&draftTrack?.embedded))raw=local?.archive??await readPackArchive(currentId);
   if(!audioFile&&draftTrack?.packaged)audioFile=await (await import('./package-formats.mjs')).readPackagedAudio(await ownedArchive(),draftTrack.packaged);
   if(!audioFile&&draftTrack?.embedded)audioFile=raw?await readScratchAudio(raw,draftTrack.embedded):null;
   if(!destination&&packageMap?.entry&&packageMap.glyphs.length)
    raw=await (await import('./package-formats.mjs')).readPackageMapArchive(await ownedArchive(),packageMap.entry);
   if(!audioFile&&draftTrack?.remote&&!draftTrack.embedded)audioFile=baseId==='original'?preparedCatalogue.audio.get(draftTrack.remote):
    local?.recordings.get(draftTrack.remote)??await readPackRecording(currentId,draftTrack.remote);
   return audioFile;
  };
  const callbacks={close,validateRecording:validateEditorRecording,
   openSongInfo(){
    close();setEditMode(true);
    const targetSong=destination&&saved?destination.songs[0]:song;
    if(targetSong)openPickerInfo(targetSong,targetSong.charts[0],'song');
   },
   recordingName:prior?.name??defaultRecordingName(),
   async preview({beat,fromRecordingStart,chart:previewChart,recording,metronome},handlers){
    const audioFile=await resolveEditorAudio(recording);
    if(!audioFile)throw Error('試聴できる音源がありません。音源を追加してください。');
    await ensureAudio();
    const buffer=await audio.decodeAudioData(await audioFile.arrayBuffer());
    if(!(buffer.duration>0))throw Error('音源が空です。');
    const node=audio.createBufferSource();node.buffer=buffer;node.connect(musicOutput());
    let stopped=false;
    const offsetMs=fromRecordingStart?0:(Number(previewChart.offset)||0)+tempoBeatSpanMs(previewChart.bpm,previewChart.tempo,0,Math.max(0,Number(beat)||0));
    let when=audio.currentTime+.05,offsetSec=offsetMs/1000;
    if(offsetSec<0){when+=-offsetSec;offsetSec=0;}
    if(offsetSec>=buffer.duration)throw Error('この位置には音源がありません。');
    node.onended=()=>{if(stopped)return;stopped=true;try{node.disconnect();}catch{}handlers?.onEnd?.();};
    const clock=node.context;
    node.start(when,offsetSec);
    // Metronome clicks on the beat clock (accent every fourth beat),
    // scheduled through the same output as the music. They stop with
    // the preview; a toggle mid-preview restarts the preview instead.
    const clicks=[];
    if(metronome){
     for(const {offsetSec:off,accent} of metronomePlan(previewChart.bpm,previewChart.tempo,Math.max(0,Number(beat)||0),buffer.duration-offsetSec)){
      const osc=audio.createOscillator(),gain=audio.createGain();
      osc.frequency.value=accent?1800:1200;
      gain.gain.setValueAtTime(0,when+off);
      gain.gain.linearRampToValueAtTime(0.5*audioPreferences.gain('metronome'),when+off+0.005);
      gain.gain.exponentialRampToValueAtTime(0.001,when+off+0.05);
      osc.connect(gain);gain.connect(musicOutput());
      osc.start(when+off);osc.stop(when+off+0.06);
      clicks.push(osc);
     }
    }
    // Recording position in seconds, including silence before a negative offset.
    return {getTime:()=>Math.min(buffer.duration,offsetSec+clock.currentTime-when),stop(){if(stopped)return;stopped=true;try{node.onended=null;node.stop();}catch{}try{node.disconnect();}catch{}for(const osc of clicks)try{osc.stop();}catch{}}};
   },
   // Waveform peaks for the editor, decoded once per recording file.
   // Decoding works while the context is suspended, so this stays silent.
   async waveform(recording){
    const audioFile=await resolveEditorAudio(recording);
    if(!audioFile)return null;
    if(waveformCache.file===audioFile&&waveformCache.result)return waveformCache.result;
    const buffer=await audio.decodeAudioData(await audioFile.arrayBuffer());
    if(!(buffer.duration>0))return null;
    const result={peaks:waveformPeaks(buffer.getChannelData(0)),duration:buffer.duration};
    waveformCache={file:audioFile,result};
    return result;
   },
   newDraft(kind,current){
    let nextSource;
    if(kind==='song'){
     nextSource=blankEditorChart({title:'新しい曲',difficulty:'NORMAL',level:'1',bpm:120,offset:0});
     draftSongTitle=nextSource.title;draftTrack=null;prior=null;blankDraft=true;
    }else if(kind==='level'){
     nextSource=blankEditorChart({title:current.title,difficulty:'NEW LEVEL',level:'1',bpm:current.bpm,offset:current.offset,
      songRow:Number.isSafeInteger(current.songRow)?current.songRow:0});
     draftSongTitle=current.title;blankDraft=false;
    }else if(kind==='copy'){
     nextSource={...structuredClone(current),difficulty:`${current.difficulty} コピー`};
     delete nextSource.sortDifficulty;
     draftSongTitle=current.title;blankDraft=false;
    }else return;
    saved=false;destination=null;savedTrackId=null;
    forkId='local:edit:'+(globalThis.crypto?.randomUUID?.()??String(Date.now()+Math.random()));
    callbacks.recordingName=prior?.name??defaultRecordingName();
    chartEditor.open(nextSource,callbacks);
   },
   ...(hubPublication&&{async prepareUpload(chart,{recording,signal}={}){
    const client=await hubPublication(),state=await client.inspect(signal);
    signal?.throwIfAborted();
    if(!state.max)throw Error('Ne:Hubの空き容量がありません。');
    const native=await callbacks.export('rlmap',chart,{recording,returnFile:true});
    signal?.throwIfAborted();
    if(closed||phase!=='editor')throw Error('エディターが閉じられました。');
    if(native.size>state.max)throw Error('音源を含むMapが10 MBまたは空き容量の上限を超えます。');
    const file=new File([native],'map.rlmap',{type:'application/octet-stream'});
    return {user:state.user,title:String(chart.title??'').slice(0,160),fileBytes:file.size,
     submit:(fields,signal)=>client.submit(file,{...fields,kind:'map',quota:state.quota,expectedAccount:state.user.id,signal})};
   }}),
   async export(format,chart,{recording,template,approveTemplateArt,returnFile=false}={}){
    if(format==='sb3'&&!modRefsKnown&&!chart.modReferences?.length)
     throw Error('旧版で取り込んだBeatMapのModを確認できません。取り込み直してください。');
    const {downloadBeatMap,exportNativeChart,exportScratchChart}=await import('./beatmap-export.mjs');
    const current=destination??basePack,currentId=current.id,local=sessionPacks.get(currentId);
    const assignedId=savedTrackId??draftTrack?.id;
    let audioFile=recording??(await resolveEditorAudio(recording)),raw=null;
    if(current.localGlyphs||(!audioFile&&draftTrack?.embedded))raw=local?.archive??await readPackArchive(currentId);
    if(!destination&&packageMap?.entry&&packageMap.glyphs.length)
     raw=await (await import('./package-formats.mjs')).readPackageMapArchive(await ownedArchive(),packageMap.entry);
    if(!audioFile&&(draftTrack?.packaged||draftTrack?.embedded||draftTrack?.remote))throw Error('現在の音源が見つかりません。PackageまたはMapを取り込み直すか、音源を指定してください。');
    const preservedGlyphs=current.preparedGlyphs?(local?.glyphs??await readPackGlyphs(currentId)):null;
    const readGlyph=async asset=>preservedGlyphs?.get(asset)??(raw?await readScratchGlyph(raw,asset):null);
    const glyphs=(!destination?packageMap?.glyphs:null)??current.glyphs??[];
    const modSources=chart.modSources??[];
    const portable={...chart};delete portable.nativeSourceIndex;delete portable.modSources;
    const args={title:chart.title,chart:portable,recording:audioFile,glyphs,readGlyph,mods:chart.modReferences??[],modSources,template,approveTemplateArt};
    if(returnFile&&!audioFile)throw Error('音源を同梱するMapだけ投稿できます。音源を指定してください。');
    const result=format==='rlmap'?await exportNativeChart(args):await exportScratchChart(args);
    if(returnFile)return result;
    if(!closed&&phase==='editor')downloadBeatMap(result,chart.title,format);
   },
   async save(chart,{recording:assignedAudio,asCopy=false}={}){
   const isNew=!saved||asCopy;
   const targetId=isNew?'local:edit:'+(globalThis.crypto?.randomUUID?.()??String(Date.now()+Math.random())):forkId;
   const nextCopyTitle=base=>{
    const root=`${String(base||'Map').trim()||'Map'} - cpy`;
    const used=new Set([...packs.values()].map(pack=>pack.title));
    if(!used.has(root))return root;
    for(let n=2;;n++){const candidate=`${root} ${n}`;if(!used.has(candidate))return candidate;}
   };
   const row=Number.isSafeInteger(chart.songRow)?chart.songRow:(draftTrack?.row??0);
   const packedChart={...chart,songRow:row};
   const packageGlyphs=packageMap?.glyphs??[];
   // An embedded recording is read from the owning archive, not the
   // separately assigned audio store. A saved copy gets its own pack id.
   let archive=isNew&&(draftTrack?.embedded||(!asCopy&&basePack.localGlyphs))?await ownedArchive():null;
   if(isNew&&!asCopy&&packageMap?.entry&&packageGlyphs.length)
    archive=await (await import('./package-formats.mjs')).readPackageMapArchive(await ownedArchive(),packageMap.entry);
   if(isNew&&!asCopy&&packageGlyphs.length&&!archive)throw Error('編集コピーのフォントを保存できません。');
   if(isNew&&!assignedAudio&&!prior&&draftTrack?.packaged){
    const src=await (await import('./package-formats.mjs')).readPackagedAudio(await ownedArchive(),draftTrack.packaged);
    if(!src)throw Error('Packageの音源を保存できません。');
    assignedAudio=new File([src],draftTrack.packaged.member??draftTrack.packaged.entry,{type:src.type});
   }
   if(isNew&&draftTrack?.embedded&&!archive&&(!asCopy||!assignedAudio&&!prior))throw Error('編集コピーの音源を保存できません。');
   let recording=null;
   if(isNew&&draftTrack?.remote&&!draftTrack.embedded){
    const blob=baseId==='original'?preparedCatalogue.audio.get(draftTrack.remote):
      sessionPacks.get(baseId)?.recordings.get(draftTrack.remote)??await readPackRecording(baseId,draftTrack.remote);
    if(!(blob instanceof Blob)||!blob.size)throw Error('準備済みの音源がありません。PackageまたはMapを取り込み直してください。');
    recording=[draftTrack.remote,blob];
   }
   const glyphs=isNew&&!asCopy&&basePack.preparedGlyphs?
     sessionPacks.get(baseId)?.glyphs??await readPackGlyphs(baseId):null;
   if(isNew&&!asCopy&&basePack.preparedGlyphs&&!glyphs?.size)throw Error('編集コピーのフォントを保存できません。');
   const keepExisting=saved&&!asCopy&&destination;
   const next={id:targetId,title:asCopy?nextCopyTitle(chart.title):saved?destination.title:(blankDraft?chart.title:`${draftSongTitle}（編集コピー）`),edited:true,modRefsKnown,
     songs:groupSongs([packedChart]),glyphs:keepExisting?destination.glyphs??[]:archive||glyphs?.size?packageMap?.glyphs??basePack.glyphs??[]:[],
     preparedGlyphs:Boolean(keepExisting?destination.preparedGlyphs:glyphs?.size),
     localGlyphs:Boolean(keepExisting?destination.localGlyphs:archive&&(basePack.localGlyphs||packageGlyphs.length)),
     sourceKind:'standalone-map',sourceFormat:'editor-copy'};
   if(draftTrack?.remote)next.remoteAudio={[row]:draftTrack.remote};
   if(draftTrack?.embedded)next.embeddedAudio={[row]:draftTrack.embedded};
   const copyTo=JSON.stringify([targetId,row,chart.title,chart.bpm,chart.offset]);
   const copySource=asCopy?(savedTrackId??draftTrack?.id):(saved?savedTrackId:draftTrack?.id);
   await saveEditorPack(next,{archive,recording,glyphs,assignedAudio,replace:!isNew,
     copyFrom:assignedAudio?null:copySource,copyTo});
   if(assignedAudio){
    songAudio.set(copyTo,{name:assignedAudio.name,file:assignedAudio});
    if(trackDecode?.id===copyTo)discardTrackDecode();
    menuPreview.invalidate({id:copyTo});
   }
   packs.set(targetId,next);forkId=targetId;destination=next;saved=true;savedTrackId=copyTo;
  }};
  chartEditor.open(source,callbacks);
 }catch(error){
  if(phase==='editor'){
   chartEditor?.hide();setEditMode(false);
   if(allOpen&&origin==='songs')showAll(null);
   else if(origin==='songs')showSongs(song,entry,null);
   else showDifficulties(song,entry,false,null);
  }
 }finally{
  if(editorOpening===job){editorOpening=null;if(job.generation===selectionGeneration)pickList.removeAttribute('aria-busy');}
 }
}
async function launchDifficulty(song,entry,chosen,origin='difficulty'){
 if(editMode)return launchChartEditor(song,entry,origin);
 // Unlock playback on this activation; the score and recording are already prepared.
 const audioReady=ensureAudio().then(()=>true,()=>false);
 const recordKeys=recordKeysOf(song,entry);
 const launch={song,entry,origin,audioReady,recordKey:recordKeys.key,recordFallback:recordKeys.fallback,exit:beginPickerEntry?.exit?.(chosen,origin)??null};
 menuPreview.exit();
 pendingPickerLaunch=launch;pickList.setAttribute?.('aria-busy','true');
 const stillChosen=()=>pendingPickerLaunch===launch&&(phase===origin||phase==='starting');
 const hidePickerForLoading=()=>{
   el('song-picker').hidden=true;document.body.removeAttribute?.('data-picker-exit');
   setPhase('starting');
 };
 if(launch.exit){
   document.body.setAttribute?.('data-picker-exit','');
   launch.exit.then(finished=>{if(finished&&stillChosen())hidePickerForLoading();});
 }
 try{
   let data=entry;
   if(Number.isSafeInteger(entry.originalId)){
     data=preparedCatalogue.charts.get(entry.originalId);
     if(!data)throw Error('内蔵Mapがありません。再読み込みしてください。');
   }
   if(!stillChosen())return;
   usePackageMapGlyphs(song);
   selectedSong=song;selectedTrack=trackFor(song);
   routeChart(data);
   if(!launch.exit)hidePickerForLoading();
   await startPlay(launch);
 }catch{
   if(!stillChosen())return;
   clearPickerLoading();
   if(phase==='starting')restorePickerLaunch(launch);
 }
}
packs.set('original',{id:'original',title:'Re:LASER',songs:groupSongs(originalIndex)});
const settingsAreas=[...settings.querySelectorAll('.settings-nav button[aria-controls]')]
 .map(button=>[button.id,button.getAttribute('aria-controls')]);
const uiStyleControls=[...settings.querySelectorAll('[data-ui-style-choice]')];
function syncUIStyle(style){
 document.body.dataset.uiStyle=style;
 for(const control of uiStyleControls)control.setAttribute('aria-pressed',String(control.dataset.uiStyleChoice===style));
}
for(const control of uiStyleControls){
 const value=control.dataset.uiStyleChoice;
 control.textContent=UI_STYLES[value];
 control.addEventListener('click',()=>stylePreferences.setUI(value));
}
stylePreferences.onUI(syncUIStyle);
syncUIStyle(stylePreferences.ui);
const tapModes=['fixed','equal','note'];
function renderDisplayOptions(){
 const countToggle=el('option-initial-count');
 if(countToggle){
  countToggle.textContent='開始前4カウント：'+(initialCountEnabled?'オン':'オフ');
  countToggle.setAttribute?.('aria-pressed',String(initialCountEnabled));
 }
 const toggle=el('option-just-percent');
 if(toggle){
  toggle.textContent='Just% 表示：'+(justDisplayEnabled?'オン':'オフ');
  toggle.setAttribute?.('aria-pressed',String(justDisplayEnabled));
 }
 const barToggle=el('option-timing-bar');
 if(barToggle){
  barToggle.textContent='タイミングバー：'+(timingBarEnabled?'オン':'オフ');
  barToggle.setAttribute?.('aria-pressed',String(timingBarEnabled));
 }
 const judgeToggle=el('option-judge-display');
 if(judgeToggle)judgeToggle.textContent='判定表示：'+(JUDGE_DISPLAY_LABELS[judgeDisplay.mode]??'Just');
 const judgeColorToggle=el('option-judge-color');
 if(judgeColorToggle){
  judgeColorToggle.textContent='判定カラー：'+(judgeDisplay.color?'オン':'オフ');
  judgeColorToggle.setAttribute?.('aria-pressed',String(judgeDisplay.color));
 }
 const njustToggle=el('option-njust-display');
 if(njustToggle){
  njustToggle.textContent='NJust 表示：'+(judgeDisplay.njust?'オン':'オフ');
  njustToggle.setAttribute?.('aria-pressed',String(Boolean(judgeDisplay.njust)));
 }
}
el('option-initial-count')?.addEventListener('click',()=>{
 initialCountEnabled=!initialCountEnabled;
 try{globalThis.localStorage?.setItem(countSetting,initialCountEnabled?'1':'0');}catch{}
 renderDisplayOptions();
});
el('option-just-percent')?.addEventListener('click',()=>{
 justDisplayEnabled=!justDisplayEnabled;
 try{writeJustDisplayPreference(globalThis.localStorage,justDisplayEnabled);}catch{}
 renderDisplayOptions();
 refreshRecordLabels();
});
el('option-timing-bar')?.addEventListener('click',()=>{
 timingBarEnabled=!timingBarEnabled;
 try{writeTimingBarPreference(globalThis.localStorage,timingBarEnabled);}catch{}
 renderDisplayOptions();
});
el('option-judge-display')?.addEventListener('click',()=>{
 judgeDisplay={...judgeDisplay,mode:nextJudgeDisplayMode(judgeDisplay.mode)};
 try{judgeDisplay=writeJudgeDisplayPrefs(globalThis.localStorage,judgeDisplay);}catch{}
 renderDisplayOptions();
});
el('option-judge-color')?.addEventListener('click',()=>{
 judgeDisplay={...judgeDisplay,color:!judgeDisplay.color};
 try{judgeDisplay=writeJudgeDisplayPrefs(globalThis.localStorage,judgeDisplay);}catch{}
 renderDisplayOptions();
});
el('option-njust-display')?.addEventListener('click',()=>{
 judgeDisplay={...judgeDisplay,njust:!judgeDisplay.njust};
 try{judgeDisplay=writeJudgeDisplayPrefs(globalThis.localStorage,judgeDisplay);}catch{}
 renderDisplayOptions();
});
renderDisplayOptions();
function renderTouchOptions(){
 const toggle=el('option-touch-enabled');
 toggle.textContent='タップ操作：'+(tapEnabled?'オン':'オフ');
 toggle.setAttribute('aria-pressed',String(tapEnabled));
 for(const mode of tapModes)el('option-touch-'+mode).setAttribute('aria-pressed',String(tapLayout===mode));
}
el('option-touch-enabled').addEventListener('click',()=>{
 tapEnabled=!tapEnabled;
 try{globalThis.localStorage?.setItem('rustlaser-touch-enabled',tapEnabled?'1':'0');}catch{}
 renderTouchOptions();
});
for(const mode of tapModes)el('option-touch-'+mode).addEventListener('click',()=>{
 tapLayout=normalizeTouchLayout(mode);
 try{globalThis.localStorage?.setItem('rustlaser-touch-layout',tapLayout);}catch{}
 renderTouchOptions();
});
const settingsScroll=new Map();
let settingsTab=null,settingsOpening=false;
function saveSettingsPanelScroll(){
  if(!settingsTab)return;
  const active=settingsAreas.find(([control])=>control===settingsTab);
  const view=active&&el(active[1]);
  if(view&&!view.hidden)settingsScroll.set(settingsTab,view.scrollTop);
}
function setSettingsArea(tab){
  if(tab!=='settings-system'&&replayJob?.origin==='settings')cancelReplay();
  cancelRebind();
  // Keep each tab's own position across tab changes and settings re-opens;
  // only the padding reset of a newly opened settings root is avoided.
  if(!settingsOpening)saveSettingsPanelScroll();
  for(const [control,panel] of settingsAreas){
    el(control).setAttribute('aria-pressed',String(control===tab));
    const view=el(panel);view.hidden=control!==tab;
    if(!view.hidden)view.scrollTop=settingsScroll.get(control)??0;
  }
  settingsTab=tab;
  setSettingsStatus('');
  if(tab==='settings-touch')renderTouchOptions();
  if(tab==='settings-display')renderDisplayOptions();
  if(tab==='settings-system')syncReplayRetention();
  else clearReplayHistory();
  if(tab==='settings-files')void renderAudioChoice();
  if(tab==='settings-account'){
    const outcome=accountOutcome;accountOutcome=null;
    accountSettings.open({outcome});
  }else accountSettings.close();
}
function openSettings(trigger,tab='settings-screen'){
  if(phase==='settings')return;
  ++selectionGeneration;
  clearPickerLoading();
  rememberPickerScroll();
  if(phase==='title')++importRequest;
  settingsOrigin={phase,trigger,track:phase==='difficulty'?trackFor(browsing):null,trackSource:null};
  settings.hidden=false;
  setPhase('settings');
  settingsOpening=true;
  try{setSettingsArea(tab);}finally{settingsOpening=false;}
  el('settings-title').focus({preventScroll:true});
}
function closeSettings(restore=true){
  if(phase!=='settings')return;
  const from=settingsOrigin;
  saveSettingsPanelScroll();
  cancelReplay();clearReplayHistory();
  cancelRebind();
  if(restore)++importRequest;
  settingsOrigin=null;accountSettings.close();settings.hidden=true;
  setPhase(from?.phase??'title');
  if(pickerPhaseVisible())restorePickerScroll();
  setSettingsStatus('');
  refreshRecordLabels();
  if(restore)from?.trigger?.focus({preventScroll:true});
}
function renderRebind(){
  for(let i=0;i<keys.length;i++){
    const control=el('rebind-'+(i+1));
    labels[i]=shortKey(keys[i]);
    control.textContent=labels[i];
    control.setAttribute?.('aria-label',`レーン${i+1}のキー: ${labels[i]}`);
    control.setAttribute?.('aria-pressed',String(i===pendingRebind));
  }
}
function cancelRebind(){
 if(pendingRebind<0)return;
 pendingRebind=-1;renderRebind();setSettingsStatus('');
}
function captureRebind(e){
  if(e.repeat||e.altKey||e.metaKey||e.ctrlKey||e.code==='Escape'||e.code==='Tab')return;
  if(!allowedKey(e.code))return;
  e.preventDefault();
  if(keys.some((code,index)=>index!==pendingRebind&&code===e.code)){
    setSettingsStatus('そのキーは別のレーンで使われています。');return;
  }
  keys[pendingRebind]=e.code;
  try{globalThis.localStorage?.setItem('rustlaser-lane-keys',JSON.stringify(keys));}catch{}
  cancelRebind();
}
for(let i=0;i<keys.length;i++){
 el('rebind-'+(i+1)).addEventListener('click',()=>{
  if(i===pendingRebind){cancelRebind();return;}
  pendingRebind=i;renderRebind();setSettingsStatus('割り当てるキーを押してください。');
 });
}
renderRebind();
for(const [id] of settingsAreas)el(id).addEventListener('click',()=>setSettingsArea(id));
const settingsPicker=el('picker-settings');
settingsPicker.addEventListener('click',()=>openSettings(settingsPicker));
el('settings-close').addEventListener('click',()=>closeSettings());
const offsetInput=el('offset'), settingsOffset=el('option-offset'), settingsSpeed=el('option-speed');
function setOffset(input,persist=true){
 const value=Math.max(-500,Math.min(500,Number(input)||0));
 const display=value>0?'+'+value:String(value);
 offsetInput.value=settingsOffset.value=String(value);
 el('offset-readout').textContent=display;
 // The settings readout carries the unit; the picker stepper keeps the
 // bare number it has always shown.
 el('option-offset-readout').textContent=display+' ms';
 if(persist)try{globalThis.localStorage?.setItem('rustlaser-offset',String(value));}catch{}
}
function setSpeed(value,persist=true){
 scrollSpeed=normalizeScrollSpeed(value);
 settingsSpeed.value=String(scrollSpeed);el('option-speed-readout').textContent='×'+scrollSpeed.toFixed(1);
 if(persist)try{globalThis.localStorage?.setItem('rustlaser-scroll-speed',String(scrollSpeed));}catch{}
}
try{setOffset(globalThis.localStorage?.getItem('rustlaser-offset'),false);}catch{setOffset(0,false);}
try{setSpeed(globalThis.localStorage?.getItem('rustlaser-scroll-speed'),false);}catch{setSpeed(4,false);}
// Re:LASER 2.17 MENU.draw.leftBar: Jo/a%j and Jp/a%m step by 10 ms.
const PICKER_OFFSET_STEP_MS=10;
for(const [id,direction] of [['minus',-1],['plus',1]]){
 const button=el('offset-'+id);
 button.setAttribute('aria-label',`判定調整を${PICKER_OFFSET_STEP_MS}ミリ秒${direction>0?'上げる':'下げる'}`);
 button.addEventListener('click',()=>setOffset(Number(offsetInput.value)+direction*PICKER_OFFSET_STEP_MS));
}
settingsOffset.addEventListener('input',()=>setOffset(settingsOffset.value));
settingsSpeed.addEventListener('input',()=>setSpeed(settingsSpeed.value));
async function forgetBeatmaps(ids){
 const affected=new Set(ids??[...packs.keys()].filter(isImportedPackId));
 const removed=await deleteBeatmapPacks(ids);
 for(const id of removed)affected.add(id);
 if(!affected.size)return;
 ++importRequest;
 for(const id of affected){packs.delete(id);sessionPacks.delete(id);allFilter.delete(id);}
 for(const key of songAudio.keys())if(affected.has(trackPackId(key)))songAudio.delete(key);
 if(affected.has(trackPackId(trackDecode?.id)))discardTrackDecode();
 if(affected.has(activePack)){
  activePack=null;songs=[];browsing=null;selectedSong=null;selectedTrack=null;
  setImportedGlyphs();
 }
 menuPreview.stop();
 // The import workstream's session-only data has identical pack ownership;
 // its integration hook can also forget this set of successfully removed IDs.
 return [...affected];
}
const importRoot=el('nyaddon');
if(importRoot?.querySelector?.('canvas')?.getContext&&globalThis.MutationObserver){
 const {mountBeatmapImport}=await import('./nyaddon-stage.mjs');
 beatmapImport=mountBeatmapImport(importRoot,{
  sfx:canvasSfx,
  getWasm:()=>wasm,
  listBeatmaps:()=>[...packs.values()].filter(pack=>isImportedPackId(pack.id)),
  deleteBeatmaps:forgetBeatmaps,
  show(){++selectionGeneration;setPhase('nyaddon');},
  hide(imported=false){
   if(imported){setPhase('songs');return;}
   // Leaving Manage Package returns to the Map list (no separate Pack list).
   setPhase('songs');showAll();
  },
  chooseFile(){el('project').click();},
  fetchStore:options=>relayMapPage(getJson,options),
  async importProject(id,label,job,entry){
   // A Package import-all passes the representative row with
   // wholePackage set: the full project loads instead of one Map.
   const wholePackage=entry?.wholePackage===true;
   if(entry?.source==='ne'){
    const {fetchHubMapRelease}=await import('./hub-map-release.mjs');
    const {file,parsed,packId}=await fetchHubMapRelease(entry,{getJson,signal:job.signal,progress:n=>job.progress(n,3)});
    if(job.current())await load(parsed,entry.parentTitle||parsed.title,packId,file,job,{wantedMap:wholePackage?null:entry,ephemeral:entry.format==='ndnt'});
    return;
   }
   const parsed=await studioProject(getJson,id,job.signal,entry?.revision);
   if(job.current())await load(parsed,entry?.parentTitle||label||('Scratch #'+id),'studio:'+id,undefined,job,{remoteProject:id,wantedMap:wholePackage?null:entry?.mapKey?entry:null});
  },
 });
}
async function getProfileSources(){
 const catalogueEdition=originalCatalogue.revision;
 const scoreKeys=new Set(groupSongs(originalIndex).flatMap(song=>song.charts
   .map(entry=>playRecordKey('original',song,entry,catalogueEdition))));
 const digests=await Promise.all([...preparedCatalogue.charts].map(async ([id,chart])=>[id,await replayChartDigest(chart)]));
 return {catalogueEdition,scoreKeys,originalReplayDigests:new Map(digests)};
}
async function loadEngine(){
 const r=await fetch(new URL('./rustlaser.wasm',import.meta.url));if(!r.ok)throw Error('WASMを取得できません。');
 return (await WebAssembly.instantiate(await r.arrayBuffer())).instance.exports;
}
try{
 const complete=(name,task)=>task.then(value=>{
  if(value===false)throw Error(name+' could not be loaded');
  onBootStep?.(name);
  return value;
 });
 const [engine,catalogue]=await Promise.all([
  complete('engine',loadEngine()),
  prepareCatalogue(builtInPlan,{readCharts:readOriginalCatalogue,step:onBootStep}),
  complete('artwork',loadOriginalArt()),
  complete('sound effects',preloadSfxBank()),
  complete('glyph atlas',loadGlyphAssets()),
  complete('fonts',document.fonts?Promise.all([
   document.fonts.load('16px MenuPixel'),
   document.fonts.load('16px MenuJapanese','曲を選ぶ'),
  ]):Promise.resolve()),
 ]);
 wasm=engine;preparedCatalogue=catalogue;
 beginTitleExit=initTitleStage?.(wasm);
 routeChart(practice);
 new ResizeObserver(resize).observe(canvas);resize();
 setPhase('title');
 // Boot is done: the title is ready for input. The old #start button
 // carried this signal as disabled=false; the Canvas title has no button,
 // so the readiness is a body flag instead (the markup phase starts as
 // 'title', so phase alone cannot tell a booted title from a loading one).
 document.body.dataset.titleReady='true';
 if(accountOutcome)openSettings(el('title-canvas'),'settings-account');
 const intent=ndntLaunchIntent(globalThis.location);
 if(intent&&phase==='title')void (async()=>{
  const controller=new AbortController(),viewer=()=>{
   if(phase!=='title')controller.abort(new DOMException('別の画面に移動しました。','AbortError'));
  };
  const observer=new MutationObserver(viewer);
  observer.observe(document.body,{attributeFilter:['data-phase']});
  try{
   const {fetchNodenoteRelease}=await import('./ndnt-game.mjs');
   const result=await fetchNodenoteRelease(intent,{signal:controller.signal});
   if(phase==='title')await load(result.parsed,result.parsed.title,result.packId,result.file,{
    signal:controller.signal,current:()=>phase==='title'&&!controller.signal.aborted,progress:()=>{},
   },{wantedMap:{source:'ne',format:'ndnt',mapKey:'ndnt:0',position:0,version:intent.version},ephemeral:true});
  }catch{}
  finally{observer.disconnect();}
 })();
 readPacks().then(rows=>{
  let added=false;
  for(const pack of rows)if(!packs.has(pack.id)){packs.set(pack.id,pack);added=true;}
  if(added&&phase==='songs'&&allOpen&&!filterDraft&&!pendingPickerLaunch){rememberAll();showAll(null);}
 }).catch(()=>{});
}catch(e){
 if(onBootStep)throw e;
}
}
