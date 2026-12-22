// Parameterised NODENOTE craft (WS4). The seven toolbar craft buttons
// open the parameterised craft panel with that type preselected; the old
// one-shot values survive only as the panel's starting parameters
// (resize ÷/× start at 0.5/2, the rest at their defaults), and Apply is
// what transforms. Intersect keeps its one-shot button only: its
// parameters are switches about coincident nodes, which have no Ne:Laser
// equivalent, so it is not in the parameter panel.
// Decision (WS3c, 2026-12-23): wire WS4's module in as the real craft
// instead of duplicating it — the panel in editor-panels.mjs ('craft'
// kind) already applies these transforms through the model's undoable
// transformSelected, so the toolbar buttons become entries into it.
export const CRAFT_TOOL_PRESETS=Object.freeze({
 craftResizeMinus:{type:'resize',params:{sx:0.5,sy:0.5}},
 craftResizePlus:{type:'resize',params:{sx:2,sy:2}},
 craftRotate:{type:'rotate'},
 craftBend:{type:'bend'},
 craftSubdivide:{type:'subdivide'},
 craftRandom:{type:'random'},
 craftFlip:{type:'flip'},
});
export function craftPanelPresetForTool(id){
 const preset=CRAFT_TOOL_PRESETS[id];
 if(!preset)return null;
 return {type:preset.type,params:{...craftDefaultParams(preset.type),...(preset.params??{})}};
}
export const CRAFT_PARAM_DEFS=Object.freeze([
 {id:'resize',label:'リサイズ',params:[
  {key:'sx',label:'横倍率',min:0.1,max:4,step:0.1,def:1},
  {key:'sy',label:'縦倍率',min:0.1,max:4,step:0.1,def:1}]},
 {id:'rotate',label:'回転',params:[
  {key:'angle',label:'角度',min:-180,max:180,step:15,def:90},
  {key:'aspect',label:'拍の横幅',min:0.25,max:4,step:0.25,def:1}]},
 {id:'bend',label:'曲げる',params:[
  {key:'mode',label:'モード',options:['one','both','twice'],def:'both'},
  {key:'c',label:'曲がり',min:-3,max:3,step:0.5,def:1},
  {key:'k',label:'強さ',min:0,max:3,step:0.5,def:1}]},
 {id:'subdivide',label:'細分化',params:[
  {key:'mode',label:'モード',options:['subdivide','decimate'],def:'subdivide'},
  {key:'n',label:'分割数',min:2,max:64,step:1,def:2}]},
 {id:'flip',label:'反転',params:[
  {key:'axis',label:'軸',options:['x','h'],def:'x'}]},
 {id:'random',label:'ランダム',params:[
  {key:'x',label:'横',min:0,max:1,step:0.1,def:0.3},
  {key:'beat',label:'拍',min:0,max:1,step:0.1,def:0.3},
  {key:'size',label:'大きさ',min:0,max:1,step:0.1,def:0.3},
  {key:'angle',label:'角度',min:0,max:1,step:0.1,def:0.3}]},
]);
export function craftParamDef(id){
 return CRAFT_PARAM_DEFS.find(d=>d.id===id)??null;
}
export function craftDefaultParams(id){
 const def=craftParamDef(id);
 if(!def)return {};
 return Object.fromEntries(def.params.map(p=>[p.key,p.def]));
}
export function clampCraftParams(id,values={}){
 const def=craftParamDef(id);
 if(!def)return {};
 const out={};
 for(const p of def.params){
  const raw=values[p.key];
  if(p.options)out[p.key]=p.options.includes(raw)?raw:p.def;
  else{
   const num=Number(raw);
   out[p.key]=Number.isFinite(num)?Math.max(p.min,Math.min(p.max,num)):p.def;
  }
 }
 return out;
}
export function selectionCentre(notes){
 const list=[...notes];
 if(!list.length)return {lane:2.5,beat:0};
 const lanes=list.map(n=>n.lane),beats=list.map(n=>n.beat);
 return {lane:(Math.min(...lanes)+Math.max(...lanes))/2,beat:(Math.min(...beats)+Math.max(...beats))/2};
}
const clampLane=lane=>Math.max(0.5,Math.min(4.5,lane));
const round3=v=>Math.round(v*1000)/1000;
// Resize scales the selection about its centre, in both axes.
export function resizeMapper({sx=1,sy=1}={},notes=[]){
 const c=selectionCentre(notes);
 return n=>({lane:round3(clampLane(c.lane+(n.lane-c.lane)*sx)),
  beat:round3(Math.max(0,c.beat+(n.beat-c.beat)*sy)),
  width:Math.max(0.01,round3((n.width??1)*sx)),height:Math.max(0,round3((n.height??0)*sy))});
}
// Rotate the selection by angle degrees in (lane, beat*aspect) space,
// about its centre. The aspect is the beat-as-X scale from the BPM.
export function rotateMapper({angle=90,aspect=1}={},notes=[]){
 const c=selectionCentre(notes);
 const rad=angle*Math.PI/180,cos=Math.cos(rad),sin=Math.sin(rad);
 const cx=c.lane,cy=c.beat*aspect;
 return n=>{
  const dx=n.lane-cx,dy=(n.beat-cy/aspect)*aspect;
  const rx=dx*cos-dy*sin,ry=dx*sin+dy*cos;
  return {lane:round3(clampLane(cx+rx)),beat:round3(Math.max(0,cy/aspect+ry/aspect)),
   width:n.width??1,height:n.height??0};
 };
}
// Bend shifts lanes along a curve over the selection's beat span.
// one: a single slope, both: a hump that returns, twice: two humps.
export function bendMapper({mode='both',c=1,k=1}={},notes=[]){
 const list=[...notes];
 const beats=list.map(n=>n.beat),min=Math.min(...beats),max=Math.max(...beats),span=Math.max(1e-9,max-min);
 const curve=t=>mode==='one'?t:mode==='twice'?Math.sin(2*Math.PI*t):4*t*(1-t);
 return n=>{
  const t=(n.beat-min)/span;
  return {lane:round3(clampLane(n.lane+c*k*curve(t))),beat:n.beat,width:n.width??1,height:n.height??0};
 };
}
// Flip mirrors the selection across its lane centre (x) or beat centre (h).
export function flipMapper({axis='x'}={},notes=[]){
 const c=selectionCentre(notes);
 const lanes=[...notes].map(n=>n.lane),beats=[...notes].map(n=>n.beat);
 const laneSum=Math.min(...lanes)+Math.max(...lanes),beatSum=Math.min(...beats)+Math.max(...beats);
 return n=>axis==='h'
  ?{lane:n.lane,beat:round3(Math.max(0,beatSum-n.beat)),width:n.width??1,height:n.height??0}
  :{lane:round3(clampLane(laneSum-n.lane)),beat:n.beat,width:n.width??1,height:n.height??0};
}
// Random jitters the selection; the rng is injected so a re-roll is a new
// draw and tests can pin one. Amounts are 0..1 fractions of a lane, a
// quarter beat and the note's own size.
export function randomMapper({x=0.3,beat=0.3,size=0.3,angle=0.3}={},notes=[],rng=Math.random){
 const jitter=amount=>(rng()*2-1)*amount;
 return n=>({lane:round3(clampLane(n.lane+jitter(x)*0.5+Math.round(jitter(angle)*2)/8)),
  beat:round3(Math.max(0,n.beat+jitter(beat)*0.25)),
  width:Math.max(0.01,round3((n.width??1)*(1+jitter(size)))),
  height:Math.max(0,round3((n.height??0)*(1+jitter(size))))});
}
// Subdivide plans toggle points; decimate plans the notes to remove.
// Toggles are applied with working.toggle, so one plan drives both modes.
export function subdividePlan({mode='subdivide',n=2}={},notes=[],divide=4){
 const list=[...notes];
 if(mode==='decimate'){
  return {toggles:list.filter((_,i)=>i%(Math.max(2,Math.round(n)))===Math.max(2,Math.round(n))-1)
   .map(note=>({beat:note.beat,lane:note.lane,remove:true}))};
 }
 const count=Math.max(2,Math.round(n));
 const toggles=[];
 for(const note of list){
  const span=Math.abs(note.height??0)>0?Math.abs(note.height):1/divide;
  for(let i=1;i<count;i++)toggles.push({beat:round3(note.beat+span*i/count),lane:note.lane,remove:false});
 }
 return {toggles};
}
export function craftMapper(id,params,notes,rng){
 switch(id){
  case 'resize':return resizeMapper(params,notes);
  case 'rotate':return rotateMapper(params,notes);
  case 'bend':return bendMapper(params,notes);
  case 'flip':return flipMapper(params,notes);
  case 'random':return randomMapper(params,notes,rng);
  default:return null;
 }
}
