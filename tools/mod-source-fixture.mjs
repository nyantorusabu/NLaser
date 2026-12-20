import {crc32,deflateRawSync} from 'node:zlib';

export const imageKey='a'.repeat(32)+'.svg';
export const imageData=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><path d="M0 0h10v10H0z"/></svg>');
export function spriteFile({opcode='looks_show',asset=true}={}){
 const target={isStage:false,name:'MOD-fixture',variables:{},lists:{},broadcasts:{},comments:{},
  blocks:{hat:{opcode:'event_whenflagclicked',topLevel:true,next:'body',parent:null,inputs:{},fields:{}},
          body:{opcode,topLevel:false,next:null,parent:'hat',inputs:{},fields:{}}},
  costumes:[{name:'square',assetId:imageKey.slice(0,32),dataFormat:'svg',md5ext:imageKey,rotationCenterX:5,rotationCenterY:5}],
  sounds:[],currentCostume:0,layerOrder:1};
 const entries=[['sprite.json',Buffer.from(JSON.stringify(target))],...(asset?[[imageKey,imageData]]:[])];
 const chunks=[],directory=[];let offset=0;
 for(const [name,value] of entries){
  const key=Buffer.from(name),packed=deflateRawSync(value),local=Buffer.alloc(30),dir=Buffer.alloc(46),crc=crc32(value);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt32LE(crc,14);
  local.writeUInt32LE(packed.length,18);local.writeUInt32LE(value.length,22);local.writeUInt16LE(key.length,26);
  dir.writeUInt32LE(0x02014b50);dir.writeUInt16LE(20,4);dir.writeUInt16LE(20,6);dir.writeUInt16LE(8,10);dir.writeUInt32LE(crc,16);
  dir.writeUInt32LE(packed.length,20);dir.writeUInt32LE(value.length,24);dir.writeUInt16LE(key.length,28);dir.writeUInt32LE(offset,42);
  chunks.push(local,key,packed);directory.push(dir,key);offset+=local.length+key.length+packed.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
 end.writeUInt32LE(directory.reduce((sum,part)=>sum+part.length,0),12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...chunks,...directory,end]);
}
