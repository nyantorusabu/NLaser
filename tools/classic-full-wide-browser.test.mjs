import {enterEditorFromAll} from './editor-test-route.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav,routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';
import {parseRows} from '../web/charts.mjs';
import {writeNativeMap} from '../web/native-map.mjs';
import {tapEditorTool,setEditStyle,editorCanvas,editorToolAt,editorTargetPoint,editorHitState} from './editor-test-route.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const asset='1'.repeat(32)+'.wav';
const title='Classic viewport fixture';
const charts=parseRows(['#'+title+'/120/0','*EASY/2',
 '1/1/0/1/null','2.25/4/0/1/null','3/3/0/1/null',
 'line/0.5/2/0/2','line/1.5/2.125/46/3','line/2.5/3.5/0/null']);
const chart=()=>writeNativeMap({title,charts,embeddedAudio:{0:asset},files:new Map([[asset,wav]])});
const geometries=[[480,360],[844,390],[640,360],[1280,720],[390,760]];
const approx=(got,want,context)=>assert.ok(Math.abs(got-want)<.25,context+': '+got+' != '+want);
for(const engine of ['Chromium','WPE WebKit'])test(engine+' Re:013 landscape Full uses real lane space without altering note shape or 4:3',
 {skip:!deps||(engine==='WPE WebKit'&&!wpe),timeout:150000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(r.status,Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.closeAllConnections());
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const chrome=engine==='Chromium'&&!process.env.RELASER_CHROMIUM_PATH?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
 const browser=engine==='Chromium'?await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH||await chrome.executablePath(),args:chrome?.args??['--no-sandbox','--disable-dev-shm-usage']}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
 const addr='http://127.0.0.1:'+server.address().port;
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await routeScratchFixtureAudio(page);
 await page.addInitScript(()=>{
  localStorage.setItem('rustlaser-screen-mode','native');
  localStorage.setItem('rustlaser-edit-style','re013');
 });
 const phase=p=>page.waitForFunction(n=>document.body.dataset.phase===n,p,{polling:40});
 const button=name=>page.getByRole('button',{name,exact:true});
 // Editor tools are Canvas-drawn on the one hit layer; drive them by dock rect.
 const tool=id=>tapEditorTool(page,id);
 const toolPoint=id=>editorTargetPoint(page,id,editorHitState({style:'re013'}));
 const snap=async name=>{
  const dir=process.env.RELASER_SCREENSHOTS;
  if(dir)await page.screenshot({path:join(dir,engine.replaceAll(' ','-')+'-classic-'+name+'.png')});
 };
 await page.goto(addr);await page.locator('#boot-loader').waitFor({state:'hidden',timeout:45000});
 await button('PRESS START').tap();await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await button('Manage Package').tap();await phase('nyaddon');
 const map=await chart();
 await page.locator('#project').setInputFiles({name:'test.rlmap',mimeType:'application/octet-stream',buffer:Buffer.from(await map.arrayBuffer())});
 await phase('songs');
 await button('EDIT').tap();await enterEditorFromAll(page,{title,level:2});await phase('editor');
 const samples={};
 for(const [width,height] of geometries){
  await page.setViewportSize({width,height});
  // Respect the app's resize observer before comparing rendered hit geometry.
  await page.waitForFunction(([w,h])=>{
   const c=document.querySelector('#chart-editor > canvas');
   const g=c.getBoundingClientRect();
   return c.width===w&&c.height===h&&Math.abs(g.height-h)<.25;
  },[width,height],{polling:40});
  const info=await page.evaluate(async()=>{
   const {editorViewport,editorHitTargets}=await import('./editor-stage.mjs');
   const root=document.querySelector('#chart-editor'),ctx=root.querySelector('canvas').getContext('2d');
   const rect=root.getBoundingClientRect();
   const layout=editorViewport(rect.width,rect.height,document.body.dataset.screenMode||'scratch','re013');
   const {px,py,sx,sy}=layout;
   const targets=editorHitTargets(layout,{style:'re013',mode:'note',guideActive:false,previewing:false,
    confirming:false,saving:false,modVisible:false,exportOpen:false,recordingBusy:false,
    canUndo:true,canRedo:true,selectedCount:99,recordingAvailable:true,
    eventCounts:{tempo:1,speed:1,camera:1,colors:1}});
   const box=id=>{
    const t=targets.find(t=>t.id===id),[x,y,w,h]=t.rect;
    return [rect.left+px+x*sx,rect.top+py+y*sy,w*sx,h*sy];
   };
   const canvas=root.querySelector('canvas');
   const g=box('grid'),move=box('move'),scale=Math.min(root.clientWidth/480,root.clientHeight/360);
   const center=g[0]+g[2]/8,y=Math.round(g[1]+g[3]-120*scale);
   function blue(x,y){
    const [r,g,b]=ctx.getImageData(Math.round(x),Math.round(y),1,1).data;
    return b>180&&r<170&&g<170;
   }
   function extent(x,y,dx,dy){
    if(!blue(x,y))return 0;
    let n=1;
    for(const sign of [-1,1])for(let i=1;i<160&&blue(x+sign*i*dx,y+sign*i*dy);i++)n++;
    return n;
   }
   const hits=['move','earlier','later','playStart'].map(key=>{
    const [x,y,w,h]=box(key);
    return [[.15,.15],[.5,.5],[.85,.85]].every(([a,b])=>document.elementFromPoint(x+a*w,y+b*h)===canvas);
   });
   const edges=[.02,.98].map(u=>document.elementFromPoint(g[0]+g[2]*u,g[1]+g[3]*.5)===canvas?'grid':null);
   return {g,move,scale,hits,edges,note:[extent(center,y,1,0),extent(center,y,0,1)],
    toolReach:center-move[0]-move[2]/2, right:[box('earlier'),box('later')], editableBeats:g[3]/(90*scale)};
  });
  t.diagnostic(JSON.stringify({width,height,...info}));samples[width+'x'+height]=info;
  await snap(width+'x'+height);
  const {scale:s,g}=info,wide=width/s>=565;
  assert.deepEqual(info.hits,[true,true,true,true]);
  assert.deepEqual(info.edges,['grid','grid']);
  approx(g[3],height,'editable field spans real height');
  assert.ok(Math.abs(info.note[0]-48*s)<=1.5,"one-lane note keeps authored logical width");
  assert.ok(Math.abs(info.note[1]/s-6)<1.6,'note ink thickness');
  if(wide){
   approx(g[0]/s,293,'left palette and functional gutters');
   approx((width-g[0]-g[2])/s,72,'right stack and color track');
   for(const r of info.right){approx(r[2]/s,44,'edge action touch target width');approx(r[3]/s,44,'edge action touch target height');}
   for(const side of [.02,.98]){
    const px=g[0]+g[2]*side,py=g[3]-s*(30+1.75*90);
    assert.equal(await editorToolAt(page,px,py,editorHitState({style:'re013'})),'grid');
    await tool('note');await page.touchscreen.tap(px,py);
    const x=g[0]+g[2]*(side<.5?.125:.875);
    const ink=await page.locator('#chart-editor > canvas').evaluate((c,[x,y])=>c.getContext('2d').getImageData(Math.round(x),Math.round(y),1,1).data.slice(0,3),[x,py]);
    assert.ok(ink[0]<170&&ink[1]<170&&ink[2]>180,'new note is painted on the correct outer lane');
    await tool('undo');
   }
  }
 }
 assert.deepEqual(samples['480x360'].g,[240,0,200,360]);
 for(const prop of ['g','move'])samples['640x360'][prop].forEach((n,i)=>approx(2*n,samples['1280x720'][prop][i],prop+' scales uniformly'));
 assert.ok(samples['844x390'].toolReach<260,'move tool to the nearest lane centre is short');
 await page.setViewportSize({width:844,height:390});
 await page.waitForFunction(()=>Math.abs(document.querySelector('#chart-editor > canvas').getBoundingClientRect().height-390)<.25);
 await tool('events');
 for(const name of ['speed','tempo','camera','colors']){
  const point=await editorTargetPoint(page,name,editorHitState({style:'re013',mode:'addevent'}));
  assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)===document.querySelector('#chart-editor > canvas'),point),true);
 }
 await snap('844x390-events');
 const viewport=()=>editorCanvas(page).boundingBox();
 const initial=await viewport(),base=await editorCanvas(page).getAttribute('data-scroll-beat');
 await tool('later');
 assert.notEqual(await editorCanvas(page).getAttribute('data-scroll-beat'),base);
 await tool('earlier');
 assert.equal(await editorCanvas(page).getAttribute('data-scroll-beat'),base);
 const pixel=(x,y)=>page.locator('#chart-editor > canvas').evaluate((c,[x,y])=>
  [...c.getContext('2d').getImageData(Math.round(x),Math.round(y),1,1).data],[x,y]);
 const y=initial.height-(30+.75*90)*390/360;
 const edges=[1/32,31/32].map(u=>initial.x+u*initial.width);
 const gold=[238,170,0,255];
 await tool('guide');
 for(const x of edges){
  await page.touchscreen.tap(x,y);
  assert.deepEqual(await pixel(x,y),gold,'Guide endpoint lies where the expanded lane can be touched');
 }
 await tool('link');
 for(const x of edges)await page.touchscreen.tap(x,y);
 assert.deepEqual(await pixel((edges[0]+edges[1])/2,y),gold,'link reaches both edge Guides in the expanded plane');
 await snap('844x390-linked-edges');
 for(const [style,w,name,background] of [['ne013',554,'ne013',[255,255,255]],['nodenote',636,'nodenote',[247,249,250]],['re013',448.58,'re013-restored',[255,255,255]]]){
  await setEditStyle(page,style);
  approx((await viewport()).width,w,'switching actual Edit styles uses their own geometry');
  assert.deepEqual((await pixel(840,211)).slice(0,3),background);
  await snap('844x390-'+name);
 }
 assert.deepEqual(await viewport(),initial);
 assert.deepEqual(await pixel((edges[0]+edges[1])/2,y),gold,'switching away and back preserves the visible link');
 assert.deepEqual(errors,[]);
});
