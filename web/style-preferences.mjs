// UI and Edit preferences are independent of format, drafts and judgment.
export const UI_STYLES=Object.freeze({nelaser:'Ne:Laser',nodenote:'NODENOTE'});
export const UI_STYLE_KEY='rustlaser-ui-style';
export const EDIT_STYLES=Object.freeze(['re013','ne013','nodenote']);
export const DEFAULT_EDIT_STYLE='ne013';
export const EDIT_STYLE_KEY='rustlaser-edit-style';

export const normalizeEditStyle=value=>EDIT_STYLES.includes(value)?value:DEFAULT_EDIT_STYLE;

export function readEditStyle(storage){
 try{return normalizeEditStyle(storage?.getItem?.(EDIT_STYLE_KEY)??storage?.getItem?.('rustlaser-editor-style'));}catch{return DEFAULT_EDIT_STYLE;}
}
export function writeEditStyle(storage,value){
 const next=normalizeEditStyle(value);
 try{storage?.setItem?.(EDIT_STYLE_KEY,next);}catch{}
 return next;
}

export function createStylePreferences(storage){
 let edit=readEditStyle(storage),ui='nelaser';
 const listeners=new Set(),uiListeners=new Set();
 try{const saved=storage?.getItem?.(UI_STYLE_KEY);if(Object.hasOwn(UI_STYLES,saved))ui=saved;}catch{}
 const preferences={
  get ui(){return ui;},
  setUI(value){
   if(typeof value!=='string'||!Object.hasOwn(UI_STYLES,value)||ui===value)return false;
   ui=value;
   try{storage?.setItem?.(UI_STYLE_KEY,ui);}catch{}
   for(const listener of uiListeners)listener(ui);
   return true;
  },
  onUI(listener){uiListeners.add(listener);return ()=>uiListeners.delete(listener);},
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
