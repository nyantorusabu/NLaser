// Run directly: the WPE runner's standalone trusted-input path does not
// inherit the Node test worker lifecycle that can stall headless WebKit.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import app from '../dist/server/index.js';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
if(!deps||!webkitPath)throw Error('Set RELASER_BROWSER_DEPS and RELASER_WEBKIT_PATH');
const {webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 if(url.pathname==='/seed'){res.end('<title>Isolated WPE fixture</title>');return;}
 const response=await app.fetch(new Request(url));
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
}).listen(0,'127.0.0.1');
await once(server,'listening');
const endpoint='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await webkit.launch({executablePath:webkitPath,timeout:90_000});
 const p=await browser.newPage({viewport:{width:390,height:620},hasTouch:true,reducedMotion:'reduce'});
 p.setDefaultTimeout(20000);
 await p.route('https://assets.scratch.mit.edu/**',r=>r.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}}));
 await p.goto(endpoint+'/seed');
 await p.evaluate(async()=>{
  const names=['packs','pack-archives','song-audio','pack-recordings'];
  const db=await new Promise((resolve,reject)=>{
   const r=indexedDB.open('rustlaser-packs',3);
   r.onupgradeneeded=()=>{for(const name of names)r.result.createObjectStore(name,{keyPath:'id'});};
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
  try{await new Promise((resolve,reject)=>{
   const tx=db.transaction(names,'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
   const bytes=new Uint8Array([1,2,3]).buffer;
   for(const [id,title] of [['local:a','Package A'],['local:ab','Package B'],['original','Sentinel']]){
    tx.objectStore('packs').put({id,title,songs:[{title:'Common',charts:[]}]});
    tx.objectStore('pack-archives').put({id,bytes});
    tx.objectStore('pack-recordings').put({id,recordings:[['source.wav',bytes]]});
    tx.objectStore('song-audio').put({id:JSON.stringify([id,0,'Common',120,0]),name:'same.wav',bytes});
   }
  });}finally{db.close();}
 });
 await p.goto(endpoint);
 const b=name=>p.getByRole('button',{name,exact:true});
 const tap=async name=>{await b(name).waitFor();const r=await b(name).boundingBox();await p.touchscreen.tap(r.x+r.width/2,r.y+r.height/2);};
 const heading=name=>p.getByRole('heading',{name,exact:true}).waitFor();
 const storage=()=>p.evaluate(async()=>{
  const names=['packs','pack-archives','song-audio','pack-recordings'];
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('rustlaser-packs');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction(names,'readonly'),out={};tx.oncomplete=()=>resolve(out);tx.onabort=()=>reject(tx.error);
   for(const name of names){const r=tx.objectStore(name).getAllKeys();r.onsuccess=()=>out[name]=r.result;}
  });}finally{db.close();}
 });
 try{await p.locator('#boot-loader').waitFor({state:'hidden',timeout:95000});}
 catch(error){console.error(await p.locator('#boot-message').textContent());throw error;}
 await tap('PRESS START');
 await p.getByRole('group',{name:'Package一覧',exact:true}).waitFor();
 assert.equal(await p.locator('#pick-back').isHidden(),true);
 await tap('Re:LASER');await p.getByRole('group',{name:'曲一覧',exact:true}).waitFor();
 await tap('ライアーダンサー');await p.getByRole('group',{name:'Map一覧',exact:true}).waitFor();
 await tap('戻る');await p.getByRole('group',{name:'曲一覧',exact:true}).waitFor();
 const header=await b('Package一覧に戻る').boundingBox();
 await p.touchscreen.tap(header.x+header.width*.8,header.y+header.height*.52);
 await p.getByRole('group',{name:'Package一覧',exact:true}).waitFor();
 assert.equal(await p.locator('#pick-back').isHidden(),true);
 await tap('Manage Packageを開く');await heading('Manage Package');
 await tap('Package一覧に戻る');await p.getByRole('group',{name:'Package一覧',exact:true}).waitFor();
 await tap('Manage Packageを開く');await heading('Manage Package');
 await tap('選択して削除');await tap('Package A');await tap('削除');await heading('削除の確認');
 await tap('キャンセル');await heading('選択して削除');assert.ok((await storage()).packs.includes('local:a'));
 await tap('削除');await tap('削除する');await heading('Manage Package');
 const selected=await storage(),track=id=>JSON.stringify([id,0,'Common',120,0]);
 for(const name of ['packs','pack-archives','pack-recordings'])assert.deepEqual(selected[name],['local:ab','original']);
 assert.deepEqual(selected['song-audio'],[track('local:ab'),track('original')]);
 await tap('すべてリセット');await tap('リセットする');await heading('Manage Package');
 const reset=await storage();
 for(const name of ['packs','pack-archives','pack-recordings'])assert.deepEqual(reset[name],['original']);
 assert.deepEqual(reset['song-audio'],[track('original')]);
 await p.keyboard.press('Escape');assert.equal(await b('Re:LASER').isVisible(),true);
 console.log('WPE WebKit',browser.version(),'cancel, selected deletion, reset, all source records and built-in baseline PASS');
}finally{
 try{await browser?.close();}
 finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
}
