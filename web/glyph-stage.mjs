import originalGlyphs from './original-glyphs.mjs';
import {readScratchGlyph} from './charts.mjs';
const own=(o,k)=>o!=null&&Object.hasOwn(o,k);
const observers=new Set(), cache=new Map(), uniformTextContexts=new WeakSet();
// Native Full can reflow or uniformly fit labels, never squeeze one axis.
export function setStageTextMode(ctx,mode){
 if(mode==='native')uniformTextContexts.add(ctx);else uniformTextContexts.delete(ctx);
}
const MAX_GLYPHS=128, MAX_PNG=32*1024;
let atlas=null, loading, assetGeneration=0;
let active={entries:new Map(),kind:'none'};
function repaint(){for(const f of observers)f();}
export function onGlyphAssets(f){observers.add(f);}
export function loadGlyphAssets(){
 if(typeof globalThis.Image!=='function')return Promise.resolve(true);
 return loading??=new Promise(resolve=>{
  const img=new Image();img.onload=()=>{atlas=img;resolve(true);repaint();};img.onerror=()=>resolve(false);
  img.src=new URL('./original-art/font.png',import.meta.url).href;
 });
}
export function importedGlyphsFrom(project){
 const source=project?.targets?.find(t=>t?.name==='main');
 return (Array.isArray(source?.costumes)?source.costumes:[]).slice(0,3500)
  .filter(c=>typeof c?.name==='string'&&Array.from(c.name).length===1&&
   /^[0-9a-f]{32}\.png$/.test(c.md5ext??'')&& !own(originalGlyphs,c.name))
  .map(c=>[c.name,c.md5ext,Number.isFinite(c.rotationCenterX)?c.rotationCenterX:null,Number.isFinite(c.rotationCenterY)?c.rotationCenterY:null]);
}
export function setImportedGlyphs(entries=[],{kind='none',archive,read}={}){
 const source=kind==='stored'&&typeof read==='function'||kind==='sb3'&&typeof archive==='function'?kind:'none';
 for(const key of cache.keys())if(!key.startsWith('atlas|'))cache.delete(key);
 active={entries:new Map(source==='none'?[]:(Array.isArray(entries)?entries:[]).slice(0,3500)
  .filter(x=>Array.isArray(x)&&x.length===4&&typeof x[0]==='string'&&Array.from(x[0]).length===1&&/^[0-9a-f]{32}\.png$/.test(x[1]))
  .map(x=>[x[0],x])),kind:source,archive,read,requested:new Map(),generation:++assetGeneration};
 repaint();
}
export function glyphSource(char,imports=active.entries){
 if(own(originalGlyphs,char))return 'original';
 return imports.has(char)?'imported':'font';
}
export function pngGlyphDimensions(bytes){
 if(bytes.byteLength<24||bytes.byteLength>MAX_PNG)return null;
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a||v.getUint32(8)!==13||v.getUint32(12)!==0x49484452)return null;
 const w=v.getUint32(16),h=v.getUint32(20);
 if(w>0&&w<=64&&h>0&&h<=64)return {w,h};
 // Scratch's single-character costumes can be wordmarks (e.g. 344×44).
 // Keep the common glyph bound and admit only bounded horizontal bitmaps
 // beyond it, before allocating an Image or a drawing buffer.
 return w>64&&w<=512&&h>=8&&h<=128&&w*h<=32768&&w<=16*h?{w,h}:null;
}
async function getLocalGlyph(scope,id){
 // One browser-storage read, one Blob-local directory index, and only the requested PNG bytes.
 const file=await (scope.archivePromise??=Promise.resolve().then(scope.archive));
 if(active!==scope||!file)return null;
 const entry=await readScratchGlyph(file,id);
 if(active!==scope||!entry)return null;
 const bytes=new Uint8Array(await entry.arrayBuffer());
 const dimensions=pngGlyphDimensions(bytes);
 if(!dimensions)return null;
 return {blob:new Blob([bytes],{type:'image/png'}),...dimensions};
}
async function getStoredGlyph(scope,id){
 const files=await (scope.filesPromise??=Promise.resolve().then(scope.read));
 if(active!==scope)return null;
 const buffer=files?.get(id);
 if(!(buffer instanceof ArrayBuffer))return null;
 const dimensions=pngGlyphDimensions(new Uint8Array(buffer));
 return dimensions?{blob:new Blob([buffer],{type:'image/png'}),...dimensions}:null;
}
function importedGlyph(char){
 const scope=active;
 if(typeof globalThis.Image!=='function'||!scope.entries.has(char))return null;
 if(!scope.requested.has(char)){
  if(scope.requested.size>=(scope.kind==='stored'?MAX_GLYPHS*2:MAX_GLYPHS))return null;
  scope.requested.set(char,null);
  const [,id,cx,cy]=scope.entries.get(char);
  // Drawing never contacts Scratch, including when an older pack is missing its prepared bytes.
  const request=scope.kind==='sb3'?getLocalGlyph(scope,id):getStoredGlyph(scope,id);
  request.then(data=>{
   if(active!==scope||!data)return;
   const {blob,w,h}=data,image=new Image(),url=URL.createObjectURL(blob);
   image.onload=()=>{
    URL.revokeObjectURL(url);
    if(active!==scope||image.naturalWidth!==w||image.naturalHeight!==h)return;
    const wide=w>64;
    const unit=Math.max(1,w/(wide?96:7),h/7),bitmap=document.createElement('canvas');
    bitmap.width=Math.max(1,Math.round(w/unit));bitmap.height=Math.max(1,Math.round(h/unit));
    const c=bitmap.getContext('2d');c.imageSmoothingEnabled=false;c.drawImage(image,0,0,bitmap.width,bitmap.height);
    const pivotX=(Number.isFinite(cx)?cx:w/2)/unit;
    const pivotY=(Number.isFinite(cy)?cy:h/2)/unit;
    scope.requested.set(char,{image:bitmap,key:scope.generation+':'+char,advance:wide?bitmap.width:8,
     data:[0,0,bitmap.width,bitmap.height,Math.max(-7,Math.min(wide?bitmap.width+7:14,pivotX)),
      Math.max(-7,Math.min(14,pivotY))]});
    repaint();
   };
   image.onerror=()=>URL.revokeObjectURL(url);image.src=url;
  }).catch(()=>{});
 }
 return scope.requested.get(char);
}
function tint(image,color,key){
 const id=key+'|'+color;
 if(!cache.has(id)){
  if(cache.size>=64)cache.delete(cache.keys().next().value);
  const c=document.createElement('canvas');
  c.width=image.naturalWidth??image.width;c.height=image.naturalHeight??image.height;
  const cx=c.getContext('2d');cx.drawImage(image,0,0);
  cx.globalCompositeOperation='source-in';cx.fillStyle=color;cx.fillRect(0,0,c.width,c.height);cache.set(id,c);
 }
 return cache.get(id);
}
// Re:LASER drawTEXT: left alignment anchors the first costume centre, not
// the left edge, with an advance of 0.15 units per percent of Scratch size.
export function drawScratchText(ctx,value,x,y,percent,room,align='left',color='#fff'){
 const advance=.15*percent;
 drawStageText(ctx,value,align==='left'?x-advance/2:x,y,advance,room,align,color);
}
export function drawStageText(ctx,value,x,y,size,max,align='left',color='#fff'){
 if(!value||max<=0)return;
 const text=String(value),uniform=uniformTextContexts.has(ctx);
 if(typeof ctx.drawImage!=='function'||typeof ctx.scale!=='function'){
  ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='middle';
  ctx.font=`${size}px MenuJapanese, Noto, monospace`;
  if(uniform&&typeof ctx.measureText==='function'){
   ctx.font=`${size*Math.min(1,max/ctx.measureText(text).width)}px MenuJapanese, Noto, monospace`;
   ctx.fillText(text,x,y);
  }else ctx.fillText(text,x,y,max);
  return;
 }
 ctx.save();
 const scale=size/8;
 ctx.font=`${size}px MenuJapanese, "Noto Sans JP", "Noto Sans", monospace`;
 const letters=Array.from(text,char=>{
  const source=glyphSource(char);
  const imported=source==='imported'?importedGlyph(char):null;
  if(imported)return {char,source,imported,advance:Math.max(size,imported.advance*scale)};
  if(source==='original')return {char,source,imported,advance:size};
  // No pixel glyph for this char (e.g. ㋜ in ㋜責任集合体): it is drawn
  // from the system font, so it takes its measured width. Forcing it into
  // the pixel advance with a fillText maxWidth crushes any fallback glyph
  // wider than one advance, next to pixel kanji that are never squeezed.
  const measured=typeof ctx.measureText==='function'?ctx.measureText(char):null;
  const width=measured&&typeof measured.width==='number'?measured.width:size;
  return {char,source,imported,advance:Math.max(size,width)};
 });
 const span=letters.reduce((width,letter)=>width+letter.advance,0);
 const fit=Math.min(1,max/span);
 ctx.translate(x,y);ctx.scale(fit,uniform?fit:1);ctx.imageSmoothingEnabled=false;
 let p=align==='center'?-span/2:align==='right'?-span:0;
 ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
 for(const {char,source,imported:importedData,advance} of letters){
  if(char!==' '&&char!=='　'){
   const entry=source==='original'?originalGlyphs[char]:importedData?.data;
   const image=source==='original'?atlas:importedData?.image;
   if(entry&&image){
    const [sx,sy,w,h,pivotX,pivotY]=entry;
    ctx.drawImage(tint(image,color,source==='original'?'atlas':importedData.key),sx,sy,w,h,
     p+advance/2-pivotX*scale,-pivotY*scale,w*scale,h*scale);
   }else if(uniform)ctx.fillText(char,p+advance/2,0);
   else ctx.fillText(char,p+advance/2,0,advance);
  }
  p+=advance;
 }
 ctx.restore();
}
