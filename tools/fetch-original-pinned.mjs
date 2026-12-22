// Prefer the published Ne:Server relay. When that relay is unreachable, fall back
// to the official public Scratch source (Trampoline token -> projects.scratch.mit.edu).
// Both paths must yield the exact reviewed revision digest below.
import {createHash} from 'node:crypto';
import {writeFile,readFile,stat} from 'node:fs/promises';
const originalDigest='7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68';
const original='https://ne-api.nyaitter.jp/api/relay/scratch/projects/388537072';
const trampoline='https://trampoline.turbowarp.org/api/projects/388537072';
const scratch='https://projects.scratch.mit.edu/388537072';
const max=20*1024*1024;
const target=process.argv[2],pinned=process.env.NE_RELASER_REFERENCE_FILE;
if(!target)throw Error('A fresh destination is required');

async function readBounded(r,allowedType){
 if(!r.ok||!r.body||!allowedType.test(r.headers.get('content-type')??''))throw Error(`Reference unavailable (${r.status})`);
 const reader=r.body.getReader();let total=0;const chunks=[];
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;
   if((total+=value.length)>max){void reader.cancel();throw Error('Reference too large');}chunks.push(value);
  }
 }finally{reader.releaseLock();}
 return Buffer.concat(chunks,total);
}

async function fromRelay(){
 const r=await fetch(original,{redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(30000),headers:{accept:'application/json'}});
 return readBounded(r,/application\/json/i);
}

async function fromPublicScratch(){
 const meta=await fetch(trampoline,{redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000),headers:{accept:'application/json'}});
 if(!meta.ok)throw Error(`Trampoline unavailable (${meta.status})`);
 const token=(await meta.json())?.project_token;
 if(typeof token!=='string'||!token)throw Error('Public project token unavailable');
 const r=await fetch(`${scratch}?token=${encodeURIComponent(token)}`,{redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(45000),headers:{accept:'application/json'}});
 return readBounded(r,/application\/(json|octet-stream)/i);
}

let bytes;
if(pinned){
 const s=await stat(pinned);if(!s.isFile()||s.size>max)throw Error('Invalid approved source');
 bytes=await readFile(pinned);
}else{
 try{
  bytes=await fromRelay();
 }catch(relayError){
  console.error(`Pinned Ne:Server relay unavailable (${relayError.cause?.code??relayError.message}); fetching the reviewed original from public Scratch`);
  bytes=await fromPublicScratch();
 }
}
if(createHash('sha256').update(bytes).digest('hex')!==originalDigest)throw Error('Reference is not the reviewed original revision');
await writeFile(target,bytes,{flag:'wx',mode:0o600});
