import {assetName,bytesOf,storedZip} from './beatmap-archive.mjs';
import {writeNativeMap} from './native-map.mjs';
import {parseRows,projectText,readScratchExportMember} from './charts.mjs';

// Scratch asset naming uses MD5 identifiers. This routine is just for byte-for-byte archive interoperability.
const shifts=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
const constants=Int32Array.from({length:64},(_,i)=>Math.floor(Math.abs(Math.sin(i+1))*0x100000000));
export function scratchAssetDigest(bytes){
 let A=0x67452301,B=0xefcdab89,C=0x98badcfe,D=0x10325476;
 const scratch=new Uint8Array(64),view=new DataView(scratch.buffer);
 const length=bytes.byteLength,full=Math.floor(length/64);
 const block=(b,start)=>{
  let a=A,c=C,d=D,x=B;
  for(let i=0;i<64;i++){
   const group=i>>>4;
   const fn=group===0?(x&c)|(~x&d):group===1?(d&x)|(~d&c):group===2?x^c^d:c^(x|~d);
   const pos=group===0?i:group===1?(5*i+1)%16:group===2?(3*i+5)%16:(7*i)%16;
   const add=(a+fn+constants[i]+b.getInt32(start+pos*4,true))|0,s=shifts[group*4+i%4];
   a=d;d=c;c=x;x=(x+((add<<s)|(add>>>(32-s))))|0;
  }
  A=(A+a)|0;B=(B+x)|0;C=(C+c)|0;D=(D+d)|0;
 };
 const input=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 for(let i=0;i<full;i++)block(input,i*64);
 const tail=length%64;
 scratch.set(bytes.subarray(full*64));scratch[tail]=128;
 if(tail>55){block(view,0);scratch.fill(0);}
 view.setUint32(56,(length*8)>>>0,true);view.setUint32(60,Math.floor(length/0x20000000),true);block(view,0);
 [A,B,C,D].forEach((n,i)=>view.setInt32(i*4,n,true));
 return Array.from(scratch.subarray(0,16),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function recordingFormat(bytes){
 if(bytes.length>=44&&bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&
  bytes[8]===87&&bytes[9]===65&&bytes[10]===86&&bytes[11]===69)return 'wav';
 if(bytes.length>=4&&(bytes[0]===73&&bytes[1]===68&&bytes[2]===51||bytes[0]===255&&(bytes[1]&224)===224))return 'mp3';
 throw Error('書き出せる音源はWAVかMP3です。');
}
async function namedRecording(recording){
 if(!recording)return null;
 const bytes=await bytesOf(recording);
 const format=recordingFormat(bytes);
 return {id:scratchAssetDigest(bytes)+'.'+format,format,bytes};
}

// WAV carries exact sample counters; MP3 is decoded in the browser to fill Scratch's metadata.
async function readSoundMetadata(bytes){
 if(recordingFormat(bytes)==='wav'){
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let pos=12,rate=0,alignment=0,dataLength=0;
  while(pos+8<=bytes.length){
   const size=d.getUint32(pos+4,true),tag=d.getUint32(pos,false),body=pos+8;
   if(body+size>bytes.length)break;
   if(tag===0x666d7420&&size>=16){rate=d.getUint32(body+4,true);alignment=d.getUint16(body+12,true);}
   if(tag===0x64617461)dataLength=size;
   pos=body+size+(size%2);
  }
  if(rate&&alignment&&dataLength&&dataLength%alignment===0)return {rate,sampleCount:dataLength/alignment};
 }
 const Offline=globalThis.OfflineAudioContext??globalThis.webkitOfflineAudioContext;
 if(!Offline)throw Error('Scratch用の音源情報を確認できません。');
 let timer;
 try{
  const audio=await Promise.race([new Offline(1,1,44100).decodeAudioData(bytes.slice().buffer),
   new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Scratch用の音源を確認できませんでした。')),12000);})]);
  if(!audio.length)throw Error('Scratch用の音源が空です。');
  return {rate:audio.sampleRate,sampleCount:audio.length};
 }finally{clearTimeout(timer);}
}

export async function exportNativeChart({title,chart,recording,glyphs=[],readGlyph,mods=[],modSources=[]}){
 const files=new Map(),embeddedAudio=Object.create(null),bitmap=await namedRecording(recording);
 if(bitmap){files.set(bitmap.id,bitmap.bytes);embeddedAudio[chart.songRow]=bitmap.id;}
 for(const [,id] of glyphs){
  if(files.has(id))continue;
  const bytes=await readGlyph?.(id);
  if(!bytes)throw Error('フォント画像を同梱できません。元のBeatMapを確認してください。');
  files.set(id,bytes);
 }
 return writeNativeMap({title,charts:[chart],embeddedAudio,glyphs,mods,files,modSources});
}

const represented=new Set(['title','sortTitle','difficulty','sortDifficulty','level','bpm','offset','songRow','notes',
 'tempo','speed','colors','camera','guides','edges','missingLinks','modReferences']);
const noteFields=new Set(['beat','lane','height','width','id','links']);
const scalar=n=>typeof n==='number'&&Number.isFinite(n)?Object.is(n,-0)?'-0':String(n):n;
const safeCell=s=>{
 const value=scalar(s);
 if(typeof value!=='string'||value.length>4096||/[\/\r\n]/.test(value))throw Error('Scratch版ではスラッシュや改行を含む欄を表現できません。');
 return value;
};
const row=(...cells)=>cells.map(safeCell).join('/');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function scratchRowsFor(chart,{mods=[]}={}){
 if(mods.length||chart?.modReferences?.length)throw Error('Modが付いた譜面をScratch用に書き出すことはできません。');
 if(!chart||Object.keys(chart).some(k=>!represented.has(k))||
  !Array.isArray(chart.notes)||chart.notes.some(n=>Object.keys(n).some(k=>!noteFields.has(k))))
  throw Error('Scratch版にない譜面データが含まれています。.rlmapで保存してください。');
 if(chart.missingLinks)throw Error('参照先がないリンクはScratch用に再現できません。.rlmapで保存してください。');
 const label=chart.sortTitle??chart.title,difficulty=chart.sortDifficulty??chart.difficulty;
 const rows=[row('#'+label,chart.bpm,chart.offset),row('*'+difficulty,chart.level)];
 const ids=new Map();
 for(let i=0;i<chart.notes.length;i++){
  const note=chart.notes[i];
  if(ids.has(note.id))throw Error('重複ノーツ番号はScratch用に書き出せません。');
  ids.set(note.id,i+1);
 }
 for(const note of chart.notes){
  const links=note.links.map(id=>ids.get(id));
  if(links.includes(undefined))throw Error('参照先がないリンクはScratch用に再現できません。');
  rows.push(row(note.beat,note.lane,note.height,note.width,...(links.length?links:['null'])));
 }
 for(const [key,tag] of [['tempo','bpm'],['speed','spd'],['camera','cam'],['colors','col'],['guides','line']])
  for(const event of chart[key])rows.push(row(tag,...event));
 const output=parseRows(rows,{includeEmpty:true})[0];
 const roundTrip=output&&output.title===chart.title&&output.difficulty===chart.difficulty&&
  ['level','sortTitle','sortDifficulty','bpm','offset','edges','tempo','speed','colors','camera','guides'].every(k=>same(output[k],chart[k]))&&
  output.notes.length===chart.notes.length&&output.notes.every((n,i)=>{
   const before=chart.notes[i],values=['beat','lane','height','width'];
   return values.every(key=>Object.is(n[key],before[key]))&&same(n.links,before.links.map(id=>ids.get(id)));
  });
 if(!roundTrip)throw Error('Scratchへの変換で譜面が変わるため中止しました。.rlmapで保存してください。');
 return {rows,soundName:label};
}

// Trust only a pinned Re:LASER 2.17 template selected locally. No runtime is downloaded or bundled here.
// This is the exact UTF-8 manifest hash of public Scratch project 388537072 in the pinned source snapshot.
const templateSha='7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68';
async function pinnedTemplate(file){
 if(!file?.name?.toLowerCase().endsWith('.sb3'))throw Error('対応するRe:LASERの元.sb3を選んでください。');
 const data=await readScratchExportMember(file,'project.json',16*1024*1024);
 if(!data||!globalThis.crypto?.subtle)throw Error('Re:LASER元データを確認できません。');
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await data.arrayBuffer())),
  n=>n.toString(16).padStart(2,'0')).join('');
 if(digest!==templateSha)throw Error('未対応のRe:LASER原作バージョンです。.rlmapで保存してください。');
 return JSON.parse(await projectText(file));
}

// The reference template's charts and recordings are not redistributed. Use only approved artwork
// in the explicitly provided template and the editor's authorized recording/font attachments.
export async function exportScratchChart({chart,recording,glyphs=[],readGlyph,mods=[],modSources=[],template,approveTemplateArt=false}){
 if(modSources.length)throw Error('この譜面のModはScratch版に書き出せません。.rlmapで保存してください。');
 const {rows,soundName}=scratchRowsFor(chart,{mods});
 if(!template||!approveTemplateArt)throw Error('Scratch用には、再配布できる原作素材を含む対応元.sb3が必要です。');
 const project=await pinnedTemplate(template);
 // Stock chart-specific Mods must not leak into the exported chart.
 const removedMods=new Set(project.targets.filter(t=>!t.isStage&&/^MOD-/i.test(t.name??'')).map(t=>t.name));
 project.targets=project.targets.filter(t=>t.isStage||!removedMods.has(t.name));
 if(Array.isArray(project.monitors))project.monitors=project.monitors.filter(item=>!removedMods.has(item?.spriteName));
 const stage=project.targets.find(t=>t.isStage),
  main=project.targets.find(t=>t.name==='main'),music=project.targets.find(t=>t.name==='MUSIC');
 const chartList=Object.values(stage?.lists??{}).find(entry=>entry[0]==='譜面データ/charts');
 if(!chartList||!main||!music)throw Error('原作の譜面リストがありません。');
 chartList[1]=rows;
 const files=new Map();
 // Remove all template audio, not just MUSIC, since provenance may differ per recording.
 for(const target of project.targets)target.sounds=[];
 for(const [name,id,x,y] of glyphs){
  if(main.costumes.some(c=>c.name===name))continue; // original artwork always has precedence
  const input=await readGlyph?.(id);
  if(!input||!id.endsWith('.png'))throw Error('Scratch用のフォント画像を同梱できません。');
  const bytes=await bytesOf(input),idForScratch=scratchAssetDigest(bytes)+'.png';
  files.set(idForScratch,bytes);
  main.costumes.push({name,md5ext:idForScratch,assetId:idForScratch.slice(0,-4),dataFormat:'png',
   bitmapResolution:1,rotationCenterX:x??0,rotationCenterY:y??0});
 }
 const sound=await namedRecording(recording);
 if(sound){
  files.set(sound.id,sound.bytes);
  const sourceMeta=await readSoundMetadata(sound.bytes);
  music.sounds=[{name:soundName,md5ext:sound.id,assetId:sound.id.slice(0,-4),dataFormat:sound.format,...sourceMeta}];
 }
 const needed=new Set();
 for(const target of project.targets)for(const item of target.costumes??[]){
  const id=item.md5ext;
  if(!assetName.test(id)||!/[.](png|svg)$/.test(id))throw Error('Scratchの衣装データが不正です。');
  if(!files.has(id))needed.add(id);
 }
 const ids=[...needed],assets=new Array(ids.length);
 let cursor=0;
 await Promise.all(Array.from({length:Math.min(8,ids.length)},async()=>{
  while(cursor<ids.length){
   const index=cursor++,id=ids[index];
   const data=await readScratchExportMember(template,id,16*1024*1024);
   if(!data)throw Error('元.sb3に必要な衣装がありません。');
   const bytes=await bytesOf(data);
   if(scratchAssetDigest(bytes)!==id.slice(0,-4))throw Error('元.sb3の衣装データが不正です。');
   assets[index]=bytes;
  }
 }));
 for(let i=0;i<ids.length;i++)files.set(ids[i],assets[i]);
 return storedZip([['project.json',new TextEncoder().encode(JSON.stringify(project))],...files]);
}

export function downloadBeatMap(blob,title,extension){
 if(!['rlmap','sb3'].includes(extension))throw Error('未知の書き出し形式です。');
 const name=String(title).trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,140)||'Ne_Laser';
 const url=URL.createObjectURL(blob),link=document.createElement('a');
 link.href=url;link.download=name+'.'+extension;document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
