import assert from 'node:assert/strict';
import test from 'node:test';
import {presentedContextTime} from '../web/playback-clock.mjs';
test('output time respects normal offset and rejects an unrelated WPE performance epoch',()=>{
 assert.equal(presentedContextTime(2.255,3358,{contextTime:2.252,performanceTime:5608}),2.255);
 assert.equal(presentedContextTime(1.222,2304,{contextTime:1.18,performanceTime:2301.5}),1.1824999999999999);
 assert.equal(presentedContextTime(4,500,{contextTime:3.98,performanceTime:501}),3.979);
 for(const t of [undefined,{}, {contextTime:0,performanceTime:40},{contextTime:Infinity,performanceTime:40},
  {contextTime:3.99,performanceTime:Infinity},{contextTime:4.01,performanceTime:400},
  {contextTime:2,performanceTime:1}])assert.equal(presentedContextTime(4,12_000,t),4);
});
