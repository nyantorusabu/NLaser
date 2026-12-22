import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {originalLiarEasy} from './link-visibility-fixture.mjs';
import {authoredNoteDepth,compileDrawableLinks,visitDrawableLinks,DEFAULT_SCROLL} from '../web/playfield.mjs';

const exportsFor=(active=[],done=[])=>({active_link_count:()=>active.length,active_link_index:i=>active[i],link_done:i=>done.includes(i)});
const visit=(wasm,index,base=0,scroll=1)=>{
 const seen=[];
 visitDrawableLinks(wasm,index,base,scroll,link=>seen.push(link));
 return seen.sort((a,b)=>a-b);
};

test('pending authored links test the source edge, not either endpoint; active links are independent',()=>{
 const records=[1400,940,-300,1100,1000,999,40,-.00001,-4].map(z=>({z}));
 const edges=[[0,1],[1,0],[2,3],[4,6],[5,6],[7,8],[5,6]];
 const index=compileDrawableLinks(edges,records);
 assert.deepEqual(visit(exportsFor([], [6]),index),[1,4,5]);
 assert.deepEqual(visit(exportsFor([0,2,4], [6]),index),[0,1,2,4,5]);
 assert.deepEqual(visit(exportsFor([], [6]),index,0,2),[5]);
});


const ref=process.env.RELASER_REFERENCE;
const bin=process.env.RELASER_TEST_WASM??new URL('../web-dist/rustlaser.wasm',import.meta.url);
test('Liar Dancer Easy negative-scroll authored interval matches PLAYER.drawNotesList vF+bS and PLAYER.drawLong BA', {skip:!ref}, async()=>{
 const {charts:[c]}=originalLiarEasy(JSON.parse(readFileSync(ref)));
 const w=(await WebAssembly.instantiate(readFileSync(bin))).instance.exports;
 w.configure(c.bpm,c.offset);c.tempo.forEach(e=>w.tempo(...e));c.speed.forEach(e=>w.speed(...e));
 c.notes.forEach((n,i)=>{w.note(n.beat,n.lane,n.width);if(n.links.length)w.mark_head(i);});
 c.edges.forEach(e=>w.link(...e));w.compile();
 const notes=c.notes.map((n,i)=>({...n,z:w.note_z(i)})),index=compileDrawableLinks(c.edges,notes);
 const edge=(a,b)=>c.edges.findIndex(([x,y])=>notes[x].id===a&&notes[y].id===b);
 assert.ok(c.speed.some(([beat,rate])=>beat===32&&rate===-2800));
 const [before,crossing]=[edge(27,28),edge(28,29)];
 for(const [chartMs,id,positions,beforeIncluded,sourceIncluded] of [
  [10800,before,[2319.059,935.529],true,false],
  [11125,crossing,[-171.788,1212.729],false,false],
 ]){
  const base=w.position(chartMs),xs=c.edges[id].map(i=>(notes[i].z-base)*DEFAULT_SCROLL);
  assert.ok(xs.every((x,i)=>Math.abs(x-positions[i])<.001));
  assert.equal(xs.some(x=>x>=-100&&x<1000),beforeIncluded,'old endpoint-window rule');
  assert.equal(visit(w,index,base,DEFAULT_SCROLL).includes(id),sourceIncluded,'source viewport rule; a span crossing the viewport is not enough');
 }
});

test('vF/vB/f= exact bounds: inclusive individual notes, no unlinked/linked mismatch around z zero',()=>{
 for(const z of [-100,1000])assert.equal(authoredNoteDepth(z,false),z);
 assert.equal(authoredNoteDepth(-100.001,false),null);
 assert.equal(authoredNoteDepth(1000.001,false),null);
 assert.equal(authoredNoteDepth(-.0005,true),0);
 assert.equal(authoredNoteDepth(-.001,true),null);
 assert.equal(authoredNoteDepth(-99,true),null);
 assert.equal(authoredNoteDepth(-99,false),-99);
 const index=compileDrawableLinks([[0,2],[1,2],[3,2]],[-100,-100.001,100,1000].map(z=>({z})));
 assert.deepEqual(visit(exportsFor(),index),[0]);
 assert.deepEqual(visit(exportsFor([1,2]),index),[0,1,2]);
});
