import {openAsBlob} from 'node:fs';
import {basename,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {projectText} from '../web/charts.mjs';
import {inspectChartModBindings} from './mod-bindings.mjs';

const sort=(values)=>[...values].sort();
const MAX_BLOCKS=250_000;
const MAX_TARGETS=512;
const stamp=(value)=>typeof value==='string' ? value.slice(0,250) : '';
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fields=['VARIABLE','LIST'];

function inspectSprite(sprite,stage){
 const entries=Object.values(sprite.blocks??{});
 if(entries.length>MAX_BLOCKS)throw Error('Mod has too many blocks');
 const opcodes=new Map(), signals=new Set(), procedures=new Set(), keys=new Set(), hooks=new Set();
 const globalRefs=new Set(), unresolvedRefs=new Set();
 const indexed=(owner,kind,id)=>Object.hasOwn(owner?.[kind]??{},id);
 function reference(kind,value){
   if(!Array.isArray(value))return;
   const [label,id]=value;
   if(typeof id!=='string'||!id||indexed(sprite,kind,id))return;
   const entry=kind+':'+stamp(label);
   if(indexed(stage,kind,id))globalRefs.add(entry);
   else unresolvedRefs.add(entry);
 }
 function primitive(value){
   if(value?.[0]===12)reference('variables',value.slice(1));
   if(value?.[0]===13)reference('lists',value.slice(1));
 }
 let blockCount=0;
 for(const block of entries){
  if(Array.isArray(block)){primitive(block);continue;}
  if(!record(block)||typeof block.opcode!=='string')continue;
  blockCount++;
  const op=stamp(block.opcode);
  opcodes.set(op,(opcodes.get(op)??0)+1);
  for(const [i,key] of fields.entries())reference(i===0?'variables':'lists',block.fields?.[key]);
  for(const input of Object.values(block.inputs??{})){
    if(Array.isArray(input))for(const value of input.slice(1,3))if(Array.isArray(value))primitive(value);
  }
  if(op==='event_whenbroadcastreceived'&&stamp(block.fields?.BROADCAST_OPTION?.[0]))signals.add(stamp(block.fields.BROADCAST_OPTION[0]));
  if(op==='event_whenkeypressed'&&stamp(block.fields?.KEY_OPTION?.[0]))keys.add(stamp(block.fields.KEY_OPTION[0]));
  if(op==='procedures_prototype'&&stamp(block.mutation?.proccode))procedures.add(stamp(block.mutation.proccode));
  if(op.startsWith('event_when'))hooks.add(op);
 }
 const assets=(list)=>Array.isArray(list)?sort(new Set(list.map(a=>stamp(a?.md5ext)).filter(Boolean))):[];
 return {
  name:sprite.name,blockCount,opcodes:Object.fromEntries(sort(opcodes.keys()).map(k=>[k,opcodes.get(k)])),
  hooks:sort(hooks),signals:sort(signals),keys:sort(keys),procedures:sort(procedures),
  globalRefs:sort(globalRefs),unresolvedRefs:sort(unresolvedRefs),
  assets:{costumes:assets(sprite.costumes),sounds:assets(sprite.sounds)},
 };
}

// Inspection only: this is not a loader, compiler, or claim of runtime support.
export function inspectMods(value) {
 if(!record(value))throw Error('Expected Scratch project or Re:LASER sprite');
 const project=Array.isArray(value.targets);
 const targets=project?value.targets:[value];
 if(targets.length>MAX_TARGETS)throw Error('Too many Scratch targets');
 const stage=project?targets.find(t=>t?.isStage):null;
 const mods=targets.filter(t=>!t?.isStage&&typeof t?.name==='string'&&/^MOD-/i.test(t.name)&&record(t.blocks));
 const chartBindings=project?inspectChartModBindings(value):[];
 if(!mods.length&&!chartBindings.length)throw Error('No MOD-* sprite or chart Mod reference');
 return {
  format:project?'project':'sprite',
  declaredExtensions:Array.isArray(value.extensions)?sort(new Set(value.extensions.filter(s=>typeof s==='string').map(stamp))):[],
  mods:mods.map(t=>inspectSprite(t,stage)),
  chartBindings,
 };
}

if (process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
 const [file]=process.argv.slice(2);
 if(!file||process.argv.length!==3)throw Error('Use: node tools/mod-inspect.mjs <project.json|.sb3|.sprite3>');
 const blob=await openAsBlob(file);
 const manifest=await projectText(new File([blob],basename(file)));
 console.log(JSON.stringify(inspectMods(JSON.parse(manifest)),null,2));
}
