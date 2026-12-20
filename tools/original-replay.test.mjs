import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {parseProject} from '../web/charts.mjs';

// Browser-captured input and judgment counters from an unauthenticated play
// of the public Scratch original. No original project, artwork or sound is
// shipped with the fixture. The saved project state before Play was excluded.
for(const [fixture, label] of [
  ['kill-the-night-scratch-replay.json','four presses outside the judgment windows'],
  ['kill-the-night-scratch-replay-positive.json','27 presses and ten JUST'],
  ['kill-the-night-scratch-replay-far.json','one press 75 ms early, one FAR'],
  ['kill-the-night-scratch-replay-full.json','1248 frames to the end with 57 FAR and four backward-link MISS transitions'],
]){
  const replay=JSON.parse(readFileSync(new URL('./fixtures/'+fixture,import.meta.url)));

  test(`matches the original Kill the Night / Hard recorded play: ${label}`, {skip:!process.env.RELASER_REFERENCE},async()=>{
    const orig=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
    const c=parseProject(orig).charts.find(c=>c.title===replay.song&&c.difficulty===replay.difficulty);
    assert.equal(c.offset,replay.offsetMs);
    const w=(await WebAssembly.instantiate(readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url)))).instance.exports;
    w.configure(c.bpm,c.offset);
    for(const a of c.tempo)w.tempo(...a);
    for(const a of c.speed)w.speed(...a);
    c.notes.forEach((n,i)=>{
      w.note(n.beat,n.lane,n.width);
      if(n.links.length)w.mark_head(i);
    });
    for(const a of c.edges)w.link(...a);
    w.compile();
    assert.equal(w.chart_combo(),replay.chartCombo);
    let countInputs=0;
    for(const [chartMs,held,pressed,just,far,miss,score] of replay.frames){
      if(pressed)countInputs++;
      // PLAYER.draw formats the HUD score before updating note judgments.
      const before=w.score_points(0);
      w.judge_frame(chartMs+c.offset,held,pressed);
      const displayed=replay.displayLag===1?before:w.score_points(0);
      assert.deepEqual([w.stat(0),w.stat(1),w.stat(2),displayed],
        [just,far,miss,Number(score)],`Scratch clock ${chartMs} ms`);
    }
    assert.equal(countInputs,replay.inputs);
    assert.deepEqual([w.stat(0),w.stat(1),w.stat(2)],replay.final);
    assert.equal(String(w.score_points(0)).padStart(6,'0'),replay.frames.at(-1)[6]);
  });
}
