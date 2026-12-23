import {wav,routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {tapCanvasBack} from './canvas-button-fixture.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject,parseRows,groupSongs} from '../web/charts.mjs';
import {pickerLayout,nextPickerSortType,pickerSongRows,pickerDifficultyRows,songPlayExit} from '../web/picker-stage.mjs';
import {fixtureOriginal,indexModule,withBootFixtureAudio} from './original-pack.mjs';

const raw=['#Zulu/120/0','*Zenith/9','1/1/0/1/null','*Beta/2','1/2/0/1/null',
 '#Alpha/120/0','*Alpha/4','1/3/0/1/null','#Kappa/120/0','*Zero/1','1/4/0/1/null'];
const parsed=withBootFixtureAudio(parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',raw]}}]}));
const songs=groupSongs(parsed.charts);
const songSort=(type,order)=>pickerSongRows(songs,{type,order}).map(r=>[r.song.title,r.entry?.difficulty]);

test('original song and difficulty sort types, stable rows, and right-rail anchors',()=>{
 assert.deepEqual(['ID','level','name'].map(x=>nextPickerSortType('songs',x)),['level','name','ID']);
 assert.deepEqual(['ID','level','name'].map(x=>nextPickerSortType('difficulty',x)),['name','ID','level']);
 assert.deepEqual(songSort('ID','min').map(x=>x[0]),['Zulu','Alpha','Kappa']);
 assert.deepEqual(songSort('name','min').map(x=>x[0]),['Alpha','Kappa','Zulu']);
 assert.deepEqual(songSort('level','min'),[['Kappa','Zero'],['Zulu','Beta'],['Alpha','Alpha'],['Zulu','Zenith']]);
 assert.deepEqual(songSort('level','max'),[['Zulu','Zenith'],['Alpha','Alpha'],['Zulu','Beta'],['Kappa','Zero']]);
 const ties=[{title:'Z',charts:[{level:'2'}]},{title:'A',charts:[{level:'2'}]}];
 for(const order of ['min','max'])assert.deepEqual(pickerSongRows(ties,{type:'level',order}).map(x=>x.song.title),['Z','A']);
 assert.deepEqual(pickerDifficultyRows(songs[0],{type:'name',order:'min'}).map(x=>x.difficulty),['Beta','Zenith']);
 const l=pickerLayout(480,360,'scratch','songs');
 assert.deepEqual(l.controls['picker-sort-type'],[4,172,48,22]);
 assert.deepEqual(l.controls['picker-sort-order'],[56,172,48,22]);
 assert.deepEqual(l.controls['picker-packs'],[36,88,70,24]);
 assert.deepEqual(songPlayExit(150),{rows:45,selectedRows:0,top:0,left:-9,right:9});
});

test('name order uses original formatted fields without showing markup or requesting details',()=>{
 const formatted=parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
  '#:#ffee55:★:#:Zulu/120/0','*Normal/1','1/1/0/1/null','*:#f0f::r::#:Zenith/2','1/2/0/1/null',
  '#Alpha/120/0','*Normal/1','1/3/0/1/null',
 ]]}}]});
 const grouped=groupSongs(formatted.charts);
 assert.deepEqual(pickerSongRows(grouped,{type:'name',order:'min'}).map(row=>row.song.title),['Zulu','Alpha']);
 assert.deepEqual(pickerDifficultyRows(grouped[0],{type:'name',order:'min'}).map(row=>row.difficulty),['Zenith','Normal']);
 const index=JSON.parse(indexModule(formatted.charts).split(';')[0].slice('export default '.length));
 assert.equal(index[0].sortTitle,':#ffee55:★:#:Zulu');
 assert.equal(index[1].sortDifficulty,':#f0f::r::#:Zenith');
 assert.equal(index[1].difficulty,'Zenith');
 // The `*:` colour is kept on the chart (3-hex expands to 6-hex); a plain
 // declaration carries none, so its name renders white. The built-in
 // catalogue's picker rows come from the generated index, so the index
 // carries the colour too — without it the name would render white.
 assert.equal(formatted.charts.find(c=>c.difficulty==='Zenith')?.difficultyColor,'#ff00ff');
 assert.equal(formatted.charts.find(c=>c.difficulty==='Normal')?.difficultyColor,undefined);
 assert.equal(index[1].difficultyColor,'#ff00ff');
 assert.equal(index[0].difficultyColor,undefined);
});

test('difficulty colour comes from the `*:` declaration',()=>{
 const parsed=parseRows(['#Song/120/0','*:#ff88ff::r::#:abnormal/13','1/1/0/1/null','*:#ff6969::bossChart::#:hard/16','1/2/0/1/null','*easy/3','1/3/0/1/null']);
 assert.deepEqual(parsed.map(c=>[c.difficulty,c.difficultyColor]),[['abnormal','#ff88ff'],['hard','#ff6969'],['easy',undefined]]);
});

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' keeps picker sort separate and launches a Level row directly',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:85000},async t=>{
  const {default:bundle}=await import('../dist/server/index.js');
  const fetched=[];
  const server=createServer(async(req,res)=>{
   try{
    const url=new URL(req.url,'http://127.0.0.1'),fixture=fixtureOriginal(parsed,url);
    if(fixture){
     if(url.pathname==='/api/original-catalogue'||url.pathname.startsWith('/api/original-chart/'))fetched.push(url.pathname);
     res.setHeader('content-type',fixture[1]);res.end(fixture[0]);return;
    }
    const reply=await bundle.fetch(new Request(url));
    res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
   }catch(error){res.writeHead(500);res.end(String(error));}
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
   :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:480,height:360},reducedMotion:'reduce',hasTouch:true});
  await page.addInitScript(()=>{
   localStorage.setItem('rustlaser-screen-mode','scratch');
   Object.defineProperty(window,'AudioContext',{value:class{
    get currentTime(){return 0;}
    async resume(){}
    async decodeAudioData(){return {duration:40};}
    createGain(){return {gain:{value:0},connect(){}};}
    createBufferSource(){return {connect(){},start(){},stop(){}};}
   }});
  });
  const phase=s=>page.waitForFunction(s=>document.body.dataset.phase===s,s,{polling:25,timeout:13000});
  const tap=name=>page.getByRole('button',{name,exact:typeof name==='string'}).tap();
  const type=page.locator('#picker-sort-type'),order=page.locator('#picker-sort-order');
  const labels=()=>page.locator('#pick-list button').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));
  // A touchscreen tap resolves before the click handler re-sorts the list,
  // so wait for the chips and the rows to settle instead of reading once.
  // Also wait out the entry transition, or the next tap is dropped by the
  // betweenBusy guard while the picker is still entering.
  const unlocked=()=>page.waitForFunction(()=>{const r=document.querySelector('#song-picker');return r&&!r.inert&&!r.classList.contains('pick-entering')&&!r.classList.contains('pick-exiting');},null,{polling:25,timeout:20000});
  const expect=async (typeValue,orderValue,rows)=>{
   await page.waitForFunction(([t,o,rows])=>
    document.querySelector('#picker-sort-type').textContent===t
    &&document.querySelector('#picker-sort-order').textContent===o
    &&JSON.stringify([...document.querySelectorAll('#pick-list button')].map(n=>n.getAttribute('aria-label')))==JSON.stringify(rows),
    [typeValue,orderValue,rows],{timeout:5000});
   await unlocked();
  };
  await routeScratchFixtureAudio(page);
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>document.body.dataset.titleReady==='true',null,{polling:25,timeout:20000});
  // WS1: PRESS START lands on the ALL Map list directly; there is no Pack
  // list detour and no back plate. ALL rows are one per song, labelled
  // with every chart and the Pack, and sort starts at Pack order.
  await tap('PRESS START');await phase('songs');
  assert.equal(await type.isVisible(),true);
  assert.equal(await order.isVisible(),true);
  const allRows=['Zulu Zenith 9 Beta 2 Re:LASER','Alpha Alpha 4 Re:LASER','Kappa Zero 1 Re:LASER'];
  await expect('Pack順','↑',allRows);
  const prepared=fetched.slice();
  await tap('Zulu Zenith 9 Beta 2 Re:LASER');await phase('difficulty');
  await expect('ID','↑',['Zenith 9','Beta 2']);
  await type.tap();await expect('name','↑',['Beta 2','Zenith 9']);
  await type.tap();await expect('Lv','↑',['Beta 2','Zenith 9']);
  await order.tap();await expect('Lv','↓',['Zenith 9','Beta 2']);
  assert.deepEqual(fetched,prepared,'sorting creates no score downloads');
  await page.keyboard.press('Escape');await phase('songs');
  await expect('Pack順','↑',allRows);
  await type.tap();await expect('ID','↑',allRows);
  await type.tap();await expect('Lv','↑',['Kappa Zero 1 Re:LASER','Alpha Alpha 4 Re:LASER','Zulu Zenith 9 Beta 2 Re:LASER']);
  await order.tap();await expect('Lv','↓',allRows);
  await type.tap();await expect('name','↓',['Zulu Zenith 9 Beta 2 Re:LASER','Kappa Zero 1 Re:LASER','Alpha Alpha 4 Re:LASER']);
  await type.tap();await expect('Pack順','↓',[...allRows].reverse());
  await order.tap();await expect('Pack順','↑',allRows);
  await type.tap();await expect('ID','↑',allRows);
  await page.evaluate(()=>{
   window.pickerPhases=[];
   new MutationObserver(()=>pickerPhases.push(document.body.dataset.phase))
     .observe(document.body,{attributes:true,attributeFilter:['data-phase']});
  });
  await tap('Zulu Zenith 9 Beta 2 Re:LASER');await phase('difficulty');
  await tap('Beta 2');await phase('playing');
  assert.equal(await page.locator('#play-title').textContent(),'Zulu / Beta');
  assert.deepEqual(fetched,['/api/original-catalogue'],'play uses its already prepared score');
  assert.deepEqual(await page.evaluate(()=>pickerPhases),['difficulty','starting','playing'],'a Level row launches directly from the Map list');
  await tapCanvasBack(page);await phase('songs');
  // Launched from ALL, so stopping returns to the ALL list with its sort.
  await expect('ID','↑',allRows);
 });
