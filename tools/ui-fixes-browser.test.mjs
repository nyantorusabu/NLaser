import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {routeScratchFixtureAudio,wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,shots=process.env.RELASER_UI_FIX_SCREENSHOTS;
const skip=!deps;
const fixtureRows=[
 '#Beta/120/0','*NORMAL/4','1/2/0/1/null',
 '#Gamma/120/0','*HARD/6','1/3/0/1/null',
 '#Альфа/120/0',...['EASY/1','NORMAL/2','HARD/3','ELITE/4','INSANE/5','ABYSS/6','EXTRA/7','FINAL/8'].flatMap(d=>['*'+d,'1/1/0/1/null']),
 '#Delta/120/0','*EASY/2','1/4/0/1/null',
 '#Epsilon/120/0','*NORMAL/5','1/1/0/1/null',
 '#Kappa/120/0','*HARD/7','1/2/0/1/null',
 '#Eta/120/0','*EASY/3','1/3/0/1/null',
 '#Theta/120/0','*NORMAL/8','1/4/0/1/null',
];
const catalogue=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',fixtureRows]}}]}));

async function launch(t,{engine='Chromium',viewport={width:393,height:851},reducedMotion='reduce',init}={}){
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),original=fixtureOriginal(catalogue,url);
  if(original){res.setHeader('content-type',original[1]);res.end(original[0]);return;}
  const reply=await packed.fetch(new Request(url));res.writeHead(reply.status,Object.fromEntries(reply.headers));
  res.end(Buffer.from(await reply.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']})
  :await webkit.launch({executablePath:process.env.RELASER_WEBKIT_PATH});
 t.after(()=>browser.close());
 const context=await browser.newContext({viewport,hasTouch:true,deviceScaleFactor:1,reducedMotion});
 const page=await context.newPage();page.setDefaultTimeout(20000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await routeScratchFixtureAudio(page);
 if(init)await page.addInitScript(init);
 return {page,browser,context,errors,address:'http://127.0.0.1:'+server.address().port};
}
const shot=async(page,name)=>{if(shots)await page.screenshot({path:join(shots,name)});};
const phase=(page,v,timeout=20000)=>page.waitForFunction(v=>document.body.dataset.phase===v,v,{polling:25,timeout});
const unlocked=page=>page.waitForFunction(()=>{const r=document.querySelector('#song-picker');return r&&!r.inert&&!r.classList.contains('pick-entering')&&!r.classList.contains('pick-exiting');},null,{polling:25,timeout:20000});
const startButton=page=>page.getByRole('button',{name:'PRESS START',exact:true});
const tapStart=async page=>{
 await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25,timeout:60000});
 await startButton(page).tap();
};

test('Chromium draws a readable pill for every settings tab in portrait Full, 4:3 and landscape',{skip,timeout:120_000},async t=>{
 const {page,errors,address}=await launch(t,{viewport:{width:393,height:851},reducedMotion:'reduce',
  init:()=>{localStorage.setItem('rustlaser-screen-mode','native');}});
 await page.goto(address);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:60000});
 await tapStart(page);await phase(page,'songs');await unlocked(page);
 await page.locator('#picker-settings').tap();await phase(page,'settings');await page.waitForTimeout(150);
 async function tabs(label,{active,idle,activeId='settings-screen'}){
  return page.evaluate(({active,idle,activeId})=>{
   const canvas=document.getElementById('settings-canvas'),ctx=canvas.getContext('2d'),box=canvas.getBoundingClientRect();
   const ids=['settings-screen','settings-touch','settings-display','settings-system','settings-files','settings-ui-style','settings-account','settings-resources'];
   const dpr=canvas.width/box.width;
   const pixel=(x,y)=>[...ctx.getImageData(Math.round((x-box.left)*dpr),Math.round((y-box.top)*dpr),1,1).data].slice(0,3);
   const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2];
   const tabs=ids.map(id=>{
    const r=document.getElementById(id).getBoundingClientRect();
    const expect=id===activeId?active:idle;
    let bg=0,other=0,minX=1e9,maxX=-1,minY=1e9,maxY=-1;
    for(let y=Math.ceil(r.top)+1;y<r.bottom-1;y+=1)for(let x=Math.ceil(r.left)+1;x<r.right-1;x+=1){
     const p=pixel(x,y);
     if(same(p,expect))bg++;
     else if(!same(p,active)&&!same(p,idle)){other++;if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;}
    }
    return {id,w:r.width,h:r.height,bg,other,minX,maxX,minY,maxY,box:[r.left,r.top,r.right,r.bottom]};
   });
   const gaps=ids.slice(0,-1).map((id,i)=>{
    const a=document.getElementById(id).getBoundingClientRect(),b=document.getElementById(ids[i+1]).getBoundingClientRect();
    return pixel((a.right+b.left)/2,a.top+a.height/2);
   });
   return {tabs,gaps};
  },{active,idle,activeId});
 }
 const cool=[102,102,255],blue=[170,204,255],nodeActive=[153,217,249],nodeIdle=[191,191,189];
 let measured=await tabs('portrait Full',{active:cool,idle:blue});
 for(const tab of measured.tabs){
  assert.ok(tab.w>20&&tab.h>20,tab.id+' keeps its button box');
  assert.ok(tab.bg>tab.w*tab.h*.35,tab.id+' fills its pill background ('+tab.bg+'px)');
  assert.ok(tab.other>12,tab.id+' draws visible text inside the pill ('+tab.other+'px)');
  assert.ok(tab.minX>=tab.box[0]&&tab.maxX<=tab.box[2]&&tab.minY>=tab.box[1]&&tab.maxY<=tab.box[3],tab.id+' label stays inside its pill');
 }
 assert.ok(measured.gaps.every(g=>g.every(v=>v===255)),'tab gaps stay white; no label overflows');
 await shot(page,'ne_fix_settings_portrait_full.png');
 await page.getByRole('button',{name:'表示',exact:true}).tap();await page.waitForTimeout(120);
 measured=await tabs('display tab',{active:cool,idle:blue,activeId:'settings-display'});
 const selected=await page.locator('#settings-display').evaluate(el=>el.getAttribute('aria-pressed'));
 assert.equal(selected,'true');
 assert.ok(measured.tabs.every(t=>t.bg>t.w*t.h*.35&&t.other>12),'every tab still fills after switching');
 await shot(page,'ne_fix_settings_portrait_display.png');
 // 4:3 keeps the authored 480×360 stage: every base-width tab is still 35 units wide.
 await page.getByRole('button',{name:'画面',exact:true}).tap();
 await page.locator('#option-mode-scratch').tap();
 await page.waitForFunction(()=>document.body.dataset.screenMode==='scratch');
 await page.waitForTimeout(180);
 measured=await tabs('portrait 4:3',{active:cool,idle:blue});
 for(const tab of measured.tabs){
  assert.ok(tab.bg>tab.w*tab.h*.35,tab.id+' 4:3 pill fill');
  assert.ok(tab.other>12,tab.id+' 4:3 text');
  assert.ok(tab.minX>=tab.box[0]&&tab.maxX<=tab.box[2]&&tab.minY>=tab.box[1]&&tab.maxY<=tab.box[3],tab.id+' 4:3 label stays inside');
 }
 assert.ok(measured.gaps.every(g=>g.every(v=>v===255)));
 await shot(page,'ne_fix_settings_portrait_43.png');
 // Landscape Full widens every tab; all still fill and keep their labels inside.
 await page.locator('#option-mode-native').tap();
 await page.waitForFunction(()=>document.body.dataset.screenMode==='native');
 await page.setViewportSize({width:844,height:390});await page.waitForTimeout(200);
 measured=await tabs('landscape',{active:cool,idle:blue});
 for(const tab of measured.tabs){
  assert.ok(tab.bg>tab.w*tab.h*.35,tab.id+' landscape pill');
  assert.ok(tab.other>12,tab.id+' landscape text');
  assert.ok(tab.minX>=tab.box[0]&&tab.maxX<=tab.box[2]&&tab.minY>=tab.box[1]&&tab.maxY<=tab.box[3],tab.id+' landscape label stays inside');
 }
 assert.ok(measured.gaps.every(g=>g.every(v=>v===255)));
 await shot(page,'ne_fix_settings_landscape.png');
 // NODENOTE keeps its flat square tabs (no broken geometry from the stroke guard).
 await page.getByRole('button',{name:'UI Style',exact:true}).tap();
 await page.getByRole('button',{name:'NODENOTE',exact:true}).tap();
 await page.waitForFunction(()=>document.body.dataset.uiStyle==='nodenote');await page.waitForTimeout(120);
 measured=await tabs('nodenote',{active:nodeActive,idle:nodeIdle,activeId:'settings-ui-style'});
 for(const tab of measured.tabs){
  assert.ok(tab.bg>tab.w*tab.h*.35,tab.id+' nodenote tab');
  assert.ok(tab.other>12,tab.id+' nodenote text');
  assert.ok(tab.minX>=tab.box[0]&&tab.maxX<=tab.box[2]&&tab.minY>=tab.box[1]&&tab.maxY<=tab.box[3],tab.id+' nodenote label stays inside');
 }
 await shot(page,'ne_fix_settings_nodenote.png');
 assert.deepEqual(errors,[]);
});

test('Chromium keeps picker and settings scroll positions through animated transitions',{skip,timeout:180_000},async t=>{
 const {page,errors,address}=await launch(t,{viewport:{width:480,height:360},reducedMotion:'no-preference',
  init:()=>{
   localStorage.setItem('rustlaser-screen-mode','scratch');
   window.frames=[];
   const loop=()=>{
    const list=document.querySelector('#pick-list');
    if(list)window.frames.push({t:performance.now(),phase:document.body?.dataset.phase,title:document.querySelector('#pick-title')?.textContent,
     scroll:list.scrollTop,inert:document.querySelector('#song-picker')?.inert??false});
    requestAnimationFrame(loop);
   };
   requestAnimationFrame(loop);
  }});
 await page.goto(address);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:60000});
 await page.waitForFunction(()=>document.body.dataset.phase==='title'&&!document.querySelector('.entry').classList.contains('title-intro'),null,{polling:40,timeout:30000});
 await startButton(page).click();
 await phase(page,'songs');await unlocked(page);
 const list=page.locator('#pick-list');
 const mark=()=>page.evaluate(()=>window.frames.length);
 const since=async from=>page.evaluate(from=>window.frames.slice(from),from);
 // 1. Pack list transition: the outgoing Map list keeps its scroll until the switch.
 await list.evaluate(el=>el.scrollTop=260);await page.waitForTimeout(80);
 let from=await mark();
 await page.locator('#picker-packs').tap();
 await phase(page,'packs');await unlocked(page);
 let frames=await since(from);
 const outgoing=frames.filter(f=>f.phase==='songs');
 assert.ok(outgoing.length>4,'animation drew outgoing frames');
 assert.ok(outgoing.every(f=>f.scroll===260),'outgoing Map list scroll never snaps to 0');
 const incomingPacks=frames.filter(f=>f.phase==='packs');
 assert.ok(incomingPacks.length>4);
 assert.equal(incomingPacks[0].scroll,0,'Pack list is a fresh screen');
 // 2. Pack song list and difficulty list keep independent positions.
 await page.locator('#pick-list button').filter({hasText:'Re:LASER'}).tap();
 await phase(page,'songs');await unlocked(page);
 assert.equal(await page.locator('#pick-title').textContent(),'Re:LASER');
 await list.evaluate(el=>el.scrollTop=120);await page.waitForTimeout(80);
 assert.equal(await list.evaluate(el=>el.scrollTop),120);
 from=await mark();
 const songRow=list.locator('button').nth(2);
 await songRow.tap();
 await phase(page,'difficulty');await unlocked(page);
 assert.equal(await page.locator('#pick-title').textContent(),'Альфа');
 frames=await since(from);
 const outSongs=frames.filter(f=>f.phase==='songs');
 assert.ok(outSongs.length>4&&outSongs.every(f=>f.scroll===120),'outgoing song list keeps scroll during nanido entrance');
 const diffFrames=frames.filter(f=>f.phase==='difficulty');
 assert.ok(diffFrames.length>4);
 assert.equal(diffFrames[0].scroll,0,'first visit to a song difficulty list starts at its saved 0');
 await shot(page,'ne_fix_scroll_keep_difficulty.png');
 // Scroll the difficulty list, then return to the song list: restored from the first incoming frame.
 await list.evaluate(el=>el.scrollTop=140);await page.waitForTimeout(80);
 from=await mark();
 await page.locator('#pick-back').tap();
 await phase(page,'songs');await unlocked(page);
 frames=await since(from);
 const backSongs=frames.filter(f=>f.phase==='songs');
 assert.ok(backSongs.length>4);
 assert.ok(backSongs.every(f=>f.scroll===120),'song list returns at its saved scroll from the first incoming frame');
 assert.equal(await page.evaluate(()=>document.activeElement?.querySelector('.pick-name')?.textContent),'Альфа');
 // Re-entering the same song restores its difficulty list offset during the incoming animation.
 from=await mark();
 await list.locator('button').nth(2).tap();
 await phase(page,'difficulty');await unlocked(page);
 frames=await since(from);
 const backDiff=frames.filter(f=>f.phase==='difficulty');
 assert.ok(backDiff.length>4&&backDiff.every(f=>f.scroll===140),'difficulty list replays at its restored scroll');
 await page.locator('#pick-back').tap();await phase(page,'songs');await unlocked(page);
 await page.locator('#pick-back').tap();await phase(page,'packs');await unlocked(page);
 // ALL in the Pack list returns to the Map list at its own saved offset.
 from=await mark();
 await page.locator('#pick-list button').filter({hasText:'ALL'}).tap();
 await phase(page,'songs');await unlocked(page);
 assert.equal(await page.locator('#pick-title').textContent(),'ALL');
 frames=await since(from);
 const mapsIncoming=frames.filter(f=>f.phase==='songs');
 assert.ok(mapsIncoming.length>4&&mapsIncoming.every(f=>f.scroll===260),'Map list keeps its own scroll across Pack browsing');
 // 3. Direct Map launch and return from play restore the Map list position.
 from=await mark();
 const mapRow=list.locator('button').nth(5);
 await mapRow.tap();
 await phase(page,'playing');
 frames=await since(from);
 assert.deepEqual([...new Set(frames.map(f=>f.phase))].filter(p=>p==='difficulty'||p==='packs'),[],'a Map row launches without Pack or difficulty screens');
 await shot(page,'ne_fix_scroll_keep_maps.png');
 await page.locator('#stop').tap();
 await phase(page,'songs');await page.waitForTimeout(150);
 assert.equal(await list.evaluate(el=>el.scrollTop),260,'Map list returns at the tapped row position');
 assert.equal(await page.locator('#pick-title').textContent(),'ALL');
 // 4. Settings tabs and settings open/close keep their own positions, and the picker returns intact.
 await page.locator('#picker-settings').tap();await phase(page,'settings');
 await page.getByRole('button',{name:'システム',exact:true}).tap();await page.waitForTimeout(100);
 const sys='#settings-system-panel';
 assert.ok(await page.locator(sys).evaluate(el=>el.scrollHeight>el.clientHeight+40),'system panel scrolls');
 await page.locator(sys).evaluate(el=>el.scrollTop=110);await page.waitForTimeout(80);
 await page.getByRole('button',{name:'表示',exact:true}).tap();await page.waitForTimeout(80);
 await page.getByRole('button',{name:'システム',exact:true}).tap();await page.waitForTimeout(80);
 assert.equal(await page.locator(sys).evaluate(el=>el.scrollTop),110,'tab switch restores its own scroll');
 await page.locator('#settings-close').tap();await phase(page,'songs');await page.waitForTimeout(150);
 assert.equal(await list.evaluate(el=>el.scrollTop),260,'closing settings returns to the kept Map list offset');
 await page.locator('#picker-settings').tap();await phase(page,'settings');
 await page.getByRole('button',{name:'システム',exact:true}).tap();await page.waitForTimeout(80);
 assert.equal(await page.locator(sys).evaluate(el=>el.scrollTop),110,'reopening settings keeps the panel scroll');
 await page.locator('#settings-close').tap();await phase(page,'songs');
 assert.deepEqual(errors,[]);
});

test('Chromium opens on the Map list with Pack order, Pack filter and direct Map launch',{skip,timeout:180_000},async t=>{
 const {page,errors,address}=await launch(t,{viewport:{width:393,height:851},reducedMotion:'reduce',
  init:()=>{
   localStorage.setItem('rustlaser-screen-mode','native');
   window.phaseLog=[];
   new MutationObserver(()=>{const p=document.body?.dataset.phase;if(p&&phaseLog.at(-1)!==p)phaseLog.push(p);}).observe(document,{subtree:true,attributes:true,attributeFilter:['data-phase']});
  }});
 await page.goto(address);
 await page.locator('#boot-loader').waitFor({state:'hidden',timeout:60000});
 // Realistic saved Packs and a standalone Map, using the same IndexedDB writer as import.
 await page.evaluate(async raw=>{
  const {savePack}=await import('/pack-library.mjs');const {groupSongs}=await import('/charts.mjs');
  const sample=new Uint8Array(raw);
  const rows=[['Z Package','Zeta','NORMAL','3','package'],['A Package','Able','HARD','5','package'],['Standalone sample','Solo','EASY','1','standalone-map']];
  for(const [i,[title,songName,difficulty,level,kind]] of rows.entries()){
   const id='local:synthetic-'+i,asset=String(i+1).repeat(32)+'.wav';
   const c={title:songName,difficulty,songRow:0,bpm:120,offset:0,level,author:'Author '+i,
    notes:[{beat:4,lane:1,height:0,width:1,id:1,links:[]}],edges:[],tempo:[],speed:[],colors:[],camera:[],guides:[]};
   await savePack({id,title,songs:groupSongs([c]),sourceKind:kind,remoteAudio:{0:asset}},null,
    {recordings:new Map([[asset,new Blob([sample],{type:'audio/wav'})]])});
  }
 },[...wav]);
 await page.reload();await page.locator('#boot-loader').waitFor({state:'hidden',timeout:60000});
 await tapStart(page);
 await phase(page,'songs');await unlocked(page);
 assert.deepEqual(await page.evaluate(()=>phaseLog),['title','songs'],'START opens the Map list directly');
 assert.equal(await page.locator('#pick-title').textContent(),'ALL');
 const list=page.locator('#pick-list');
 const labels=()=>list.locator('button').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));
 const allLabels=await labels();
 assert.equal(await page.locator('#picker-sort-type').textContent(),'Pack');
 assert.equal(await page.locator('#picker-sort-order').textContent(),'↑');
 assert.equal(await page.locator('#picker-packs').isVisible(),true);
 assert.equal(await page.locator('#pick-back').getAttribute('aria-label'),'タイトルに戻る');
 assert.equal(await page.locator('#picker-filter').getAttribute('aria-label'),'Pack別に絞り込む');
 assert.equal(await page.locator('#picker-practice').isVisible(),true,'the left rail stays on the Map list');
 assert.equal(await page.locator('#picker-skip-intro').isVisible(),true);
 assert.equal(await page.locator('#picker-edit').isVisible(),true);
 // Pack order: the built-in Re:LASER Maps first, then saved Packs in stable storage order.
 assert.ok(allLabels.slice(0,9).every(label=>label.endsWith('Re:LASER')),'built-in Re:LASER Pack comes first');
 assert.equal(allLabels.at(-3),'Zeta NORMAL 3 Z Package');
 assert.equal(allLabels.at(-2),'Able HARD 5 A Package');
 assert.equal(allLabels.at(-1),'Solo EASY 1 Unpackaged · Standalone sample');
 const zeta=list.locator('button').filter({hasText:'Zeta'});
 assert.equal(await zeta.locator('.pick-name').textContent(),'Zeta');
 assert.equal(await zeta.locator('.pick-detail').textContent(),'NORMAL');
 assert.equal(await zeta.locator('.pick-level strong').textContent(),'3');
 assert.equal(await zeta.getAttribute('data-package-title'),'Z Package');
 await shot(page,'ne_fix_maps_mobile.png');
 await page.setViewportSize({width:1280,height:720});await page.waitForTimeout(180);
 await shot(page,'ne_fix_maps_wide.png');
 await page.setViewportSize({width:393,height:851});await page.waitForTimeout(150);
 // Filter by Pack: the chip is always present, and each filter keeps its own scroll.
 await list.evaluate(el=>el.scrollTop=140);await page.waitForTimeout(80);
 await page.locator('#picker-filter').tap();
 const dialog=page.getByRole('dialog',{name:'Pack別に絞り込む'});
 assert.equal(await dialog.isVisible(),true);
 await shot(page,'ne_fix_pack_filter.png');
 await dialog.getByRole('checkbox',{name:'Z Package',exact:true}).check();
 await dialog.getByRole('button',{name:'適用',exact:true}).tap();
 await page.waitForFunction(()=>!document.querySelector('#picker-filter-dialog').open);
 assert.deepEqual(await labels(),['Zeta NORMAL 3 Z Package']);
 assert.equal(await page.locator('#picker-filter').getAttribute('aria-label'),'Pack別に絞り込む（1件選択中）');
 assert.equal(await list.evaluate(el=>el.scrollTop),0,'a new Pack filter starts at its own top');
 await page.locator('#picker-filter').tap();
 await dialog.getByRole('button',{name:'戻る',exact:true}).tap();
 await page.waitForFunction(()=>!document.querySelector('#picker-filter-dialog').open);
 assert.deepEqual(await labels(),['Zeta NORMAL 3 Z Package'],'cancel keeps the active filter');
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'picker-filter');
 await page.locator('#picker-filter').tap();
 await dialog.getByRole('button',{name:'クリア',exact:true}).tap();
 await dialog.getByRole('button',{name:'適用',exact:true}).tap();
 await page.waitForFunction(()=>!document.querySelector('#picker-filter-dialog').open);
 assert.equal((await labels()).length,allLabels.length);
 assert.equal(await list.evaluate(el=>el.scrollTop),140,'clearing the filter restores the unfiltered scroll');
 // Sort types unify on the Pack label and keep the list position.
 const sortType=page.locator('#picker-sort-type'),sortOrder=page.locator('#picker-sort-order');
 await sortType.tap();assert.equal(await sortType.textContent(),'ID');
 await sortType.tap();assert.equal(await sortType.textContent(),'Lv');
 const lv=(await labels()).map(l=>Number(l.split(' ')[2]));
 assert.deepEqual(lv,[...lv].sort((a,b)=>a-b),'level order sorts numerically');
 await sortType.tap();assert.equal(await sortType.textContent(),'name');
 const names=(await labels()).map(l=>l.split(' ')[0].toLowerCase());
 assert.deepEqual(names,[...names].sort(),'name order sorts song titles');
 await sortOrder.tap();assert.equal(await sortOrder.textContent(),'↓');
 assert.deepEqual((await labels()).map(l=>l.split(' ')[0].toLowerCase()),[...names].reverse());
 await sortType.tap();assert.equal(await sortType.textContent(),'Pack','the cycle returns to Pack');
 await sortOrder.tap();assert.equal(await sortOrder.textContent(),'↑');
 assert.equal(await list.evaluate(el=>el.scrollTop),140,'sorting does not jump the list to 0');
 // Direct launch: tapping a Map row starts that Map without any Pack/difficulty screen.
 await page.evaluate(()=>{phaseLog.length=0;});
 const able=list.locator('button').filter({hasText:'Able'});
 await able.tap();
 await phase(page,'playing');
 assert.equal(await page.locator('#play-title').textContent(),'Able / HARD');
 assert.deepEqual(await page.evaluate(()=>phaseLog),['starting','playing']);
 assert.ok(!(await page.evaluate(()=>phaseLog)).includes('difficulty'));
 await page.locator('#stop').tap();await phase(page,'songs');
 assert.equal(await page.locator('#pick-title').textContent(),'ALL');
 assert.equal(await page.locator('#pick-list button').filter({hasText:'Able'}).evaluate(el=>el===document.activeElement),true,'the launched Map row regains focus');
 // Secondary Pack list route and its Pack/difficulty screens remain available.
 await page.locator('#picker-packs').tap();await phase(page,'packs');await unlocked(page);
 assert.equal(await page.locator('#pick-title').textContent(),'Package一覧');
 assert.deepEqual(await labels(),['ALL','Manage Package','Re:LASER','Z Package','A Package']);
 await list.locator('button').filter({hasText:'A Package'}).tap();await phase(page,'songs');await unlocked(page);
 assert.equal(await page.locator('#pick-title').textContent(),'A Package');
 assert.equal(await page.locator('#pick-back').getAttribute('aria-label'),'Package一覧に戻る');
 assert.deepEqual(await labels(),['Able']);
 await page.locator('#pick-back').tap();await phase(page,'packs');await unlocked(page);
 await list.locator('button').filter({hasText:'ALL'}).tap();await phase(page,'songs');await unlocked(page);
 assert.equal(await page.locator('#pick-title').textContent(),'ALL');
 await page.locator('#picker-packs').tap();await phase(page,'packs');await unlocked(page);
 await list.locator('button').filter({hasText:'Manage Package'}).tap();await phase(page,'nyaddon');
 assert.equal(await page.locator('#nyaddon').isVisible(),true);
 // Map list → title → Map list keeps its entry/return route.
 await page.getByRole('button',{name:'Package一覧に戻る',exact:true}).tap();await phase(page,'packs');await unlocked(page);
 await list.locator('button').filter({hasText:'ALL'}).tap();await phase(page,'songs');await unlocked(page);
 await page.locator('#pick-back').tap();await phase(page,'title');await page.waitForTimeout(200);
 assert.equal(await page.locator('#start').isDisabled(),false);
 assert.equal(await page.locator('#song-picker').isHidden(),true);
 const titleInk=await page.locator('#title-canvas').evaluate(c=>{
  const ctx=c.getContext('2d'),d=ctx.getImageData(0,0,c.width,c.height).data;let ink=0;
  for(let i=0;i<d.length;i+=4*97)if(d[i]<230||d[i+1]<230||d[i+2]<250)ink++;return ink;
 });
 assert.ok(titleInk>20,'the title canvas repaints after returning from the Map list');
 await shot(page,'ne_fix_title_return.png');
 await tapStart(page);await phase(page,'songs');
 assert.equal(await page.locator('#pick-title').textContent(),'ALL');
 // NODENOTE style keeps the Map list usable.
 await page.locator('#picker-settings').tap();await phase(page,'settings');
 await page.getByRole('button',{name:'UI Style',exact:true}).tap();
 await page.getByRole('button',{name:'NODENOTE',exact:true}).tap();
 await page.waitForFunction(()=>document.body.dataset.uiStyle==='nodenote');
 await page.locator('#settings-close').tap();await phase(page,'songs');await unlocked(page);await page.waitForTimeout(120);
 assert.equal(await list.locator('button').count(),allLabels.length);
 assert.notEqual(await list.locator('button').first().evaluate(el=>getComputedStyle(el).clipPath),'none');
 await shot(page,'ne_fix_maps_nodenote.png');
 assert.deepEqual(errors,[]);
});

test('Chromium keeps the fixed left operation panel and right scrollbar painted through selection transitions',{skip,timeout:180_000},async t=>{
 const {page,errors,address}=await launch(t,{viewport:{width:480,height:360},reducedMotion:'no-preference',
  init:()=>{
   localStorage.setItem('rustlaser-screen-mode','scratch');
   window.panelSamples=[];
   const proto=CanvasRenderingContext2D.prototype,fill=proto.fillRect;
   proto.fillRect=function(x,y,w,h){
    const result=fill.apply(this,arguments);
    if(this.canvas?.id==='picker-canvas'&&x===0&&y===0&&w>=480&&h>=360&&!window.__panelSamplePending){
     window.__panelSamplePending=true;
     queueMicrotask(()=>{
      window.__panelSamplePending=false;
      const canvas=this.canvas,ctx=canvas.getContext('2d');
      const px=(x,y)=>[...ctx.getImageData(Math.round(x),Math.round(y),1,1).data].slice(0,3);
      const rect=id=>{const el=document.getElementById(id),r=el.getBoundingClientRect();return {id,hidden:el.hidden,display:getComputedStyle(el).display,x:r.x,y:r.y,w:r.width,h:r.height};};
      window.panelSamples.push({t:performance.now(),phase:document.body?.dataset.phase,title:document.querySelector('#pick-title')?.textContent,
       pickerHidden:document.getElementById('song-picker').hidden,
       left:px(84,185),skip:px(8,206),practice:px(8,254),
       right:[px(461,330),px(467,330),px(470,330),px(473,330),px(477,330)],
       controls:['offset-minus','offset-plus','picker-skip-intro','picker-practice','picker-edit'].map(rect),
       viewport:[innerWidth,innerHeight]});
     });
    }
    return result;
   };
  }});
 await page.goto(address);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:60000});
 await page.waitForFunction(()=>document.body.dataset.phase==='title'&&!document.querySelector('.entry').classList.contains('title-intro'),null,{polling:40,timeout:30000});
 await startButton(page).click();
 await phase(page,'songs');await unlocked(page);
 await page.evaluate(()=>{window.panelSamples=[];});
 const list=page.locator('#pick-list');
 await list.evaluate(el=>el.scrollTop=200);await page.waitForTimeout(80);
 // Pack list, Pack songs, difficulty and direct-launch exits all keep the fixed panel and scrollbar.
 await page.locator('#picker-packs').tap();
 await page.waitForTimeout(280);await shot(page,'ne_fix_transition_right_left_outgoing.png');
 await phase(page,'packs');await unlocked(page);
 await list.locator('button').filter({hasText:'Re:LASER'}).tap();
 await phase(page,'songs');await unlocked(page);
 await list.evaluate(el=>el.scrollTop=100);await page.waitForTimeout(80);
 await list.locator('button').nth(2).tap();
 await page.waitForTimeout(280);await shot(page,'ne_fix_transition_right_left_songs_out.png');
 await phase(page,'difficulty');await unlocked(page);
 await page.locator('#pick-back').tap();
 await phase(page,'songs');await unlocked(page);
 await page.locator('#pick-back').tap();
 await phase(page,'packs');await unlocked(page);
 await list.locator('button').filter({hasText:'ALL'}).tap();
 await phase(page,'songs');await unlocked(page);
 await page.waitForTimeout(80);
 await list.locator('button').nth(5).tap();
 await phase(page,'playing');
 await page.locator('#stop').tap();await phase(page,'songs');await unlocked(page);
 const allSamples=await page.evaluate(()=>window.panelSamples);
 const samples=allSamples.filter(s=>['songs','packs','difficulty'].includes(s.phase)&&!s.pickerHidden);
 const phases=new Set(samples.map(s=>s.phase));
 assert.ok(samples.length>120,'sampled every painted transition frame ('+samples.length+')');
 for(const p of ['songs','packs','difficulty'])assert.ok(phases.has(p),'samples cover '+p);
 const blue=[170,204,255],white=[255,255,255],gray=[170,170,170];
 for(const s of samples){
  assert.deepEqual(s.left,blue,'left rail background stays fixed and painted ('+s.phase+' '+s.title+' '+Math.round(s.t)+')');
  assert.deepEqual(s.skip,white,'SKIP INTRO field stays painted ('+s.phase+')');
  assert.deepEqual(s.practice,white,'PRACTICE field stays painted ('+s.phase+')');
  assert.deepEqual(s.right,[gray,white,gray,white,gray],'right rail and scrollbar stay painted at the edge ('+s.phase+' '+s.title+' '+Math.round(s.t)+')');
  for(const c of s.controls){
   assert.equal(c.hidden,false,c.id+' stays present ('+s.phase+')');
   assert.notEqual(c.display,'none',c.id+' stays displayed ('+s.phase+')');
   assert.ok(c.w>0&&c.h>0,c.id+' has a live hit box ('+s.phase+')');
   assert.ok(c.x>=-0.5&&c.y>=-0.5&&c.x+c.w<=s.viewport[0]+0.5&&c.y+c.h<=s.viewport[1]+0.5,c.id+' stays inside the viewport ('+s.phase+')');
  }
 }
 assert.deepEqual(errors,[]);
});
