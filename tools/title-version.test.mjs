import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {titleVersion} from '../web/title-stage.mjs';
export const versionFromManifest=async()=>((await readFile(new URL('../Cargo.toml',import.meta.url),'utf8')).match(/^version = "([^"]+)"/m)?.[1]);

test('title display uses the compiled Ne:Laser version and optional explicit build label',async()=>{
 const version=await versionFromManifest();assert.ok(version);
 const label=process.env.NELASER_EXPECT_BUILD_LABEL??'';
 const path=process.env.NELASER_TEST_WASM??new URL('../web-dist/rustlaser.wasm',import.meta.url);
 const {instance:{exports:wasm}}=await WebAssembly.instantiate(await readFile(path));
 assert.equal(titleVersion(wasm),'VER '+version+(label?' · '+label:''));
});
test('missing or malformed runtime metadata cannot invent a title version',()=>{
 const nominal='0.1.0',label='incorrect build label';
 const bytes=new TextEncoder().encode(nominal+label);
 const wasm={memory:{buffer:bytes.buffer},nelaser_version_ptr:()=>0,nelaser_version_len:()=>nominal.length,
  nelaser_build_label_ptr:()=>nominal.length,nelaser_build_label_len:()=>label.length};
 assert.equal(titleVersion({}),'');
 assert.equal(titleVersion(wasm),'VER 0.1.0');
 assert.equal(titleVersion({...wasm,nelaser_version_ptr:()=>bytes.length+2}),'');
});
