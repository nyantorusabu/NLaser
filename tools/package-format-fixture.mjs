import {deflateRawSync} from 'node:zlib';
import {crc32} from '../web/beatmap-archive.mjs';

// Tests exercise stored/DEFLATE ZIPs, with and without standard data descriptors.
export function packageZipFixture(rows){
 const local=[],index=[];
 let pos=0,dirSize=0;
 for(const {name,body,compress=false,descriptor=false,utf8=true,declaredSize,crc} of rows){
  const key=typeof name==='string'?Buffer.from(name):name;
  const bytes=compress?deflateRawSync(body):body;
  const flags=(utf8?2048:0)|(descriptor?8:0),size=declaredSize??body.length;
  const check=crc??crc32(body),method=compress?8:0;
  const raw=Buffer.alloc(30),central=Buffer.alloc(46),footer=descriptor?Buffer.alloc(16):Buffer.alloc(0);
  raw.writeUInt32LE(0x04034b50,0);raw.writeUInt16LE(20,4);raw.writeUInt16LE(flags,6);raw.writeUInt16LE(method,8);
  if(!descriptor){raw.writeUInt32LE(check,14);raw.writeUInt32LE(bytes.length,18);raw.writeUInt32LE(size,22);}
  raw.writeUInt16LE(key.length,26);
  if(descriptor){
   footer.writeUInt32LE(0x08074b50);footer.writeUInt32LE(check,4);
   footer.writeUInt32LE(bytes.length,8);footer.writeUInt32LE(size,12);
  }
  central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);
  central.writeUInt16LE(flags,8);central.writeUInt16LE(method,10);central.writeUInt32LE(check,16);
  central.writeUInt32LE(bytes.length,20);central.writeUInt32LE(size,24);central.writeUInt16LE(key.length,28);
  central.writeUInt32LE(pos,42);
  local.push(raw,key,bytes,footer);index.push(central,key);
  pos+=raw.length+key.length+bytes.length+footer.length;dirSize+=central.length+key.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(rows.length,8);end.writeUInt16LE(rows.length,10);
 end.writeUInt32LE(dirSize,12);end.writeUInt32LE(pos,16);
 return Buffer.concat([...local,...index,end]);
}
