// Read-only host data for the pinned how2play compatibility work. This module
// does not load a sprite, interpret blocks or make a Mod playable.
const FOCAL_NEUTRAL_LENS=Object.freeze([0,0,1]);

/**
 * @typedef {Readonly<{
 *  'CHART.haku': number,
 *  '3D.camera': readonly [number, number, number, number, number, number, number, number, number],
 *  'PLAYER.keys.config': readonly [string, string, string, string]
 * }>} How2PlayState
 * @typedef {{chart_beat: (chartMs: number) => number, camera_event_axis: (index: number) => number}} ModStateReaders
 */

export const HOW2PLAY_HOST=Object.freeze({
 signal:'how2play', target:'MOD-playtutorial', targetIndex:8, hat:'cBC',
 beat:'CHART.haku', camera:'3D.camera', keys:'PLAYER.keys.config',
});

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

// The interpreter, not arbitrary project JS, may use this narrow lookup.
export function readHow2PlayChannel(state,name){
 return typeof name==='string'&&(
  name===HOW2PLAY_HOST.beat||name===HOW2PLAY_HOST.camera||name===HOW2PLAY_HOST.keys
 )?state[name]:undefined;
}
