import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {wav} from './scratch-audio-fixture.mjs';
import {clickNya,nyaPoint,nyaRect,waitNya,waitTitleReady,clickTitleStart} from './canvas-title-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const PROJECT_ID=123456;
// One Scratch project ("Fixture Pack") holding two Maps: Map A at chart
// row 0 and Map B at chart row 4. Each Map has its own audio.
const rows=[
 '#Map A/120/0','*EASY/03','2/1/0/1/null','4/2/0/1/null',
 '#Map B/140/0','*HARD/07','2/1/0/1/null','4/3/0/1/null',
];
const fixtureProject={targets:[
 {isStage:true,lists:{'譜面データ/charts':['譜面データ/charts',rows]}},
 {name:'main',sounds:[{name:'Map A',md5ext:'a'.repeat(32)+'.wav'},{name:'Map B',md5ext:'b'.repeat(32)+'.wav'}]},
 {name:'MUSIC',sounds:[{name:'Map A',md5ext:'a'.repeat(32)+'.wav'},{name:'Map B',md5ext:'b'.repeat(32)+'.wav'}]},
]};
const fixtureJson=JSON.stringify(fixtureProject);
const revision=createHash('sha256').update(fixtureJson).digest('hex');
const item=(mapKey,sourceRow,position,title,difficulty,level)=>({
 source:'scratch',id:PROJECT_ID,revision,mapKey,sourceRow,position,
 key:['scratch',PROJECT_ID,revision,mapKey].join(':'),game:'relaser',title,
 author:'Fixture Author',cardAuthor:'Fixture Author',parentTitle:'Fixture Pack',
 detailUrl:'/api/relay/scratch/projects/'+PROJECT_ID,
 thumbnail:'/api/relay/scratch/thumbnails/'+PROJECT_ID,
 avatar:'/api/relay/scratch/avatars/33',
 difficulties:[{ordinal:0,name:difficulty,level}],rating:null,
 popularity:{metric:'scratch_loves',value:10},publishedAt:'2024-01-02T00:00:00Z',
});
const itemA=item('row:0',0,0,'Map A','EASY','3');
const itemB=item('row:4',4,1,'Map B','HARD','7');
const relayPage={items:[itemA,itemB],nextCursor:null,
 scratchIndex:{state:'ready',coverage:{total:2,analyzed:2}},
 neIndex:{total:0,indexed:0,backlog:0,unsupported:0}};

async function launch(t){
 const {default:app}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await app.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH,
  args:['--no-sandbox','--no-zygote','--disable-dev-shm-usage']});
 t.after(()=>browser.close());
 const address='http://127.0.0.1:'+server.address().port;
 const page=await browser.newPage({viewport:{width:540,height:1170},reducedMotion:'reduce'});
 page.setDefaultTimeout(35_000);
 const failures=[];
 page.on('pageerror',e=>failures.push(e.message));
 const icon=await readFile(new URL('../web/original-art/icon.png',import.meta.url));
 const cors={'Access-Control-Allow-Origin':'*'};
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());
  if(url.origin===address)return route.continue();
  if(url.origin==='https://ne-api.nyaitter.jp'){
   if(url.pathname==='/api/relay/maps/recent'||url.pathname==='/api/relay/maps')
    return route.fulfill({json:relayPage,headers:cors});
   if(url.pathname==='/api/relay/scratch/projects/'+PROJECT_ID)
    return route.fulfill({body:fixtureJson,contentType:'application/json',headers:cors});
   if(url.pathname.startsWith('/api/relay/scratch/projects/'+PROJECT_ID+'/assets/'))
    return route.fulfill({body:wav,contentType:'audio/wav',headers:cors});
   if(url.pathname.startsWith('/api/relay/scratch/thumbnails/')||url.pathname.startsWith('/api/relay/scratch/avatars/'))
    return route.fulfill({contentType:'image/png',body:icon,headers:cors});
  }
  return route.abort();
 });
 const wait=phase=>page.waitForFunction(p=>document.body.dataset.phase===p,phase,{polling:25});
 const btn=name=>page.getByRole('button',{name,exact:true});
 const root=page.locator('#nyaddon');
 const storedPacks=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('rustlaser-packs',5);
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
   const get=open.result.transaction('packs','readonly').objectStore('packs').getAll();
   get.onsuccess=()=>resolve(get.result.map(p=>({id:p.id,songs:p.songs.map(s=>s.title),
    charts:p.songs.flatMap(s=>s.charts.map(c=>c.difficulty))})));
   get.onerror=()=>reject(get.error);
  };
 }));
 // NOTE: do not implement this with page.waitForFunction(async ...) — in
 // this Playwright version an async predicate resolves spuriously even
 // when it returns false (verified: a trivially-false async predicate
 // resolved in ~270 ms). Poll from Node instead.
 const waitStored=async(id,timeout=30_000)=>{
  const start=Date.now();
  for(;;){
   const packs=await storedPacks();
   if(packs.some(p=>p.id===id))return;
   if(Date.now()-start>timeout)throw new Error('timed out waiting for stored pack '+id);
   await page.waitForTimeout(100);
  }
 };
 const openStore=async()=>{
  await page.getByRole('button',{name:'Pack一覧を開く',exact:true}).click();await wait('packs');
  await btn('Manage Packageを開く').click();await wait('nyaddon');
  await clickNya(page,'store');
  await waitNya(page,'project-'+itemA.key);
 };
 // Back out of the Hub to the song list. The number of backs depends on
 // where the import started (a detail screen needs one more pop than the
 // list), and a click past the Hub would land on the picker itself, so
 // stop as soon as the phase is songs.
 const backToSongs=async()=>{
  for(let i=0;i<4;i++){
   if(await page.evaluate(()=>document.body.dataset.phase)==='songs')return;
   await clickNya(page,'back');
   await page.waitForTimeout(300);
  }
  await wait('songs');
 };
 // The all-list row's accessible name is "title difficulty level pack",
 // not the bare title.
 const songButton=title=>page.getByRole('button',{name:new RegExp('^'+title.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+' ')});
 // A row below the fold cannot be hit: scroll the store scroller until
 // the item's centre is inside the canvas.
 const scrollNyaIntoView=async id=>{
  for(let attempt=0;attempt<8;attempt++){
   const rect=await nyaRect(page,id);
   if(!rect)return false;
   const cy=rect.y+rect.h/2;
   const box=await page.locator('#nyaddon canvas').evaluate(c=>c.getBoundingClientRect().toJSON());
   if(cy>box.top+40&&cy<box.bottom-40)return true;
   await root.locator('.nya-scroll').evaluate((element,delta)=>{element.scrollTop+=delta;},cy-(box.top+300));
   await page.waitForTimeout(120);
  }
  return false;
 };
 await page.goto(address);
 await waitTitleReady(page);
 // The title ignores taps until its intro has elapsed: retry the start
 // tap until the phase actually leaves the title.
 for(let attempt=0;attempt<20;attempt++){
  await clickTitleStart(page);
  await page.waitForTimeout(500);
  if(await page.evaluate(()=>document.body.dataset.phase)!=='title')break;
 }
 await wait('songs');
 return {page,wait,btn,root,failures,storedPacks,waitStored,openStore,backToSongs,scrollNyaIntoView,songButton};
}

test('Chromium detail import of one Map imports only that Map',
 {skip:!deps||!process.env.RELASER_CHROMIUM_PATH,timeout:180_000},async t=>{
  const ctx=await launch(t);
  const {page,btn}=ctx;
  await ctx.openStore();
  await ctx.scrollNyaIntoView('project-'+itemA.key);
  await clickNya(page,'project-'+itemA.key);
  await waitNya(page,'detail-import-'+itemA.key);
  await clickNya(page,'detail-import-'+itemA.key);
  await ctx.waitStored('studio:'+PROJECT_ID);
  const packs=await ctx.storedPacks();
  assert.equal(packs.length,1);
  assert.deepEqual(packs[0].songs,['Map A']);
  await ctx.backToSongs();
  await ctx.songButton('Map A').waitFor();
  assert.equal(await ctx.songButton('Map B').count(),0,'Map B must not land in the song list');
  assert.deepEqual(ctx.failures,[]);
 });

test('Chromium swipe quick-import of one Map imports only that Map',
 {skip:!deps||!process.env.RELASER_CHROMIUM_PATH,timeout:180_000},async t=>{
  const ctx=await launch(t);
  const {page,btn}=ctx;
  await ctx.openStore();
  await ctx.scrollNyaIntoView('project-'+itemA.key);
  const point=await nyaPoint(page,'project-'+itemA.key);
  await page.mouse.move(point.x,point.y);
  await page.mouse.down();
  for(let step=1;step<=6;step++)await page.mouse.move(point.x+step*15,point.y);
  await page.mouse.up();
  await ctx.waitStored('studio:'+PROJECT_ID);
  const packs=await ctx.storedPacks();
  assert.equal(packs.length,1);
  assert.deepEqual(packs[0].songs,['Map A']);
  await ctx.backToSongs();
  await ctx.songButton('Map A').waitFor();
  assert.equal(await ctx.songButton('Map B').count(),0,'Map B must not land in the song list');
  assert.deepEqual(ctx.failures,[]);
 });

test('Chromium Package detail import-all still imports the whole Package',
 {skip:!deps||!process.env.RELASER_CHROMIUM_PATH,timeout:180_000},async t=>{
  const ctx=await launch(t);
  const {page,btn}=ctx;
  await ctx.openStore();
  await clickNya(page,'view-toggle');
  await waitNya(page,'package-scratch:'+PROJECT_ID);
  await ctx.scrollNyaIntoView('package-scratch:'+PROJECT_ID);
  await clickNya(page,'package-scratch:'+PROJECT_ID);
  await waitNya(page,'detail-import-all');
  await clickNya(page,'detail-import-all');
  await ctx.waitStored('studio:'+PROJECT_ID);
  const packs=await ctx.storedPacks();
  assert.equal(packs.length,1);
  assert.deepEqual(packs[0].songs,['Map A','Map B']);
  await ctx.backToSongs();
  await ctx.songButton('Map A').waitFor();
  await ctx.songButton('Map B').waitFor();
  assert.deepEqual(ctx.failures,[]);
 });
