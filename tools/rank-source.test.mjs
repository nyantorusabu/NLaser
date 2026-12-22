import assert from 'node:assert/strict';
import {test} from 'node:test';
import {rankSource,rankSourceLabel} from '../web/rank-source.mjs';
import {beginMapScore} from '../web/map-score-submission.mjs';

const fingerprint={assetRevision:'a'.repeat(64),audioDigest:'b'.repeat(64),chartDigest:'c'.repeat(64)};
const revision={...fingerprint,itemId:'work-a',itemVersion:'2.0',ordinal:3,revisionId:'release-a'};
const source={format:'rlpack',workId:'work-a',version:'2.0',ordinal:3,title:'Published Pack'};
test('only public provenance fields survive, and standalone Map is not presented as a Pack',()=>{
 assert.deepEqual(rankSource({...source,storageRef:'never surface',owner:'private'},revision),source);
 assert.equal(rankSourceLabel(rankSource(source)),'Pack：Published Pack（版 2.0）');
 assert.equal(rankSourceLabel(rankSource({...source,format:'rlmap',title:'Separate'})),'Map：Separate（版 2.0）');
 assert.equal(rankSource({...source,version:'9.0'},revision),null);
 assert.equal(rankSource({...source,title:'A\nB'}),null);
 assert.equal(rankSourceLabel(rankSource(undefined)),'');
});

test('start body never claims a Pack and only matching server provenance becomes a game label',async()=>{
 let received;
 const wire=async(_path,opts,label)=>{
  received=JSON.parse(opts.body);return Response.json({mapHash:'d'.repeat(64),revisionId:revision.revisionId,
   revision,playTicket:'1c6340e4-29b8-4eec-8fb4-e09198cd3577',expiresAt:1700000000000,source:label},{status:201});
 };
 const start=label=>beginMapScore({...fingerprint,source:label},{noteTouch:false,fetcher:(p,o)=>wire(p,o,label)});
 assert.deepEqual((await start(source)).source,source);
 assert.deepEqual(received,fingerprint);
 const wrong=await start({...source,workId:'work-b'});
 assert.equal(wrong.revision.revisionId,revision.revisionId);
 assert.equal(wrong.source,undefined);
});
