import {test} from 'node:test';
import assert from 'node:assert/strict';
import {studioCardMetadata,studioPage,studioTitleLines} from '../web/studio.mjs';
import {scratchImageURL} from '../web/scratch-relay.mjs';

test('NYADDON cards preserve the title/author chosen by the index and validate scoped media',()=>{
 const card={id:4321,title:'One:Two:Three',author:'ExampleAuthor',cardAuthor:'ExampleAu',
  thumbnail:'/api/relay/scratch/thumbnails/4321',avatar:'/api/relay/scratch/avatars/9876'};
 assert.deepEqual(studioCardMetadata(card),card);
 assert.equal(studioCardMetadata({...card,thumbnail:'/api/relay/scratch/thumbnails/4'}).thumbnail,null);
 for(const url of ['https://bad.invalid/api/relay/scratch/thumbnails/1','//bad.invalid/x','/api/relay/scratch/thumbnails/1?token=bad',
  '/api/relay/scratch/thumbnails/1\n','/api/relay/scratch/thumbnails/9007199254740992','/api/relay/scratch/projects/1'])
  assert.equal(scratchImageURL(url),null);
 assert.equal(scratchImageURL(card.avatar),'https://ne-api.nyaitter.jp'+card.avatar);
});

test('full titles longer than the old limits are preserved and wrapped without splitting emoji',()=>{
 const full='0123456789🎵'+' long label '.repeat(21)+'識別';
 assert.equal(studioCardMetadata({id:9,title:full}).title,full);
 const lines=studioTitleLines(full,11);
 assert.equal(lines[0],'0123456789🎵');
 assert.ok(lines.length>2);
 assert.equal(lines.join(''),full);
});

test('catalog artwork is optional and no arbitrary hosts come from public data',async()=>{
 const requests=[];
 const {projects}=await studioPage(async(url,limit,timeout,options)=>{
  requests.push(url);assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  return {projects:[{id:7,title:'Only data',thumbnail:'/api/relay/scratch/thumbnails/7',avatar:'https://any.invalid/abc'},
   {id:'7',title:'Not a numeric ID'},null,{id:9007199254740992,title:'Unsafe ID'}],nextOffset:null,exhausted:true};
 },0);
 assert.equal(requests.length,1);
 assert.equal(projects.length,1);assert.equal(projects[0].avatar,null);
 assert.equal(projects[0].thumbnail,'/api/relay/scratch/thumbnails/7');
 assert.equal(JSON.stringify(projects).includes('any.invalid'),false);
});

test('end, safety-limited result and mismatched snapshots are distinct',async()=>{
 const snapshot='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',q='猫とレーザー';
 const projects=Array.from({length:24},(_,i)=>({id:i+1,title:'BeatMap '+i}));
 const fetcher=(url,exhausted=false)=>{
  const u=new URL(url);assert.equal(u.searchParams.get('snapshot'),snapshot);assert.equal(u.searchParams.get('q'),q);
  return {projects,nextOffset:null,exhausted,snapshot};
 };
 const limited=await studioPage(u=>fetcher(u),2400,{q,snapshot});
 assert.equal(limited.nextOffset,null);assert.equal(limited.exhausted,false);
 assert.equal((await studioPage(u=>fetcher(u,true),2400,{q,snapshot})).exhausted,true);
 await assert.rejects(studioPage(async()=>({projects,nextOffset:null,exhausted:true}),24,{q,snapshot}),/無効/);
});
