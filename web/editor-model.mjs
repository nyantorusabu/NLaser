import {validateModSourceSet} from './mod-sources.mjs';
import {editGuideRows,toggleGuideConnection} from './guide-links.mjs';

// Re:LASER EDITOR.draw.addNotes (ao+) and editor geometry.
// Working copy only: note objects keep stable identity until indices are emitted.
export const EDIT_GRID=Object.freeze({x:240,y:330,pitch:50,distance:90,divide:4});
export const EDIT_DIVISIONS=Object.freeze(Array.from({length:16},(_,i)=>i+1));
export const HISTORY_LIMIT=200;
export const CLIPBOARD_FORMAT='nlaser-editor-notes';
export const CLIPBOARD_VERSION=1;
export const EVENT_TYPES=Object.freeze(['tempo','speed','camera','colors','guides']);
const EPS=1e-9;
const MAX_NOTES=250000;
const META_KEYS=['title','sortTitle','difficulty','sortDifficulty','level','bpm','offset'];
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

// Text shown in one Scratch row cell must not contain slashes or line breaks.
export function editorLabel(value,{allowEmpty=false,max=240}={}){
 if(typeof value!=='string')throw Error('文字列で入力してください。');
 const text=value.trim();
 if(!text&&!allowEmpty)throw Error('この欄は空にできません。');
 if(text.length>max||/[/\r\n]/.test(text))throw Error('この欄にはスラッシュや改行を含められません。');
 return text;
}
function metaValue(draft,key){return draft[key];}
function eventRows(draft,type){return Array.isArray(draft[type])?draft[type]:[];}

// Original main/atA and main/atZ: the event tool toggles one lane at its
// snapped beat. Guide notes have a different tool and are not event lanes.
export const classicEventTracks=Object.freeze([
 {type:'speed',label:'速度',x:187,color:'#0000ff'},
 {type:'tempo',label:'BPM',x:207,color:'#00bb00'},
 {type:'camera',label:'カメラ',x:227,color:'#ff0000'},
 {type:'colors',label:'色',x:453,color:'#a600cc'},
].map(Object.freeze));
export function classicEventDefault(type,beat,bpm,divide){
 const length=String(Number((1/divide).toFixed(3)));
 if(type==='speed')return [beat,1];
 if(type==='tempo')return [beat,bpm];
 if(type==='camera')return [String(beat),length,'0','0','0','0','0','0'];
 if(type==='colors')return [String(beat),length,'null','null','null'];
 throw Error('不明なイベントの種類です。');
}

export function cleanEventRow(type,row){
 if(!EVENT_TYPES.includes(type))throw Error('不明なイベントの種類です。');
 if(!Array.isArray(row))throw Error('イベントの値が不正です。');
 if(type==='tempo'||type==='speed'){
  if(row.length!==2)throw Error('イベントには拍と値が必要です。');
  const beat=Number(row[0]),value=Number(row[1]);
  if(!Number.isFinite(beat)||Math.abs(beat)>10000)throw Error('イベントの拍は -10000〜10000 で入力してください。');
  if(!Number.isFinite(value))throw Error('イベントの値は数値で入力してください。');
  if(type==='tempo'&&!(value>0&&value<=1000))throw Error('BPMは 0 より大きく 1000 以下にしてください。');
  if(type==='speed'&&Math.abs(value)>1e100)throw Error('速度値が対応範囲を超えています。');
  return [beat===0?0:beat,value===0?0:value];
 }
 if(row.length<2)throw Error('イベントの内容が足りません。');
 const cells=row.map(value=>{
  if(typeof value==='number'&&Number.isFinite(value))value=String(value);
  if(typeof value!=='string')throw Error('イベントの値が不正です。');
  return value.trim();
 });
 const beat=Number(cells[0]);
 if(cells[0]===''||!Number.isFinite(beat)||Math.abs(beat)>10000)throw Error('イベントの拍は数値で入力してください。');
 for(const cell of cells)if(cell.length>4096||/[/\r\n]/.test(cell))throw Error('イベントに使えない文字があります。');
 return cells;
}

export function openChartEdit(source){
 const draft=structuredClone(source);
 if(!Array.isArray(draft.notes))throw Error('編集できるMapがありません。');
 if(!Array.isArray(draft.edges))draft.edges=[];
 for(const type of EVENT_TYPES)if(!Array.isArray(draft[type]))draft[type]=[];
 const rawMods=Array.isArray(draft.modSources)?draft.modSources:[];
 delete draft.originalId;delete draft.catalogueRevision;
 let mods=validateModSourceSet(rawMods);delete draft.modSources;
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
 const snapshotMeta=()=>{
  const meta={};
  for(const key of META_KEYS)if(Object.hasOwn(draft,key))meta[key]=structuredClone(draft[key]);
  return meta;
 };
 const snapshotEvents=()=>Object.fromEntries(EVENT_TYPES.map(type=>[type,structuredClone(eventRows(draft,type))]));
 const snapshot=()=>{
  const index=new Map(draft.notes.map((note,i)=>[note,i]));
  return {
   notes:structuredClone(draft.notes),
   edges:connections.map(([a,b])=>[index.get(a),index.get(b)]),
   mods:structuredClone(mods),next,
   selection:[...selected].map(note=>index.get(note)).filter(i=>Number.isInteger(i)),
   meta:snapshotMeta(),events:snapshotEvents(),
  };
 };
 const restore=saved=>{
  const copy=structuredClone(saved);
  draft.notes=copy.notes;
  connections=copy.edges.filter(([a,b])=>Number.isInteger(a)&&Number.isInteger(b)&&draft.notes[a]&&draft.notes[b])
   .map(([a,b])=>[draft.notes[a],draft.notes[b]]);
  mods=copy.mods;next=copy.next;
  for(const key of META_KEYS){if(Object.hasOwn(copy.meta??{},key))draft[key]=copy.meta[key];else delete draft[key];}
  for(const type of EVENT_TYPES)if(copy.events&&Array.isArray(copy.events[type]))draft[type]=copy.events[type];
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
 // Linked notes are ordinary editable notes. Removing any note also removes
 // every connection that touched it and the stale id in the remaining heads.
 const detachNotes=removed=>{
  if(!removed.size)return;
  draft.notes=draft.notes.filter(note=>!removed.has(note));
  connections=connections.filter(([a,b])=>!removed.has(a)&&!removed.has(b));
  for(const note of draft.notes){
   if(!Array.isArray(note.links))continue;
   const kept=note.links.filter(id=>connections.some(([a,b])=>a===note&&b.id===id));
   if(kept.length!==note.links.length)note.links=kept;
  }
  for(const note of removed)selected.delete(note);
  refreshLinked();
 };
 const sortEvents=type=>{
  const rows=draft[type];
  if(type==='tempo'||type==='speed')rows.sort((a,b)=>Number(a[0])-Number(b[0]));
  else{const ordered=rows.map((row,index)=>[Number(row[0]),index,row]).sort((a,b)=>(a[0]-b[0])||(a[1]-b[1]));draft[type]=ordered.map(item=>item[2]);}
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
    return mutate(()=>{detachNotes(new Set([note]));return true;});
   }
   if(!Number.isSafeInteger(next+1)||draft.notes.length>=MAX_NOTES)throw Error('ノーツの上限に達しました。');
   return mutate(()=>{insert({beat,lane,height:0,width:1,id:++next,links:[]});return true;});
  },
  toggleNote(note){
   if(!note||!draft.notes.includes(note))return false;
   return mutate(()=>{detachNotes(new Set([note]));return true;});
  },
  updateNote(note,patch){
   if(!note||!draft.notes.includes(note)||!patch||typeof patch!=='object')return false;
   const target={beat:note.beat,lane:note.lane,width:note.width??1,height:note.height??0};
   if('beat' in patch)target.beat=Number(patch.beat);
   if('lane' in patch)target.lane=Number(patch.lane);
   if('width' in patch)target.width=Number(patch.width);
   if('height' in patch)target.height=Number(patch.height);
   if(!valid(target.beat,target.lane))throw Error('ノーツの位置が範囲外です。');
   if(!Number.isFinite(target.width)||target.width<=0||target.width>1e6)throw Error('幅は 0 より大きく入力してください。');
   if(!Number.isFinite(target.height)||Math.abs(target.height)>1e6)throw Error('高さが対応範囲を超えています。');
   if(target.beat===note.beat&&target.lane===note.lane&&target.width===(note.width??1)&&target.height===(note.height??0))return false;
   if(draft.notes.some(other=>other!==note&&other.beat===target.beat&&other.lane===target.lane))
    throw Error('同じ位置にノーツがあります。');
   return mutate(()=>{
    const moved=target.beat!==note.beat;
    if(moved)draft.notes.splice(draft.notes.indexOf(note),1);
    note.beat=target.beat;note.lane=target.lane;note.width=target.width;note.height=target.height;
    if(moved)insert(note);
    return true;
   });
  },
  // Set or clear every outgoing link of one note; remaining notes keep their order.
  setLinks(note,targetIds){
   if(!note||!draft.notes.includes(note))return false;
   if(!Array.isArray(targetIds))throw Error('リンクの指定が不正です。');
   const unique=[];
   for(const targetId of targetIds){
    const id=Number(targetId);
    if(!Number.isSafeInteger(id)||id===note.id)throw Error('リンク先が不正です。');
    const target=draft.notes.find(other=>other.id===id);
    if(!target)throw Error('リンク先のノーツが見つかりません。');
    if(!unique.includes(id))unique.push(id);
   }
   const current=(connections.filter(([a])=>a===note).map(([,b])=>b.id));
   if(current.length===unique.length&&current.every((id,i)=>id===unique[i]))return false;
   return mutate(()=>{
    connections=connections.filter(([a])=>a!==note);
    note.links=connections.filter(([a])=>a===note).map(([,b])=>b.id);
    for(const id of unique){
     const target=draft.notes.find(other=>other.id===id);
     connections.push([note,target]);note.links.push(target.id);
    }
    refreshLinked();return true;
   });
  },
  toggleClassicNoteLink(first,second){
   if(!draft.notes.includes(first)||!draft.notes.includes(second))return false;
   if(first===second)return this.setLinks(first,[]);
   if(first.beat>second.beat)[first,second]=[second,first];
   const existing=connections.find(([a,b])=>a===first&&b===second||a===second&&b===first);
   return existing?this.unlinkNotes(...existing):this.linkNotes(first,second);
  },
  toggleClassicGuideLink(first,second){
   const next=toggleGuideConnection(draft.guides,first,second);
   return next?mutate(()=>{draft.guides=next;return true;}):false;
  },
  linkNotes(a,b){
   if(!a||!b||a===b||!draft.notes.includes(a)||!draft.notes.includes(b))return false;
   if(connections.some(([x,y])=>x===a&&y===b||x===b&&y===a))return false;
   return mutate(()=>{
    if(!Array.isArray(a.links))a.links=[];
    if(!a.links.includes(b.id))a.links.push(b.id);
    connections.push([a,b]);refreshLinked();return true;
   });
  },
  unlinkNotes(a,b){
   if(!a||!b)return false;
   const index=connections.findIndex(([x,y])=>x===a&&y===b);
   if(index<0)return false;
   return mutate(()=>{
    connections.splice(index,1);
    if(Array.isArray(a.links))a.links=a.links.filter(id=>id!==b.id);
    refreshLinked();return true;
   });
  },
  move(note,beat,lane){
   if(!draft.notes.includes(note)||!valid(beat,lane)||note.beat===beat&&note.lane===lane)return false;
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
   if(!targets.length)return false;
   return mutate(()=>{detachNotes(new Set(targets));return true;});
  },
  removeAllNotes(){
   if(!draft.notes.length)return false;
   return mutate(()=>{detachNotes(new Set(draft.notes));selected=new Set();connections=[];refreshLinked();return true;});
  },
  updateSelected(patch){
   if(!patch||typeof patch!=='object')return false;
   const targets=draft.notes.filter(note=>selected.has(note));
   if(!targets.length)return false;
   const updates=[];
   for(const note of targets){
    const next={width:note.width??1,height:note.height??0};
    if('width' in patch)next.width=Number(patch.width);
    if('height' in patch)next.height=Number(patch.height);
    if(!Number.isFinite(next.width)||next.width<=0||next.width>1e6)throw Error('幅は 0 より大きく入力してください。');
    if(!Number.isFinite(next.height)||Math.abs(next.height)>1e6)throw Error('高さが対応範囲を超えています。');
    if(next.width===(note.width??1)&&next.height===(note.height??0))continue;
    updates.push([note,next]);
   }
   if(!updates.length)return false;
   return mutate(()=>{for(const [note,next] of updates){note.width=next.width;note.height=next.height;}return true;});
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
  meta(){
   const out={};
   for(const key of META_KEYS)if(Object.hasOwn(draft,key))out[key]=structuredClone(draft[key]);
   return out;
  },
  updateMeta(patch){
   if(!patch||typeof patch!=='object')throw Error('メタデータが不正です。');
   const next={};
   if('title' in patch)next.title=editorLabel(String(patch.title));
   if('difficulty' in patch)next.difficulty=editorLabel(String(patch.difficulty));
   if('level' in patch){
    if(typeof patch.level!=='string'&&typeof patch.level!=='number')throw Error('レベルは文字列で入力してください。');
    const level=String(patch.level).trim();
    if(level.length>64||/[/\r\n]/.test(level))throw Error('レベルにはスラッシュや改行を含められません。');
    next.level=level;
   }
   if('bpm' in patch){
    const bpm=Number(patch.bpm);
    if(!Number.isFinite(bpm)||!(bpm>0&&bpm<=1000))throw Error('BPMは 0 より大きく 1000 以下にしてください。');
    next.bpm=bpm;
   }
   if('offset' in patch){
    const offset=Number(patch.offset);
    if(!Number.isFinite(offset)||Math.abs(offset)>120000)throw Error('初期 offset は数値で入力してください。');
    next.offset=offset;
   }
   const changed=Object.keys(next).filter(key=>next[key]!==draft[key]);
   if(!changed.length)return false;
   return mutate(()=>{
    if(next.title!==undefined&&next.title!==draft.title)delete draft.sortTitle;
    if(next.difficulty!==undefined&&next.difficulty!==draft.difficulty)delete draft.sortDifficulty;
    Object.assign(draft,next);
    return true;
   });
  },
  events(){
   return snapshotEvents();
  },
  toggleClassicEvent(type,beat,divide){
   const row=cleanEventRow(type,classicEventDefault(type,beat,draft.bpm,divide));
   const rows=eventRows(draft,type);
   const match=rows.findIndex(existing=>Number(existing[0])===beat);
   return mutate(()=>{
    if(match>=0)rows.splice(match,1);
    else {rows.push(row);sortEvents(type);}
    return true;
   });
  },
  toggleGuide(beat,lane,height=0){
   if(!Number.isFinite(lane)||lane<.5||lane>4.5||!Number.isFinite(height))return false;
   const row=cleanEventRow('guides',[beat,lane,height,'null']);
   const rows=draft.guides;
   const index=rows.findIndex(r=>Number(r[0])===beat&&Number(r[1])===lane&&Number(r[2])===height);
   return mutate(()=>{draft.guides=editGuideRows(rows,index<0?rows.length:index,index<0?row:null);return true;});
  },
  moveClassicGuide(index,beat,lane,height){
   const rows=draft.guides,old=rows[index];
   if(!Number.isInteger(index)||!old||!Number.isFinite(beat)||Math.abs(beat)>10000||
    !Number.isFinite(lane)||lane<.5||lane>4.5||!Number.isFinite(height)||
    (height!==Number(old[2])&&(height<0||height>100)))return false;
   const next=old.slice();
   for(const [i,value] of [beat,lane,height].entries()){
    if(value!==Number(old[i]))next[i]=String(value);
   }
   if(next.every((value,i)=>value===old[i]))return false;
   return mutate(()=>{draft.guides=editGuideRows(rows,index,next,{move:true});return true;});
  },
  addEvent(type,row){
   const clean=cleanEventRow(type,row);
   if(type==='guides')return mutate(()=>{draft.guides=editGuideRows(draft.guides,draft.guides.length,clean);return true;});
   return mutate(()=>{eventRows(draft,type).push(clean);draft[type]=eventRows(draft,type);sortEvents(type);return true;});
  },
  updateEvent(type,index,row){
   const rows=eventRows(draft,type);
   if(!Number.isInteger(index)||index<0||index>=rows.length)throw Error('イベントが見つかりません。');
   const clean=cleanEventRow(type,row);
   if(JSON.stringify(rows[index])===JSON.stringify(clean))return false;
   if(type==='guides')return mutate(()=>{draft.guides=editGuideRows(rows,index,clean);return true;});
   return mutate(()=>{rows[index]=clean;sortEvents(type);return true;});
  },
  removeEvent(type,index){
   const rows=eventRows(draft,type);
   if(!Number.isInteger(index)||index<0||index>=rows.length)return false;
   if(type==='guides')return mutate(()=>{draft.guides=editGuideRows(rows,index,null);return true;});
   return mutate(()=>{rows.splice(index,1);return true;});
  },
  value(){
   const positions=new Map(draft.notes.map((n,i)=>[n,i]));
   return structuredClone({...draft,edges:connections.map(([a,b])=>[positions.get(a),positions.get(b)]),
    ...(mods.length?{modSources:mods}:{})});
  },
  saved(){past.length=0;future.length=0;},
 };
}
