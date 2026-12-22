import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 normalizeReplayExport,readReplayExportPrefs,writeReplayExportPrefs,replayExportFrame,replayExportFrameLabel,
 replayExportTimeline,replayExportJudgementTime,replayExportAudioPlan,
} from '../web/replay-export.mjs';

test('replay export preferences default to 4:3 with every HUD group on and persist safely',()=>{
 assert.deepEqual(normalizeReplayExport(null),{aspect:'4:3',hud:{titleDifficulty:true,scoreCombo:true,justPercent:true,keyGuide:true,timingBar:true}});
 let stored=null,storage={getItem:()=>stored,setItem:(_,v)=>stored=v};
 assert.deepEqual(readReplayExportPrefs(storage).aspect,'4:3');
 const saved=writeReplayExportPrefs({aspect:'16:9',hud:{scoreCombo:false,keyGuide:false}},storage);
 assert.deepEqual(saved,{aspect:'16:9',hud:{titleDifficulty:true,scoreCombo:false,justPercent:true,keyGuide:false,timingBar:true}});
 assert.deepEqual(readReplayExportPrefs(storage),saved);
 // Corrupt / unknown values fall back instead of breaking export.
 stored='{not json';assert.equal(readReplayExportPrefs(storage).aspect,'4:3');
 stored=JSON.stringify({aspect:'1:1',hud:{timingBar:0}});const fixed=readReplayExportPrefs(storage);
 assert.equal(fixed.aspect,'4:3');assert.equal(fixed.hud.timingBar,false);assert.equal(fixed.hud.titleDifficulty,true);
 const failing={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
 assert.equal(readReplayExportPrefs(failing).aspect,'4:3');
 assert.equal(writeReplayExportPrefs({aspect:'9:16'},failing).aspect,'9:16');
});

test('replay export frame dimensions are even, respect 4:3 default and follow quality',()=>{
 const f=(aspect,quality,extra={})=>replayExportFrame({aspect,quality,...extra});
 assert.deepEqual(f('4:3',360),{width:480,height:360,mode:'scratch',aspect:'4:3',quality:360});
 assert.deepEqual(f('4:3',720),{width:960,height:720,mode:'scratch',aspect:'4:3',quality:720});
 assert.deepEqual(f('4:3',1080),{width:1440,height:1080,mode:'scratch',aspect:'4:3',quality:1080});
 assert.deepEqual(f(undefined,360),{width:480,height:360,mode:'scratch',aspect:'4:3',quality:360});
 assert.deepEqual(f('16:9',360),{width:640,height:360,mode:'native',aspect:'16:9',quality:360});
 assert.deepEqual(f('16:9',1080),{width:1920,height:1080,mode:'native',aspect:'16:9',quality:1080});
 assert.deepEqual(f('9:16',360),{width:360,height:640,mode:'native',aspect:'9:16',quality:360});
 assert.deepEqual(f('9:16',720),{width:720,height:1280,mode:'native',aspect:'9:16',quality:720});
 assert.deepEqual(f('screen',1080,{currentWidth:393,currentHeight:800,screenMode:'native'}),
  {width:530,height:1080,mode:'native',aspect:'screen',quality:1080});
 assert.deepEqual(f('screen',720,{currentWidth:480,currentHeight:360,screenMode:'scratch'}),
  {width:960,height:720,mode:'scratch',aspect:'screen',quality:720});
 assert.equal(f('4:3',999).quality,360);
 assert.equal(replayExportFrameLabel({width:480,height:360,quality:360}),'480×360 / 軽量 360p');
});

test('replay export audio plan matches the live music/hit schedule on a virtual clock',()=>{
 const replay={options:{skipMs:0,skipBeforeMs:null,inputOffsetMs:25,sfxOffsetMs:10}};
 const chart={offset:0};
 const buffer={duration:30},hitBuffer={duration:.2};
 const planInfo=replayExportAudioPlan({replay,chart,buffer,noteTimes:[500,500,1000,3000],hitBuffer,musicGain:.5,sfxGain:.2});
 assert.deepEqual(planInfo.timeline.clock,{startAt:4,audioStartMs:0,audioOrigin:4,skipMs:0,prepareMs:4000});
 assert.equal(replayExportJudgementTime(planInfo.timeline,4),-25);
 const events=planInfo.plan.finish(7);
 assert.equal(events.length,4);
 assert.deepEqual([events[0].start,events[0].offset,events[0].gain],[4,0,.5]);
 // 3 unique cue times; default SFX offset -90 + replay sfxOffset 10 = -80 ms.
 assert.deepEqual(events.slice(1).map(e=>[Number(e.start.toFixed(4)),e.gain]),[[4.42,.2],[4.92,.2],[6.92,.2]]);
 // Muted SFX writes no hit events; music stays audible at its gain.
 const muted=replayExportAudioPlan({replay,chart,buffer,noteTimes:[500,1000],hitBuffer:null,musicGain:.3,sfxGain:0});
 assert.deepEqual(muted.plan.finish(5).map(e=>[e.start,e.gain]),[[4,.3]]);
 // SKIP INTRO starts the music later and drops cues before the skip target.
 const skipped={options:{skipMs:1000,skipBeforeMs:1000,inputOffsetMs:0,sfxOffsetMs:0}};
 const s=replayExportAudioPlan({replay:skipped,chart,buffer,noteTimes:[500,1000,3000],hitBuffer,musicGain:1,sfxGain:1});
 assert.deepEqual(s.timeline.clock,{startAt:3,audioStartMs:0,audioOrigin:3,skipMs:1000,prepareMs:4000});
 assert.deepEqual(s.plan.finish(6).map(e=>Number(e.start.toFixed(3))),[3,3.91,5.91]);
 assert.throws(()=>replayExportAudioPlan({replay,chart,buffer,noteTimes:[],hitBuffer:null,musicGain:1,sfxGain:1}),/ヒット音/);
});
