import {test} from 'node:test';
import assert from 'node:assert/strict';
import {studioCardMetadata,studioPage,studioTitleLines} from '../web/studio.mjs';

test('NYADDON cards use case-sensitive title cleanup and full titles',()=>{
 const source={id:4321,creator_id:9876,username:'ExampleAuthor',
  title:'　音ゲー：ZERONEIII ZERONEⅢ ZERONE ReLASER [] One:Two:Three　'};
 assert.deepEqual(studioCardMetadata(source),{
  id:4321,title:'One:Two:Three',author:'ExampleAuthor',cardAuthor:'ExampleAu',
  thumbnail:'https://trampoline.turbowarp.org/thumbnails/4321?width=240&height=180',
  avatar:'https://trampoline.turbowarp.org/avatars/9876?width=32&height=32',
 });
 assert.equal(studioCardMetadata({id:1,title:'123456789:文'}).title,'123456789:文');
 assert.equal(studioCardMetadata({id:1,title:'123456789🎵文'}).title,'123456789🎵文');
 assert.equal(studioCardMetadata({id:1,title:'relaser [光]：残る'}).title,'relaser [光]残る');
 assert.equal(studioCardMetadata({id:1,title:'ReLASER： []'}).title,'Scratch #1');
});

test('full titles longer than the old limits are preserved and wrapped without splitting emoji',()=>{
 const full='0123456789🎵'+' long label '.repeat(21)+'識別';
 assert.equal(studioCardMetadata({id:9,title:full}).title,full);
 const lines=studioTitleLines(full,11);
 assert.equal(lines[0],'0123456789🎵');
 assert.ok(lines.length>2);
 assert.equal(lines.join(''),full);
});

test('catalog artwork comes only from validated public IDs, with no extra catalog fetch',async()=>{
 const requests=[];
 const {projects}=await studioPage(async(url,limit,timeout,options)=>{
  requests.push(url);
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
  return [
   {id:7,creator_id:'https://any.invalid',title:'Only data',image:'https://any.invalid/abc'},
   {id:'7',title:'Not a numeric ID'},null,
   {id:9007199254740992,title:'Unsafe ID'},
  ];
 },0);
 assert.equal(requests.length,1);
 assert.equal(projects.length,1);assert.equal(projects[0].avatar,null);
 assert.equal(projects[0].thumbnail,'https://trampoline.turbowarp.org/thumbnails/7?width=240&height=180');
 assert.equal(JSON.stringify(projects).includes('any.invalid'),false);
});

test('the exact end is distinguishable from a safety-limited full page',async()=>{
 const last=Array.from({length:24},(_,i)=>({id:i+1,title:'BeatMap '+i}));
 const limited=await studioPage(async()=>last,2400);
 assert.equal(limited.nextOffset,null);
 assert.equal(limited.exhausted,false);
 const exhausted=await studioPage(async()=>last.slice(0,23),2400);
 assert.equal(exhausted.nextOffset,null);
 assert.equal(exhausted.exhausted,true);
});
