import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CRAFT_PARAM_DEFS,craftParamDef,craftDefaultParams,clampCraftParams,
 selectionCentre,resizeMapper,rotateMapper,bendMapper,flipMapper,randomMapper,
 subdividePlan,craftMapper} from '../web/nodenote-craft.mjs';

// WS4: parameterised craft. The eight one-shot buttons stay as presets;
// the craft panel drives these pure transforms with parameters.
const notes=[
 {lane:1,beat:0,width:1,height:0},
 {lane:3,beat:4,width:1,height:2},
];
const apply=(mapper,list)=>list.map(n=>({...n,...mapper({...n})}));

test('craft parameter definitions cover six types with clamped defaults',()=>{
 assert.deepEqual(CRAFT_PARAM_DEFS.map(d=>d.id),['resize','rotate','bend','subdivide','flip','random']);
 assert.deepEqual(craftDefaultParams('resize'),{sx:1,sy:1});
 assert.deepEqual(craftDefaultParams('flip'),{axis:'x'});
 assert.deepEqual(clampCraftParams('resize',{sx:99,sy:-1}),{sx:4,sy:0.1});
 assert.deepEqual(clampCraftParams('flip',{axis:'z'}),{axis:'x'});
 assert.equal(craftParamDef('intersect'),null);
 assert.deepEqual(selectionCentre(notes),{lane:2,beat:2});
});

test('resize scales positions and sizes about the selection centre',()=>{
 const pair=[{lane:2,beat:0,width:1,height:0},{lane:3,beat:4,width:1,height:2}];
 const out=apply(resizeMapper({sx:2,sy:0.5},pair),pair);
 assert.deepEqual(out[0],{lane:1.5,beat:1,width:2,height:0});
 assert.deepEqual(out[1],{lane:3.5,beat:3,width:2,height:1});
});

test('rotate turns the selection 90 degrees about its centre',()=>{
 const pair=[{lane:1,beat:0,width:1,height:0},{lane:3,beat:2,width:1,height:2}];
 const out=apply(rotateMapper({angle:90,aspect:1},pair),pair);
 assert.deepEqual(out[0],{lane:3,beat:0,width:1,height:0});
 assert.deepEqual(out[1],{lane:1,beat:2,width:1,height:2});
});

test('bend humps the lanes and flip mirrors them',()=>{
 const bent=apply(bendMapper({mode:'both',c:1,k:1},[
  {lane:2,beat:0,width:1,height:0},{lane:2,beat:2,width:1,height:0},{lane:2,beat:4,width:1,height:0},
 ]),[
  {lane:2,beat:0,width:1,height:0},{lane:2,beat:2,width:1,height:0},{lane:2,beat:4,width:1,height:0},
 ]);
 assert.equal(bent[0].lane,2);assert.equal(bent[1].lane,3);assert.equal(bent[2].lane,2);
 const flipped=apply(flipMapper({axis:'x'},notes),notes);
 assert.deepEqual(flipped.map(n=>n.lane),[3,1]);
 const flippedBeat=apply(flipMapper({axis:'h'},notes),notes);
 assert.deepEqual(flippedBeat.map(n=>n.beat),[4,0]);
});

test('random is deterministic for a fixed rng and re-rolls with a new one',()=>{
 const fixed=()=>0.75;
 const out=apply(randomMapper({x:1,beat:1,size:0,angle:0},notes,fixed),notes);
 assert.ok(out.every(n=>n.lane>=1&&n.lane<=4&&n.beat>=0));
 assert.notDeepEqual(out.map(n=>n.lane),notes.map(n=>n.lane));
 const zero=()=>0.5;
 assert.deepEqual(apply(randomMapper({x:1,beat:1,size:1,angle:1},notes,zero),notes),notes);
});

test('subdivide plans toggles inside long notes; decimate removes every nth',()=>{
 const long=[{lane:2,beat:0,width:1,height:4}];
 assert.deepEqual(subdividePlan({mode:'subdivide',n:2},long,4).toggles,
  [{beat:2,lane:2,remove:false}]);
 assert.deepEqual(subdividePlan({mode:'subdivide',n:4},long,4).toggles,
  [{beat:1,lane:2,remove:false},{beat:2,lane:2,remove:false},{beat:3,lane:2,remove:false}]);
 const three=[{lane:1,beat:0,width:1,height:0},{lane:2,beat:1,width:1,height:0},{lane:3,beat:2,width:1,height:0}];
 assert.deepEqual(subdividePlan({mode:'decimate',n:2},three,4).toggles,
  [{beat:1,lane:2,remove:true}]);
 assert.equal(craftMapper('intersect',{},notes),null);
 assert.equal(typeof craftMapper('resize',{sx:2,sy:2},notes), 'function');
});
