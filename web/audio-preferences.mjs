const key='rustlaser-audio-volume';
const initial=Object.freeze({music:20,sfx:20,metronome:20});
const valid=channel=>Object.hasOwn(initial,channel);
const normalize=(value,fallback)=>typeof value==='number'&&Number.isFinite(value)
 ?Math.min(100,Math.max(0,Math.round(value))):fallback;

export function createAudioPreferences(storage){
 let levels={...initial};
 try{
  const saved=JSON.parse(storage?.getItem(key)??'null');
  if(saved)for(const channel of Object.keys(initial))levels[channel]=normalize(saved[channel],initial[channel]);
 }catch{}
 const listeners=new Set();
 const get=channel=>levels[channel];
 return {
  get,
  gain:channel=>get(channel)/100,
  set(channel,value){
   if(!valid(channel))return;
   const next=normalize(value,levels[channel]);
   if(next===levels[channel])return;
   levels={...levels,[channel]:next};
   try{storage?.setItem(key,JSON.stringify(levels));}catch{}
   for(const listener of listeners)listener(channel,next);
  },
  subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
 };
}
const browserStorage=()=>{try{return globalThis.localStorage;}catch{}};
export const audioPreferences=createAudioPreferences(browserStorage());

// Original OPTION.sfxOffset is a signed custom trim, separate from both
// volume and the fixed -90 ms cue lead. Positive values delay the cue.
const sfxTimingKey='rustlaser-sfx-offset';
export const SFX_OFFSET_MIN=-200,SFX_OFFSET_MAX=200,SFX_OFFSET_STEP=10;
export function normalizeSfxOffset(value,fallback=0){
 if(typeof value!=='number'||!Number.isFinite(value))return fallback;
 const bounded=Math.max(SFX_OFFSET_MIN,Math.min(SFX_OFFSET_MAX,value));
 return Math.round(bounded*.1)*10||0; // Scratch UR; neutral zero is not negative zero.
}
export function createSfxTiming(storage){
 let offset=0;
 try{offset=normalizeSfxOffset(Number(storage?.getItem(sfxTimingKey)));}catch{}
 const listeners=new Set();
 return {
  get:()=>offset,
  set(value){
   const next=normalizeSfxOffset(value,offset);
   if(next===offset)return;
   offset=next;
   try{storage?.setItem(sfxTimingKey,String(offset));}catch{}
   for(const listener of listeners)listener(offset);
  },
  subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
 };
}
export const sfxTiming=createSfxTiming(browserStorage());
