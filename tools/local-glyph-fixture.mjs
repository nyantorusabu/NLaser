import {deflateSync,crc32} from 'node:zlib';
import {scratchZip} from './sb3-audio-fixture.mjs';

export const glyphA='aa'.repeat(16)+'.png';
export const glyphB='bb'.repeat(16)+'.png';
export const original='cc'.repeat(16)+'.png';
export const missing='dd'.repeat(16)+'.png';
export const huge='ee'.repeat(16)+'.png';

function chunk(tag,bytes){
 const kind=Buffer.from(tag), size=Buffer.alloc(4),crc=Buffer.alloc(4);
 size.writeUInt32BE(bytes.length);
 crc.writeUInt32BE(crc32(Buffer.concat([kind,bytes])));
 return Buffer.concat([size,kind,bytes,crc]);
}
export function glyphPng(side='left',w=7,h=7){
 const head=Buffer.alloc(13);
 head.writeUInt32BE(w,0);head.writeUInt32BE(h,4);head[8]=8;head[9]=6;
 const bytes=Buffer.alloc((w*4+1)*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*(w*4+1)+1+x*4;
  const opaque=(side==='left'?x<2:x>=w-2);
  bytes[i+3]=opaque?255:0;
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),
  chunk('IDAT',deflateSync(bytes)),chunk('IEND',Buffer.alloc(0))]);
}
export function glyphProject(){
 const costumes=[['猫',glyphA],['雪',glyphB],['★',original],['☃',missing],['空',huge]].map(([name,md5ext])=>
  ({name,md5ext,rotationCenterX:3.5,rotationCenterY:3.5}));
 return {targets:[
  {isStage:true,lists:{a:['譜面データ/charts',['#猫雪★☃空/120/0','*EASY/3','1/1/0/1/null']]}},
  {name:'main',costumes},
 ]};
}
export function glyphSb3(side){
 return scratchZip([
  {name:'project.json',bytes:Buffer.from(JSON.stringify(glyphProject())),method:8},
  {name:glyphA,bytes:glyphPng(side),method:8},
  {name:glyphB,bytes:glyphPng(side),method:0},
  {name:original,bytes:glyphPng(side)},
  {name:huge,bytes:glyphPng(side,65,1)},
 ]);
}
