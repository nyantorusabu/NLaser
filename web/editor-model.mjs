import {validateModSourceSet} from './mod-sources.mjs';

// Re:LASER EDITOR.draw.addNotes (ao+) and editor geometry.
// Working copy only: note objects keep stable identity until indices are emitted.
export const EDIT_GRID=Object.freeze({x:240,y:330,pitch:50,distance:90,divide:4});
export const EDIT_DIVISIONS=Object.freeze(Array.from({length:16},(_,i)=>i+1));
export const snapBeat=(value,divide=EDIT_GRID.divide)=>Math.round(value*divide)/divide;
const valid=(beat,lane)=>Number.isFinite(beat)&&Math.abs(beat)<=10000&&Number.isInteger(lane)&&lane>=1&&lane<=4;
export function editorCell(x,y,base=0,divide=EDIT_GRID.divide){
 const {x:left,y:bottom,pitch,distance}=EDIT_GRID;
 const lane=Math.floor((x-left)/pitch)+1,beat=snapBeat(base+(bottom-y)/distance,divide);
 return valid(beat,lane)?{beat,lane}:null;
}
export function openChartEdit(source){
 const draft=structuredClone(source);
 if(!Array.isArray(draft.notes)||!Array.isArray(draft.edges)||!draft.notes.length)throw Error('編集できるMapがありません。');
 delete draft.originalId;delete draft.catalogueRevision;
 const mods=validateModSourceSet(draft.modSources??[]);delete draft.modSources;
 const connections=draft.edges.map(([a,b])=>{
  if(!draft.notes[a]||!draft.notes[b])throw Error('Mapのリンクが不正です。');
  return [draft.notes[a],draft.notes[b]];
 });
 const linked=new Set(connections.flat());
 const protectedNote=note=>linked.has(note)||Boolean(note.links?.length);
 let next=0;
 for(const note of draft.notes){
  if(Number.isSafeInteger(note.id))next=Math.max(next,note.id);
  for(const ref of note.links??[])if(Number.isSafeInteger(ref))next=Math.max(next,ref);
 }
 let dirty=false;
 // Insert before the first later beat without reordering unrelated authored rows.
 const insert=note=>{
  const next=draft.notes.findIndex(n=>n.beat>note.beat);
  if(next<0)draft.notes.push(note);else draft.notes.splice(next,0,note);
 };
 const at=(beat,lane)=>draft.notes.find(n=>n.beat===beat&&n.lane===lane);
 const exact=(beat,lane)=>draft.notes.find(n=>n.beat===beat&&n.lane===lane&&n.height===0&&n.width===1);
 const locked=()=>{throw Error('リンク中のノーツはこのエディターでは変更できません。');};
 return {
  get notes(){return draft.notes;},get connections(){return connections;},get dirty(){return dirty;},
  at,protectedNote,
  // Byte-for-byte originals belong to this chart, not any other chart or pack.
  get mods(){return mods.map(({id,name,language})=>({id,name,language}));},
  addMod(source){
   validateModSourceSet([...mods,source]);mods.push(structuredClone(source));dirty=true;
  },
  removeMod(id){
   const index=mods.findIndex(mod=>mod.id===id);
   if(index<0)return false;
   mods.splice(index,1);dirty=true;return true;
  },
  toggle(beat,lane){
   if(!valid(beat,lane))return false;
   const note=exact(beat,lane);
   if(note){
    if(protectedNote(note))locked();
    if(draft.notes.length===1)throw Error('最後のノーツは削除できません。');
    draft.notes.splice(draft.notes.indexOf(note),1);
   }else{
    if(!Number.isSafeInteger(next+1)||draft.notes.length>=250000)throw Error('ノーツの上限に達しました。');
    insert({beat,lane,height:0,width:1,id:++next,links:[]});
   }
   dirty=true;return true;
  },
  move(note,beat,lane){
   if(!draft.notes.includes(note)||!valid(beat,lane)||note.beat===beat&&note.lane===lane)return false;
   if(protectedNote(note))locked();
   if(draft.notes.some(n=>n!==note&&n.beat===beat&&n.lane===lane&&n.height===note.height&&n.width===note.width))
    throw Error('同じ位置にノーツがあります。');
   draft.notes.splice(draft.notes.indexOf(note),1);
   note.beat=beat;note.lane=lane;insert(note);dirty=true;return true;
  },
  value(){
   const positions=new Map(draft.notes.map((n,i)=>[n,i]));
   return structuredClone({...draft,edges:connections.map(([a,b])=>[positions.get(a),positions.get(b)]),
     ...(mods.length?{modSources:mods}:{})});
  },
  saved(){dirty=false;},
 };
}
