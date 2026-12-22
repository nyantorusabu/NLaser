import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {originalOracle} from './mod-scratch-trace.mjs';
import {compileScratchTarget, createScratchSandbox} from '../web/mod-scratch-runtime.mjs';

// Frame-equality gate: one MOD-playtutorial draw() from the pinned original,
// run in the bounded sandbox, must produce the exact easyRenderer rows and
// 3D.camera lens the independent oracle traces from the same project.
const CASES = [
  [0, 'first frame'],
  [50, 'middle frame'],
  [183.09, 'late frame'],
  [400, 'no frame range active'],
];

test('tutorial draw matches the original oracle row-for-row at first/middle/end frames', {skip: !process.env.RELASER_REFERENCE}, () => {
  const bytes = readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const project = JSON.parse(bytes);
  const oracle = originalOracle(project);
  const tutorial = project.targets.find(target => target.name === 'MOD-playtutorial');
  const stage = project.targets.find(target => target.isStage);
  const initialCamera = stage.lists['~'][1].slice();
  const keys = ['d', 'f', 'j', 'k'];
  for (const [haku, label] of CASES) {
    const {rows, camera} = oracle.traceTutorial(haku, keys);
    const program = compileScratchTarget(tutorial);
    const sandbox = createScratchSandbox(program, {
      permissions: ['draw'],
      globals: {
        variables: {T: ['CHART.haku', haku]},
        lists: {'~': ['3D.camera', initialCamera.slice()], Qe: ['PLAYER.keys.config', keys.slice()], e: ['easyRenderer', Array(20).fill('')]},
      },
    });
    sandbox.start({timeMs: 0});
    sandbox.broadcast('MOD');
    sandbox.broadcast('how2play');
    const hostState = {variables: {'CHART.haku': haku}, lists: {'PLAYER.keys.config': keys.slice()}};
    sandbox.tick({timeMs: 16, hostState});
    // The second MOD-loop iteration runs setup() and then draw() in the
    // same iteration (the setup if sets STAT="draw" and the draw if follows
    // it), so exactly one draw has happened after this tick.
    const last = sandbox.tick({timeMs: 32, hostState});
    assert.equal(last.framesCompleted, 2, label);
    const snap = sandbox.snapshot();
    assert.deepEqual(snap.lists.easyRenderer, rows, `${label} (haku=${haku}) easyRenderer rows`);
    assert.deepEqual(snap.lists['3D.camera'], camera, `${label} (haku=${haku}) 3D.camera lens`);
  }
});
