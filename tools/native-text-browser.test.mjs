import {wav} from './scratch-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {scratchZip} from './sb3-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const fixtureTitle='AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA猫';
const pack=scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify({targets:[
 {isStage:true,lists:{chart:['譜面データ/charts',['#'+fixtureTitle+'/120/0','*EASY/03','2/1/0/1/null']]}},
]}))}]);

for(const [engine,exe] of [['Chromium',process.env.RELASER_CHROMIUM_PATH],['WPE WebKit',process.env.RELASER_WEBKIT_PATH]]){
 test(engine+' preserves the original font shape in Full and renders 4:3', {skip:!deps||!exe,timeout:95000}, async t=>{
  const bundle=process.env.RELASER_TEXT_BUNDLE;
  const {default:app}=await import(bundle?pathToFileURL(bundle):'../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const response=await app.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const browser=await (engine==='Chromium'?chromium:webkit).launch({executablePath:exe,
   ...(engine==='Chromium'?{args:['--no-sandbox','--no-zygote','--disable-dev-shm-usage']}:{}),
  });
  t.after(()=>browser.close());
  const address='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage({viewport:{width:375,height:811},reducedMotion:'reduce'});
  page.setDefaultTimeout(15500);
  await page.route('**/*',route=>route.request().url().startsWith(address+'/')?route.continue():
   new URL(route.request().url()).hostname==='assets.scratch.mit.edu'?
    route.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}}):route.abort());
  await page.addInitScript(()=>{
   localStorage.setItem('rustlaser-screen-mode','native');
   window.fontDraws={};
   const p=CanvasRenderingContext2D.prototype,draw=p.drawImage,fill=p.fillText;
   function sample(ctx,kind,transform,fitByWidth=false){
    const id=ctx.canvas.id;
    const songList=id==='picker-canvas'&&document.body.dataset.phase==='songs';
    const hudProbe=id==='native-hud-font-fixture';
    if(!songList&&!hudProbe)return;
    if(hudProbe)kind='hud-'+kind;
    if(ctx.canvas.clientWidth===0||ctx.canvas.clientHeight===0)return;
    const sx=transform.a*ctx.canvas.clientWidth/ctx.canvas.width;
    const sy=transform.d*ctx.canvas.clientHeight/ctx.canvas.height;
    const a=window.fontDraws[kind]??=[];
    if(a.length>=700)a.shift();
    a.push({sx,sy,fitByWidth});
   }
   p.drawImage=function(image,...args){
    if(args.length===8&&image.width===256&&image.height===512)
     sample(this,'atlas',this.getTransform());
    return draw.call(this,image,...args);
   };
   p.fillText=function(text,...args){
    if(text==='猫')sample(this,'fallback',this.getTransform(),args.length===3);
    return fill.call(this,text,...args);
   };
  });
  const wait=phase=>page.waitForFunction(p=>document.body.dataset.phase===p,phase);
  await page.goto(address);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled);
  await page.getByRole('button',{name:'PRESS START',exact:true}).click();
  await wait('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await wait('packs');
  await page.getByRole('button',{name:'Manage Package',exact:true}).click();
  await wait('nyaddon');
  await page.locator('#project').setInputFiles({name:'typesetting.sb3',mimeType:'application/zip',buffer:pack});
  await wait('songs');
  const collect=async()=>{
   await page.waitForFunction(()=>window.fontDraws.atlas?.length>=35&&window.fontDraws.fallback?.length);
   return page.evaluate(()=>window.fontDraws);
  };
  const narrow=await collect();
  for(const x of [...narrow.atlas,...narrow.fallback])
   assert.ok(Math.abs(x.sx/x.sy-1)<.01,JSON.stringify(x));
  assert.ok(narrow.atlas.filter(x=>x.sy<.7).length>=35,'long song label actually needed to be fitted');
  assert.ok(narrow.fallback.every(x=>!x.fitByWidth),'font fallback cannot be squeezed by Canvas maxWidth');
  await page.setViewportSize({width:1300,height:531});
  await page.evaluate(()=>{window.fontDraws={};});
  await page.evaluate(()=>document.querySelector('#pick-list').dispatchEvent(new Event('scroll')));
  const wide=await collect();
  for(const x of [...wide.atlas,...wide.fallback])
   assert.ok(Math.abs(x.sx/x.sy-1)<.01,JSON.stringify(x));
  await page.evaluate(async title=>{
   const {drawPlayHud}=await import('/playfield.mjs');
   const {loadGlyphAssets}=await import('/glyph-stage.mjs');await loadGlyphAssets();
   const canvas=document.createElement('canvas');canvas.id='native-hud-font-fixture';
   canvas.width=480;canvas.height=360;canvas.style.cssText='position:absolute;left:-1000px;width:480px;height:360px';
   document.body.append(canvas);
   drawPlayHud(canvas.getContext('2d'),{point:()=>[240,120,1]},480,360,
    {title,difficulty:'Expert',offset:0},{combo:50,points:60000,miss:0,far:0},[],-500,'#000',
    {labels:['D','F','J','K'],mask:0},'native',{justPercent:99.95});
   canvas.remove();
  },fixtureTitle);
  const hud=await page.evaluate(()=>[...fontDraws['hud-atlas'],...fontDraws['hud-fallback']]);
  assert.ok(hud.length>30);
  for(const x of hud)assert.ok(Math.abs(x.sx/x.sy-1)<.01,JSON.stringify(x));
  await page.locator('#picker-settings').click();await wait('settings');
  await page.evaluate(()=>{
   const radio=document.querySelector('input[name=screen-mode][value=scratch]');
   radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));
   window.fontDraws={};
  });
  await page.locator('#settings-close').click();await wait('songs');
  const full=await collect();
  assert.ok(full.atlas.length,'4:3 draws the same title glyphs');
 });
}
