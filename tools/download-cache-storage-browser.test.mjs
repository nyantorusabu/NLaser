import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const [name,isWebKit] of [['Chromium',false],['WPE WebKit',true]])test(name+' keeps download storage bounded and ignores quota failures and aborts',
 {skip:!deps||isWebKit&&!webkitPath,timeout:90000},async t=>{
 const bytes=await readFile(new URL('../web/download-cache.mjs',import.meta.url));
 const server=createServer((req,res)=>{
  const code=req.url==='/download-cache.mjs';
  res.setHeader('content-type',code?'text/javascript':'text/html');
  res.end(code?bytes:'<!doctype html><title>Cache test</title>');
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=isWebKit?await webkit.launch({executablePath:webkitPath}):await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:'+server.address().port);
 const result=await page.evaluate(async()=>{
  const cache=await import('/download-cache.mjs');
  const key=n=>cache.audioDownloadKey(n.toString(16).padStart(32,'0')+'.wav');
  const data=n=>new Uint8Array([2,3,5,n]).buffer;
  for(let i=0;i<66;i++)await cache.rememberDownloaded(key(i),data(i));
  const latest=await cache.readDownloaded(key(65));
  const first=await cache.readDownloaded(key(0)),second=await cache.readDownloaded(key(1));
  const third=await cache.readDownloaded(key(2));
  const put=IDBObjectStore.prototype.put;
  let quota=0;
  try{
   IDBObjectStore.prototype.put=function(...args){
    if(this.name==='payloads'&&this.transaction.db.name==='rustlaser-downloads'){
     quota++;throw new DOMException('Fixture is full','QuotaExceededError');
    }
    return put.apply(this,args);
   };
   await cache.rememberDownloaded(key(90),data(90));
  }finally{IDBObjectStore.prototype.put=put;}
  const stop=new AbortController();stop.abort();
  await cache.rememberDownloaded(key(91),data(91),stop.signal);
  return {old:[first,second],latest:[new Uint8Array(third).at(-1),new Uint8Array(latest).at(-1)],
    quota,failed:await cache.readDownloaded(key(90)),cancelled:await cache.readDownloaded(key(91)),
    afterAbort:await cache.readDownloaded(key(65),stop.signal),
    limit:cache.canStoreDownload(new ArrayBuffer(32*1024*1024+1))};
 });
 assert.deepEqual(result,{old:[null,null],latest:[2,65],quota:1,failed:null,cancelled:null,afterAbort:null,limit:false});
});
