import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter,wav} from './scratch-audio-fixture.mjs';
import {scratchZip,wavA} from './sb3-audio-fixture.mjs';
import {authoredRows} from './source-event-fixture.mjs';

const refs=process.env.RELASER_EVENT_REFERENCES,deps=process.env.RELASER_BROWSER_DEPS;
const wk=process.env.RELASER_WEBKIT_PATH,ch=process.env.RELASER_CHROMIUM_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' uses the 2.15.1 camera restore and imports recoverable bad event rows through the actual game', {
 skip:!refs||!deps||!(engine==='Chromium'?ch:wk),timeout:90000
},async t=>{
 const reference=parseProject(JSON.parse(readFileSync(join(refs,'1389117141.json'))));
 const {default:packed}=await import('../dist/server/index.js');
 const source=readFileSync(new URL('../web/app.mjs',import.meta.url),'utf8');
 const projectExpr='  const screenProjection=cameraProjection(active?camera.sample(t):camera.home,w,h);';
 const faceExpr='      if(!color)return;\n      ctx.save();ctx.lineCap=';
 assert(source.includes(projectExpr)&&source.includes(faceExpr));
 const observed=source.replace(projectExpr,`  const pose=active?camera.sample(t):camera.home;
  if(active)globalThis.__observePose?.({t,beat:wasm.chart_beat(t),pose,note:palette?.notes,background:palette?.background,judged:records.map(n=>wasm.note_state(n.index))});
  const screenProjection=cameraProjection(pose,w,h);`).replace(faceExpr,
 '      globalThis.__observeLayer?.({shadow,color,notes:visible.length,links:spans.length});\n'+faceExpr);
 const host=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1'),fixture=fixtureOriginal(reference,url);
   if(fixture){res.writeHead(200,{'content-type':fixture[1]});res.end(fixture[0]);return;}
   if(url.pathname==='/app.mjs'){res.writeHead(200,{'content-type':'text/javascript'});res.end(observed);return;}
   const reply=await packed.fetch(new Request(url));
   res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
  }catch(error){res.writeHead(500);res.end(String(error));}
 }).listen(0,'127.0.0.1');t.after(()=>host.close());await once(host,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:ch,args:['--no-sandbox']}):
  await webkit.launch({executablePath:wk});
 t.after(()=>browser.close());
 const open=async()=>{
  const page=await browser.newPage({viewport:{width:480,height:360},reducedMotion:'reduce'});
  await routeScratchFixtureAudio(page);
  await initWithFixtureAudio(page,()=>{
   localStorage.setItem('rustlaser-screen-mode','scratch');
   window.__observePose=pose=>{window.__observedFrame=pose;};
   window.__observeLayer=layer=>{if(!layer.shadow)window.__observedFace=layer;};
   window.sampleFrame=ms=>{
    window.__observedFrame=null;window.__observedFace=null;
    fixturePlayClock.setAt(ms);fixturePlayClock.paint();
    return {frame:window.__observedFrame,face:window.__observedFace,
     canvas:document.querySelector('#canvas').toDataURL('image/png')};
   };
  },null,{playClock:true});
  await page.goto('http://127.0.0.1:'+host.address().port);
  const phase=phaseWaiter(page),click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).click();
  await phase('title',50000);await click('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
  return {page,phase,click};
 };
 const legacy=await open();
 await legacy.click('Re:LASER');await legacy.phase('songs');await legacy.click('心ガイド');
 await legacy.phase('difficulty');await legacy.click(/heart/i);await legacy.phase('playing');
 const beats=[33.24,33.25,33.26,35,35.5,36,36.01],measure=[];
 for(const beat of beats)measure.push(await legacy.page.evaluate(ms=>sampleFrame(ms),1234+beat*375));
 assert.deepEqual(measure.map(x=>x.frame.pose),[-200,-200,-240,-240,-220,-200,-200]
  .map(z=>[0,130,z,0,-15,0]));
 assert.notEqual(measure[2].canvas,measure[4].canvas);
 assert.notEqual(measure[4].canvas,measure[6].canvas);
 t.diagnostic(JSON.stringify({engine,gameVersion:'2.15.1',camera:measure.map(x=>[x.frame.t,x.frame.beat,x.frame.pose[2]])}));
 await legacy.page.close();
 const chartRows=authoredRows.map(r=>r.startsWith('col/2/0/')?r.replace('col/2/0/','col/3/0/'):r);
 const localInput={targets:[{isStage:true,lists:{internal:['譜面データ/charts',chartRows]}},
  {name:'MUSIC',sounds:[{name:'Fixture',md5ext:wavA}]}]};
 const file=scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify(localInput))},{name:wavA,bytes:wav}]);
 const sample=await open();
 await sample.page.locator('#project').setInputFiles({name:'source-event-fixture.sb3',mimeType:'application/zip',buffer:file});
 await sample.phase('songs');
 assert.match(await sample.page.locator('#status').textContent(),/読み飛ばした未対応または不正なイベント 6 件/);
 await sample.click('Fixture');await sample.phase('difficulty');await sample.click(/^easy 3$/i);await sample.phase('playing');
 const times=[450,500,501,1000,1500,1501],frames=[];
 for(const at of times){
  if(at===501)await sample.page.keyboard.down('d');
  frames.push(await sample.page.evaluate(ms=>sampleFrame(ms),at));
  if(at===501)await sample.page.keyboard.up('d');
 }
 assert.deepEqual(frames.map(x=>x.face.color),['#6666ff','#6666ff',null,null,null,'#6666ff']);
 assert.ok(frames[1].face.notes>0&&frames[2].face.notes>0,'only the face of the next pending note is suppressed');
 assert.deepEqual([frames[1].frame.judged[0],frames[2].frame.judged[0]],[0,1],'fixed keyboard hit still judges a cleared note');
 assert.ok(frames.every(x=>x.frame.background==='#ffffff'),'bad palette row may not cause a blackout');
 assert.notEqual(frames[1].canvas,frames[2].canvas);
 t.diagnostic(JSON.stringify({engine,importWarnings:6,clearedNoteStateAfterKey:frames[2].frame.judged[0],faces:frames.map((x,i)=>[times[i],x.frame.beat,x.face.color,x.face.notes])}));
 await sample.page.close();
});
