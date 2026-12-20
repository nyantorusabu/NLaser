import {scratchChartRows} from '../web/charts.mjs';

const MAX_BINDINGS=4096, MAX_HATS=12000, MAX_LINKS=24000;
const playableName=header=>header.slice(1).split(':').at(-1);

// Read the authoring links without evaluating Scratch blocks, loading assets,
// or recursing through arbitrary user-supplied block inputs.
export function inspectChartModBindings(project){
 const hasList=project?.targets?.some(t=>(
   t?.isStage&&Object.values(t.lists??{}).some(l=>Array.isArray(l)&&l[0]==='譜面データ/charts')||
   t?.name==='main'&&Object.values(t.lists??{}).some(l=>Array.isArray(l)&&l[0]==='songsdata')
 ));
 if(!hasList)return [];
 const {rows}=scratchChartRows(project);
 const hats=new Map();
 let hatCount=0;
 for(const [targetIndex,target] of project.targets.entries()){
  if(!target||target.isStage||typeof target.name!=='string'||!target.blocks)continue;
  for(const [blockId,block] of Object.entries(target.blocks)){
   if(block?.opcode!=='event_whenbroadcastreceived'||block.topLevel===false)continue;
   const signal=block.fields?.BROADCAST_OPTION?.[0];
   if(typeof signal!=='string'||!signal||signal.length>250)continue;
   if(++hatCount>MAX_HATS)throw Error('Too many broadcast listeners');
   const key=signal.toUpperCase();
   const listens=hats.get(key)??[];
   listens.push({targetIndex,target:target.name.slice(0,250),blockId:blockId.slice(0,250),signal});
   hats.set(key,listens);
  }
 }
 let song=null,difficulty=null;
 const bindings=[];
 let links=0;
 for(const [row,source] of rows.entries()){
  if(typeof source!=='string'||source.length>4096)continue;
  const [op,signal]=source.trim().split('/',2);
  if(op.startsWith('#')){song={row,name:playableName(op)};difficulty=null;continue;}
  if(op.startsWith('*')){difficulty=song?{row,name:playableName(op)}:null;continue;}
  if(op.toLowerCase()!=='mod'||typeof signal!=='string'||!signal||signal.length>250)continue;
  if(bindings.length===MAX_BINDINGS)throw Error('Too many chart Mod bindings');
  const listeners=hats.get(signal.toUpperCase())??[];
  links+=listeners.length;
  if(links>MAX_LINKS)throw Error('Too many chart Mod listener links');
  bindings.push({row,song,difficulty,signal,listeners,
   legacyExact:listeners.some(listener=>listener.signal===signal)});
 }
 return bindings;
}
