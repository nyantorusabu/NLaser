import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve, sep } from 'node:path';
import { once } from 'node:events';

const root=resolve(process.argv[2] ?? '');
const metadata=JSON.parse(await readFile(join(root,'ne-build.json'),'utf8'));
assert.match(metadata.commit,/^[0-9a-f]{40}$/);
const mime={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.wasm':'application/wasm'};
const srv=createServer(async(req,res)=>{
  try {
    const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
    let file=resolve(root,'.'+path);
    if(file!==root&&!file.startsWith(root+sep))throw Error('not found');
    if((await stat(file)).isDirectory())file=join(file,'index.html');
    const ext=file.slice(file.lastIndexOf('.'));
    res.writeHead(200,{'content-type':mime[ext]??'application/octet-stream'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
}).listen(0,'127.0.0.1');
await once(srv,'listening');
const origin='http://127.0.0.1:'+srv.address().port;
async function get(path){
  const response=await fetch(new URL(path,origin));
  assert.equal(response.status,200,path+' should return 200');
  return response;
}
try {
  for(const path of ['/','/play/013/']){
    const page=await get(path),html=await page.text();
    assert.match(html,/<title[^>]*>[^<]+/i);
    let n=0;
    for(const [,ref] of html.matchAll(/(?:src|href)=["']([^"']+\.(?:m?js|css))["']/ig)){
      const url=new URL(ref,new URL(path,origin));
      assert.equal(url.origin,origin);
      assert.ok(url.pathname.startsWith(path),'Asset escaped '+path+': '+ref);
      const asset=await get(url.pathname);
      assert.match(asset.headers.get('content-type'),ref.endsWith('.css')?/^text\/css/:/^text\/javascript/);
      await asset.arrayBuffer();n++;
    }
    assert.ok(n>=2,'expected stylesheet and JS for '+path);
  }
  const wasm=await get('/play/013/rustlaser.wasm');
  assert.match(wasm.headers.get('content-type'),/^application\/wasm/);
  assert.ok(WebAssembly.validate(await wasm.arrayBuffer()));
  await (await get('/play/013/api/original-catalogue')).json();
  assert.equal((await fetch(origin+'/api/hub/session')).status,404,'absence of a staged router must not return an HTML fake API');
  console.log('Hub root, /play/013/ static assets, WASM, and original catalogue verified; live backend not covered.');
} finally { srv.closeAllConnections();srv.close(); }
