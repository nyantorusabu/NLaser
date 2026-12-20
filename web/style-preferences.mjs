// Edit Style is a device-local presentation preference. It never changes the
// chart format, the stored draft or the playback judgement.
export const EDIT_STYLES=Object.freeze(['re013','ne013','nodenote']);
export const DEFAULT_EDIT_STYLE='ne013';
export const EDIT_STYLE_KEY='rustlaser-edit-style';

export const normalizeEditStyle=value=>EDIT_STYLES.includes(value)?value:DEFAULT_EDIT_STYLE;

export function readEditStyle(storage){
 try{return normalizeEditStyle(storage?.getItem?.(EDIT_STYLE_KEY));}catch{return DEFAULT_EDIT_STYLE;}
}
export function writeEditStyle(storage,value){
 const next=normalizeEditStyle(value);
 try{storage?.setItem?.(EDIT_STYLE_KEY,next);}catch{}
 return next;
}

export function createStylePreferences(storage){
 let edit=readEditStyle(storage);
 const listeners=new Set();
 const preferences={
  get edit(){return edit;},
  set edit(value){preferences.set(value);},
  get:()=>edit,
  setEdit(value){return preferences.set(value);},
  set(value){
   const next=normalizeEditStyle(value);
   if(next===edit)return false;
   edit=writeEditStyle(storage,next);
   for(const listener of listeners)listener(edit);
   return true;
  },
  subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);},
 };
 return preferences;
}

const browserStorage=()=>{try{return globalThis.localStorage;}catch{}};
export const stylePreferences=createStylePreferences(browserStorage());
