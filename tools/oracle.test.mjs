import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const wasmPath=new URL('../web-dist/rustlaser.wasm',import.meta.url);
test('WASM matches the ported original isolated tap and link-head rule tables',async()=>{
  const w=(await WebAssembly.instantiate(readFileSync(wasmPath))).instance.exports;
  // chart time delta is input minus note in Rust, the opposite of Scratch's MS.
  // The numbers below include both boundary edges and the early-MISS rule.
  const cases=[[-134,0,0],[-133,4,4],[-101,4,4],[-100,2,1],[-67,2,1],[-66,1,1],[0,1,1],[66,1,1],[67,3,1],[100,3,1],[101,4,4],[133,4,4],[134,4,4]];
  function probe(dt,head,center=2,width=1,key=1){
    w.configure(120,0);w.note(2,center,width);
    if(head){w.mark_head(0);w.note(4,2,1);w.link(0,1);}
    w.compile();w.press(key,1000+dt);return w.note_state(0);
  }
  for(const [dt,tap,head] of cases){assert.equal(probe(dt,false),tap,`tap ${dt}`);assert.equal(probe(dt,true),head,`link head ${dt}`);}
  assert.equal(probe(0,false,2.55,0.01,1),1,'Scratch minimum width 0.12 still overlaps');
  assert.equal(probe(0,false,2.56,0.01,1),0,'exact contact is not overlap');
  assert.equal(probe(-101,false,2,1,0),0,'wrong key does not consume a note');
});
