import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {cameraProjection,projectNotePen,visitAuthoredNote,normalizeScrollSpeed} from '../web/playfield.mjs';

const reference=parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
]]}}]});

test('normalization follows the authored OPTION SPEED grid without treating no saved preference as 1',async()=>{
 assert.deepEqual([null,'',NaN,Infinity,'9.1','9.5','10','8.95',4.04,4.06,-10].map(normalizeScrollSpeed),
  [4,4,4,4,9,9,9,9,4,4.1,1]);
 const source=process.env.RELASER_REFERENCE;if(!source)return;
 const project=JSON.parse(await readFile(source,'utf8'));
 const b=project.targets.find(t=>t.name==='main').blocks;
 assert.deepEqual(['7t','?r','?t'].map(id=>Number(b.UB.inputs[id][1][1])),[1,9,.1]);
 assert.equal(b.iP.inputs.je[1][1],'1');
 assert.equal(b.iP.inputs.ze[1][1],'round');
});

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const [engine,webkitMode,legacy] of [['Chromium',false,'9.1'],['WPE WebKit',true,'10']])test(engine+' uses the source SPEED endpoints and applies the clamped legacy value to gameplay',
 {skip:!deps||webkitMode&&!webkitPath,timeout:120000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),built=fixtureOriginal(reference,url);
  if(built){res.setHeader('content-type',built[1]);res.end(built[0]);return;}
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=webkitMode?await webkit.launch({executablePath:webkitPath}):await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,reducedMotion:'reduce'});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('https://**',route=>route.abort());
 await page.addInitScript(legacy=>{
  localStorage.setItem('rustlaser-screen-mode','scratch');
  localStorage.setItem('rustlaser-scroll-speed',legacy);
  localStorage.setItem('rustlaser-offset','0');
  localStorage.setItem('fixture-unrelated','unchanged');
  let time=0, id=0, path=[];
  const callbacks=new Map(),schedule=requestAnimationFrame,cancel=cancelAnimationFrame;
  Object.defineProperty(window,'AudioContext',{value:class{
   get currentTime(){return time;}
   async resume(){}
  }});
  window.requestAnimationFrame=fn=>{
   if(document.body?.dataset.phase!=='playing')return schedule(fn);
   callbacks.set(--id,fn);return id;
  };
  window.cancelAnimationFrame=n=>n<0?callbacks.delete(n):cancel(n);
  window.stepSpeed=relative=>{
   window.notePen=[];
   time+=relative;const batch=[...callbacks.values()];callbacks.clear();batch.forEach(fn=>fn(time*1000));
   return notePen;
  };
  const proto=CanvasRenderingContext2D.prototype;
  for(const name of ['beginPath','moveTo','lineTo','stroke']){
   const original=proto[name];
   proto[name]=function(...args){
    if(this.canvas.id==='canvas'){
     if(name==='beginPath')path=[];
     if(name==='moveTo'||name==='lineTo')path.push(args);
     if(name==='stroke'&&window.notePen&&this.strokeStyle==='#6666ff'&&path.length===2)
      notePen.push([path[0],path[1],this.lineWidth]);
    }
    return original.apply(this,args);
   };
  }
  window.speedThumb=()=>{
   const c=document.getElementById('settings-canvas'),cx=c.getContext('2d');
   if(c.width!==480||c.height!==360)return null;
   const rows=[];
   for(let x=227;x<=463;x++){
    const [r,g,b]=cx.getImageData(x,70,1,1).data;
    if(r===255&&g===255&&b===255)rows.push(x);
   }
   return rows.length?(Math.min(...rows)+Math.max(...rows))/2:null;
  };
 },legacy);
 const until=(cb,arg)=>page.waitForFunction(cb,arg,{timeout:12000,polling:25});
 const phase=value=>until(p=>document.body.dataset.phase===p,value);
 const exact=name=>page.getByRole('button',{name,exact:true}).click({timeout:15000});
 const slider=page.getByRole('slider',{name:'SPEED',exact:true});
 const expectedValue=async value=>{
  await until(v=>document.getElementById('option-speed').valueAsNumber===v,value);
  assert.equal(await page.locator('#option-speed-readout').textContent(),'×'+value.toFixed(1));
 };
 const storage=()=>page.evaluate(()=>['rustlaser-scroll-speed','rustlaser-offset','fixture-unrelated'].map(key=>localStorage.getItem(key)));
 const thumb=at=>until(expected=>Math.abs((speedThumb()??-100)-expected)<1.1,at);
 const expectedNote=async speed=>{
  await page.getByRole('button',{name:/^easy/i}).click();await phase('playing');
  const strokes=await page.evaluate(()=>stepSpeed(4.35));
  const projection=cameraProjection([0,130,-200,0,-15,0],480,360);
  const pen=[];
  visitAuthoredNote({lane:1,width:1,height:0},150*speed*.35,false,(a,b)=>{
   for(const [[x,y],[u,v],width] of projectNotePen(projection,1,a,b)){
    if(x===u&&y===v)continue;
    pen.push([[projection.centerX+x,projection.centerY-y],[projection.centerX+u,projection.centerY-v],Math.max(1,width)]);
   }
  });
  assert.ok(pen.length>0);
  assert.equal(strokes.length,pen.length);
  for(let i=0;i<pen.length;i++)for(const [j,x] of pen[i].flat().entries())
   assert.ok(Math.abs(x-strokes[i].flat()[j])<1e-6,'applied gameplay depth / stroke width at SPEED '+speed);
  await exact('プレイを終了して戻る');await phase('difficulty');
 };
 await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});
 await exact('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await exact('Re:LASER');await phase('songs');
 await exact('ライアーダンサー');await phase('difficulty');
 await exact('設定');await phase('settings');
 assert.equal(Number(await slider.getAttribute('step')),.1);
 await expectedValue(9);await thumb(460);
 assert.deepEqual(await storage(),[legacy,'0','unchanged']);
 await exact('閉じる');await phase('difficulty');
 await expectedNote(9);
 assert.deepEqual(await storage(),[legacy,'0','unchanged']);

 await exact('設定');await phase('settings');
 await page.mouse.click(230,70);await expectedValue(1);await thumb(230);
 await page.keyboard.press('ArrowRight');await expectedValue(1.1);
 await page.mouse.move(345,70);
 await page.mouse.wheel(0,-120);await expectedValue(1.2);
 await slider.fill('4');await expectedValue(4);await thumb(316.25);
 await page.mouse.move(345,70);await page.mouse.down();await page.mouse.move(479,70);await page.mouse.up();
 await expectedValue(9);await thumb(460);
 await page.mouse.click(230,70);await expectedValue(1);
 assert.deepEqual(await storage(),['1','0','unchanged']);
 await exact('閉じる');await phase('difficulty');
 await expectedNote(1);
 await exact('設定');await phase('settings');await expectedValue(1);
 assert.deepEqual(errors,[]);
});
