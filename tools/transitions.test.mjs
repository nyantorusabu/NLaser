import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {playEntryOpacity,resumeCountInPlan,skipIntroStart,LEAD_IN_BEATS,RELASER_PREROLL_SECONDS} from '../web/playback-clock.mjs';
import {countInState} from '../web/pause-stage.mjs';

// WS2: the screen transitions as the original 2.17 project.json actually
// defines them. The live playtest report said "white circular wipe", but the
// pinned source says otherwise, and the source is authoritative:
//  - TITLE.draw.sub rogo3 expands the #aaccff icon disc for 0.8s, then
//    GAME.set(menu, senkyoku_init_fromtitle) draws the blue ring for 0.6s.
//    There is no white wipe anywhere in the original.
//  - OPTION.draw, PLAYER.drawUI.result and EDITOR.draw never read the
//    substate clock TIME.game.sub, so settings / result / editor open
//    instantly in the original too. No slide is invented for them.
//  - Play start is BOTH the 4s preroll (%PLAYER.waitMs) and the 375ms white
//    veil (%PLAYER.fadein.ms), not one instead of the other.

test('resume count-in is four beats, so RESUME IN 2 is its third beat, not a two-beat count',()=>{
  assert.equal(LEAD_IN_BEATS,4);
  const plan=resumeCountInPlan(120);
  assert.deepEqual(plan,{totalMs:2000,cueMs:[0,500,1000,1500]});
  const shown=[2000,1500,1000,500,0].map(remaining=>countInState(remaining,plan.totalMs,4,plan.cueMs).remainingBeats);
  assert.deepEqual(shown,[4,3,2,1,0]);
  assert.equal(countInState(1000,2000,4,plan.cueMs).remainingBeats,2);
});

test('play start pairs the fixed four-second preroll with the 375ms white veil',()=>{
  assert.equal(RELASER_PREROLL_SECONDS,4);
  const clock=skipIntroStart(100,0,0,true);
  assert.equal(clock.startAt,104);
  assert.equal(clock.audioOrigin,104);
  assert.equal(clock.prepareMs,4000);
  assert.deepEqual([0,.125,.25,.375].map(s=>playEntryOpacity(s)),[1,2/3,1/3,0]);
});

const reference=process.env.RELASER_REFERENCE;
const project=reference?JSON.parse(readFileSync(reference,'utf8')):null;
const main=project?.targets.find(t=>t.name==='main');

function procedureBlocks(proccode){
  const blocks=main.blocks;
  const proto=Object.values(blocks).find(b=>b.opcode==='procedures_prototype'&&b.mutation?.proccode===proccode);
  assert.ok(proto,`${proccode} exists in the original`);
  const definition=Object.values(blocks).find(b=>b.opcode==='procedures_definition'&&b.inputs?.custom_block?.[1]===Object.keys(blocks).find(k=>blocks[k]===proto));
  assert.ok(definition,`${proccode} has a definition`);
  const seen=new Map();
  const walk=id=>{
    if(!id||seen.has(id))return;
    const block=blocks[id];
    if(!block)return;
    seen.set(id,block);
    for(const input of Object.values(block.inputs??{})){
      if(Array.isArray(input)&&typeof input[1]==='string'&&blocks[input[1]])walk(input[1]);
    }
    walk(block.next);
  };
  walk(definition.next);
  return [...seen.values()];
}

function procedureReadsSubClock(proccode){
  return JSON.stringify(procedureBlocks(proccode)).includes('TIME.game.sub');
}

function procedureLiterals(proccode){
  const values=new Set();
  const collect=value=>{
    if(typeof value==='string'||typeof value==='number'){
      values.add(value);
      // Scratch stores literal inputs as strings; keep the numeric form too.
      if(typeof value==='string'&&value.trim()!==''&&Number.isFinite(Number(value)))values.add(Number(value));
    }
    else if(Array.isArray(value))value.forEach(collect);
    else if(value&&typeof value==='object')Object.values(value).forEach(collect);
  };
  for(const block of procedureBlocks(proccode))collect(block);
  return values;
}

test('original title exit is the blue icon disc expanding for 0.8s, not a white wipe',
  {skip:!project},()=>{
    const literals=procedureLiterals('TITLE.draw.sub()');
    for(const literal of ['Re:013icon','#aaccff',50,2000,500,-150,0.8,'senkyoku_init_fromtitle','menu'])assert.ok(literals.has(literal),`TITLE.draw.sub holds ${literal}`);
    assert.ok(procedureReadsSubClock('TITLE.draw.sub()'));
    assert.equal(Object.values(main.variables).find(([name])=>name==='%TITLE.offset')[1],0.12);
  });

test('original title landing is the blue ring for 0.6s with the rows sliding in',
  {skip:!project},()=>{
    const literals=procedureLiterals('MENU.draw.sub()');
    for(const literal of ['オープニングから飛んできた時の青い奴',4000,150,0.25,600,0.5,0.4,999,'#aaccff',20,18])assert.ok(literals.has(literal),`MENU.draw.sub holds ${literal}`);
    assert.ok(procedureReadsSubClock('MENU.draw.sub()'));
  });

test('original settings, result and editor have no entry motion: none of them reads the substate clock',
  {skip:!project},()=>{
    for(const proccode of ['OPTION.draw()','PLAYER.drawUI.result()','EDITOR.draw()'])assert.equal(procedureReadsSubClock(proccode),false,`${proccode} reads no TIME.game.sub`);
    assert.equal(Object.values(main.variables).find(([name])=>name==='%PLAYER.fadein.ms')[1],375);
    assert.equal(Object.values(main.variables).find(([name])=>name==='%PLAYER.waitMs')[1],4000);
  });

const wasmBytes=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
async function engine(){
  return (await WebAssembly.instantiate(wasmBytes)).instance.exports;
}
function frame(wasm,fn,elapsedMs,...rest){
  const ptr=wasm[fn](elapsedMs,...rest);
  return [...new Float64Array(wasm.memory.buffer,ptr,6)].map(v=>Object.is(v,-0)?0:v);
}

test('title exit frame and landing frame follow the original numbers mid-transition',async()=>{
  const wasm=await engine();
  // rogo3 at 500ms: x -100, y -25 (Canvas-negated), size 550, angle 125.
  assert.deepEqual(frame(wasm,'title_frame',500,1).slice(0,5),[5,-100,-25,550,125]);
  assert.equal(wasm.title_exit_duration_ms(),800);
  // senkyoku_init_fromtitle at 200ms: rows 160, ring radius 190, pen 220.
  const at200=frame(wasm,'pack_title_landing_frame',200);
  assert.equal(at200[0],1);
  assert.ok(Math.abs(at200[1]-160)<1e-9);
  assert.deepEqual(at200.slice(4),[190,220]);
  // The ring thins out and is gone from 400ms; the rows settle at 600ms.
  assert.equal(frame(wasm,'pack_title_landing_frame',390)[5],1);
  assert.deepEqual(frame(wasm,'pack_title_landing_frame',400).slice(4),[0,0]);
  assert.deepEqual(frame(wasm,'pack_title_landing_frame',600).slice(1),[0,0,0,0,0]);
  assert.deepEqual(frame(wasm,'pack_title_landing_frame',601),[0,0,0,0,0,0]);
});
