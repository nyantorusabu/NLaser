import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync,existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {test} from 'node:test';

const root=fileURLToPath(new URL('../',import.meta.url));
const wasm=join(root,'web-dist/rustlaser.wasm');
test('ranked build option is explicit; old root and new subpath keep their actual asset routing',{skip:!existsSync(wasm)},async t=>{
 const folder=mkdtempSync(join(tmpdir(),'ne-ranked-mount-'));
 t.after(()=>rmSync(folder,{recursive:true,force:true}));
 for(const name of ['web-dist','worker','tools','package.json'])cpSync(join(root,name),join(folder,name),{recursive:true});
 const run=(script,args,enable)=>execFileSync(process.execPath,[script,...args],{cwd:folder,
   env:{...process.env,NE013_RANKED_SCORE_ENABLE:enable},stdio:'pipe'});
 const digest=createHash('sha256').update(readFileSync(wasm)).digest('hex');
 for(const value of ['1','0']){
  run('tools/ranked-score-build.mjs',[],value);
  run('tools/package.mjs',['--game-mount'],value);
  const compiled=pathToFileURL(join(folder,'dist/server/index.js')).href;
  const {default:game,createNe013Handler}=await import(compiled+'?switch='+value);
  const app='https://game.nyaitter.jp',old='https://013.nyaitter.jp';
  const get=(origin,path,deployer=game)=>deployer.fetch(new Request(origin+path));
  const html=await get(app,'/play/013/');
  assert.equal(html.status,200);assert.ok((await html.text()).includes('./main.mjs'));
  for(const f of ['main.mjs','app.mjs','ranked-score-policy.mjs','profile-migration.mjs','package-migration.mjs']){
   assert.equal((await get(app,'/play/013/'+f)).status,200,f);
  }
  const actualWasm=await get(app,'/play/013/rustlaser.wasm');
  assert.equal(createHash('sha256').update(Buffer.from(await actualWasm.arrayBuffer())).digest('hex'),digest);
  const settings=await (await get(app,'/play/013/ranked-score-settings.mjs')).text();
  assert.ok(settings.includes('rankedScoresEnabled='+(value==='1')+';'));
  assert.equal((await get(app,'/ranked-score-policy.mjs')).status,404);
  assert.equal((await get(old,'/main.mjs',createNe013Handler({}))).status,200);
  assert.equal((await get(old,'/play/013/',createNe013Handler({}))).status,404);
 }
 assert.throws(()=>run('tools/ranked-score-build.mjs',[],'https://unapproved.invalid'),/NE013_RANKED_SCORE_ENABLE must be 0/);
});
