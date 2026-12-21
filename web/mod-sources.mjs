// Authoring source storage plus static validation through the safe runtime
// boundary. Registering or inspecting a Mod never evaluates its code.
import {projectText,readScratchSpriteAsset} from './charts.mjs';
import {ModError} from './mod-errors.mjs';
import {parseModTypeScript} from './mod-ts.mjs';
import {buildHikkakuSprite} from './mod-hikkaku.mjs';
import {compileScratchTarget} from './mod-scratch-runtime.mjs';

const MiB=1024*1024;
export const MOD_SOURCE_FORMATS=Object.freeze({
 'sprite3':Object.freeze({suffix:'.sprite3',max:8*MiB}),
 'hikkaku-ts':Object.freeze({suffix:'.ts',max:512*1024}),
 'rustlaser-ts':Object.freeze({suffix:'.ts',max:512*1024}),
});
export const MOD_SOURCE_TOTAL_LIMIT=8*MiB,MOD_SOURCE_COUNT_LIMIT=24;
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id);
const fileName=name=>typeof name==='string'&&name.length>0&&name.length<=180&&!/[\x00-\x1f\x7f/\\]/.test(name);
const object=x=>Boolean(x&&typeof x==='object'&&!Array.isArray(x));
const memberPattern=/^[0-9a-f]{32}\.(?:svg|png|jpe?g|gif|bmp|wav|mp3)$/i;
const costumeFormats=/^(?:svg|png|jpe?g|gif|bmp)$/i,soundFormats=/^(?:wav|mp3)$/i;
const decoder=new TextDecoder('utf-8',{fatal:true});

// Fixed core Scratch operations, not prefix-based guesses. Scripts with
// anything outside this set are still preserved, but not exported as runnable.
const scratchCore=new Set(('event_whenflagclicked event_whenkeypressed event_whenthisspriteclicked event_whenbroadcastreceived event_broadcast event_broadcastandwait event_broadcast_menu '+
 'control_wait control_repeat control_forever control_if control_if_else control_wait_until control_repeat_until control_stop control_start_as_clone control_create_clone_of control_create_clone_of_menu control_delete_this_clone '+
 'motion_movesteps motion_turnright motion_turnleft motion_gotoxy motion_goto motion_goto_menu motion_glideto motion_glideto_menu motion_glidesecstoxy motion_pointindirection motion_pointtowards motion_pointtowards_menu motion_changexby motion_setx motion_changeyby motion_sety motion_ifonedgebounce motion_setrotationstyle motion_xposition motion_yposition motion_direction '+
 'looks_say looks_sayforsecs looks_think looks_thinkforsecs looks_switchcostumeto looks_costume looks_nextcostume looks_switchbackdropto looks_backdrops looks_nextbackdrop looks_changesizeby looks_setsizeto looks_show looks_hide looks_size looks_costumenumbername looks_backdropnumbername looks_changeeffectby looks_seteffectto looks_cleargraphiceffects looks_gotofrontback looks_goforwardbackwardlayers '+
 'sound_play sound_playuntildone sound_sounds_menu sound_stopallsounds sound_changevolumeby sound_setvolumeto sound_volume '+
 'sensing_touchingobject sensing_touchingobjectmenu sensing_distanceto sensing_distancetomenu sensing_keypressed sensing_keyoptions sensing_mousedown sensing_mousex sensing_mousey sensing_timer sensing_resettimer sensing_of sensing_of_object_menu '+
 'operator_add operator_subtract operator_multiply operator_divide operator_random operator_gt operator_lt operator_equals operator_and operator_or operator_not operator_join operator_letter_of operator_length operator_contains operator_mod operator_round operator_mathop '+
 'data_variable data_setvariableto data_changevariableby data_showvariable data_hidevariable data_addtolist data_deleteoflist data_deletealloflist data_insertatlist data_replaceitemoflist data_itemoflist data_itemnumoflist data_lengthoflist data_listcontainsitem data_showlist data_hidelist '+
 'procedures_definition procedures_prototype procedures_call argument_reporter_string_number argument_reporter_boolean').split(' '));
const scratchPen=new Set(('pen_clear pen_stamp pen_penDown pen_penUp pen_setPenColorToColor pen_changePenColorParamBy pen_setPenColorParamTo pen_menu_colorParam pen_changePenSizeBy pen_setPenSizeTo').split(' '));

/**
 * @typedef {'sprite3'|'hikkaku-ts'|'rustlaser-ts'} ModLanguage
 * @typedef {{id:string,name:string,language:ModLanguage,bytes:ArrayBuffer}} ModSource
 */

// Copy exactly the selected source bytes. Only the explicit choice can
// distinguish the two .ts formats. No parsing TypeScript through eval/import.
export async function readModSource(language,file,id,{rejectUnsupported=true}={}){
 const spec=Object.hasOwn(MOD_SOURCE_FORMATS,language)?MOD_SOURCE_FORMATS[language]:null;
 if(!spec||!validId(id)||!fileName(file?.name)||!file.name.toLowerCase().endsWith(spec.suffix))throw Error('Modの形式とファイルを確認してください。');
 if(!Number.isSafeInteger(file.size)||!file.size||file.size>spec.max)throw Error('Modファイルのサイズが上限を超えています。');
 const bytes=await file.arrayBuffer();
 if(!(bytes instanceof ArrayBuffer)||bytes.byteLength!==file.size)throw Error('Modファイルを読み込めませんでした。');
 const source={id,name:file.name,language,bytes};
 const inspection=await inspectModSource(source);
 if(inspection.runtime==='rejected'&&rejectUnsupported)throw Error(inspection.error);
 // Runtime-only metadata for the editor UI; never part of the saved source.
 Object.defineProperty(source,'inspection',{value:inspection,enumerable:false,writable:false});
 return source;
}

export function validateModSourceSet(sources){
 if(!Array.isArray(sources)||sources.length>MOD_SOURCE_COUNT_LIMIT)throw Error('Modの件数が上限を超えています。');
 const ids=new Set();let size=0;
 for(const row of sources){
  const spec=Object.hasOwn(MOD_SOURCE_FORMATS,row?.language)?MOD_SOURCE_FORMATS[row.language]:null;
  if(!spec||!validId(row.id)||ids.has(row.id)||!fileName(row.name)||!row.name.toLowerCase().endsWith(spec.suffix)||
    !(row.bytes instanceof ArrayBuffer)||!row.bytes.byteLength||row.bytes.byteLength>spec.max)throw Error('保存するMod原本が不正です。');
  ids.add(row.id);size+=row.bytes.byteLength;
  if(size>MOD_SOURCE_TOTAL_LIMIT)throw Error('Mod原本の合計サイズが上限を超えています。');
 }
 return sources;
}

function spriteAssets(sprite){
 const costumes=sprite.costumes,sounds=sprite.sounds;
 if(!Array.isArray(costumes)||!costumes.length||!Array.isArray(sounds)||costumes.length+sounds.length>512)throw Error('Sprite3の素材一覧が不正です。');
 const members=new Set();
 for(const [rows,formats] of [[costumes,costumeFormats],[sounds,soundFormats]])for(const row of rows){
  const name=row?.md5ext??(row?.assetId+'.'+row?.dataFormat);
  if(!memberPattern.test(name)||!formats.test(name.split('.').at(-1)))throw Error('Sprite3の素材名が不正です。');
  members.add(name);
 }
 return members;
}

async function readSprite(source){
 const file=new File([source.bytes],source.name);
 let sprite;
 try{sprite=JSON.parse(await projectText(file));}
 catch{throw Error('Sprite3の sprite.json を読み込めませんでした。');}
 if(!object(sprite)||sprite.isStage!==false||!fileName(sprite.name)||!object(sprite.blocks)||Array.isArray(sprite.targets))
  throw Error('Sprite3のスプライトデータが不正です。');
 const entries=Object.values(sprite.blocks);
 if(entries.length>20000)throw Error('Sprite3のブロック数が上限を超えています。');
 const opcodes=new Set(),unsupported=new Set(),extensions=new Set();
 for(const block of entries){
  if(Array.isArray(block)){
   // Primitive data references can be stored outside a block's inputs.
   if(![4,5,6,7,8,9,10,11,12,13].includes(block[0]))unsupported.add('primitive');
   continue;
  }
  if(!object(block)||typeof block.opcode!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,100}$/.test(block.opcode))throw Error('Sprite3のブロックが不正です。');
  opcodes.add(block.opcode);
  if(scratchPen.has(block.opcode))extensions.add('pen');
  else if(!scratchCore.has(block.opcode))unsupported.add(block.opcode);
 }
 return {file,sprite,opcodes:[...opcodes].sort(),unsupported:[...unsupported].sort(),extensions:[...extensions],members:spriteAssets(sprite)};
}

function decodeTypeScript(source){
 try{
  const text=decoder.decode(source.bytes);
  if(!text.trim())throw Error();
  return text;
 }catch{throw Error('ModのTypeScriptファイルをUTF-8として読み込めません。');}
}

function compileTypeScript(source){
 // A UTF-8 BOM is common in editor files; the stored bytes stay untouched.
 const text=decodeTypeScript(source).replace(/^\uFEFF/,'');
 const parsed=parseModTypeScript(source.language,text);
 if(source.language==='hikkaku-ts'){
  const sprite=buildHikkakuSprite(parsed);
  const program=compileScratchTarget(sprite);
  return {language:source.language,kind:'blocks',text,parsed,sprite,program};
 }
 return {language:source.language,kind:'api',text,parsed};
}

/**
 * Compile a stored Mod source through the safe validation boundary.
 * @returns {{language:string,kind:'blocks'|'api',text?:string,parsed?:object,sprite?:object,program?:object}}
 */
export async function compileModSource(source){
 validateModSourceSet([source]);
 if(source.language==='sprite3'){
  const {sprite}=await readSprite(source);
  const program=compileScratchTarget(sprite);
  return {language:'sprite3',kind:'blocks',sprite,program};
 }
 return compileTypeScript(source);
}

export async function inspectModSource(source){
 validateModSourceSet([source]);
 if(source.language!=='sprite3'){
  try{
   const compiled=compileTypeScript(source);
   return {runtime:'limited-sandbox',scratchExport:compiled.language==='hikkaku-ts'?'compiled-blocks':'unsupported-language',
    imports:compiled.parsed.imports.map(({local,module,imported,namespace})=>({local,module,imported,namespace}))};
  }catch(error){
   if(!(error instanceof ModError))throw error;
   return {runtime:'rejected',error:error.message};
  }
 }
 const {sprite,opcodes,unsupported,extensions,members}=await readSprite(source);
 let runtime='limited-sandbox',runtimeError=null;
 try{compileScratchTarget(sprite);}
 catch(error){if(!(error instanceof ModError))throw error;runtime='unsupported-blocks';runtimeError=error.message;}
 return {runtime,runtimeError,name:sprite.name,scratchExport:unsupported.length?'unsupported-blocks':'check-assets',
  opcodes,unsupported,extensions,assets:[...members]};
}

// A raw .ts file never enters an SB3. Hikkaku TypeScript is lowered to
// validated Scratch-shaped blocks; the dedicated API has no Scratch equivalent.
export async function buildScratchModCandidate(source){
 validateModSourceSet([source]);
 if(source.language==='rustlaser-ts')return {status:'unsupported-language'};
 if(source.language==='hikkaku-ts'){
  let compiled;
  try{compiled=compileTypeScript(source);}
  catch(error){if(!(error instanceof ModError))throw error;return {status:'rejected',message:error.message};}
  const lower=compiled.program;
  const outside=[...lower.opcodes].filter(op=>!scratchCore.has(op)&&!scratchPen.has(op));
  if(outside.length)return {status:'unsupported-blocks',blocks:outside.sort()};
  const extensions=[...lower.opcodes].some(op=>scratchPen.has(op))?['pen']:[];
  return {status:'compiled',target:compiled.sprite,opcodes:[...lower.opcodes].sort(),extensions,assets:[]};
 }
 const {file,sprite,unsupported,extensions,members}=await readSprite(source);
 if(unsupported.length)return {status:'unsupported-blocks',blocks:unsupported};
 const assets=[];let size=0;
 for(const name of members){
  const member=await readScratchSpriteAsset(file,name);
  if(!member?.size)return {status:'missing-asset',name};
  size+=member.size;
  if(size>MOD_SOURCE_TOTAL_LIMIT)throw Error('Sprite3の展開済み素材のサイズが上限を超えています。');
  assets.push({name,bytes:new Uint8Array(await member.arrayBuffer())});
 }
 // This checks container/known operations only. SB3 composition must still
 // resolve/rebase global references and fail on sprite name or ID collisions.
 return {status:'candidate',target:sprite,assets,extensions};
}
