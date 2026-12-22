import {test} from 'node:test';
import assert from 'node:assert/strict';
import {glyphSource,importedGlyphsFrom,drawStageText,setStageTextMode} from '../web/glyph-stage.mjs';
test('resolution is per glyph: original, current imported pack, then font',()=>{
 const pack=new Map([['★',[]],['猫',[]]]);
 assert.equal(glyphSource('★',pack),'original');
 assert.equal(glyphSource('a',pack),'original');
 assert.equal(glyphSource('A',pack),'original');
 assert.equal(glyphSource('猫',pack),'imported');
 assert.equal(glyphSource('猫',new Map()),'font');
});
test('import ignores existing original costumes, arbitrary URLs, unsupported formats and multi-character names',()=>{
 const asset='e'.repeat(32)+'.png';
 const target={name:'main',costumes:[
  {name:'★',md5ext:asset},{name:'猫',md5ext:asset,rotationCenterX:3,rotationCenterY:4},
  {name:'無',md5ext:'https://other.invalid/a.png'},{name:'し',md5ext:'f'.repeat(32)+'.svg'},{name:'multi',md5ext:asset}]};
 assert.deepEqual(importedGlyphsFrom({targets:[target]}),[['猫',asset,3,4]]);
});

import {readScratchGlyph,projectText} from '../web/charts.mjs';
import {pngGlyphDimensions} from '../web/glyph-stage.mjs';
import {glyphA,glyphB,missing,huge,original,glyphSb3,glyphPng} from './local-glyph-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';

test('indexes the ZIP directory once per archive and only reads demanded PNG members',async()=>{
 const f=new File([glyphSb3('left')],'private.sb3');
 const slice=f.slice.bind(f), calls=[];
 f.slice=(...args)=>{calls.push(args);return slice(...args);};
 const project=JSON.parse(await projectText(f));
 assert.equal(importedGlyphsFrom(project).length,4);
 const dirReads=calls.slice(0,2);
 assert.equal(dirReads[0][0],0);
 assert.equal(dirReads[0][1],undefined);
 const [a,b,c]=await Promise.all([readScratchGlyph(f,glyphA),readScratchGlyph(f,glyphB),readScratchGlyph(f,missing)]);
 assert.deepEqual([...new Uint8Array(await a.arrayBuffer())],[...glyphPng('left')]);
 assert.deepEqual([...new Uint8Array(await b.arrayBuffer())],[...glyphPng('left')]);
 assert.equal(c,null);
 assert.equal(calls.filter(x=>x.length===dirReads[0].length&&x.every((v,i)=>v===dirReads[0][i])).length,1);
 assert.equal(calls.filter(x=>x.length===dirReads[1].length&&x.every((v,i)=>v===dirReads[1][i])).length,1);
 const before=calls.length;
 assert.equal(await readScratchGlyph(f,'../'+glyphA),null);
 assert.equal(calls.length,before);
});

test('bounds local glyph decompression and PNG dimensions before browser decode',async()=>{
 assert.deepEqual(pngGlyphDimensions(glyphPng('left',64,64)),{w:64,h:64});
 assert.equal(pngGlyphDimensions(glyphPng('left',65,1)),null);
 assert.equal(pngGlyphDimensions(glyphPng('left',1,65)),null);
 assert.deepEqual(pngGlyphDimensions(glyphPng('left',344,44)),{w:344,h:44});
 assert.equal(pngGlyphDimensions(glyphPng('left',513,44)),null);
 assert.equal(pngGlyphDimensions(glyphPng('left',512,128)),null);
 assert.equal(pngGlyphDimensions(glyphPng('left',344,8)),null);
 const tooLarge=Buffer.alloc(32769);glyphPng('left').copy(tooLarge);
 assert.equal(pngGlyphDimensions(tooLarge),null);
 const zipped=new File([scratchZip([{name:glyphA,bytes:tooLarge,method:8}])],'bad.sb3');
 await assert.rejects(readScratchGlyph(zipped,glyphA),/不正/);
 const redirect=new File([scratchZip([{name:glyphA,bytes:glyphPng('left')}])],'bad.sb3');
 const buffer=await redirect.arrayBuffer();
 new Uint8Array(buffer)[30]='f'.charCodeAt(0);
 await assert.rejects(readScratchGlyph(new Blob([buffer]),glyphA),/不正/);
});

test('Native Full fits text against both axes; Scratch and Full keep authored width fitting',()=>{
 const scales=[],characters=[];
 const ctx={save(){},restore(){},translate(){},drawImage(){},scale(x,y){scales.push([x,y]);},fillText(...args){characters.push(args);}};
 const draw=mode=>{setStageTextMode(ctx,mode);
  drawStageText(ctx,'猫猫猫猫',10,20,10,20,'center');
  return [scales.at(-1),characters.at(-1).length];
 };
 assert.deepEqual(draw('scratch'),[[.5,1],4]);
 assert.deepEqual(draw('native'),[[.5,.5],3]);
 assert.deepEqual(draw('full'),[[.5,1],4]);
 assert.deepEqual(draw('native'),[[.5,.5],3]);
 drawStageText(ctx,'猫猫猫猫',10,20,10,100);
 assert.deepEqual(scales.at(-1),[1,1]);
 assert.equal(characters.at(-1).length,3);
});

import {studioGlyphPlan,prepareStudioGlyphs} from '../web/prepared-assets.mjs';
test('Studio preload validates unique bounded public font bytes and advances the shared count',async()=>{
 const planned=studioGlyphPlan([['猫',glyphA],['雪',glyphA],['★',original],['空',huge],['外','https://other.invalid/fonts.png']]);
 assert.deepEqual(planned,[glyphA,huge]);
 const progress=[],requests=[];
 const job={progress:(...event)=>progress.push(event)};
 const fetcher=(url,options)=>{
  assert.match(url,/^https:\/\/ne-api\.nyaitter\.jp\/api\/relay\/scratch\/projects\/1101359652\/assets\/[a-f0-9]{32}\.png$/);
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
  requests.push(url);
  return new Response(glyphPng());
 };
 const loaded=await prepareStudioGlyphs(planned,{projectId:1101359652,job,done:2,total:5,fetcher,validate:()=>{}});
 assert.equal(requests.length,2);assert.equal(loaded.files.size,2);assert.equal(loaded.missing.size,0);assert.ok(loaded.files.get(glyphA) instanceof ArrayBuffer);
 assert.deepEqual(progress,[[3,5],[4,5]]);
 const wordmark=await prepareStudioGlyphs([glyphA],{projectId:1101359652,fetcher:()=>new Response(glyphPng('left',344,44)),
  validate:(_bytes,dimensions)=>assert.deepEqual(dimensions,{w:344,h:44})});
 assert.equal(wordmark.files.size,1);
 const invalid=await prepareStudioGlyphs([huge],{projectId:1101359652,fetcher:()=>new Response(glyphPng('left',65,7)),validate:()=>assert.fail()});
 assert.deepEqual([...invalid.missing],[huge]);assert.equal(invalid.files.size,0);
 const corrupt=await prepareStudioGlyphs([huge],{projectId:1101359652,fetcher:()=>new Response(glyphPng()),validate:()=>{throw Error('broken');}});
 assert.deepEqual([...corrupt.missing],[huge]);assert.equal(corrupt.files.size,0);
 let attempts=0;
 const retry=await prepareStudioGlyphs([huge],{projectId:1101359652,fetcher:()=>++attempts===1?new Response(null,{status:503}):new Response(glyphPng()),validate:()=>{}});
 assert.equal(attempts,2);assert.equal(retry.files.size,1);
 await assert.rejects(prepareStudioGlyphs([huge],{projectId:null}),{name:'StudioGlyphError'});
 const many=Array.from({length:257},(_,i)=>[String.fromCodePoint(0x7000+i),i.toString(16).padStart(32,'0')+'.png']);
 assert.throws(()=>studioGlyphPlan(many),{name:'StudioGlyphError'});
});

import {parseProject} from '../web/charts.mjs';
import {preparePackAudio} from '../web/prepared-assets.mjs';
import {wav} from './scratch-audio-fixture.mjs';
test('Re-013 Editor-TIM and modern-stage layouts dispatch sounds separately but use the same glyph source',async()=>{
 // Re_Laser_Ext.js _ImportChart: chart and sound location can differ; main.costumes does not.
 const noteRows=['#猫雪/120/0','*EASY/3','150/3.5/8/1/null'];
 const costumes=[{name:'猫',md5ext:glyphA,rotationCenterX:3.5,rotationCenterY:3.5},
  {name:'雪',md5ext:glyphA,rotationCenterX:3.5,rotationCenterY:3.5}];
 const oldSound='11'.repeat(16)+'.wav',newSound='22'.repeat(16)+'.wav';
 const old={targets:[{isStage:true,lists:{}},{name:'main',variables:{marker:['Editor-TIM',0]},
  lists:{chart:['songsdata',noteRows]},costumes,sounds:[{name:'猫雪',md5ext:oldSound}]}]};
 const current={targets:[{isStage:true,lists:{chart:['譜面データ/charts',noteRows]}},{name:'main',costumes,
  sounds:[{name:'猫雪',md5ext:oldSound}]},{name:'MUSIC',sounds:[{name:'猫雪',md5ext:newSound}]}]};
 for(const [project,asset,height] of [[old,oldSound,16],[current,newSound,8]]){
  const parsed=parseProject(project), glyphs=studioGlyphPlan(importedGlyphsFrom(project)), events=[], calls=[];
  const job={progress:(...event)=>events.push(event)};
  assert.equal(parsed.charts[0].notes[0].height,height);
  assert.deepEqual(glyphs,[glyphA]);
  const fetcher=url=>{
   const id=new URL(url).pathname.split('/').at(-1);calls.push(id);
   return new Response(id.endsWith('.wav')?wav:glyphPng());
  };
  const {recordings,done,total}=await preparePackAudio(parsed,{remoteProject:1101359652,extra:glyphs.length,job,fetcher,validate:()=>{}});
  const stored=await prepareStudioGlyphs(glyphs,{projectId:1101359652,job,done,total,fetcher,validate:()=>{}});
  assert.deepEqual([...recordings.keys()],[asset]);assert.deepEqual([...stored.files.keys()],[glyphA]);
  assert.deepEqual(calls,[asset,glyphA]);assert.deepEqual(events,[[1,4],[2,4],[3,4]]);
 }
});
