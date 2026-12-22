import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CRAFT_PARAM_DEFS,craftParamDef,craftPanelPresetForTool,craftDefaultParams,clampCraftParams} from '../web/nodenote-craft.mjs';

// WS3c item 3 — decision: WS4's parameterised craft (web/nodenote-craft.mjs)
// is the real craft, wired in, not duplicated. The seven toolbar craft
// buttons open the 'craft' panel with that type preselected; the old
// one-shot values survive only as the panel's starting parameters.
// Intersect stays one-shot: its parameters are switches about coincident
// nodes, which have no Ne:Laser equivalent.
test('craft toolbar buttons map to parameterised panel presets',()=>{
 const byId=new Map(CRAFT_PARAM_DEFS.map(d=>[d.id,d]));
 // Every toolbar craft button except Intersect opens the panel.
 for(const [tool,expected] of [
  ['craftResizeMinus',{type:'resize',params:{sx:0.5,sy:0.5}}],
  ['craftResizePlus',{type:'resize',params:{sx:2,sy:2}}],
  ['craftRotate',{type:'rotate'}],
  ['craftBend',{type:'bend'}],
  ['craftSubdivide',{type:'subdivide'}],
  ['craftRandom',{type:'random'}],
  ['craftFlip',{type:'flip'}],
 ]){
  const preset=craftPanelPresetForTool(tool);
  assert.ok(preset,tool);
  assert.equal(preset.type,expected.type,tool);
  assert.ok(byId.has(preset.type),preset.type+' has parameter defs');
  // The preset is a full, clamped parameter set, not a bare type.
  assert.deepEqual(preset.params,clampCraftParams(preset.type,{...craftDefaultParams(preset.type),...(expected.params??{})}),tool);
 }
 // Intersect has no panel type: it stays the one-shot button.
 assert.equal(craftPanelPresetForTool('craftIntersect'),null);
 assert.equal(craftParamDef('intersect'),null);
 assert.equal(craftPanelPresetForTool('note'),null);
 assert.equal(craftPanelPresetForTool('unknown'),null);
});

test('craft panel presets reproduce the old one-shot resize values',()=>{
 // The old toolbar did width/height ×0.5 (÷) and ×2 (×) about the
 // selection; the panel's resize mapper with the preset does the same
 // scaling about the selection centre, plus the centre shift the panel
 // documents. The preset values themselves are the old factors.
 const minus=craftPanelPresetForTool('craftResizeMinus');
 const plus=craftPanelPresetForTool('craftResizePlus');
 assert.deepEqual({sx:minus.params.sx,sy:minus.params.sy},{sx:0.5,sy:0.5});
 assert.deepEqual({sx:plus.params.sx,sy:plus.params.sy},{sx:2,sy:2});
});
