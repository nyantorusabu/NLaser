// Dedicated published relay only; a preview must not quietly fall back to Trampoline.
import {createHash} from 'node:crypto';
import {writeFile,readFile,stat} from 'node:fs/promises';
const originalDigest='7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68';
const original='https://ne-api.nyaitter.jp/api/relay/scratch/projects/388537072';
const max=20*1024*1024;
const target=process.argv[2],pinned=process.env.NE_RELASER_REFERENCE_FILE;
if(!target)throw Error('A fresh destination is required');
let bytes;
if(pinned){
 const s=await stat(pinned);if(!s.isFile()||s.size>max)throw Error('Invalid approved source');
 bytes=await readFile(pinned);
}else{
 const r=await fetch(original,{redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(30000),headers:{accept:'application/json'}});
 if(!r.ok||!r.body||!/application\/json/i.test(r.headers.get('content-type')??''))throw Error('Authorized pinned Ne:Server reference unavailable');
 const reader=r.body.getReader();let total=0;const chunks=[];
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;
   if((total+=value.length)>max){void reader.cancel();throw Error('Reference too large');}chunks.push(value);
  }
 }finally{reader.releaseLock();}
 bytes=Buffer.concat(chunks,total);
}
if(createHash('sha256').update(bytes).digest('hex')!==originalDigest)throw Error('Reference is not the reviewed original revision');
await writeFile(target,bytes,{flag:'wx',mode:0o600});
