import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {playRecordRevision} from '../web/play-records.mjs';
import {replayChartDigest} from '../web/replay.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {routeScratchFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const original=parseProject({targets:[{isStage:true},{name:'main',lists:{chart:['songsdata',
 ['#Move/120/0','*EASY/2','1/1/0/1/null']]},sounds:[{name:'Move',md5ext:'d299e29ce831c8417aa4256b1be64657.wav'}]}]});
const scoreKey='rustlaser-play-record-v1:'+JSON.stringify(['original',0,0,'Move','EASY',playRecordRevision(original.charts[0])]);
const unfinished='rustlaser-play-record-v1:'+JSON.stringify(['local:pending',0,0,'Custom','HARD','fixture-rev']);

for(const engine of ['Chromium','WPE WebKit'])test(engine+' moves an explicit portable profile across two browser origins without implicit upload',{
 skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:210000,
},async t=>{
 const {createNe013Handler,GAME_FAMILY_MOUNT}=await import('../dist/server/index.js');
 const opens=[];
 async function serve(mountPath){
  const app=createNe013Handler({mountPath});
  const server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://127.0.0.1'),local=new URL(url);
   if(!url.pathname.startsWith(mountPath)){res.writeHead(404);res.end();return;}
   local.pathname=url.pathname.slice(mountPath.length-1);
   const fixture=fixtureOriginal(original,local);
   if(fixture){res.setHeader('content-type',fixture[1]);res.end(fixture[0]);return;}
   opens.push({method:req.method,route:url.pathname});
   const response=await app.fetch(new Request(url,{method:req.method}));
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
  return 'http://127.0.0.1:'+server.address().port+mountPath;
 }
 const [originalURL,dest]=await Promise.all([serve('/'),serve(GAME_FAMILY_MOUNT)]);
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const b=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>b.close());
 const page=await b.newPage({viewport:{width:480,height:800},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await routeScratchFixtureAudio(page);
 const wait=phaseWaiter(page),button=id=>page.locator('#migration-profile-'+id);
 const settings=async url=>{
  await page.goto(url);await wait('title',60000);
  await page.getByRole('button',{name:'PRESS START'}).click();await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');
  await page.locator('#picker-settings').click();await wait('settings');
  await page.locator('#settings-system').click();
 };
 await settings(originalURL);
 const validReplayDigest=await replayChartDigest(original.charts[0]);
 await page.evaluate(async({scoreKey,unfinished,validReplayDigest})=>{
  localStorage.setItem('nyaitter-test-token-not-transferable','DO-NOT-EXPORT');
  localStorage.setItem('rustlaser-audio-volume',JSON.stringify({music:36,sfx:80,mystery:'DO-NOT-EXPORT'}));
  localStorage.setItem('rustlaser-offset','35');
  localStorage.setItem(scoreKey,JSON.stringify([789012,'B',7,88.5]));
  localStorage.setItem(unfinished,JSON.stringify([2000,'C',1]));
  const store=await import('./replay-library.mjs');
  const replay={kind:'nelaser-replay',version:1,judgeVersion:'ne013-judge-v1',chartDigest:validReplayDigest,
   options:{inputOffsetMs:0,skipMs:0,skipBeforeMs:null,sfxOffsetMs:0},frames:[[500,1,1],[550,0,0]],pauses:[],
   result:{score:789012,rank:'B',counts:[1,0,0],justPercent:88.5}};
  const item=store.replayHistoryItem(replay,{packId:'original',row:0,ordinal:0,title:'Move',difficulty:'EASY',originalId:0,audioDigest:null});
  await store.storeReplay(item,replay,5);
 },{scoreKey,unfinished,validReplayDigest});
 await button('export').click();
 await button('download').waitFor({state:'visible'});
 const downloaded=page.waitForEvent('download');await button('download').click();
 const path=await (await downloaded).path();
 const backup=await readFile(path,'utf8');
 assert.equal(backup.includes('DO-NOT-EXPORT'),false);
 assert.deepEqual(new Map(JSON.parse(backup).scores),new Map([[scoreKey,[789012,'B',7,88.5]],[unfinished,[2000,'C',1]]]));
 assert.equal(JSON.parse(backup).replays.length,1);
 await settings(dest);
 await page.evaluate(k=>{localStorage.setItem('rustlaser-offset','10');localStorage.setItem(k,JSON.stringify([900000,'A',2,94]));},scoreKey);
 const upload=async()=>button('file').setInputFiles({name:'Ne013-local-profile.json',mimeType:'application/json',buffer:Buffer.from(backup)});
 await upload();await button('apply').waitFor({state:'visible'});
 assert.match(await button('summary').textContent(),/スコア 1 .*リプレイ 1/);
 assert.match(await button('details').textContent(),/未移行 1/);
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-audio-volume')),null);
 await button('cancel').click();
 assert.equal(await page.evaluate(()=>localStorage.getItem('rustlaser-audio-volume')),null);
 await upload(); await button('apply').click();
 await button('reload').waitFor({state:'visible'});
 assert.deepEqual(await page.evaluate(k=>[JSON.parse(localStorage.getItem(k)),localStorage.getItem('rustlaser-offset'),
  JSON.parse(localStorage.getItem('rustlaser-audio-volume')),localStorage.getItem('nyaitter-test-token-not-transferable')],scoreKey),
 [[900000,'A',7,94],'10',{music:36,sfx:80},null]);
 await upload();await button('apply').waitFor({state:'visible'});
 assert.match(await button('summary').textContent(),/設定 0 .*スコア 0 .*リプレイ 0/);
 assert.match(await button('details').textContent(),/履歴重複 1/);
 await button('apply').click();await button('reload').waitFor({state:'visible'});
 const saved=await page.evaluate(async root=>{
  const {listReplayHistory,readReplay}=await import(root+'replay-library.mjs');
  const rows=await listReplayHistory();
  return {count:rows.length,frames:(await readReplay(rows[0].id)).frames};
 },GAME_FAMILY_MOUNT);
 assert.deepEqual(saved,{count:1,frames:[[500,1,1],[550,0,0]]});
 assert.ok(opens.every(row=>row.method==='GET'||row.method==='HEAD'));
 assert.deepEqual(errors,[]);
 t.diagnostic(JSON.stringify({engine,separateOrigins:true,replayCount:1,noPOST:true,duplicated:false,missingPackageRowsHeld:1}));
});
