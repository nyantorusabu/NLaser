import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {wav} from './scratch-audio-fixture.mjs';
import {NODE_CHROME} from '../web/picker-stage.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;

for(const engine of ['Chromium','WPE WebKit'])test(engine+' UI Style redraws Options and Package UI, survives reload, and leaves Edit Style alone',
 {skip:!deps||engine==='WPE WebKit'&&!wpe,timeout:150000},async t=>{
 const {default:packed}=await import('../dist/server/index.js');
 const server=createServer(async(req,res)=>{
  const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>server.close());await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:393,height:851},hasTouch:true,reducedMotion:'reduce'});
 const addr='http://127.0.0.1:'+server.address().port,errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  if(!localStorage.getItem('rustlaser-edit-style'))localStorage.setItem('rustlaser-edit-style','re013');
 });
 await page.route('**/*',route=>{
  const url=route.request().url();
  if(url.startsWith(addr+'/'))return route.continue();
  if(/^https:\/\/assets\.scratch\.mit\.edu\/internalapi\/asset\/[a-z0-9]{32}\.(?:wav|mp3)\/get$/.test(url))
   return route.fulfill({body:wav,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}});
  return route.abort();
 });
 const boot=()=>page.locator('#boot-loader').waitFor({state:'hidden',timeout:55000});
 const tap=name=>page.getByRole('button',{name,exact:true}).tap({timeout:24000});
 const phase=value=>page.waitForFunction(x=>document.body.dataset.phase===x,value,{timeout:20000});
 const style=value=>page.waitForFunction(x=>document.body.dataset.uiStyle===x,value,{timeout:20000});
 const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
 async function painted(selector,points){
  try{await page.waitForFunction(({selector,points})=>{
   const canvas=document.querySelector(selector);if(!canvas?.width)return false;
   const src=canvas.getContext('2d'),scale=Math.min(canvas.width/480,canvas.height/360);
   return points.every(([x,y,rgb])=>{
    const pix=src.getImageData(Math.round(x*scale),Math.round(y*scale),1,1).data;
    return rgb.every((v,i)=>pix[i]===v);
   });
  },{selector,points},{polling:40,timeout:12000});}
  catch(error){
   t.diagnostic(JSON.stringify(await page.evaluate(({selector,points})=>{
    const c=document.querySelector(selector),s=Math.min(c.width/480,c.height/360);
    const ctx=c.getContext('2d');
    return {phase:document.body.dataset.phase,style:document.body.dataset.uiStyle,dimensions:[c.width,c.height],
     samples:points.map(([x,y,want])=>({x,y,want,actual:[...ctx.getImageData(Math.round(x*s),Math.round(y*s),1,1).data]}))};
   },{selector,points})));
   await saveShot('diagnostic');
   throw error;
  }
 }
 const saveShot=async name=>{
  if(process.env.RELASER_SCREENSHOTS)await page.screenshot({path:join(process.env.RELASER_SCREENSHOTS,engine.replaceAll(' ','-')+'-'+name+'.png')});
 };
 const styleBox=name=>page.getByRole('button',{name,exact:true}).boundingBox();
 const compareBox=(a,b)=>assert.deepEqual(
  [a.x,a.y,a.width,a.height].map(x=>Math.round(x)),
  [b.x,b.y,b.width,b.height].map(x=>Math.round(x)),
  'changing a presentation style does not move an existing hit target');
 const prefs=()=>page.evaluate(()=>[localStorage.getItem('rustlaser-ui-style'),localStorage.getItem('rustlaser-edit-style')]);
 await page.goto(addr);await boot();await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await style('nelaser');
 await tap('Re:LASER');await phase('songs');
 const title='ライアーダンサー';
 const normal=await styleBox(title);assert.ok(normal.width>100);
 await painted('#picker-canvas',[[211,11,[170,204,255]]]);
 await saveShot('re-laser-chrome-picker-portrait');
 await tap('設定');await phase('settings');await tap('UI Style');
 await page.waitForFunction(()=>{
  const r=document.querySelector('[data-ui-style-choice="nodenote"]').getBoundingClientRect();
  return r.right<=innerWidth&&r.left>0&&r.width>100;
 });
 const before=await styleBox('NODENOTE');assert.ok(before.width>100);
 await tap('NODENOTE');await style('nodenote');
 await painted('#settings-canvas',[[25,100,rgb(NODE_CHROME.side)],[200,20,rgb(NODE_CHROME.ink)]]);
 assert.equal(await page.getByRole('button',{name:'NODENOTE',exact:true}).getAttribute('aria-pressed'),'true');
 compareBox(before,await styleBox('NODENOTE'));
 assert.deepEqual(await prefs(),['nodenote','re013']);
 await saveShot('nodenote-style-settings-portrait');
 await tap('閉じる');await phase('songs');
 await painted('#picker-canvas',[
  [211,25,rgb(NODE_CHROME.white)],
  [1,180,rgb(NODE_CHROME.ink)],
  [350,203,rgb(NODE_CHROME.blue)],
  [117,213,rgb(NODE_CHROME.white)],
  [135,211,rgb(NODE_CHROME.blue)],
 ]);
 compareBox(normal,await styleBox(title));
 await saveShot('nodenote-style-picker-portrait');
 await tap(title);await phase('difficulty');
 await painted('#picker-canvas',[[211,11,rgb(NODE_CHROME.ink)]]);
 await page.keyboard.press('Escape');await phase('songs');
 await page.setViewportSize({width:1280,height:720});
 await painted('#picker-canvas',[[211,25,rgb(NODE_CHROME.white)],[600,203,rgb(NODE_CHROME.blue)]]);
 await saveShot('nodenote-style-picker-wide');

 await page.reload();await boot();await style('nodenote');
 await tap('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await tap('設定');await phase('settings');await tap('UI Style');await tap('Ne:Laser');
 await style('nelaser');await painted('#settings-canvas',[[25,100,[170,170,170]],[200,20,[255,255,255]]]);
 assert.deepEqual(await prefs(),['nelaser','re013']);
 await tap('閉じる');await phase('packs');await tap('Re:LASER');await phase('songs');
 await painted('#picker-canvas',[[211,11,[170,204,255]]]);
 assert.deepEqual(errors,[]);
});
