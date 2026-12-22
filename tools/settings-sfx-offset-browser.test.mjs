import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {createAudioPreferences,createSfxTiming,normalizeSfxOffset} from '../web/audio-preferences.mjs';
import {settingsLayout} from '../web/settings-stage.mjs';

const reference=parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
]]}}]});
const volumes={music:37,sfx:78};
const timingKey='rustlaser-sfx-offset';
test('original SFX time preference preserves the ten-ms Scratch grid and writes only its own key',async()=>{
 assert.deepEqual([Infinity,-201,-15,-12,-5,0,5,12,15,201].map(n=>normalizeSfxOffset(n)),
  [0,-200,-10,-10,0,0,10,10,20,200]);
 const source=process.env.RELASER_REFERENCE;
 if(source){
  const p=JSON.parse(await readFile(source,'utf8')),b=p.targets.find(t=>t.name==='main').blocks;
  assert.deepEqual(['_t','`t','nt','7t','?r','?t'].map(k=>Number(b.jA.inputs[k][1][1])),[180,-75,100,-200,200,10]);
  assert.equal(Number(b.jD.inputs.NUM2[1][1]),10);
  assert.equal(Number(b.bma.inputs.NUM2[1][1]),.1);
  assert.equal(b.jE.opcode,'operator_round');
 }
 const saved=new Map([['rustlaser-audio-volume',JSON.stringify(volumes)],['rustlaser-offset','35']]);
 const storage={getItem:name=>saved.get(name)??null,setItem:(name,value)=>saved.set(name,value)};
 const volume=createAudioPreferences(storage),offset=createSfxTiming(storage),changes=[];
 assert.equal(offset.get(),0);assert.equal(saved.has(timingKey),false);
 const unsubscribe=offset.subscribe(x=>changes.push(x));
 offset.set(12);offset.set(14);offset.set(Infinity);offset.set(-700);
 unsubscribe();offset.set(204);
 assert.deepEqual(changes,[10,-200]);
 assert.equal(createSfxTiming(storage).get(),200);
 assert.equal(saved.get('rustlaser-offset'),'35');
 assert.deepEqual(JSON.parse(saved.get('rustlaser-audio-volume')),volumes);
 assert.deepEqual([volume.get('music'),volume.get('sfx')],[37,78]);
 const layout=settingsLayout(480,360,'scratch');
 assert.deepEqual(layout.controls['option-sfx-offset'],[360,240,120,20]);
 assert.ok(layout.controls['option-mode-native'][1]>267.5,'browser controls remain below the original SFX bar');
});

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const [engine,webkitMode] of [['Chromium',false],['WPE WebKit',true]])test(engine+' restores original SFX OFFSET interaction and persists it separately',
 {skip:!deps||webkitMode&&!webkitPath,timeout:180000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),built=fixtureOriginal(reference,url);
  if(built){res.setHeader('content-type',built[1]);res.end(built[0]);return;}
  const response=await packed.fetch(new Request(url));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=webkitMode?await webkit.launch({executablePath:webkitPath}):await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,reducedMotion:'reduce',hasTouch:true});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('https://**',route=>route.abort());
 await page.addInitScript(volumes=>{
  localStorage.setItem('rustlaser-screen-mode','scratch');
  localStorage.setItem('rustlaser-offset','35');
  localStorage.setItem('rustlaser-audio-volume',JSON.stringify(volumes));
  window.sfxOffsetThumb=()=>{
   const c=document.getElementById('settings-canvas'),ctx=c.getContext('2d'),xs=[];
   const unit=Math.min(c.width/480,c.height/360),left=(c.width-480*unit)/2,top=(c.height-360*unit)/2;
   if(!unit)return null;
   for(let x=367;x<=473;x++){
    const [r,g,b]=ctx.getImageData(Math.floor(left+(x+.5)*unit),Math.floor(top+250*unit),1,1).data;
    if(r===255&&g===255&&b===255)xs.push(x);
   }
   return xs.length>=3&&xs.length<=12?(Math.min(...xs)+Math.max(...xs))/2:null;
  };
 },volumes);
 const until=(cb,arg)=>page.waitForFunction(cb,arg,{timeout:20000,polling:25});
 const phase=value=>until(p=>document.body.dataset.phase===p,value);
 const click=name=>page.getByRole('button',{name,exact:true}).click({timeout:15000});
 const slider=page.getByRole('slider',{name:'SFX OFFSET',exact:true});
 const val=async(n)=>{
  await until(v=>document.getElementById('option-sfx-offset').valueAsNumber===v,n);
  assert.equal(await page.locator('#option-sfx-offset-readout').textContent(),n>0?'+'+n:String(n));
 };
 const atThumb=async x=>{
  // WebGL/Canvas readback can stall a page's tight waitForFunction polling.
  // Take only a few independent, settled Canvas samples instead.
  let actual;
  for(let attempt=0;attempt<5;attempt++){
   actual=await page.evaluate(()=>sfxOffsetThumb());
   if(actual!==null&&Math.abs(actual-x)<1.1)return;
   await page.waitForTimeout(150);
  }
  assert.fail('SFX OFFSET thumb '+x+' vs '+actual);
 };
 const storage=()=>page.evaluate(async()=>{
  const {sfxTiming}=await import('./audio-preferences.mjs');
  return [sfxTiming.get(),localStorage.getItem('rustlaser-sfx-offset'),
   localStorage.getItem('rustlaser-offset'),JSON.parse(localStorage.getItem('rustlaser-audio-volume'))];
 });
 const settings=async ()=>{
  await click('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await click('Re:LASER');await phase('songs');
  await click('ライアーダンサー');await phase('difficulty');await click('設定');await phase('settings');
 };
 await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});await settings();
 assert.deepEqual([Number(await slider.getAttribute('min')),Number(await slider.getAttribute('max')),Number(await slider.getAttribute('step'))],[-200,200,10]);
 await val(0);await atThumb(420);assert.deepEqual(await storage(),[0,null,'35',volumes]);
 await page.mouse.click(370,250);await val(-200);await atThumb(370);
 await page.mouse.click(420,250);await val(0);
 await page.mouse.click(423,250);await val(10);
 await page.mouse.click(417,250);await val(-10);
 await page.mouse.click(470,250);await val(200);await atThumb(470);
 await page.touchscreen.tap(422,250);await val(10);
 await page.mouse.move(420,250);await page.mouse.wheel(0,-120);await val(20);
 await page.keyboard.press('ArrowLeft');await val(10);
 await page.mouse.click(417,250);await val(-10);
 await click('閉じる');await phase('difficulty');
 assert.equal(await page.locator('#pick-title').textContent(),'ライアーダンサー');
 await page.reload({waitUntil:'domcontentloaded'});await settings();
 await val(-10);await atThumb(417.5);
 assert.deepEqual(await storage(),[-10,'-10','35',volumes]);
 assert.deepEqual(errors,[]);
});
