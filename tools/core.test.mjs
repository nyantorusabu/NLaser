import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseProject,parseRows,groupSongs,demo} from '../web/charts.mjs';
import {createApp} from '../worker/server.mjs';
import {studioCardMetadata,studioPage,studioProject} from '../web/studio.mjs';
const fixtures={targets:[{isStage:true,lists:{a:['譜面データ/charts',['#Test/150/140','*Hard/12','0/1/0/1/2','3/3/40/1/null','bpm/4/180','spd/6/-1','cam/1/2/abs','col/2/4/null/null/23']]}},{name:'MOD-Test',blocks:{never:'exec'}}]};
test('extracts timed notes, id links, reverse speed, and mod name as data',()=>{
 const p=parseProject(fixtures);const c=p.charts[0];
 assert.deepEqual(c.edges,[[0,1]]);
 assert.deepEqual(c.speed,[[6,-1]]);assert.equal(c.offset,140);
 assert.deepEqual(p.mods,['MOD-Test']);assert.equal(JSON.stringify(p).includes('never'),false);
 assert.equal(demo().edges.length,6);
});
test('studio only downloads one user-selected public project through the Ne:Server relay metadata',async()=>{
 const calls=[],snapshot='01234567-89ab-cdef-0123-456789abcdef';
 const get=async(raw,limit,timeout,opts)=>{
  const u=new URL(raw);calls.push({u,limit,timeout,opts});
  assert.equal(u.origin,'https://ne-api.nyaitter.jp');
  assert.equal(opts.method,'GET');assert.equal(opts.credentials,'omit');assert.equal(opts.mode,'cors');
  assert.equal(opts.redirect,'error');assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.cache,'no-store');
  if(u.pathname==='/api/relay/scratch/studio'){
   assert.equal(u.searchParams.get('q'),'');assert.equal(u.searchParams.get('offset'),'0');
   return {projects:[{id:151,title:'Test',author:'A',thumbnail:'/api/relay/scratch/thumbnails/151'}],nextOffset:null,exhausted:true,snapshot};
  }
  assert.equal(u.pathname,'/api/relay/scratch/projects/151');
  assert.equal(u.searchParams.has('token'),false);assert.equal(JSON.stringify(opts).includes('token'),false);
  return fixtures;
 };
 const page=await studioPage(get,0);
 assert.equal(calls.length,1);
 assert.equal(page.snapshot,snapshot);assert.equal(page.projects.length,1);
 const parsed=await studioProject(get,page.projects[0].id);
 assert.equal(parsed.charts[0].title,'Test');assert.equal(JSON.stringify(parsed).includes('TEST'),false);
 assert.deepEqual(calls.map(c=>c.u.pathname),['/api/relay/scratch/studio','/api/relay/scratch/projects/151']);
 assert.equal(calls[1].limit,20*1024*1024);assert.equal(calls[1].timeout,22000);
 await assert.rejects(studioProject(get,'https://bad.invalid/'),/ID/);
 assert.equal(calls.length,2);
 const a=createApp({'/':['text/html','test']});
 const response=await a.fetch(new Request('https://test.invalid/'));
 const csp=response.headers.get('content-security-policy');
 assert.match(csp,/connect-src 'self' https:\/\/ne-api\.nyaitter\.jp/);
 assert.match(csp,/img-src 'self' blob: https:\/\/ne-api\.nyaitter\.jp/);
 assert.equal(/trampoline|projects\.scratch\.mit\.edu/.test(csp),false);
});

test('song menu preserves distinct authored headers and source difficulty order',()=>{
 const charts=parseRows([
   '#One/150/0','*Hard/12','1/1/0/1/null','*Normal/8','2/1/0/1/null',
   '#One/150/0','*Another/16','1/1/0/1/null',
   '#Two/120/0','*Empty/9',
 ]);
 const menu=groupSongs(charts);
 assert.deepEqual(menu.map(s=>[s.title,s.charts.map(c=>c.difficulty)]),
   [['One',['Hard','Normal']],['One',['Another']]]);
 assert.notEqual(menu[0].charts[0].songRow,menu[1].charts[0].songRow);
 assert.equal(groupSongs(charts.slice(0,2).map(({songRow,...c})=>c)).length,1);
});

test('studio pagination limits relay pages and validates the next offset',async()=>{
 const calls=[],snapshot='01234567-89ab-cdef-0123-456789abcdef';
 const projects=Array.from({length:24},(_,i)=>({id:1000+i,title:'first '+i}));
 const fetcher=async raw=>{
  const url=new URL(raw);calls.push(url);
  assert.equal(url.origin,'https://ne-api.nyaitter.jp');
  assert.equal(url.pathname,'/api/relay/scratch/studio');
  assert.equal(url.searchParams.get('q'),'猫');
  const offset=Number(url.searchParams.get('offset'));
  assert.equal(url.searchParams.get('snapshot'),offset===0?null:snapshot);
  return offset===0?{projects,nextOffset:24,exhausted:false,snapshot}
   :{projects:[{id:2123,title:'later',author:'B',thumbnail:'/api/relay/scratch/thumbnails/2123'}],nextOffset:null,exhausted:true,snapshot};
 };
 const first=await studioPage(fetcher,0,{q:'猫'});
 assert.equal(first.nextOffset,24);assert.equal(first.exhausted,false);assert.equal(first.projects.length,24);
 assert.equal(first.snapshot,snapshot);assert.equal(first.projects.some(x=>x.id===1024),false);
 const last={id:2123,title:'later',author:'B',thumbnail:'/api/relay/scratch/thumbnails/2123'};
 assert.deepEqual(await studioPage(fetcher,24,{q:'猫',snapshot}),{projects:[studioCardMetadata(last)],nextOffset:null,exhausted:true,snapshot});
 assert.equal(calls.length,2);
 // Invalid offsets are rejected before any fetch; malformed relay shapes never
 // become a usable page.
 const before=calls.length;
 await assert.rejects(studioPage(fetcher,-1,{q:'猫'}),/ページ/);
 await assert.rejects(studioPage(fetcher,1_000_001,{q:'猫'}),/ページ/);
 assert.equal(calls.length,before);
 const page=raw=>({projects:raw.projects??[last],nextOffset:raw.nextOffset===undefined?null:raw.nextOffset,
  exhausted:raw.exhausted??true,...(raw.snapshot!==undefined?{snapshot:raw.snapshot}:{snapshot})});
 const mismatched='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
 await assert.rejects(studioPage(()=>page({snapshot:mismatched}),0,{snapshot}),/無効/);
 await assert.rejects(studioPage(()=>page({snapshot:'not-a-snapshot'}),0),/無効/);
 await assert.rejects(studioPage(()=>page({projects:Array.from({length:25},(_,i)=>({id:i+1,title:'x'})),nextOffset:null,exhausted:true}),0),/無効/);
 await assert.rejects(studioPage(()=>page({nextOffset:24,exhausted:true}),0),/無効/);
 await assert.rejects(studioPage(()=>page({nextOffset:0,exhausted:false}),4),/無効/);
});

test('the shipped index and individual original score require no upstream network',async()=>{
 const {default:app}=await import('../dist/server/index.js');
 const path=n=>new Request('https://test.invalid/'+n);
 const rows=await (await app.fetch(path('original-index.mjs'))).text();
 const index=await import('data:text/javascript;base64,'+Buffer.from(rows).toString('base64'));
 const data=index.default;
 assert.match(index.revision,/^[a-f0-9]{64}$/);
 assert.equal(data.length,29);
 assert.ok(data.every(d=>d.originalId>=0&&!Object.hasOwn(d,'notes')));
 const score=await app.fetch(path('api/original-chart/'+data[0].originalId));
 assert.equal(score.status,200);
 const original=await score.json();
 assert.equal(original.difficulty,data[0].difficulty);
 assert.equal(original.catalogueRevision,index.revision);
 assert.equal((await app.fetch(path('api/original'))).status,404);
 assert.equal((await app.fetch(path('api/original-chart/9000'))).status,404);
});

test('legacy songsdata is supported and only the Editor-TIM marker doubles heights',()=>{
 const rows=['#Old/180/0','*Hard/12','150/3.5/25/1.8/6','cam/151/0.5/abs','line/151/3.5/13/2','bpm/151.5/180','col/151.5/2/null/null/23','152/3/-12.5/1/null'];
 const main={name:'main',lists:{a:['songsdata',rows]}};
 const legacy={...main,variables:{x:['Editor-TIM',0]}};
 const plain=parseProject({targets:[{isStage:true},main]}).charts[0];
 const converted=parseProject({targets:[{isStage:true},legacy]}).charts[0];
 assert.deepEqual(converted,{...plain, notes:plain.notes.map(n=>({...n,height:n.height*2}))});
 assert.deepEqual(converted.edges,[[0,1]]);
 const stage={isStage:true,lists:{s:['譜面データ/charts',['#Stage/130/0','*H/9','1/1/8/1/null']]}};
 assert.equal(parseProject({targets:[stage,main]}).charts[0].notes[0].height,8);
 assert.equal(parseProject({targets:[stage,legacy]}).charts[0].notes[0].height,16);
});
