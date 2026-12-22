// Extract the pinned HOW2 sprite for the play loader.
//
// Reads RELASER_REFERENCE (the pinned Re:LASER project.json, SHA-verified
// against the release source in tools/original-pack.mjs) and writes
// web/mod-how2-target.mjs: the MOD-HOW2 sprite target verbatim, plus its
// provenance. The loader runs this sprite; the host feeds it the score,
// colour and key-state channels every tick (see web/mod-play.mjs and
// web/mod-variable-api.mjs). The stage globals are NOT bundled: the host
// pushes them per tick, and the sandbox creates any missing entry on first
// push.
//
// Regenerate with: RELASER_REFERENCE=/tmp/relaser-ref-project.json node tools/extract-mod-how2.mjs
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {releaseSource} from './original-pack.mjs';

const TARGET_NAME = 'MOD-HOW2';
const EXPECTED_BLOCKS = 490;
const OUT = new URL('../web/mod-how2-target.mjs', import.meta.url);

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const file = process.env.RELASER_REFERENCE;
  if (!file) throw Error('Set RELASER_REFERENCE to the pinned Re:LASER project.json (see README).');
  const bytes = readFileSync(file);
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (sha !== releaseSource) throw Error('Original project does not match the pinned revision.');
  const project = JSON.parse(bytes);
  const target = project.targets?.find(t => t?.name === TARGET_NAME);
  if (!target || target.isStage) throw Error(`Sprite ${TARGET_NAME} not found in the pinned project.`);
  const blocks = Object.keys(target.blocks ?? {}).length;
  if (blocks !== EXPECTED_BLOCKS) throw Error(`Unexpected ${TARGET_NAME} block count: ${blocks}.`);
  const header = `// Generated from the pinned original project 388537072\n` +
    `// (SHA ${releaseSource}) by tools/extract-mod-how2.mjs. Do not edit by hand.\n` +
    `// The MOD-HOW2 sprite's blocks are reproduced verbatim from the\n` +
    `// original project under CC BY-SA 2.0; see web/original-art/NOTICE.txt.\n`;
  writeFileSync(OUT, header +
    `export const MOD_HOW2_SOURCE = Object.freeze({project: 388537072, ` +
    `sha256: ${JSON.stringify(releaseSource)}, target: ${JSON.stringify(TARGET_NAME)}, blocks: ${blocks}});\n` +
    `export const MOD_HOW2_TARGET = ${JSON.stringify(target)};\n`);
  console.log(`wrote ${OUT.pathname} (${blocks} blocks)`);
}
