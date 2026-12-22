import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp,GAME_FAMILY_MOUNT} from '../worker/server.mjs';
import {createNyaitterAccountLink} from '../worker/nyaitter-account-link.mjs';

const assets={'/':['text/html','Title',false],'/index.html':['text/html','Title',false],
 '/rustlaser.wasm':['application/wasm','AGFzbQ==',true],'/api/original-chart/1':['application/json','{"id":1}',false],
 '/original-art/logo.png':['image/png','AA==',true]};
const origin='https://game.example.test',prefix=GAME_FAMILY_MOUNT.slice(0,-1);
test('root and mounted representations serve identical assets and GET/HEAD catalogue',async()=>{
 const root=createApp(assets),nested=createApp(assets,{mountPath:GAME_FAMILY_MOUNT});
 for(const path of Object.keys(assets).concat('/api/original-catalogue'))for(const method of ['GET','HEAD']){
  const opts={method},rootResponse=await root.fetch(new Request(origin+path,opts));
  const nestedResponse=await nested.fetch(new Request(origin+prefix+path,opts));
  assert.equal(nestedResponse.status,200,path);
  assert.deepEqual(Object.fromEntries(nestedResponse.headers),Object.fromEntries(rootResponse.headers));
  assert.deepEqual(await nestedResponse.arrayBuffer(),await rootResponse.arrayBuffer());
 }
 const link=await nested.fetch(new Request(origin+prefix+'?ref=%2Fplay%2F014'));
 assert.equal(link.status,308);assert.equal(link.headers.get('location'),GAME_FAMILY_MOUNT+'?ref=%2Fplay%2F014');
});
test('the mount never serves the Hub, a sibling, encoded path alias or unowned API',async()=>{
 const nested=createApp(assets,{mountPath:GAME_FAMILY_MOUNT,accountLink:createNyaitterAccountLink()});
 for(const path of ['/','/index.html','/rustlaser.wasm','/play/0130/','/play/014/','/play/013evil/api/account/nyaitter/session',
  '/api/original-catalogue','/play/013/editor/','/play/013/%2E%2E/014/index.html',
  '/play/013/%2Frustlaser.wasm','/play/013//rustlaser.wasm','/play/013/api/account/nyaitter/other'])
  assert.equal((await nested.fetch(new Request(origin+path))).status,404,path);
 assert.equal((await nested.fetch(new Request(origin+prefix,{method:'POST'}))).status,404);
 const unavailable=await nested.fetch(new Request(origin+GAME_FAMILY_MOUNT+'api/account/nyaitter/session'));
 assert.deepEqual(await unavailable.json(),{available:false,linked:false});
 assert.equal(unavailable.headers.get('cache-control'),'private, no-store');
 assert.throws(()=>createApp(assets,{mountPath:'/play/014/'}),/Unsupported/);
});
