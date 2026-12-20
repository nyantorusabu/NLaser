import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {sfxNames} from '../web/sfx.mjs';
const ids=[
 '72fb62c0fcbeef346412e506238c2a42',
 'f2c295e1d62ca8d6afbf006a5602f02a',
 'c6ccf794ecc8744372c32f404d75cb80',
];
const files=sfxNames.map((name,i)=>{
 const file=readFileSync(new URL('../web/game-sfx/'+name+'.wav',import.meta.url));
 if(createHash('md5').update(file).digest('hex')!==ids[i])throw Error('Unexpected game effect: '+name);
 return file;
});
const header=Buffer.alloc(4+4*files.length);
header.write('RSF1');
files.forEach((file,i)=>header.writeUInt32LE(file.length,4+4*i));
const dist=new URL('../web-dist/game-sfx/',import.meta.url);
mkdirSync(dist,{recursive:true});
writeFileSync(new URL('bank.rsf',dist),Buffer.concat([header,...files]));
writeFileSync(new URL('NOTICE.txt',dist),readFileSync(new URL('../web/game-sfx/NOTICE.txt',import.meta.url)));
