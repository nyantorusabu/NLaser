// Read-only host data for the pinned how2play compatibility work. This module
// does not load a sprite, interpret blocks or make a Mod playable.
const FOCAL_NEUTRAL_LENS=Object.freeze([0,0,1]);

/**
 * @typedef {Readonly<{
 *  'CHART.haku': number,
 *  '3D.camera': readonly [number, number, number, number, number, number, number, number, number],
 *  'PLAYER.keys.config': readonly [string, string, string, string]
 * }>} How2PlayState
 * @typedef {{chart_beat: (chartMs: number) => number, camera_event_axis: (index: number) => number,
 *   stat?: (k: number) => number, chart_combo?: () => number, score_points?: (minus: boolean) => number}} ModStateReaders
 */

export const HOW2PLAY_HOST=Object.freeze({
 signal:'how2play', target:'MOD-playtutorial', targetIndex:8, hat:'cBC',
 beat:'CHART.haku', camera:'3D.camera', keys:'PLAYER.keys.config',
});

// HOW2 (target 7, hat 'cxR', marker mod/how2mod) reads everything the
// tutorial reads, plus the score, colour and key-state channels, the beat
// delta and the note-id list. All of them are host-written stage globals in
// the original (main rebuilds keys.now/before every frame, sets the score
// from the points formula, and sets the colours from the colour events);
// HOW2 itself only reads them and shows or hides their monitors.
export const HOW2_HOST=Object.freeze({
 signal:'how2mod', target:'MOD-HOW2', targetIndex:7, hat:'cxR',
 beat:'CHART.haku', beatDelta:'CHART.hakuΔ', camera:'3D.camera',
 keys:'PLAYER.keys.config', keysNow:'PLAYER.keys.now', keysBefore:'PLAYER.keys.before',
 score:'PLAYER.score', scoreChartCombo:'PLAYER.score.chartCombo',
 scoreCombo:'PLAYER.score.combo', scoreJust:'PLAYER.score.just',
 scoreFar:'PLAYER.score.far', scoreMiss:'PLAYER.score.miss',
 colorBackGround:'PLAYER.color.backGround', colorLane:'PLAYER.color.lane',
 colorLanePressed:'PLAYER.color.lanePressed', colorNotes:'PLAYER.color.notes',
 notesId:'notes.ID',
});

// Stage constants STG reads (never written by main in the pinned project).
export const STG_STAGE_CONSTANTS=Object.freeze({'%3D.bigger':400, '%3D.screenDist':1});

function scratchKey(code){
 if(typeof code!=='string')throw TypeError('Invalid Re:LASER lane key');
 if(/^Key[A-Z]$/.test(code))return code[3].toLowerCase();
 if(/^Digit[0-9]$/.test(code))return code[5];
 if(/^Arrow(?:Left|Up|Right|Down)$/.test(code))return code.slice(5).toLowerCase()+' arrow';
 if(code==='Space')return 'space';
 throw TypeError('Invalid Re:LASER lane key');
}

// A lane key code (KeyboardEvent.code) as the Scratch key name the original
// uses in PLAYER.keys.config and sensing_keypressed. The loader feeds the
// currently held lanes in this form.
export {scratchKey as scratchKeyName};
function finite(value,label){
 if(typeof value!=='number'||!Number.isFinite(value))throw RangeError('Invalid Mod host '+label);
 return value;
}

/**
 * Capture trusted host state, after the host samples its camera for the
 * supplied chart clock. Pass the same ms used by WASM chart_beat, including
 * the host's offset convention. Never advance camera or judgment here.
 *
 * 3D.camera items 1–6 are the sampled position and angles. Items 7–9 are
 * the stock viewport lens. The later tutorial must be allowed to emit
 * validated visual overrides separately, not write into this snapshot.
 * easyRenderer is an output, not part of readable host state.
 *
 * @param {ModStateReaders} wasm
 * @param {{chartMs:number, keyCodes:readonly string[]}} frame
 * @returns {How2PlayState}
 */
export function captureHow2PlayState(wasm,{chartMs,keyCodes}){
 finite(chartMs,'clock');
 if(!Array.isArray(keyCodes)||keyCodes.length!==4)throw TypeError('Expected four Re:LASER lane keys');
 const keys=[scratchKey(keyCodes[0]),scratchKey(keyCodes[1]),scratchKey(keyCodes[2]),scratchKey(keyCodes[3])];
 if(new Set(keys).size!==4)throw TypeError('Duplicate Re:LASER lane key');
 const beat=finite(wasm.chart_beat(chartMs),'beat');
 const camera=Array.from({length:6},(_,axis)=>finite(wasm.camera_event_axis(axis),'camera axis'));
 return Object.freeze(Object.assign(Object.create(null),{
  [HOW2PLAY_HOST.beat]:beat,
  [HOW2PLAY_HOST.camera]:Object.freeze([...camera,...FOCAL_NEUTRAL_LENS]),
  [HOW2PLAY_HOST.keys]:Object.freeze(keys),
 }));
}

function laneBooleans(heldLanes){
 if(!Array.isArray(heldLanes))throw TypeError('Expected held lane indexes');
 const held=new Set();
 for(const lane of heldLanes){
  if(!Number.isInteger(lane)||lane<0||lane>3)throw RangeError('Invalid held lane');
  held.add(lane);
 }
 return Object.freeze([0,1,2,3].map(lane=>held.has(lane)?'true':'false'));
}

function colour(palette,name){
 if(palette==null)return '';
 const value=palette[name];
 if(value==null)return '';
 if(typeof value!=='string')throw TypeError(`Invalid palette colour ${name}`);
 return value;
}

function scoreCounts(wasm){
 // stat(k): 0 just, 1 far, 2 miss, 3 combo. chart_combo is the chart-wide
 // combo the original keeps separately from the current combo.
 return {
  chartCombo:finite(wasm.chart_combo(),'chart combo'),
  combo:finite(wasm.stat(3),'combo'),
  just:finite(wasm.stat(0),'just'),
  far:finite(wasm.stat(1),'far'),
  miss:finite(wasm.stat(2),'miss'),
 };
}

/**
 * Capture the HOW2 channels (score / colour / key state, beat delta, note
 * ids) for one tick. The score is the host's own points value
 * (wasm.score_points, the one-million-points formula with half credit for
 * FAR, as the HUD shows it), formatted as a plain integer string — the
 * original stores it that way in PLAYER.score ("453453", no separator).
 * Colours are the sampled palette strings, as the playfield paints them;
 * a fully transparent track samples null and is fed as ''. CHART.hakuΔ is
 * the beat increment since the previous tick (0 on the first tick: the
 * original's reset writes Infinity there, which no monitor can show).
 * PLAYER.keys.now is the lanes held this tick, before the previous tick's
 * lanes, both as 'true'/'false' strings as main rebuilds them. notes.ID is
 * the ids of the notes not yet judged (note_state 0); HOW2 reads only its
 * length, but the ids themselves are fed so nothing about the list is
 * invented.
 *
 * @param {ModStateReaders} wasm
 * @param {{chartMs:number, keyCodes:readonly string[], palette:object|null,
 *   heldLanes:readonly number[], prevHeldLanes:readonly number[]|undefined,
 *   prevBeat:number|undefined, remainingNoteIds:readonly number[]}} frame
 * @returns {Readonly<Record<string, number|string|readonly (number|string)[]>>}
 */
export function captureHow2State(wasm,{chartMs,keyCodes,palette,heldLanes,prevHeldLanes,prevBeat,remainingNoteIds}){
 const base=captureHow2PlayState(wasm,{chartMs,keyCodes});
 const beat=base[HOW2PLAY_HOST.beat];
 const delta=prevBeat===undefined||prevBeat===null?0:finite(beat-finite(prevBeat,'previous beat'),'beat delta');
 if(!Array.isArray(remainingNoteIds)||remainingNoteIds.some(id=>!Number.isFinite(id)))
  throw TypeError('Expected remaining note ids');
 const counts=scoreCounts(wasm);
 const points=wasm.score_points(0);
 if(typeof points!=='number'||!Number.isFinite(points))throw RangeError('Invalid Mod host score');
 return Object.freeze(Object.assign(Object.create(null),base,{
  [HOW2_HOST.beatDelta]:delta,
  [HOW2_HOST.score]:String(Math.round(points)),
  [HOW2_HOST.scoreChartCombo]:counts.chartCombo,
  [HOW2_HOST.scoreCombo]:counts.combo,
  [HOW2_HOST.scoreJust]:counts.just,
  [HOW2_HOST.scoreFar]:counts.far,
  [HOW2_HOST.scoreMiss]:counts.miss,
  [HOW2_HOST.colorBackGround]:colour(palette,'background'),
  [HOW2_HOST.colorLane]:colour(palette,'lane'),
  [HOW2_HOST.colorLanePressed]:colour(palette,'lanePressed'),
  [HOW2_HOST.colorNotes]:colour(palette,'notes'),
  [HOW2_HOST.keysNow]:laneBooleans(heldLanes),
  [HOW2_HOST.keysBefore]:laneBooleans(prevHeldLanes??[]),
  [HOW2_HOST.notesId]:Object.freeze([...remainingNoteIds]),
 }));
}

/**
 * Capture the STG channels the variable API can supply read-only (see
 * MOD_STG_COMPATIBILITY.feedable). STG has no loader session — it cannot
 * compile (sensing_of) — so this is the feedable part of its compatibility
 * record, tested here, not a live feed. TIME.delta is seconds, TIME.deltaMs
 * is the frame time in ms, as the stage stores them (0.016 / 16). Options,
 * the fixed SFX offset and the skip ms are host-supplied values, not read
 * from the Mod. Colours come from the sampled palette; %3D.bigger and
 * %3D.screenDist are the pinned stage constants.
 *
 * @param {ModStateReaders} wasm
 * @param {{chartMs:number, deltaMs:number, options:{autoPlay:boolean, offset:number, speed:number},
 *   fixedSfxOffset:number, skipMs:number, palette:object|null, prevBeat:number|undefined}} frame
 * @returns {Readonly<Record<string, number|string|boolean>>}
 */
export function captureStgReadState(wasm,{chartMs,deltaMs,options,fixedSfxOffset,skipMs,palette,prevBeat}){
 const beat=finite(wasm.chart_beat(chartMs),'beat');
 const delta=prevBeat===undefined||prevBeat===null?0:finite(beat-finite(prevBeat,'previous beat'),'beat delta');
 const frameMs=finite(deltaMs,'frame ms');
 if(frameMs<0)throw RangeError('Invalid Mod host frame ms');
 if(!options||typeof options!=='object')throw TypeError('Expected STG options');
 if(typeof options.autoPlay!=='boolean')throw TypeError('Expected STG autoPlay flag');
 const offset=finite(options.offset,'option offset'), speed=finite(options.speed,'option speed');
 return Object.freeze(Object.assign(Object.create(null),{
  'CHART.ms':finite(chartMs,'clock'),
  'CHART.haku':beat,
  'CHART.hakuΔ':delta,
  'TIME.deltaMs':frameMs,
  'TIME.delta':frameMs/1000,
  'PLAYER.option.autoPlay':options.autoPlay,
  'PLAYER.option.offset':offset,
  'PLAYER.option.speed':speed,
  'PLAYER.fixedSfxOffset':finite(fixedSfxOffset,'fixed SFX offset'),
  'PLAYER.skipMs':finite(skipMs,'skip ms'),
  'PLAYER.color.lane':colour(palette,'lane'),
  'PLAYER.color.lanePressed':colour(palette,'lanePressed'),
  'PLAYER.color.notes':colour(palette,'notes'),
  '%3D.bigger':STG_STAGE_CONSTANTS['%3D.bigger'],
  '%3D.screenDist':STG_STAGE_CONSTANTS['%3D.screenDist'],
 }));
}

// The interpreter, not arbitrary project JS, may use this narrow lookup.
export function readHow2PlayChannel(state,name){
 return typeof name==='string'&&(
  name===HOW2PLAY_HOST.beat||name===HOW2PLAY_HOST.camera||name===HOW2PLAY_HOST.keys
 )?state[name]:undefined;
}
