import {deflateRawSync} from 'node:zlib';

export const wavA='1234567890abcdef1234567890abcdef.wav';
export const wavB='2234567890abcdef1234567890abcdef.wav';
export const invalid='3234567890abcdef1234567890abcdef.wav';

export function chartProject({legacy=false}={}){
  const rows=['#pack:Same title/120/140','*EASY/3','1/1/0/1/null','24/4/0/1/null',
    '#other:Same title/120/140','*EASY/3','1/2/0/1/null','24/4/0/1/null',
    '#Broken/120/0','*EASY/3','1/2/0/1/null'];
  const sounds=[{name:'pack:Same title',md5ext:wavA},{name:'other:Same title',md5ext:wavB},
    {name:'Broken',md5ext:'../'+invalid}];
  return legacy ? {targets:[
    {isStage:true},{name:'main',lists:{a:['songsdata',rows]},variables:{a:['Editor-TIM','']},sounds},
  ]} : {targets:[
    {isStage:true,lists:{a:['譜面データ/charts',rows]}},
    {name:'main',sounds:[{name:'pack:Same title',md5ext:wavB},{name:'Broken',md5ext:invalid}]},
    {name:'MUSIC',sounds},{name:'MOD-ref',blocks:{a:{opcode:'dummy_never_exec'}}},
  ]};
}

export function scratchZip(entries){
  const local=[], directory=[];
  let offset=0, dirLen=0;
  for(const {name,bytes,method=0,rawLength=bytes.length} of entries){
    const filename=Buffer.from(name), data=method===8?deflateRawSync(bytes):bytes;
    const l=Buffer.alloc(30), d=Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50,0);l.writeUInt16LE(20,4);l.writeUInt16LE(method,8);
    l.writeUInt32LE(data.length,18);l.writeUInt32LE(rawLength,22);l.writeUInt16LE(filename.length,26);
    d.writeUInt32LE(0x02014b50,0);d.writeUInt16LE(20,4);d.writeUInt16LE(20,6);d.writeUInt16LE(method,10);
    d.writeUInt32LE(data.length,20);d.writeUInt32LE(rawLength,24);d.writeUInt16LE(filename.length,28);
    d.writeUInt32LE(offset,42);
    local.push(l,filename,data);offset+=l.length+filename.length+data.length;
    directory.push(d,filename);dirLen+=d.length+filename.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(dirLen,12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,...directory,end]);
}

export const manifest=(legacy=false)=>({name:'project.json',bytes:Buffer.from(JSON.stringify(chartProject({legacy}))),method:8});

export function beatmapFixture(name,project){
  const bytes=typeof project==='string'||Buffer.isBuffer(project)?Buffer.from(project):Buffer.from(JSON.stringify(project));
  return {name:name.replace(/\.json$/i,'.sb3'),mimeType:'application/zip',
    buffer:scratchZip([{name:'project.json',bytes}])};
}

export function beatmapFixtureBlob(name,project){
  const file=beatmapFixture(name,project);
  return Object.assign(new Blob([file.buffer]),{name:file.name});
}
