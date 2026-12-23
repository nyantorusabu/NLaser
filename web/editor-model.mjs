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
// Grid-relative snap magnet (refined delta 5, doc §C6): the magnet
// radius is min(45 ms, 0.35 × snap_interval_ms). Grid positions are the
// beat subdivisions and beats are stored as truth (§G7), so a note that
// lands outside the radius stays off-grid — and off-grid notes are
// visibly grey (snapNoteColour), never silently "aligned".
export function snapMagnetRadiusMs(bpm,divide=EDIT_GRID.divide){
 const div=Math.max(1,Math.round(Number(divide)||EDIT_GRID.divide));
 const interval=60000/Number(bpm)/div;
 if(!Number.isFinite(interval)||interval<=0)return 45;
 return Math.min(45,0.35*interval);
}
// Snap to the nearest grid line only while the raw beat sits inside
// the magnet radius; outside it the raw beat is kept (off-grid).
export function magnetSnapBeat(value,bpm,divide=EDIT_GRID.divide){
 const grid=snapBeat(value,divide);
 const msPerBeat=60000/Number(bpm);
 if(!Number.isFinite(msPerBeat)||msPerBeat<=0)return grid;
 return Math.abs(value-grid)*msPerBeat<=snapMagnetRadiusMs(bpm,divide)?grid:cleanBeat(value);
}
// Signed ms from the raw beat to its nearest grid line (0 on-grid).
export function snapResidualMs(value,bpm,divide=EDIT_GRID.divide){
 const grid=snapBeat(value,divide);
 const msPerBeat=60000/Number(bpm);
 if(!Number.isFinite(msPerBeat)||msPerBeat<=0)return 0;
 return Math.round((value-grid)*msPerBeat*10)/10;
}
// Signed ms from the raw beat to where the magnet actually lands
// (0 when the magnet keeps the raw beat off-grid).
export function magnetResidualMs(value,bpm,divide=EDIT_GRID.divide){
 const landed=magnetSnapBeat(value,bpm,divide);
 const msPerBeat=60000/Number(bpm);
 if(!Number.isFinite(msPerBeat)||msPerBeat<=0)return 0;
 return Math.round((value-landed)*msPerBeat*10)/10;
}
// Drag readout text (refined delta 5): snapped beat + lane, plus the
// residual offset in ms while the dragged position sits off the grid.
export function dragReadoutBeatText(beat,lane,residualMs){
 const base=Number(beat).toFixed(2)+'拍 · '+lane+'レーン';
 if(!Number.isFinite(residualMs)||Math.abs(residualMs)<0.5)return base;
 return base+' · '+(residualMs>0?'+':'')+Math.round(residualMs)+'ms';
}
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


// ---------------------------------------------------------------------------
// Typed event rows (Re:LASER chart.txt events) and colour helpers.
// Raw rows stay the storage format; the editor UI only handles these objects.
export function round3Value(value){
 const n=Number(value);
 return Number.isFinite(n)?Math.round(n*1000)/1000:NaN;
}
const cleanZero=value=>Object.is(value,-0)?0:value;
export const COLOR_SPECIALS=Object.freeze(['null','clear','res']);
const clampByte=value=>Math.max(0,Math.min(255,Math.round(Number(value)||0)));
export function parseColorToken(token){
 const text=String(token??'').trim().toLowerCase();
 if(text===''||text==='null')return {kind:'null'};
 if(text==='clear')return {kind:'clear'};
 if(text==='res')return {kind:'res'};
 if(/^\d+$/.test(text)){
  const n=Number(text);
  if(Number.isSafeInteger(n)&&n>=0&&n<=0xffffffff)return {kind:'int',value:n};
 }
 throw Error('色の値が不正です。');
}
export function serializeColorToken(color){
 if(!color||typeof color!=='object')return 'null';
 if(color.kind==='int'){
  const n=Number(color.value);
  if(!Number.isSafeInteger(n)||n<0||n>0xffffffff)throw Error('色の値が不正です。');
  return String(n);
 }
 if(COLOR_SPECIALS.includes(color.kind)&&color.kind!=='null')return color.kind;
 return 'null';
}
export function intToHexRgb(value,{alpha=false}={}){
 const n=Number(value);
 if(!Number.isInteger(n)||n<0||n>0xffffffff)return null;
 const r=(n>>>16)&255,g=(n>>>8)&255,b=n&255,a=((n>>>24)&255)||255;
 const parts=[r,g,b];
 if(alpha||a!==255)parts.push(a);
 return '#'+parts.map(v=>v.toString(16).padStart(2,'0')).join('');
}
export function hexToColorInt(text){
 let hex=String(text??'').trim().toLowerCase().replace(/^#/,'');
 if(/^[0-9a-f]{3}$/.test(hex))hex=hex.split('').map(c=>c+c).join('');
 if(!/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(hex))throw Error('色は #rrggbb で入力してください。');
 const r=parseInt(hex.slice(0,2),16),g=parseInt(hex.slice(2,4),16),b=parseInt(hex.slice(4,6),16);
 const a=hex.length===8?parseInt(hex.slice(6,8),16):255;
 return (((a<<24)>>>0)|(r<<16)|(g<<8)|b)>>>0;
}
// HEX code or the special names null/clear/res -> colour token.
export function parseColorInput(text){
 const s=String(text??'').trim().toLowerCase();
 if(s===''||s==='null')return {kind:'null'};
 if(s==='clear'||s==='res')return {kind:s};
 if(s.startsWith('#'))return {kind:'int',value:hexToColorInt(s)};
 if(/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(s)&&/[a-f]/.test(s))return {kind:'int',value:hexToColorInt(s)};
 return parseColorToken(s);
}
// Re:LASER @COLOR: H 0..360, S/V 0..255 -> 0xAARRGGBB integer.
export function hsvToInt(h,s,v,alpha=255){
 const hue=((Number(h)%360)+360)%360/60;
 const sat=Math.max(0,Math.min(255,Number(s)))/255,val=Math.max(0,Math.min(255,Number(v)))/255;
 const c=val*sat,x=c*(1-Math.abs(hue%2-1)),m=val-c;
 let r=0,g=0,b=0;
 if(hue<1)[r,g,b]=[c,x,0];else if(hue<2)[r,g,b]=[x,c,0];else if(hue<3)[r,g,b]=[0,c,x];
 else if(hue<4)[r,g,b]=[0,x,c];else if(hue<5)[r,g,b]=[x,0,c];else [r,g,b]=[c,0,x];
 const byte=n=>clampByte((n+m)*255);
 return (((clampByte(alpha)<<24)>>>0)|(byte(r)<<16)|(byte(g)<<8)|byte(b))>>>0;
}
export function intToHsv(value){
 const n=Number(value);
 if(!Number.isInteger(n)||n<0||n>0xffffffff)return {h:0,s:0,v:0,alpha:255};
 const r=(n>>>16)&255,g=(n>>>8)&255,b=n&255,alpha=((n>>>24)&255)||255;
 const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 let h=0;
 if(d!==0){
  if(max===r)h=((g-b)/d)%6;else if(max===g)h=(b-r)/d+2;else h=(r-g)/d+4;
  h*=60;if(h<0)h+=360;
 }
 return {h:Math.round(h*1000)/1000,s:max===0?0:Math.round(255*d/max),v:max,alpha};
}
const eventBeatText=value=>{
 const r=round3Value(value);
 if(!Number.isFinite(r))throw Error('イベントの拍は数値で入力してください。');
 return String(cleanZero(r));
};
const cameraAxisText=value=>{
 const n=Number(value);
 if(!Number.isFinite(n))throw Error('カメラの値を数値で入力してください。');
 const r=Math.abs(n-Math.round(n))<1e-9?Math.round(n):round3Value(n);
 return String(cleanZero(r));
};
export function parseEventRow(type,row){
 if(!EVENT_TYPES.includes(type))throw Error('不明なイベントの種類です。');
 if(!Array.isArray(row))throw Error('イベントの値が不正です。');
 if(type==='tempo'||type==='speed'){
  if(row.length!==2)throw Error('イベントには拍と値が必要です。');
  const beat=Number(row[0]),value=Number(row[1]);
  if(!Number.isFinite(beat)||Math.abs(beat)>10000)throw Error('イベントの拍は -10000〜10000 で入力してください。');
  if(!Number.isFinite(value))throw Error('イベントの値は数値で入力してください。');
  if(type==='tempo'&&!(value>0&&value<=1000))throw Error('BPMは 0 より大きく 1000 以下にしてください。');
  if(type==='speed'&&Math.abs(value)>1e100)throw Error('速度値が対応範囲を超えています。');
  const cleanBeat=cleanZero(round3Value(beat)),cleanValue=cleanZero(round3Value(value));
  return type==='tempo'?{kind:'tempo',beat:cleanBeat,bpm:cleanValue}:{kind:'speed',beat:cleanBeat,speed:cleanValue};
 }
 const cells=row.map(value=>{
  if(typeof value==='number'&&Number.isFinite(value))value=String(value);
  if(typeof value!=='string')throw Error('イベントの値が不正です。');
  return value.trim();
 });
 if(cells.length<2)throw Error('イベントの内容が足りません。');
 for(const cell of cells)if(cell.length>4096||/[/\r\n]/.test(cell))throw Error('イベントに使えない文字があります。');
 const beat=Number(cells[0]),length=Number(cells[1]);
 if(cells[0]===''||!Number.isFinite(beat)||Math.abs(beat)>10000)throw Error('イベントの拍は数値で入力してください。');
 if(cells[1]===''||!Number.isFinite(length)||length<0||length>1e6)throw Error('イベントの長さは 0 以上の数値で入力してください。');
 const cleanBeat=cleanZero(round3Value(beat)),cleanLength=cleanZero(round3Value(length));
 if(type==='camera'){
  const word=cells[2]?.toLowerCase(),mode=word==='abs'?'abs':word==='res'?'res':'move';
  const axes=cells.slice(mode==='move'?2:3).slice(0,6).map(Number);
  while(axes.length<6)axes.push(0);
  if(axes.some(v=>!Number.isFinite(v)))throw Error('カメラの値を数値で入力してください。');
  const values=axes.map(v=>Math.abs(v-Math.round(v))<1e-9?Math.round(v):round3Value(v));
  return {kind:'camera',beat:cleanBeat,length:cleanLength,mode,values};
 }
 if(type==='colors'){
  return {kind:'colors',beat:cleanBeat,length:cleanLength,
   bg:parseColorToken(cells[2]??'null'),lane:parseColorToken(cells[3]??'null'),notes:parseColorToken(cells[4]??'null')};
 }
 const lane=Number(cells[1]),height=Number(cells[2]),rawLinks=cells[3]??'null';
 if(cells[1]===''||!Number.isFinite(lane)||lane<0.5||lane>4.5)throw Error('ガイドのレーンは 0.5〜4.5 で入力してください。');
 if(cells[2]===''||!Number.isFinite(height)||height<0||height>100)throw Error('ガイドの高さは 0〜100 で入力してください。');
 const links=rawLinks.toLowerCase()==='null'||rawLinks===''?[]:rawLinks.split(',').map(token=>{
  const n=Number(token.trim());
  if(!Number.isSafeInteger(n)||n<1)throw Error('ガイドのリンクが不正です。');
  return n;
 });
 return {kind:'guides',beat:cleanBeat,lane:cleanZero(round3Value(lane)),height:cleanZero(round3Value(height)),links};
}
export function serializeEventRow(type,obj){
 if(!obj||typeof obj!=='object')throw Error('イベントの値が不正です。');
 if(type==='tempo'){
  if(!Number.isFinite(Number(obj.beat))||!Number.isFinite(Number(obj.bpm)))throw Error('BPMは数値で入力してください。');
  return [cleanZero(round3Value(obj.beat)),cleanZero(round3Value(obj.bpm))];
 }
 if(type==='speed'){
  if(!Number.isFinite(Number(obj.beat))||!Number.isFinite(Number(obj.speed)))throw Error('速度は数値で入力してください。');
  return [cleanZero(round3Value(obj.beat)),cleanZero(round3Value(obj.speed))];
 }
 if(type==='camera'){
  const mode=['abs','res'].includes(obj.mode)?obj.mode:'move';
  const values=Array.from({length:6},(_,i)=>Number(obj.values?.[i]??0));
  if(values.some(v=>!Number.isFinite(v)))throw Error('カメラの値を数値で入力してください。');
  const texts=values.map(cameraAxisText);
  if(mode!=='move')while(texts.length&&Number(texts.at(-1))===0)texts.pop();
  return [eventBeatText(obj.beat),eventBeatText(obj.length),...(mode==='move'?[]:[mode]),...texts];
 }
 if(type==='colors'){
  return [eventBeatText(obj.beat),eventBeatText(obj.length),
   serializeColorToken(obj.bg),serializeColorToken(obj.lane),serializeColorToken(obj.notes)];
 }
 if(type==='guides'){
  if(!Array.isArray(obj.links))throw Error('ガイドのリンクが不正です。');
  const links=obj.links.map(token=>{
   const n=Number(token);
   if(!Number.isSafeInteger(n)||n<1)throw Error('ガイドのリンクが不正です。');
   return String(n);
  });
  return [eventBeatText(obj.beat),cameraAxisText(obj.lane).replace(/-0$/,'0'),eventBeatText(obj.height),links.length?links.join(','):'null'];
 }
 throw Error('不明なイベントの種類です。');
}
export function validateEventRow(type,obj,{unlimited=false}={}){
 const row=serializeEventRow(type,obj);
 const parsed=parseEventRow(type,row);
 if(type==='camera'){
  if(parsed.length>9999)throw Error('カメラの長さは 0〜9999 で入力してください。');
  if(!unlimited&&parsed.values.some(v=>Math.abs(v)>9999))throw Error('カメラの値は -9999〜9999 で入力してください。');
 }else if(type==='colors'&&parsed.length>9999)throw Error('色の長さは 0〜9999 で入力してください。');
 else if(type==='guides'&&(parsed.lane<0.5||parsed.lane>4.5))throw Error('ガイドのレーンは 0.5〜4.5 で入力してください。');
 return parsed;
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
 const past=[],future=[],pastLabels=[],futureLabels=[];
 let lastActionLabel=null;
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
 const commit=(before,label='edit')=>{
  past.push(before);pastLabels.push(label);
  if(past.length>HISTORY_LIMIT){past.shift();pastLabels.shift();}
  future.length=0;futureLabels.length=0;
 };
 // Record one undo entry only for an operation that actually changed the draft.
 const mutate=(action,label='edit')=>{
  const before=snapshot();
  const result=action();
  if(result===false)return false;
  lastActionLabel=label;
  commit(before,label);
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
   return mutate(()=>{mods.push(structuredClone(source));return true;},'add mod');
  },
  removeMod(id){
   const index=mods.findIndex(mod=>mod.id===id);
   if(index<0)return false;
   return mutate(()=>{mods.splice(index,1);return true;},'remove mod');
  },
  undo(){if(!past.length)return false;const label=pastLabels.pop()??'edit';const current=snapshot();restore(past.pop());future.push(current);futureLabels.push(label);lastActionLabel=label;return true;},
  redo(){if(!future.length)return false;const label=futureLabels.pop()??'edit';const current=snapshot();restore(future.pop());past.push(current);pastLabels.push(label);lastActionLabel=label;return true;},
  undoLabel(){return pastLabels.at(-1)??null;},
  redoLabel(){return futureLabels.at(-1)??null;},
  lastActionLabel(){return lastActionLabel;},
  // First selected note after an undo/redo, for scroll-to + highlight.
  focusNote(){const note=[...selected][0];return note?{beat:note.beat,lane:note.lane,id:note.id}:null;},
  toggle(beat,lane){
   if(!valid(beat,lane))return false;
   const note=exact(beat,lane);
   if(note){
    return mutate(()=>{detachNotes(new Set([note]));return true;},'delete note');
   }
   if(!Number.isSafeInteger(next+1)||draft.notes.length>=MAX_NOTES)throw Error('ノーツの上限に達しました。');
   return mutate(()=>{insert({beat,lane,height:0,width:1,id:++next,links:[]});return true;},'place note');
  },
  toggleNote(note){
   if(!note||!draft.notes.includes(note))return false;
   return mutate(()=>{detachNotes(new Set([note]));return true;},'delete note');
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
   },'update note');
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
   },'link notes');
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
   return next?mutate(()=>{draft.guides=next;return true;},'update guide'):false;
  },
  toggleNoteLink(a,b){return this.toggleClassicNoteLink(a,b);},
  clearLinks(note){
   if(!note||!draft.notes.includes(note))return false;
   const affected=connections.filter(([x,y])=>x===note||y===note);
   if(!affected.length)return false;
   return mutate(()=>{
    connections=connections.filter(([x,y])=>x!==note&&y!==note);
    for(const n of draft.notes){
     if(!Array.isArray(n.links))continue;
     const kept=n.links.filter(id=>connections.some(([x,y])=>x===n&&y.id===id));
     if(kept.length!==n.links.length)n.links=kept;
    }
    refreshLinked();return true;
   });
  },
  toggleSelectionLinks(){
   const order=[...selected].sort((a,b)=>a.beat-b.beat||a.lane-b.lane);
   if(order.length<2)return false;
   const position=new Map(order.map((note,i)=>[note,i]));
   const existing=new Set();
   for(const [a,b] of connections){
    const i=position.get(a),j=position.get(b);
    if(Math.abs(i-j)===1)existing.add(Math.min(i,j));
   }
   return mutate(()=>{
    if(existing.size===order.length-1){
     connections=connections.filter(([a,b])=>{
      if(Math.abs(position.get(a)-position.get(b))!==1)return true;
      if(Array.isArray(a.links))a.links=a.links.filter(id=>id!==b.id);
      return false;
     });
    }else for(let i=0;i<order.length-1;i++){
     if(existing.has(i))continue;
     const a=order[i],b=order[i+1];
     if(!Array.isArray(a.links))a.links=[];
     if(!a.links.includes(b.id))a.links.push(b.id);
     connections.push([a,b]);
    }
    refreshLinked();return true;
   },'link notes');
  },
  linkNotes(a,b){
   if(!a||!b||a===b||!draft.notes.includes(a)||!draft.notes.includes(b))return false;
   if(connections.some(([x,y])=>x===a&&y===b||x===b&&y===a))return false;
   return mutate(()=>{
    if(!Array.isArray(a.links))a.links=[];
    if(!a.links.includes(b.id))a.links.push(b.id);
    connections.push([a,b]);refreshLinked();return true;
   },'link notes');
  },
  unlinkNotes(a,b){
   if(!a||!b)return false;
   const index=connections.findIndex(([x,y])=>x===a&&y===b);
   if(index<0)return false;
   return mutate(()=>{
    connections.splice(index,1);
    if(Array.isArray(a.links))a.links=a.links.filter(id=>id!==b.id);
    refreshLinked();return true;
   },'unlink notes');
  },
  move(note,beat,lane){
   if(!draft.notes.includes(note)||!valid(beat,lane)||note.beat===beat&&note.lane===lane)return false;
   if(draft.notes.some(n=>n!==note&&n.beat===beat&&n.lane===lane&&n.height===note.height&&n.width===note.width))
    throw Error('同じ位置にノーツがあります。');
   return mutate(()=>{
    draft.notes.splice(draft.notes.indexOf(note),1);
    note.beat=beat;note.lane=lane;insert(note);return true;
   },'move note');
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
   },'move notes');
  },
  removeSelected(){
   if(!selected.size)return false;
   const targets=draft.notes.filter(note=>selected.has(note));
   if(!targets.length)return false;
   return mutate(()=>{detachNotes(new Set(targets));return true;},'delete notes');
  },
  removeAllNotes(){
   if(!draft.notes.length)return false;
   return mutate(()=>{detachNotes(new Set(draft.notes));selected=new Set();connections=[];refreshLinked();return true;},'delete all notes');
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
   return mutate(()=>{for(const [note,next] of updates){note.width=next.width;note.height=next.height;}return true;},'update notes');
  },
  transformSelected(patchFn,label='transform notes'){
   const targets=draft.notes.filter(note=>selected.has(note));
   if(!targets.length)return false;
   const updates=[];
   for(const note of targets){
    const source={beat:note.beat,lane:note.lane,width:note.width??1,height:note.height??0};
    const patch=patchFn({...source})??{};
    const target={beat:patch.beat??source.beat,lane:patch.lane??source.lane,width:patch.width??source.width,height:patch.height??source.height};
    if(!valid(target.beat,target.lane))throw Error('変形後の位置が範囲外です。');
    if(!Number.isFinite(target.width)||target.width<=0||target.width>1e6)throw Error('幅は 0 より大きく入力してください。');
    if(!Number.isFinite(target.height)||Math.abs(target.height)>1e6)throw Error('高さが対応範囲を超えています。');
    if(target.beat===source.beat&&target.lane===source.lane&&target.width===source.width&&target.height===source.height)continue;
    updates.push([note,target]);
   }
   if(!updates.length)return false;
   const planned=new Map(updates.map(([note,target])=>[note,target]));
   for(const [note,target] of updates){
    for(const other of draft.notes){
     if(other===note)continue;
     const ot=planned.get(other)??{beat:other.beat,lane:other.lane,width:other.width??1,height:other.height??0};
     if(ot.beat===target.beat&&ot.lane===target.lane&&ot.height===target.height&&ot.width===target.width)
      throw Error('同じ位置にノーツがあります。');
    }
   }
   return mutate(()=>{
    for(const [note,target] of updates){note.beat=target.beat;note.lane=target.lane;note.width=target.width;note.height=target.height;}
    const moved=new Set(updates.map(([note])=>note));
    const rest=draft.notes.filter(note=>!moved.has(note));
    const ordered=updates.map(([note])=>note).sort((a,b)=>a.beat-b.beat);
    // Stable insertion keeps unrelated authored order.
    for(const note of ordered){const at=rest.findIndex(n=>n.beat>note.beat);if(at<0)rest.push(note);else rest.splice(at,0,note);}
    draft.notes=rest;
    return true;
   },label);
  },
  select(note,options){
   if(!draft.notes.includes(note))return false;
   const {additive=false,toggle=false}=selectionOptions(options);
   if(toggle&&selected.has(note)){selected.delete(note);return true;}
   if(!additive&&!toggle)selected.clear();
   selected.add(note);return true;
  },
  // Resnap every selected note to the current divisor, in one undo step.
  // A resnap that would stack two notes on one cell is refused, like
  // every other transform.
  quantizeSelected(divide=EDIT_GRID.divide){
   const div=Math.max(1,Math.min(16,Math.round(Number(divide)||EDIT_GRID.divide)));
   return this.transformSelected(note=>({beat:snapBeat(note.beat,div)}),'quantize notes');
  },
  // Mirror the selection across the lane centre (lane -> 5 - lane).
  mirrorSelected(){
   return this.transformSelected(note=>({lane:5-note.lane}),'mirror notes');
  },
  // Place one hold note (a tap with a stored length) in a single undo
  // step, for the Note-mode press-drag-release gesture. An occupied cell
  // refuses, like toggle does for an occupied tap.
  addHold(beat,lane,height){
   if(!valid(beat,lane))return false;
   const length=Number(height);
   if(!Number.isFinite(length)||length<0||length>1e6)throw Error('ホールドの長さが範囲外です。');
   if(draft.notes.some(n=>n.beat===beat&&n.lane===lane))return false;
   if(!Number.isSafeInteger(next+1)||draft.notes.length>=MAX_NOTES)throw Error('ノーツの上限に達しました。');
   return mutate(()=>{insert({beat,lane,height:length,width:1,id:++next,links:[]});return true;},'add hold');
  },
  // Slide-stamp (refined delta 2): one gesture creates two notes + the
  // link between them, in a single undo step. Endpoints that already
  // exist are reused, never duplicated; the same cell twice, or an
  // already-linked pair, is a no-op.
  addSlide(startBeat,startLane,endBeat,endLane){
   if(!valid(startBeat,startLane)||!valid(endBeat,endLane))return false;
   if(startBeat===endBeat&&startLane===endLane)return false;
   const first=draft.notes.find(n=>n.beat===startBeat&&n.lane===startLane);
   const second=draft.notes.find(n=>n.beat===endBeat&&n.lane===endLane);
   if(first&&second&&connections.some(([a,b])=>a===first&&b===second||a===second&&b===first))return false;
   const missing=(first?0:1)+(second?0:1);
   if(draft.notes.length+missing>MAX_NOTES)throw Error('ノーツの上限に達しました。');
   if(!Number.isSafeInteger(next+missing))throw Error('ノーツの上限に達しました。');
   return mutate(()=>{
    const a=first??{beat:startBeat,lane:startLane,height:0,width:1,id:++next,links:[]};
    if(!first)insert(a);
    const b=second??{beat:endBeat,lane:endLane,height:0,width:1,id:++next,links:[]};
    if(!second)insert(b);
    if(!Array.isArray(a.links))a.links=[];
    if(!a.links.includes(b.id))a.links.push(b.id);
    connections.push([a,b]);refreshLinked();return true;
   },'add slide');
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
   },'paste notes');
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
   },'update metadata');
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
   },'toggle event');
  },
  toggleGuide(beat,lane,height=0){
   if(!Number.isFinite(lane)||lane<.5||lane>4.5||!Number.isFinite(height))return false;
   const row=cleanEventRow('guides',[beat,lane,height,'null']);
   const rows=draft.guides;
   const index=rows.findIndex(r=>Number(r[0])===beat&&Number(r[1])===lane&&Number(r[2])===height);
   return mutate(()=>{draft.guides=editGuideRows(rows,index<0?rows.length:index,index<0?row:null);return true;},'toggle guide');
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
   return mutate(()=>{draft.guides=editGuideRows(rows,index,next,{move:true});return true;},'move guide');
  },
  addEvent(type,row){
   const clean=cleanEventRow(type,row);
   if(type==='guides')return mutate(()=>{draft.guides=editGuideRows(draft.guides,draft.guides.length,clean);return true;},'add event');
   return mutate(()=>{eventRows(draft,type).push(clean);draft[type]=eventRows(draft,type);sortEvents(type);return true;},'add event');
  },
  updateEvent(type,index,row){
   const rows=eventRows(draft,type);
   if(!Number.isInteger(index)||index<0||index>=rows.length)throw Error('イベントが見つかりません。');
   const clean=cleanEventRow(type,row);
   if(JSON.stringify(rows[index])===JSON.stringify(clean))return false;
   if(type==='guides')return mutate(()=>{draft.guides=editGuideRows(rows,index,clean);return true;},'update event');
   return mutate(()=>{rows[index]=clean;sortEvents(type);return true;},'update event');
  },
  setEvent(type,index,obj){return this.updateEvent(type,index,serializeEventRow(type,obj));},
  addEventObj(type,obj){validateEventRow(type,obj);return this.addEvent(type,serializeEventRow(type,obj));},
  moveEventBeat(type,index,beat){
   const rows=eventRows(draft,type);
   if(!Number.isInteger(index)||index<0||index>=rows.length)return false;
   const obj=parseEventRow(type,rows[index]);obj.beat=round3Value(beat);
   return this.updateEvent(type,index,serializeEventRow(type,obj));
  },
  setEventColor(type,index,channel,color){
   const rows=eventRows(draft,type);
   if(type!=='colors'||!Number.isInteger(index)||index<0||index>=rows.length)return false;
   const obj=parseEventRow(type,rows[index]);
   const key=channel===0||channel==='bg'||channel==='background'?'bg':channel===1||channel==='lane'?'lane':channel===2||channel==='notes'?'notes':null;
   if(!key)return false;
   obj[key]=color;return this.updateEvent(type,index,serializeEventRow(type,obj));
  },
  toggleTempoAt(beat,bpm=draft.bpm){
   const target=round3Value(beat);
   const rows=eventRows(draft,'tempo');
   const match=rows.findIndex(row=>Number(row[0])===target);
   if(match>=0)return this.removeEvent('tempo',match);
   return this.addEventObj('tempo',{kind:'tempo',beat:target,bpm});
  },
  removeEvent(type,index){
   const rows=eventRows(draft,type);
   if(!Number.isInteger(index)||index<0||index>=rows.length)return false;
   if(type==='guides')return mutate(()=>{draft.guides=editGuideRows(rows,index,null);return true;},'remove event');
   return mutate(()=>{rows.splice(index,1);return true;},'remove event');
  },
  value(){
   const positions=new Map(draft.notes.map((n,i)=>[n,i]));
   return structuredClone({...draft,edges:connections.map(([a,b])=>[positions.get(a),positions.get(b)]),
    ...(mods.length?{modSources:mods}:{})});
  },
  saved(){past.length=0;future.length=0;pastLabels.length=0;futureLabels.length=0;lastActionLabel=null;},
 };
}
