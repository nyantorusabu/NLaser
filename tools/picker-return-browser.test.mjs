// Quality wave item 7 (2026-12-23): exiting a song returns to its
// difficulty screen, with the Map list's scroll position preserved.
// Covers every exit path — song end → result → exit, mid-song exit
// (back button), pause → EXIT (tap and keyboard) — at portrait 540×1170
// and landscape 1920×959, plus the scroll round trip (list scroll survives
// a play and the difficulty list's own scroll survives the return).
import {tapCanvasBack, tapCanvasResultBack} from './canvas-button-fixture.mjs';
import {tapTitleStart} from './canvas-title-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
const asset='1234567890abcdef1234567890abcdef.wav';
const wav=Buffer.from('524946462c00000057415645666d74201000000001000100401f0000803e00000200100064617461080000000010001000100010','hex');
// One song with 24 difficulties (a scrolling difficulty list) in the
// middle of 29 one-difficulty fillers (a scrolling ALL list). The played
// song's charts end at beat 2, so a full play reaches the result in
// ~5 s of real audio time (4 s preroll + 0.5 s of chart).
const rows=[];
for(let s=1;s<=15;s++){
 rows.push(`#フィラー${String(s).padStart(2,'0')}/120/140`,'*EASY/1','1/1/0/1/null');
}
rows.push('#ライアーダンサー/120/140');
for(let i=1;i<=24;i++)rows.push(`*D${String(i).padStart(2,'0')}/${i}`,'1/1/0/1/null','2/4/0/1/null');
for(let s=16;s<=30;s++){
 rows.push(`#フィラー${String(s).padStart(2,'0')}/120/140`,'*EASY/1','1/1/0/1/null');
}
const sounds=[{name:'ライアーダンサー',md5ext:asset}];
for(let s=1;s<=30;s++)sounds.push({name:`フィラー${String(s).padStart(2,'0')}`,md5ext:asset});
const score=parseProject({targets:[
 {isStage:true,lists:{a:['譜面データ/charts',rows]}},
 {name:'MUSIC',sounds},
]});

const source=process.env.RELASER_REFERENCE;
test('original exits a play to the difficulty screen by default',async()=>{
 if(!source)return;
 const p=JSON.parse(await readFile(source,'utf8')),main=p.targets.find(t=>t.name==='main'),b=main.blocks;
 // The seekbar back button (PLAYER.drawUI.seekbar, drawn on the playing
 // and the result screen) routes on the song-list sort type: sorted by
 // level it returns to song select, otherwise to the difficulty screen
 // of the played song. The default sort is ID, so the default exit is
 // the difficulty screen — the behaviour this item restores in Ne:Laser.
 const set=(id)=>b[id]?.inputs;
 const isGameSet=(id,mainArg,subArg)=>{
  const inp=set(id);
  return b[id]?.opcode==='procedures_call'&&
   inp?.dq?.[1]?.[1]===mainArg&&inp?.fq?.[1]?.[1]===subArg;
 };
 assert.ok(isGameSet('bjM','menu','nanido_init_fromplayer'),'back defaults to difficulty');
 assert.ok(isGameSet('bjL','menu','senkyoku_init'),'back goes to song select only when sorted by level');
 // bjM sits in the ELSE branch of the sort-type check, bjL in the THEN.
 // Scratch inputs are tuples: [10, literal], [12, variable], [3, value]
 // (value a literal, a [12, variable] or a block id), [2, block id].
 const operand=tuple=>{
  if(!Array.isArray(tuple))return {};
  const [kind,val]=tuple;
  if(kind===10)return {literal:val};
  if(kind===12)return {variable:val};
  if(kind===1||kind===3){
   if(Array.isArray(val))return operand(val);
   if(typeof val==='string')return {block:b[val]};
   return {literal:val};
  }
  if(kind===2)return {block:b[val]};
  return {};
 };
 const conditionOf=blk=>{
  const tuple=blk?.inputs?.CONDITION;
  return operand(tuple).block;
 };
 const chainContains=(startId,targetId)=>{
  let id=startId;const seen=new Set();
  while(id&&!seen.has(id)){seen.add(id);if(id===targetId)return true;id=b[id]?.next??null;}
  return false;
 };
 const branchOf=(ifId,childId)=>{
  const ifBlock=b[ifId];
  if(chainContains(ifBlock?.inputs?.SUBSTACK?.[1],childId))return 'then';
  if(chainContains(ifBlock?.inputs?.SUBSTACK2?.[1],childId))return 'else';
  return null;
 };
 const parentOf=id=>b[id]?.parent;
 let cur='bjM',sortIf=null;
 while(cur){
  const blk=b[cur];
  if(blk?.opcode==='control_if_else'){
   const cond=conditionOf(blk);
   if(cond?.opcode==='operator_equals'){
    const op1=operand(cond.inputs?.OPERAND1),op2=operand(cond.inputs?.OPERAND2);
    if(op1.variable==='MENU.senkyoku.sort.type'&&op2.literal==='level'){
     sortIf=cur;break;
    }
   }
  }
  cur=parentOf(cur);
 }
 assert.ok(sortIf,'the sort-type check encloses the back routing');
 assert.equal(branchOf(sortIf,'bjM'),'else','difficulty is the non-level branch');
 assert.equal(branchOf(sortIf,'bjL'),'then','song select is the level branch');
 // The whole routing sits under the seekbar's back-button press.
 let backIf=false;cur=sortIf;
 while(cur){
  const blk=b[cur];
  if(blk?.opcode==='control_if'||blk?.opcode==='control_if_else'){
   const cond=conditionOf(blk);
   if(cond?.opcode==='operator_equals'&&operand(cond.inputs?.OPERAND2).literal==='back')backIf=true;
  }
  cur=parentOf(cur);
 }
 assert.ok(backIf,'the routing is the seekbar back button');
});

async function setup(t,viewport){
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  const original=fixtureOriginal(score,url);
  if(original){
   res.setHeader('content-type',original[1]);res.end(original[0]);return;
  }
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport,hasTouch:true,deviceScaleFactor:1});
 await page.route('https://ne-api.nyaitter.jp/api/relay/scratch/projects/*/assets/*',route=>
  route.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}}));
 await page.route('https://assets.scratch.mit.edu/**',route=>
  route.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}}));
 await page.addInitScript(()=>{
  let time=0,id=0;const frames=new Map();
  Object.defineProperty(performance,'now',{value:()=>time});
  window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
  window.cancelAnimationFrame=id=>frames.delete(id);
  window.stepUi=increment=>{
   time+=increment;
   const old=[...frames.values()];frames.clear();old.forEach(fn=>fn(time));
  };
 });
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.waitForLoadState('networkidle');
 const step=ms=>page.evaluate(ms=>window.stepUi(ms),ms);
 const wait=phase=>page.waitForFunction(x=>document.body.dataset.phase===x,phase,{polling:25,timeout:10000});
 const picker=page.locator('#song-picker');
 await step(2600);await step(400);
 await page.waitForFunction(()=>document.body.dataset.titleReady==='true',null,{polling:25,timeout:10000});
 // The title intro's time origin is the async art load, which can resolve
 // after the steps above, so the 2600 ms intro may not have played yet in
 // mocked time and the tap would be ignored (atTitle false). Pump past it.
 await step(2700);
 await tapTitleStart(page);
 await step(801);await step(0);await wait('songs');
 await step(650); // finish the title landing ring and Map list entrance
 return {page,step,wait,picker};
}

const listState=page=>page.locator('#pick-list').evaluate(list=>({
 scrollTop:list.scrollTop,scrollHeight:list.scrollHeight,clientHeight:list.clientHeight,
}));
const setListScroll=async(page,top)=>{
 await page.locator('#pick-list').evaluate((list,top)=>{list.scrollTop=top;},top);
 await page.waitForTimeout(100); // let the scroll listener save the offset
};
const clickRowByTitle=async(page,title)=>{
 await page.locator('#pick-list').evaluate((list,title)=>{
  const row=[...list.children].find(el=>el.textContent.includes(title));
  if(!row)throw new Error('no row '+title);
  row.click();
 },title);
};
const difficultyRows=page=>page.locator('#pick-list').evaluate(list=>
 [...list.children].map(row=>row.textContent));
const pauseButtonPoint=page=>page.evaluate(async()=>{
 const c=document.querySelector('#canvas'),r=c.getBoundingClientRect(),ratio=c.width/r.width;
 const {pauseButtonLayout}=await import('/pause-stage.mjs');
 const L=pauseButtonLayout(c.width,c.height,document.body.dataset.screenMode,{pixelRatio:ratio});
 return {x:r.left+L.cx/ratio,y:r.top+L.cy/ratio};
});
const pauseOptionPoint=(page,id)=>page.evaluate(async(id)=>{
 const c=document.querySelector('#canvas'),r=c.getBoundingClientRect(),ratio=c.width/r.width;
 const {pauseStageLayout,pauseOptionCenter}=await import('/pause-stage.mjs');
 const p=pauseOptionCenter(pauseStageLayout(c.width,c.height,document.body.dataset.screenMode),id);
 return {x:r.left+p.x/ratio,y:r.top+p.y/ratio};
},id);
const driveToEnded=async(page,step)=>{
 const started=Date.now();
 while(Date.now()-started<30000){
  await step(100);
  if(await page.evaluate(()=>document.body.dataset.phase)==='ended')return true;
  await new Promise(r=>setTimeout(r,100));
 }
 return false;
};

for(const [label,viewport] of [['portrait',{width:540,height:1170}],['landscape',{width:1920,height:959}]])
 test(`Chromium ${label} returns to difficulty on every exit path, scroll preserved`,
  {skip:!deps,timeout:120_000},async t=>{
  const {page,step,wait,picker}=await setup(t,viewport);
  // The ALL list scrolls: scroll it so the played song sits in view,
  // then open it. The scroll offset must survive the whole play.
  const all=await listState(page);
  assert.ok(all.scrollHeight>all.clientHeight,'ALL list scrolls');
  const songTop=await page.locator('#pick-list').evaluate(list=>{
   const row=[...list.children].find(el=>el.textContent.includes('ライアーダンサー'));
   return row.offsetTop;
  });
  const listTop=Math.max(0,songTop-100);
  await setListScroll(page,Math.min(listTop,all.scrollHeight-all.clientHeight));
  const savedListScroll=(await listState(page)).scrollTop;
  await clickRowByTitle(page,'ライアーダンサー');
  await wait('difficulty');await step(650);
  assert.equal(await page.locator('#pick-title').textContent(),'ライアーダンサー');
  const diff=await listState(page);
  assert.ok(diff.scrollHeight>diff.clientHeight,'difficulty list scrolls');
  // Scroll the difficulty list, then launch the first chart. The return
  // from play rebuilds the picker while it is hidden, so a scroll restore
  // before the unhide would clamp to the top — this pins the after-unhide
  // restore.
  await setListScroll(page,Math.min(300,diff.scrollHeight-diff.clientHeight));
  const savedDiffScroll=(await listState(page)).scrollTop;
  assert.ok(savedDiffScroll>0,'difficulty scroll set');
  const launchFirst=async()=>{
   await picker.locator('#pick-list').evaluate(list=>{list.firstElementChild.click();});
   await wait('starting');
   // The difficulty→play exit animation runs 1000 ms on the mocked
   // clock; pump frames until the play loop itself starts.
   for(let i=0;i<20;i++){
    await step(100);
    if(await page.evaluate(()=>document.body.dataset.phase)==='playing')return;
   }
   await wait('playing');
  };
  const assertDifficulty=(chart)=>{
   return (async()=>{
    assert.equal(await page.locator('#pick-title').textContent(),'ライアーダンサー');
    const rows=await difficultyRows(page);
    assert.equal(rows.length,24);
    assert.match(rows[0],/D01/);
    assert.match(await page.evaluate(()=>document.activeElement?.textContent??''),new RegExp(chart));
    assert.ok(Math.abs((await listState(page)).scrollTop-savedDiffScroll)<=2,
     'difficulty scroll survives the return from play');
   })();
  };
  // Mid-song exit via the back button.
  await launchFirst();
  await tapCanvasBack(page);await wait('difficulty');
  await assertDifficulty('D01');
  // Pause → EXIT via tap.
  await launchFirst();
  const pauseAt=await pauseButtonPoint(page);
  await page.touchscreen.tap(pauseAt.x,pauseAt.y);await wait('paused');
  const exitAt=await pauseOptionPoint(page,'exit');
  await page.touchscreen.tap(exitAt.x,exitAt.y);await wait('difficulty');
  await assertDifficulty('D01');
  // Pause → EXIT via keyboard (ArrowDown ×2 to EXIT, Enter).
  await launchFirst();
  const pauseAt2=await pauseButtonPoint(page);
  await page.touchscreen.tap(pauseAt2.x,pauseAt2.y);await wait('paused');
  await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');await wait('difficulty');
  await assertDifficulty('D01');
  // Song end → result → exit.
  await launchFirst();
  assert.equal(await driveToEnded(page,step),true,'chart reaches the result');
  await tapCanvasResultBack(page);await wait('difficulty');
  await assertDifficulty('D01');
  // Back to the Map list: the preserved scroll lands on the played song.
  await page.keyboard.press('Escape');
  for(let i=0;i<10;i++)await step(150);
  await wait('songs');
  const back=await listState(page);
  assert.ok(Math.abs(back.scrollTop-savedListScroll)<=2,'ALL list scroll survives the play round trip');
  const row=await page.locator('#pick-list').evaluate(list=>{
   const row=[...list.children].find(el=>el.textContent.includes('ライアーダンサー'));
   return {top:row.offsetTop,scrollTop:list.scrollTop,clientHeight:list.clientHeight};
  });
  assert.ok(row.top>=row.scrollTop&&row.top<row.scrollTop+row.clientHeight,
   'the played song is in view on the fallback list');
 });
