import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRankedTransport,RANKED_API_ORIGIN as api,RANKED_GAME_ORIGIN as app} from '../web/ranked-score-policy.mjs';
import {beginMapScore,uploadMapScore} from '../web/map-score-submission.mjs';
import {createScoreboardClient} from '../web/scoreboard-client.mjs';
import {replayCanSubmitScore,validateReplay} from '../web/replay.mjs';

const hash='a'.repeat(64);
const ranked='/api/v1/ranked-play',submit='/api/v1/score-submissions',board='/api/v1/scoreboards/'+hash+'/entries';
const clean=()=>({kind:'nelaser-replay',version:1,judgeVersion:'ne013-judge-v1',chartDigest:hash,
 options:{inputOffsetMs:0,skipMs:0,skipBeforeMs:null,sfxOffsetMs:0},frames:[[0,0,0],[1700,0,0]],pauses:[],
 result:{score:0,rank:'F',counts:[0,0,1],justPercent:0}});

test('build disabled, HTTP, foreign/old host, lookalike, port and preview cannot issue credentials',()=>{
 let calls=0;
 const env=origin=>({location:{origin},fetch(){calls++;}});
 assert.equal(createRankedTransport(false,env(app)),null);
 assert.equal(createRankedTransport('1',env(app)),null);
 for(const origin of ['http://game.nyaitter.jp','https://013.nyaitter.jp','https://gamer.nyaitter.jp',
  'https://game.nyaitter.jp.invalid','https://game.nyaitter.jp:8443','null','https://root.github.io'])
  assert.equal(createRankedTransport(true,env(origin)),null,origin);
 assert.equal(calls,0);
});

test('exact fixed routes and allowlisted methods only; no bearer, custom header, cookies to other hosts or redirect fallback',async()=>{
 const calls=[],env={location:{origin:app},fetch:(...args)=>{calls.push(args);return Promise.reject(new Error('network intentionally unavailable'));}};
 const transport=createRankedTransport(true,env);
 const signal=new AbortController().signal;
 await assert.rejects(transport(ranked,{method:'POST',body:'{}',signal,headers:{Authorization:'fixture-not-a-real-secret'},
  credentials:'same-origin',redirect:'follow',mode:'no-cors'}),/network/);
 assert.deepEqual(calls[0],[api+ranked,{method:'POST',signal,body:'{}',headers:{'Content-Type':'application/json'},
  credentials:'include',mode:'cors',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'}]);
 await assert.rejects(transport(board+'?limit=20&offset=0'),/network/);
 await assert.rejects(transport(board+'/10/replay'),/network/);
 const invalid=[
  ['//unrelated.invalid'+ranked,'POST'],[api+ranked,'POST'],[ranked+'?next=redirect','POST'],
  ['/api/hub/session','GET'],[submit,'GET'],[board,'POST'],[board+'/junk','GET'],
  [board+'/10/replay?limit=2&offset=0','GET'],[board+'?offset=0&url=//unrelated.invalid','GET'],
  [board+'?limit=20&offset=0#fragment','GET'],[board+'?limit=20&offset=0\n','GET'],['/api/v1/scoreboards/'+hash+'/entries/01/replay','GET'],
  [board.replace('/entries','%2Fentries'),'GET'],[ranked,'OPTIONS'],
 ];
 for(const [path,method] of invalid)assert.throws(()=>transport(path,{method,body:method==='POST'?'{}':undefined}),/Unsupported/);
 assert.equal(calls.length,3);
 assert.throws(()=>createScoreboardClient(),/bound ranked transport/);
});

test('Note mode cannot get a start ticket or masquerade as supported replay on submit',async()=>{
 const fingerprint={chartDigest:hash,audioDigest:hash,assetRevision:hash};
 const options={configured:true,publishReplay:true,mapHash:hash,revisionId:'map-rev-A',
  playTicket:'c49867d1-706f-4e1f-afc2-c81b34fe5ce3',overview:{title:'Original',author:'',difficulty:'HARD'}};
 let calls=0;
 const mock=async(path,opts)=>{calls++;assert.equal(opts.method,'POST');return Response.json({code:'chart_revision_unavailable'},{status:404});};
 assert.equal(await beginMapScore(fingerprint,{noteTouch:true,fetcher:mock}),null);
 assert.equal(await beginMapScore(fingerprint,{fetcher:mock}),null);
 assert.equal(await beginMapScore(fingerprint,{noteTouch:false}),null);
 const note={...clean(),version:2,judgeVersion:'ne013-judge-note-v5',frames:[[0,0,0,[0],[1]],[1700,0,0]]};
 assert.equal(replayCanSubmitScore(note),false);
 const legacyNote4={...note,judgeVersion:'ne013-judge-note-v4'};
 assert.equal(validateReplay(legacyNote4),true,'v4 note recordings stay playable');
 assert.equal(replayCanSubmitScore(legacyNote4),false,'v4 note recordings stay unsubmittable');
 const legacyNote={...note,judgeVersion:'ne013-judge-note-v3'};
 assert.equal(validateReplay(legacyNote),true,'v3 note recordings stay playable');
 assert.equal(replayCanSubmitScore(legacyNote),false,'v3 note recordings stay unsubmittable');
 const legacyNote2={...note,judgeVersion:'ne013-judge-note-v2'};
 assert.equal(validateReplay(legacyNote2),true,'v2 note recordings stay playable');
 assert.equal(replayCanSubmitScore(legacyNote2),false,'v2 note recordings stay unsubmittable');
 for(const replay of [note,{...note,frames:clean().frames},{...note,version:1,judgeVersion:'ne013-judge-v1'}])
  assert.equal((await uploadMapScore(replay,{...options,fetcher:mock})).code,'replay_required_or_unsupported');
 assert.equal((await uploadMapScore(clean(),options)).code,'not_configured');
 assert.equal(calls,0);
 assert.equal(await beginMapScore(fingerprint,{noteTouch:false,fetcher:mock}),null);
 assert.equal((await uploadMapScore(clean(),{...options,fetcher:mock})).code,'chart_revision_unavailable');
 assert.equal(calls,2);
});
