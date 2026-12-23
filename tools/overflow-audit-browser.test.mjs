// Overflow audit (2026-12-23, quality wave item 1): the song-select left rail
// clipped/overlapped its own labels on short stages (360 tall, both landscape
// viewports), the NODENOTE EDIT plate stuck out past the grey side panel, and
// the replay-history coarse hit target hung off the left viewport edge.
// The EDIT plate and the hit-target clamp are fixed here. The short-stage
// sort/PACK chip overlaps are NOT fixed: an earlier pass shrank the chips to
// fit the rail's free bands, and that reshape was reverted 2026-12-23 21:16
// JST per the standing rule (a menu element keeps its accepted form; the
// repo's own picker tests pin the voice-decision rects). The overlaps are
// pinned below as known open items so no new overlap can slip in unnoticed.
// The ROOMY chips are the exception, narrowed 2026-12-24 on the user's
// direct instruction that the rail chips must fit inside the dock (the
// dock fill ends at stage x 82.5; the chips are Ne:Laser additions, not
// original menu elements). Short stages keep the voice-decision rects.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {pickerLayout,filterScene} from '../web/picker-stage.mjs';
import {nyaddonHit,nyaddonLayout,nyaddonScene} from '../web/nyaddon-stage.mjs';
import {fixtureOriginal,withBootFixtureAudio} from './original-pack.mjs';
import {parseProject} from '../web/charts.mjs';
import {routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const catalogue=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
 ...['ウルトラトレーラー','イレギュラーマン','オーバーライド','Reference','Archive'].flatMap(name=>
  ['#'+name+'/120/0','*HARD/5','1/1/0/1/null','4/4/0/1/null']),
]]}}]}));

// Stage-unit rects that must never overlap on a picker screen. The authored
// anchors (settings gear, history circle, AUTO circle, OFFSET controls,
// SKIP INTRO / PRACTICE boxes, EDIT disk) are fixed; only the four chips
// (FILTER / sort-type / sort-order / PACK) are free to move.
const RAIL_IDS=['picker-filter','picker-sort-type','picker-sort-order','picker-packs',
 'picker-auto','picker-replay-history','picker-settings','picker-edit',
 'picker-skip-intro','picker-practice','offset-minus','offset-plus'];
const overlap=(a,b)=>a[0]<b[0]+b[2]&&b[0]<a[0]+a[2]&&a[1]<b[1]+b[3]&&b[1]<a[1]+a[3];
const pairKey=(a,b)=>[a,b].sort().join('|');
function assertRailClean(L,label){
 const rects=Object.fromEntries(RAIL_IDS.map(id=>[id,L.controls[id]]).filter(([,r])=>r));
 for(let i=0;i<RAIL_IDS.length;i++)for(let j=i+1;j<RAIL_IDS.length;j++){
  const a=rects[RAIL_IDS[i]],b=rects[RAIL_IDS[j]];
  if(!a||!b)continue;
  assert.ok(!overlap(a,b),`${label}: ${RAIL_IDS[i]} ${JSON.stringify(a)} overlaps ${RAIL_IDS[j]} ${JSON.stringify(b)}`);
 }
 return rects;
}
// Short-stage overlaps that are known open items (2026-12-23 standing rule:
// the chips keep their accepted size, so they cannot be shrunk to fit the
// rail's free bands). Any overlap outside this list is a regression.
// The AUTO circle exists only on the song list, so difficulty has no
// PACK/AUTO pair.
const KNOWN_SHORT_OVERLAPS={
 nelaser:{songs:['picker-auto|picker-packs'],difficulty:[]},
 nodenote:{songs:['picker-auto|picker-packs','offset-minus|picker-sort-type','offset-plus|picker-sort-order'],
  difficulty:['offset-minus|picker-sort-type','offset-plus|picker-sort-order']},
};

for(const style of ['nelaser','nodenote'])for(const phase of ['songs','difficulty']){
 test(`short-stage rail keeps the voice-decision rects (${style} ${phase})`,()=>{
  const L=pickerLayout(480,360,'scratch',phase,true,style);
  // Restored 2026-12-23 21:16 JST per the standing rule (no reshaping a
  // menu element): an earlier pass had shrunk these to 16.5/13 tall to fit
  // the free bands, which the repo's own picker tests pin against
  // (original-picker-sort, picker-stage) and the rule forbids.
  assert.deepEqual(L.controls['picker-sort-type'],[4,172,48,22]);
  assert.deepEqual(L.controls['picker-sort-order'],[56,172,48,22]);
  assert.deepEqual(L.controls['picker-packs'],[36,88,70,24]);
  assert.deepEqual(L.controls['picker-filter'],[36,60,70,24]);
  const rects=Object.fromEntries(RAIL_IDS.map(id=>[id,L.controls[id]]).filter(([,r])=>r));
  const found=new Set();
  for(let i=0;i<RAIL_IDS.length;i++)for(let j=i+1;j<RAIL_IDS.length;j++){
   const a=rects[RAIL_IDS[i]],b=rects[RAIL_IDS[j]];
   if(a&&b&&overlap(a,b))found.add(pairKey(RAIL_IDS[i],RAIL_IDS[j]));
  }
  assert.deepEqual([...found].sort(),[...KNOWN_SHORT_OVERLAPS[style][phase]].sort(),
   `${style} ${phase} short: only the known overlaps may remain`);
 });
 test(`tall-stage rail has no overlaps (${style} ${phase})`,()=>{
  const L=pickerLayout(540,1170,'native',phase,true,style);
  assertRailClean(L,`${style} ${phase} tall`);
 });
}

test('NODENOTE EDIT plate is exactly the grey side panel width (Gemini item 4)',()=>{
 for(const [w,h] of [[480,360],[540,1170]]){
  const flat=pickerLayout(w,h,w===480?'scratch':'native','songs',true,'nodenote');
  assert.equal(flat.controls['picker-edit'][2],88,`nodenote EDIT width at ${w}x${h}`);
  const classic=pickerLayout(w,h,w===480?'scratch':'native','songs',true,'nelaser');
  assert.equal(classic.controls['picker-edit'][2],110,`classic EDIT width at ${w}x${h}`);
 }
});

test('FILTER overlay content scrolls instead of clipping',()=>{
 const L=pickerLayout(480,360,'scratch','songs',true,'nelaser');
 const model={title:'FILTER',sections:[
  {id:'pack',label:'PACK',items:Array.from({length:12},(_,i)=>({id:'p'+i,label:'Pack '+i,checked:false}))},
  {id:'diff',label:'難易度',items:[{id:'easy',label:'EASY',checked:false},{id:'normal',label:'NORMAL',checked:false}]},
  {id:'level',label:'レベル',items:Array.from({length:16},(_,i)=>({id:'l'+i,label:String(i+1),checked:false}))},
  {id:'kind',label:'種類',items:[{id:'a',label:'A',checked:false},{id:'b',label:'B',checked:false}]},
 ]};
 const scene=filterScene(L,model,0);
 assert.ok(scene.contentHeight>scene.bodyH,`filter content ${scene.contentHeight} exceeds the ${scene.bodyH}-tall panel body, so it must scroll`);
 assert.ok(scene.viewport[3]<=L.height,'filter viewport stays inside the stage');
 for(const item of scene.items){
  assert.ok(item.rect[0]>=0&&item.rect[0]+item.rect[2]<=L.width,
   `filter item ${item.id} stays inside the panel: ${JSON.stringify(item.rect)}`);
 }
});

// The Hub store renders Map cards, Package rows and the detail view from the
// same scene function; with long titles every block must stay inside the
// layout width and every card must keep a positive height.
const noOp=()=>{};
function storeSpec(overrides={}){return {page:'store',message:'',next:undefined,error:false,loading:false,
 importing:false,progress:null,deleting:false,packs:[],selection:new Set(),deletion:null,exhausted:false,
 query:'',source:'all',game:'all',panel:null,queryMode:true,sortMode:'relevance',notices:[],
 emptyMessage:'',completeMessage:'',matches:[],paused:false,view:'map',detail:null,installed:new Set(),
 hover:null,focusId:null,swipe:null,...overrides};}
function storeCallbacks(overrides={}){return {back:noOp,go:noOp,fetch:noOp,import:noOp,chooseFile:noOp,
 selectDelete:noOp,toggle:noOp,confirm:noOp,apply:noOp,cancelDelete:noOp,filter:noOp,showFilter:noOp,
 chooseFilter:noOp,more:noOp,submit:noOp,toggleView:noOp,openDetail:noOp,openPackageDetail:noOp,
 importPackage:noOp,...overrides};}
const longRow=(id,author,title)=>({key:'scratch:'+id+':'+'b'.repeat(64)+':row:16',source:'scratch',id,
 revision:'b'.repeat(64),mapKey:'row:16',sourceRow:16,position:16,game:'relaser',title,author,
 cardAuthor:author,parentTitle:'',popularity:{metric:'scratch_loves',value:10},
 publishedAt:'2024-01-02T00:00:00Z',rating:null,
 difficulties:[{ordinal:0,name:'HARD',level:'16',chartDigest:'b254107870e4d172'},
  {ordinal:1,name:'ABNORMAL',level:'13',chartDigest:'b254107870e4d173'}]});
function assertSceneInBounds(segments,L,label){
 for(const item of [...segments.surface,...segments.content]){
  if(!item.rect)continue;
  const [x,y,w,h]=item.rect;
  assert.ok(x>=0&&y>=0&&w>0&&h>0,`${label}: ${item.id} has a sane rect ${JSON.stringify(item.rect)}`);
  assert.ok(x+w<=L.w+0.001,`${label}: ${item.id} exceeds the ${L.w}-wide layout: ${JSON.stringify(item.rect)}`);
 }
}
test('store Map/Package/detail scenes keep long titles inside the layout',()=>{
 const longTitle='あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん0123456789';
 for(const [w,h] of [[480,360],[540,1170]]){
  const L=nyaddonLayout(w,h,w===480?'scratch':'native');
  const a=longRow(611841091,'OKIGUMO-K',longTitle),b=longRow(621217909,'MANAPP',longTitle+' 2');
  const merged={...a,variants:[b]};
  assertSceneInBounds(nyaddonScene(L,storeSpec({matches:[merged]}),storeCallbacks()),L,`Map ${w}x${h}`);
  const groups=[{key:'scratch:611841091',source:'scratch',id:611841091,title:'@OKIGUMO-K',author:'OKIGUMO-K',
   cardAuthor:'OKIGUMO-K',rows:[a]},{key:'scratch:621217909',source:'scratch',id:621217909,title:'@MANAPP',
   author:'MANAPP',cardAuthor:'MANAPP',rows:[b]}];
  assertSceneInBounds(nyaddonScene(L,storeSpec({view:'package',matches:groups}),storeCallbacks()),L,`Package ${w}x${h}`);
  assertSceneInBounds(nyaddonScene(L,storeSpec({matches:[merged],detail:{kind:'map',row:merged}}),storeCallbacks()),L,`detail ${w}x${h}`);
 }
});

// Live DOM geometry: the placed hit boxes (after the coarse 44px expansion)
// must not overlap each other and must stay inside the viewport.
const RAIL_DOM=['picker-filter','picker-sort-type','picker-sort-order','picker-packs','picker-auto',
 'picker-replay-history','picker-settings','picker-edit','picker-skip-intro','picker-practice',
 'offset-minus','offset-plus'];
for(const vp of [{width:2340,height:1080},{width:1920,height:959},{width:540,height:1170}]){
 for(const style of ['nelaser','nodenote']){
  const mode=style==='nodenote'?'scratch':'native';
  test(`browser rail geometry is clean at ${vp.width}x${vp.height} (${style})`,
   {skip:!deps,timeout:120_000},async t=>{
   const {default:app}=await import('../dist/server/index.js');
   const server=createServer(async(req,res)=>{
    const u=new URL(req.url,'http://127.0.0.1'),original=fixtureOriginal(catalogue,u);
    if(original){res.setHeader('content-type',original[1]);res.end(original[0]);return;}
    const reply=await app.fetch(new Request(u));res.writeHead(reply.status,Object.fromEntries(reply.headers));
    res.end(Buffer.from(await reply.arrayBuffer()));
   }).listen(0,'127.0.0.1');
   t.after(()=>server.close());await once(server,'listening');
   const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
   const browser=await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH||
    '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
    args:['--no-sandbox','--disable-dev-shm-usage']});
   t.after(()=>browser.close());
   const page=await browser.newPage({viewport:vp,hasTouch:true,reducedMotion:'reduce',deviceScaleFactor:1});
   page.setDefaultTimeout(15_000);
   await routeScratchFixtureAudio(page);
   await page.addInitScript(({s,m})=>{
    localStorage.setItem('rustlaser-screen-mode',m);
    localStorage.setItem('rustlaser-ui-style',s);
   },{s:style,m:mode});
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.locator('#boot-loader').waitFor({state:'hidden'});
   await page.waitForFunction(()=>document.body.dataset.phase==='title',{timeout:30_000});
   await page.waitForTimeout(3500);
   await page.touchscreen.tap(vp.width/2,vp.height/2+50*Math.min(vp.width/480,vp.height/360));
   await page.waitForFunction(()=>document.body.dataset.phase==='songs',{timeout:30_000});
   await page.waitForTimeout(800);
   const readRail=()=>page.evaluate(ids=>{
    const out={};
    for(const id of ids){
     const el=document.getElementById(id);
     if(!el)continue;
     const r=el.getBoundingClientRect();
     // Raw floats: the placed boxes touch exactly at fractional boundaries
     // (the history clamp pulls its bottom to the sort chip's top), and
     // rounding each edge independently would invent a phantom 1px overlap.
     out[id]=[r.x,r.y,r.width,r.height];
    }
    return out;
   },RAIL_DOM);
   for(const phase of ['songs','difficulty']){
    if(phase==='difficulty'){
     await page.getByRole('button',{name:/ライアーダンサー/i}).first().click();
     await page.waitForFunction(()=>document.body.dataset.phase==='difficulty',{timeout:30_000});
     await page.waitForTimeout(500);
    }
    const rail=await readRail();
    for(const [id,[x,y,w,h]] of Object.entries(rail)){
     assert.ok(x>=0&&y>=0,`[${phase}] ${id} stays inside the left/top edge: ${JSON.stringify([x,y,w,h])}`);
     assert.ok(x+w<=vp.width&&y+h<=vp.height,`[${phase}] ${id} stays inside the viewport: ${JSON.stringify([x,y,w,h])}`);
    }
    // The short stage is 360 tall (landscape viewports, and NODENOTE's
    // 4:3 scratch mode at any viewport); only there do the known overlaps
    // apply. The tall stage must be fully clean.
    const shortStage=style==='nodenote'||vp.width>vp.height;
    const ids=Object.keys(rail);
    for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
     const a=rail[ids[i]],b=rail[ids[j]];
     if(!overlap(a,b))continue;
     assert.ok(shortStage&&KNOWN_SHORT_OVERLAPS[style][phase].includes(pairKey(ids[i],ids[j])),
      `[${phase}] unexpected overlap ${ids[i]} ${JSON.stringify(a)} vs ${ids[j]} ${JSON.stringify(b)}`);
    }
    // Gemini item 3 (OFFSET covered by the sort chips in NODENOTE short
    // stages) is a known open item under the 2026-12-23 standing rule:
    // the chips keep their accepted size, so it cannot be fixed by
    // shrinking them. The layout test pins the exact rects instead.
    if(phase==='difficulty')break;
   }
  });
 }
}
