import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {parseProject,parseRows,readRustLaserMap} from '../../web/charts.mjs';
import {writeNativeMap} from '../../web/native-map.mjs';
import {REPLAY_JUDGE_VERSION} from '../../web/replay.mjs';
import {fixtureOriginal} from '../../tools/original-pack.mjs';
import {routeScratchFixtureAudio,phaseWaiter,wav} from '../../tools/scratch-audio-fixture.mjs';
import {catalogPublishedRankSource} from '../catalog-source.mjs';
import {createMapScoreStore} from '../map-score-store.mjs';
import {createMapScoreService} from '../map-score-service.mjs';
import {pinnedJudgeModule,SCORE_WRITE_SCOPE} from '../handler.mjs';

import {createRankedGameHost} from '../ranked-game-host.mjs';

const deps=process.env.RELASER_BROWSER_DEPS, wpe=process.env.RELASER_WEBKIT_PATH;
const source=process.env.NE_HUB_CATALOG_QA?pathToFileURL(resolve(process.env.NE_HUB_CATALOG_QA)+'/'):new URL('../../../ne-hub-catalog-versions/',import.meta.url);
const {openCatalog,catalogHandler}=await import(new URL('catalog.mjs',source));
const {makeFixtureNus}=await import(new URL('fixtures/nus.mjs',source));
const sha=b=>createHash('sha256').update(b).digest('hex');
const catalogue=parseProject({targets:[{isStage:true},{name:'main',lists:{charts:['songsdata',
  ['#Boot Study/240/0','*EASY/1','0.5/1/0/1/null','1/2/0/1/null']]},
 sounds:[{name:'Boot Study',md5ext:'d299e29ce831c8417aa4256b1be64657.wav'}]}]});
const audioId=sha(wav).slice(0,32)+'.wav', title='Ranked Native Sample';
const rsf=Buffer.alloc(16+wav.length*3);rsf.write('RSF1',0);
for(let i=0;i<3;i++){rsf.writeUInt32LE(wav.length,4+4*i);wav.copy(rsf,16+wav.length*i);}
const json=value=>({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)});

for(const engine of ['Chromium','WPE WebKit'])test(engine+' real result center → v2 published score, exact replay and independent WebM rail',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:290000},async t=>{
 const {default:packed}=await import('../../dist/server/index.js');
 const bytes=await readFile(new URL('../../web-dist/rustlaser.wasm',import.meta.url));
 const judgeModule=await pinnedJudgeModule(bytes,sha(bytes));
 const dir=await mkdtemp(join(tmpdir(),'ne013-ranked-ui-')),db=openCatalog(join(dir,'ne-index.sqlite')),nus=makeFixtureNus(join(dir,'nus.sqlite'));
 t.after(async()=>{db.close();nus.close();await rm(dir,{recursive:true,force:true});});
 const store=createMapScoreStore(db,{isPublishedRevision:catalogPublishedRankSource(db)});
 const cookie=randomUUID(),reviewer=randomUUID();
 let origin,handler,catalog,gameHost,offlineHost,enabled=true,reads=0,allowView=true,started=0,published=0,list=[];
 const auth=r=>{
  const authCookie=r.headers.get('cookie')??'';
  if(authCookie.includes('qa='+cookie))return {id:'owner',displayName:'Fixture owner',actorId:18,sessionId:'fixture-session-18',scopes:[SCORE_WRITE_SCOPE],roles:[]};
  if(authCookie.includes('qa='+reviewer))return {id:'reviewer',displayName:'Fixture reviewer',actorId:19,sessionId:'fixture-session-19',scopes:['profile:read'],roles:['catalog:review']};
  return null;
 };
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,origin),request=new Request(u,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:req,duplex:'half'})});
   const send=async(r)=>{res.writeHead(r.status,Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));};
   const composed=enabled?gameHost:offlineHost;
   if(u.pathname.startsWith('/api/hub/'))return await send(await composed(request));
   if(u.pathname==='/api/v1/ranked-play'){started++;return await send(await composed(request));}
   if(u.pathname==='/api/v1/score-submissions'){
    published++;
    const body=request.clone();const r=await composed(request);
    list.push({body:await body.json(),status:r.status});return await send(r);
   }
   if(u.pathname.startsWith('/api/v1/scoreboards')){reads++;return await send(await composed(request));}
   if(u.pathname==='/main.mjs'&&enabled){
    // Loopback-only real game fixture for the prior R06 engine test. Production
    // main has no local fallback and cannot accept instance overrides.
    const r=await packed.fetch(request),main=await r.text();
    const js=main.replace('const rankedTransport=createRankedTransport(rankedScoresEnabled);', `const rankedTransport=(path,opts={})=>fetch(path,{...opts,credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',headers:opts.method==='POST'?{'Content-Type':'application/json'}:{Accept:'application/json'}});`);
    return await send(new Response(js,{headers:{'Content-Type':'text/javascript; charset=utf-8'}}));
   }
   const f=fixtureOriginal(catalogue,u);if(f)return res.writeHead(200,{'content-type':f[1]}).end(f[0]);
   if(u.pathname==='/game-sfx/bank.rsf')return res.writeHead(200,{'content-type':'application/octet-stream'}).end(rsf);
   return await send(await composed(request));
  }catch(err){t.diagnostic(err.message);if(!res.headersSent)res.writeHead(500);res.end();}
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
 origin='http://127.0.0.1:'+server.address().port;
 handler=createMapScoreService({gameOrigin:origin,authenticate:auth,authorizeRead:()=>allowView,judgeModule,store});
 catalog=catalogHandler({db,origin,authenticate:auth,nus:nus.api,boardState:handler.boardState});
 const hostOptions={gameFetch:req=>packed.fetch(req),catalogFetch:catalog,scoreService:handler};
 gameHost=createRankedGameHost({...hostOptions,configured:true});
 offlineHost=createRankedGameHost(hostOptions);
 const serverFetch=(p,opts={},who=cookie)=>fetch(origin+p,{...opts,headers:{origin,cookie:'qa='+who,...opts.headers}});
 const expectJSON=async(p,status)=>{const r=await p,v=await r.json();assert.equal(r.status,status,JSON.stringify(v));return v;};
 const chart=parseRows(['#'+title+'/240/0','*EASY/1','0.5/1/0/1/null','1/2/0/1/null'])[0];
 const blob=await writeNativeMap({title,charts:[chart],embeddedAudio:{[chart.songRow]:audioId},files:new Map([[audioId,wav]])});
 const data=new FormData();
 for(const [k,v] of Object.entries({kind:'map',title,description:'own synthetic fixture',version:'1.0',license:'fixture',rightsConfirmed:'true'}))data.set(k,v);
 data.set('file',new File([blob],'Ranked.rlmap'));
 const root=(await expectJSON(serverFetch('/api/hub/catalog',{method:'POST',body:data}),201)).item.id;
 const versionPath='/api/hub/catalog/'+root+'/versions/1.0';
 const moderate=decision=>serverFetch(versionPath+'/review',json({decision,distributionReviewed:true,contentReviewed:true,notes:'fixture'}),reviewer);
 await expectJSON(moderate('publish'),200);
 const versionBytes=Buffer.from(await (await serverFetch(versionPath+'/file',{},'visitor')).arrayBuffer());
 const decoded=await readRustLaserMap(new File([versionBytes],'Ranked.rlmap'));
 const registered=await store.registerRevision({revisionId:'catalog-approved-v1',itemId:root,itemVersion:'1.0',ordinal:0,
  format:'rlmap',engine:'ne013',judgeVersion:REPLAY_JUDGE_VERSION,approved:true,hasMods:false,chart:decoded.charts[0],
  assetRevision:sha(versionBytes),audioDigest:sha(wav),overview:{title,author:'',difficulty:'EASY'}});
 const counts=()=>db.prepare('SELECT count(*) n FROM ne_rank_score_v2').get().n;
 const rankingPath=(await expectJSON(serverFetch(versionPath,{},'visitor'),200)).item.rankedMaps[0].rankingUrl;

 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args.filter(a=>a!=='--disable-web-security')}):
   await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport:engine==='Chromium'?{width:480,height:360}:{width:412,height:915},
   deviceScaleFactor:1,hasTouch:true,acceptDownloads:true,reducedMotion:'reduce'});
 await context.addCookies([{url:origin,name:'qa',value:cookie}]);
 const page=await context.newPage();page.setDefaultTimeout(48000);
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);t.diagnostic(e.message);});
 await routeScratchFixtureAudio(page);
 const mode=engine==='Chromium'?'scratch':'native';
 await page.addInitScript(mode=>localStorage.setItem('rustlaser-screen-mode',mode),mode);
 const phase=phaseWaiter(page),tap=name=>page.getByRole('button',{name,exact:true}).tap();
 const center=page.locator('.result-score-submit'), read=page.locator('.result-scoreboard-launch:not(.result-score-submit)');
 const rail=page.locator('#result-replay'), webm=page.locator('#result-download');
 const note=async text=>page.waitForFunction(text=>document.querySelector('.result-score-submit + [role=status]')?.textContent===text,text);
 const listState=async text=>{
  try{await page.waitForFunction(text=>document.querySelector('.scoreboard-status')?.textContent.includes(text),text,{timeout:12000});}
  catch(cause){
   const state=await page.evaluate(()=>({phase:document.body.dataset.phase,dialog:document.querySelector('.result-scoreboard')?.open,content:document.querySelector('.scoreboard-status')?.textContent}));
   throw Error(JSON.stringify({expected:text,state,reads}),{cause});
  }
 };
 const history=()=>page.evaluate(async()=>(await (await import('/replay-library.mjs')).listReplayHistory()).length);
 const waitHistory=(count)=>page.waitForFunction(async n=>(await (await import('/replay-library.mjs')).listReplayHistory()).length===n,count);
 const ready=async()=>{
  await page.locator('#boot-loader').waitFor({state:'hidden',timeout:70000});
  await phase('title');await tap('PRESS START');await phase('packs');
 };
 const begin=async()=>{await page.getByRole('button',{name:/^EASY\b/}).tap();await phase('playing');await phase('ended');};
 await page.goto(origin);await ready();assert.equal(started,0);assert.equal(reads,0);assert.equal(published,0);
 await tap('Manage Package');await phase('nyaddon');
 await page.locator('#project').setInputFiles({name:'Ranked.rlmap',mimeType:'application/zip',buffer:versionBytes});
 await phase('songs');
 const all=page.getByRole('button',{name:RegExp('^'+title+' EASY')});
 await all.tap();await phase('playing');await phase('ended');await waitHistory(1);
 await center.waitFor({state:'visible'});
 assert.equal(started,1);assert.equal(counts(),0);assert.equal(published,0);
 const rect=await center.boundingBox(), rects=await Promise.all([read,rail,webm,page.locator('#result-back')].map(el=>el.boundingBox()));
 const overlap=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
 assert.ok(rects.every(b=>b&&!overlap(rect,b)),JSON.stringify([rect,rects]));
 assert.ok(!overlap(rects[1],rects[2])&&rects[0].width>=44&&rects[0].height>=44);
 assert.ok(Math.abs(rect.x+rect.width/2-page.viewportSize().width/2)<1);
 await read.tap();await listState('まだ公開された記録がありません');
 await page.keyboard.press('Escape');await phase('ended');
 assert.equal(await page.locator('.result-scoreboard').isVisible(),false);
 allowView=false;await read.tap();await listState('閲覧する権限がありません');
 await page.locator('.result-scoreboard').getByRole('button',{name:'戻る'}).tap();allowView=true;
 const pt=[rect.x+rect.width/2,rect.y+rect.height/2];
 await page.touchscreen.tap(...pt);await page.touchscreen.tap(...pt);
 await note('公開済み');
 assert.equal(counts(),1);assert.equal(published,1);
 const sent=list[0];assert.equal(sent.status,201);assert.equal(sent.body.mapHash,registered.mapHash);
 assert.equal(sent.body.revisionId,registered.revisionId);assert.equal(sent.body.replay.chartDigest,registered.chartDigest);
 assert.equal(sent.body.replay.kind,'nelaser-replay');
 assert.ok(sent.body.replay.frames.length>1);
 const savedReplay=await page.evaluate(async()=>{
   const lib=await import('/replay-library.mjs'),row=(await lib.listReplayHistory())[0];
   return JSON.parse(JSON.stringify(await lib.readReplay(row.id)));
 });
 assert.deepEqual(sent.body.replay,savedReplay);
 for(const key of ['actorId','sessionId','assetRevision','webm','locator'])assert.equal(Object.hasOwn(sent.body,key),false);
 const ranked=await expectJSON(serverFetch(rankingPath,{},'visitor'),200);
 assert.equal(ranked.entries.length,1);assert.equal(ranked.entries[0].score,sent.body.replay.result.score);
 assert.equal(await history(),1);
 await read.tap();await listState('掲載順 1–1');
 await page.getByRole('button',{name:'1番のリプレイを再生'}).tap();
 await phase('replay');await phase('ended');assert.equal(await history(),1);
 const afterReplayCount=published;assert.equal(afterReplayCount,1);
 assert.equal(await page.locator('#result-replay-status').textContent(),'');
 // Existing local replay is independent of, and doesn't repeat, the submitted one.
 await rail.tap();await phase('replay');await phase('ended');
 assert.equal(await history(),1);assert.equal(published,1);
 const noReplay=structuredClone(sent.body);delete noReplay.replay;
 await expectJSON(serverFetch('/api/v1/score-submissions',json(noReplay)),422);assert.equal(counts(),1);

 await page.locator('#result-back').tap();
 if((await page.evaluate(()=>document.body.dataset.phase))==='songs'){await all.tap();await phase('playing');}else await begin();
 await phase('ended');await waitHistory(2);await center.waitFor();
 await context.clearCookies();
 await center.tap();await note('ログインが必要です');assert.equal(counts(),1);
 await context.addCookies([{url:origin,name:'qa',value:cookie}]);
 await expectJSON(moderate('reject'),200);
 await center.tap();await note('譜面の公開版を確認できません');assert.equal(counts(),1);
 await read.tap();await listState('公開されていません');assert.equal(await history(),2);
 assert.ok(await rail.isVisible()&&await webm.isVisible());
 assert.deepEqual(list.map(x=>x.status),[201,422,401,422]);
 await page.locator('.result-scoreboard').getByRole('button',{name:'戻る'}).tap();
 t.diagnostic('R06 passed: center dedupe, local/public replay, missing replay, same-session auth, source withdrawal');
 // Run the existing independent WebM action after security/readback checks.
 // It may be slow on relayed Chromium/WPE hosts; don't confuse encoder latency with a failed score receipt.
 if(process.env.NE_R06_ASSERT_WEBM==='1'){
  await t.test('independent local WebM bytes after source withdrawal',async()=>{
   const download=page.waitForEvent('download',{timeout:90000});void download.catch(()=>{});
   await webm.tap();await phase('replay',45000);await phase('ended',72000);
   const movie=await download;assert.match(movie.suggestedFilename(),/\.webm$/);
   const exported=join(dir,'synthetic-result.webm');await movie.saveAs(exported);
   const webmBytes=await readFile(exported);assert.equal(webmBytes.subarray(0,4).toString('hex'),'1a45dfa3');
   assert.ok(webmBytes.length>1024);
   assert.equal(await history(),2);assert.equal(published,4);
  });
 }
 assert.deepEqual(errors,[]);
 enabled=false;const before=started;
 await page.reload();await ready();assert.equal(await center.count(),0);assert.equal(started,before);
 t.diagnostic(JSON.stringify({starting:started,published,hiddenOnStatic:await center.count(),browser:engine,controls:[rect,...rects]}));
});
