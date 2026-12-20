import {validateModSourceSet} from './mod-sources.mjs';

// Re:LASER EDITOR.draw.addNotes (ao+) and editor geometry.
// Working copy only: note objects keep stable identity until indices are emitted.
export const EDIT_GRID=Object.freeze({x:240,y:330,pitch:50,distance:90,divide:4});
export const EDIT_DIVISIONS=Object.freeze(Array.from({length:16},(_,i)=>i+1));
export const HISTORY_LIMIT=200;
export const CLIPBOARD_FORMAT='nlaser-editor-notes';
export const CLIPBOARD_VERSION=1;
const EPS=1e-9;
const MAX_NOTES=250000;
export const snapBeat=(value,divide=EDIT_GRID.divide)=>Math.round(value*divide)/divide;
const cleanBeat=value=>Math.round(value*1e9)/1e9;
const cleanLane=value=>Math.round(value*1e6)/1e6;
// NLaser charts store a continuous lane coordinate (real original charts use
// e.g. 2.5); the four playable lanes occupy 1..4. The classic styles only place
// integer lanes, while the NODENOTE style may snap to its X grid inside 1..4.
const valid=(beat,lane)=>Number.isFinite(beat)&&Math.abs(beat)<=10000&&Number.isFinite(lane)&&lane>=1&&lane<=4;
export function editorCell(x,y,base=0,divide=EDIT_GRID.divide){
 const {x:left,y:bottom,pitch,distance}=EDIT_GRID;
 const lane=Math.floor((x-left)/pitch)+1,beat=snapBeat(base+(bottom-y)/distance,divide);
 return valid(beat,lane)?{beat,lane}:null;
}

export function serializeNoteClipboard(copy){
 return JSON.stringify({format:CLIPBOARD_FORMAT,version:CLIPBOARD_VERSION,originBeat:copy.originBeat,originLane:copy.originLane,
  notes:copy.notes.map(({beat,lane,width,height,links})=>({beat,lane,width,height,links:[...links]}))});
}
export function parseNoteClipboard(value){
 let data=value;
 if(typeof value==='string'){
  if(!value.trim()||value.length>4*1024*1024)return null;
  try{data=JSON.parse(value);}catch{return null;}
 }
 if(!data||typeof data!=='object'||data.format!==CLIPBOARD_FORMAT||data.version!==CLIPBOARD_VERSION)return null;
 if(!Array.isArray(data.notes)||!data.notes.length||data.notes.length>MAX_NOTES)return null;
 if(!Number.isFinite(data.originBeat)||Math.abs(data.originBeat)>10000||!Number.isFinite(data.originLane))return null;
 const notes=[];
 for(const item of data.notes){
  if(!item||typeof item!=='object')return null;
  const {beat,lane,width=1,height=0,links=[]}=item;
  if(!Number.isFinite(beat)||Math.abs(beat)>10000||!Number.isFinite(lane)||!Number.isFinite(width)||width<=0||
   !Number.isFinite(height)||Math.abs(height)>1e6)return null;
  if(!Array.isArray(links)||links.length>MAX_NOTES)return null;
  for(const target of links)if(!Number.isInteger(target)||target<0||target>=data.notes.length||target===notes.length)return null;
  notes.push({beat,lane,width,height,links:[...links]});
 }
 return {format:CLIPBOARD_FORMAT,version:CLIPBOARD_VERSION,originBeat:data.originBeat,originLane:data.originLane,notes};
}

export function openChartEdit(source){
 const draft=structuredClone(source);
 if(!Array.isArray(draft.notes)||!Array.isArray(draft.edges)||!draft.notes.length)throw Error('編集できるMapがありません。');
 delete draft.originalId;delete draft.catalogueRevision;
 let mods=validateModSourceSet(draft.modSources??[]);delete draft.modSources;
 draft.edges=draft.edges.map(pair=>[...pair]);
 let connections=draft.edges.map(([a,b])=>{
  if(!draft.notes[a]||!draft.notes[b])throw Error('Mapのリンクが不正です。');
  return [draft.notes[a],draft.notes[b]];
 });
 let linked=new Set();
 const refreshLinked=()=>{linked=new Set(connections.flat());};
 refreshLinked();
 const protectedNote=note=>linked.has(note)||Boolean(note.links?.length);
 let next=0;
 for(const note of draft.notes){
  if(Number.isSafeInteger(note.id))next=Math.max(next,note.id);
  for(const ref of note.links??[])if(Number.isSafeInteger(ref))next=Math.max(next,ref);
 }
 let selected=new Set();
 const past=[],future=[];
 // Insert before the first later beat without reordering unrelated authored rows.
 const insert=note=>{
  const index=draft.notes.findIndex(n=>n.beat>note.beat);
  if(index<0)draft.notes.push(note);else draft.notes.splice(index,0,note);
 };
 const at=(beat,lane)=>draft.notes.find(n=>n.beat===beat&&n.lane===lane);
 const exact=(beat,lane)=>draft.notes.find(n=>n.beat===beat&&n.lane===lane&&n.height===0&&n.width===1);
 const locked=()=>{throw Error('リンク中のノーツはこのエディターでは変更できません。');};
 const snapshot=()=>{
  const index=new Map(draft.notes.map((note,i)=>[note,i]));
  return {
   notes:structuredClone(draft.notes),
   edges:connections.map(([a,b])=>[index.get(a),index.get(b)]),
   mods:structuredClone(mods),next,
   selection:[...selected].map(note=>index.get(note)).filter(i=>Number.isInteger(i)),
  };
 };
 const restore=saved=>{
  const copy=structuredClone(saved);
  draft.notes=copy.notes;
  connections=copy.edges.filter(([a,b])=>Number.isInteger(a)&&Number.isInteger(b)&&draft.notes[a]&&draft.notes[b])
   .map(([a,b])=>[draft.notes[a],draft.notes[b]]);
  mods=copy.mods;next=copy.next;
  refreshLinked();
  selected=new Set();
  for(const i of copy.selection)if(draft.notes[i])selected.add(draft.notes[i]);
 };
 const commit=before=>{
  past.push(before);if(past.length>HISTORY_LIMIT)past.shift();
  future.length=0;
 };
 // Record one undo entry only for an operation that actually changed the draft.
 const mutate=action=>{
  const before=snapshot();
  const result=action();
  if(result===false)return false;
  commit(before);
  return result;
 };
 const selectionOptions=options=>{
  if(typeof options==='boolean')return {additive:options};
  return options&&typeof options==='object'?options:{};
 };
 const selection={
  get size(){return selected.size;},
  has:note=>selected.has(note),
  values:()=>selected.values(),
  [Symbol.iterator]:()=>selected[Symbol.iterator](),
 };
 return {
  get notes(){return draft.notes;},get connections(){return connections;},get dirty(){return past.length>0;},
  get canUndo(){return past.length>0;},get canRedo(){return future.length>0;},
  get selected(){return selection;},
  at,protectedNote,
  // Byte-for-byte originals belong to this chart, not any other chart or pack.
  get mods(){return mods.map(({id,name,language})=>({id,name,language}));},
  addMod(source){
   validateModSourceSet([...mods,source]);
   return mutate(()=>{mods.push(structuredClone(source));return true;});
  },
  removeMod(id){
   const index=mods.findIndex(mod=>mod.id===id);
   if(index<0)return false;
   return mutate(()=>{mods.splice(index,1);return true;});
  },
  undo(){if(!past.length)return false;const current=snapshot();restore(past.pop());future.push(current);return true;},
  redo(){if(!future.length)return false;const current=snapshot();restore(future.pop());past.push(current);return true;},
  toggle(beat,lane){
   if(!valid(beat,lane))return false;
   const note=exact(beat,lane);
   if(note){
    if(protectedNote(note))locked();
    if(draft.notes.length===1)throw Error('最後のノーツは削除できません。');
    return mutate(()=>{draft.notes.splice(draft.notes.indexOf(note),1);selected.delete(note);return true;});
   }
   if(!Number.isSafeInteger(next+1)||draft.notes.length>=MAX_NOTES)throw Error('ノーツの上限に達しました。');
   return mutate(()=>{insert({beat,lane,height:0,width:1,id:++next,links:[]});return true;});
  },
  toggleNote(note){
   if(!note||!draft.notes.includes(note))return false;
   if(protectedNote(note))locked();
   if(draft.notes.length===1)throw Error('最後のノーツは削除できません。');
   return mutate(()=>{draft.notes.splice(draft.notes.indexOf(note),1);selected.delete(note);return true;});
  },
  move(note,beat,lane){
   if(!draft.notes.includes(note)||!valid(beat,lane)||note.beat===beat&&note.lane===lane)return false;
   if(protectedNote(note))locked();
   if(draft.notes.some(n=>n!==note&&n.beat===beat&&n.lane===lane&&n.height===note.height&&n.width===note.width))
    throw Error('同じ位置にノーツがあります。');
   return mutate(()=>{
    draft.notes.splice(draft.notes.indexOf(note),1);
    note.beat=beat;note.lane=lane;insert(note);return true;
   });
  },
  moveMany(notes,deltaBeat,deltaLane){
   if(!Array.isArray(notes)||!notes.length||!Number.isFinite(deltaBeat)||!Number.isFinite(deltaLane))return false;
   if(Math.abs(deltaBeat)<EPS&&Math.abs(deltaLane)<EPS)return false;
   const unique=[];
   for(const note of notes)if(draft.notes.includes(note)&&!unique.includes(note))unique.push(note);
   if(!unique.length)return false;
   if(unique.some(protectedNote))locked();
   const targets=new Map(unique.map(note=>[note,{beat:cleanBeat(note.beat+deltaBeat),lane:cleanLane(note.lane+deltaLane)}]));
   for(const note of unique){
    const target=targets.get(note);
    if(!valid(target.beat,target.lane))return false;
   }
   for(const note of unique){
    const target=targets.get(note);
    if(draft.notes.some(other=>other!==note&&!targets.has(other)&&
     other.beat===target.beat&&other.lane===target.lane&&other.height===note.height&&other.width===note.width))
     throw Error('同じ位置にノーツがあります。');
    for(const other of unique){
     if(other===note)continue;
     const otherTarget=targets.get(other);
     if(otherTarget.beat===target.beat&&otherTarget.lane===target.lane&&other.height===note.height&&other.width===note.width)
      throw Error('同じ位置にノーツがあります。');
    }
   }
   const order=draft.notes.filter(note=>targets.has(note));
   return mutate(()=>{
    const moved=new Set(unique);
    draft.notes=draft.notes.filter(note=>!moved.has(note));
    for(const note of order){const target=targets.get(note);note.beat=target.beat;note.lane=target.lane;insert(note);}
    return true;
   });
  },
  removeSelected(){
   if(!selected.size)return false;
   const targets=draft.notes.filter(note=>selected.has(note));
   if(targets.some(protectedNote))locked();
   if(targets.length>=draft.notes.length)throw Error('最後のノーツは削除できません。');
   return mutate(()=>{
    const removed=new Set(targets);
    draft.notes=draft.notes.filter(note=>!removed.has(note));
    connections=connections.filter(([a,b])=>!removed.has(a)&&!removed.has(b));
    refreshLinked();selected=new Set();return true;
   });
  },
  select(note,options){
   if(!draft.notes.includes(note))return false;
   const {additive=false,toggle=false}=selectionOptions(options);
   if(toggle&&selected.has(note)){selected.delete(note);return true;}
   if(!additive&&!toggle)selected.clear();
   selected.add(note);return true;
  },
  selectOnly(note){selected=new Set();if(note&&draft.notes.includes(note))selected.add(note);return selected.size;},
  selectAll(){selected=new Set(draft.notes);return selected.size;},
  clearSelection(){selected=new Set();return true;},
  selectInRect(rect,options){
   if(!rect)return [];
   const {additive=false}=selectionOptions(options);
   const beatMin=Math.min(rect.beatMin,rect.beatMax),beatMax=Math.max(rect.beatMin,rect.beatMax);
   const laneMin=Math.min(rect.laneMin,rect.laneMax),laneMax=Math.max(rect.laneMin,rect.laneMax);
   if(!additive)selected=new Set();
   const added=[];
   for(const note of draft.notes){
    if(selected.has(note))continue;
    const half=Math.max(0.5,note.width??1)/2;
    if(note.beat<beatMin-EPS||note.beat>beatMax+EPS)continue;
    if(note.lane+half<laneMin-EPS||note.lane-half>laneMax+EPS)continue;
    selected.add(note);added.push(note);
   }
   return added;
  },
  copyNotes(){
   const targets=draft.notes.filter(note=>selected.has(note));
   if(!targets.length)return null;
   const index=new Map(targets.map((note,i)=>[note,i]));
   const notes=targets.map(note=>({beat:note.beat,lane:note.lane,width:note.width??1,height:note.height??0,links:[]}));
   for(const [a,b] of connections){
    const ia=index.get(a),ib=index.get(b);
    if(ia!==undefined&&ib!==undefined)notes[ia].links.push(ib);
   }
   let originBeat=Infinity,originLane=Infinity;
   for(const note of targets){originBeat=Math.min(originBeat,note.beat);originLane=Math.min(originLane,note.lane);}
   return {format:CLIPBOARD_FORMAT,version:CLIPBOARD_VERSION,originBeat,originLane,notes};
  },
  pasteNotes(clipboard,{beat,lane}={}){
   const clip=parseNoteClipboard(clipboard);
   if(!clip)throw Error('貼り付けられるノーツがありません。');
   const targetBeat=Number.isFinite(beat)?beat:clip.originBeat;
   const targetLane=Number.isFinite(lane)?lane:clip.originLane;
   if(clip.notes.length+draft.notes.length>MAX_NOTES)throw Error('ノーツの上限に達しました。');
   const placed=clip.notes.map(item=>{
    const nextBeat=cleanBeat(targetBeat+(item.beat-clip.originBeat));
    const nextLane=cleanLane(targetLane+(item.lane-clip.originLane));
    if(!valid(nextBeat,nextLane))throw Error('貼り付け先が範囲外です。');
    if(draft.notes.some(note=>Math.abs(note.beat-nextBeat)<EPS&&Math.abs(note.lane-nextLane)<EPS))
     throw Error('同じ位置にノーツがあります。');
    return {beat:nextBeat,lane:nextLane,width:item.width,height:item.height};
   });
   if(!Number.isSafeInteger(next+clip.notes.length))throw Error('ノーツの上限に達しました。');
   return mutate(()=>{
    const created=placed.map(item=>({beat:item.beat,lane:item.lane,height:item.height,width:item.width,id:++next,links:[]}));
    created.forEach((note,i)=>{
     const links=clip.notes[i].links;
     if(!links.length)return;
     note.links=links.map(j=>created[j].id);
     for(const j of links)connections.push([note,created[j]]);
    });
    for(const note of created)insert(note);
    refreshLinked();
    selected=new Set(created);
    return created;
   });
  },
  linkNotes(a,b){
   if(!a||!b||a===b||!draft.notes.includes(a)||!draft.notes.includes(b))return false;
   if(protectedNote(a)||protectedNote(b))locked();
   if(connections.some(([x,y])=>x===a&&y===b||x===b&&y===a))return false;
   return mutate(()=>{
    if(!Array.isArray(a.links))a.links=[];
    a.links.push(b.id);connections.push([a,b]);refreshLinked();return true;
   });
  },
  value(){
   const positions=new Map(draft.notes.map((n,i)=>[n,i]));
   return structuredClone({...draft,edges:connections.map(([a,b])=>[positions.get(a),positions.get(b)]),
    ...(mods.length?{modSources:mods}:{})});
  },
  saved(){past.length=0;future.length=0;},
 };
}
