import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';

const reference=parseProject({targets:[{isStage:true,lists:{a:['譜面データ/charts',[
 '#ライアーダンサー/120/140','*EASY/3','1/1/0/1/null','8/4/0/1/null',
]]}}]});
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
test('pinned OPTION source has a direct handoff and separate Back focus geometry',{skip:!process.env.RELASER_REFERENCE},async()=>{
 const project=JSON.parse(await readFile(process.env.RELASER_REFERENCE,'utf8'));
 const b=project.targets.find(t=>t.name==='main').blocks;
 assert.deepEqual([b.aY_.inputs.dq[1][1],b.aY_.inputs.fq[1][1]],['option','from_nanido']);
 assert.deepEqual([b.bmt.inputs.dq[1][1],b.bmt.inputs.fq[1][1]],['menu','nanido_wait_choice']);
 assert.equal(Number(b.Ux.inputs['!'][1][1]),50);
 assert.equal(Number(b.Uy.inputs.k[1][1])/2,55);
 assert.equal(b.iD.inputs.rq[1][1],'/icon=BACKicon/size=400/Tsize=360');
 assert.equal(b['aE-'].inputs['3q'][1][1],'Tsize');
 assert.equal(b.jU.inputs.Q[1][1],'adjust timing/タイミングを ちょうせいする');
 assert.equal(b.UE.inputs.rq[1][1],'/size=800/Tsize=720');
 assert.deepEqual([b.UZ.inputs.y[1][1],b.UZ.inputs.u[1][1],b.UZ.inputs.o[1][1]],['27.5','-165','70']);
});

for(const [engine,webkitMode] of [['Chromium',false],['WPE WebKit',true]])test(engine+' renders original settings focus feedback and distinct Back paint/hit regions',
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
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('https://**',route=>route.abort());
 await page.addInitScript(()=>{
  localStorage.setItem('rustlaser-screen-mode','scratch');
  window.settingsFocusPixels=()=>{
   const c=document.getElementById('settings-canvas');
   if(c.width!==480||c.height!==360)return null;
   const ctx=c.getContext('2d'),box=ctx.getImageData(0,149,50,61).data;
   let min=50,max=-1;
   for(let i=0;i<box.length;i+=4)if(box[i]===255&&box[i+1]===255&&box[i+2]===255){
    const x=i/4%50;min=Math.min(min,x);max=Math.max(max,x);
   }
   const foot=ctx.getImageData(80,339,355,13).data;
   let glyphs=0,left=480,right=-1;
   for(let i=0;i<foot.length;i+=4)if(foot[i]===102&&foot[i+1]===102&&foot[i+2]===255){
    glyphs++;const x=80+i/4%355;left=Math.min(left,x);right=Math.max(right,x);
   }
   const key=ctx.getImageData(120,123,40,34).data;
   const keyWidth=(r,g,b)=>{
    let left=40,right=-1;
    for(let i=0;i<key.length;i+=4)if(key[i]===r&&key[i+1]===g&&key[i+2]===b){
     const x=i/4%40;left=Math.min(left,x);right=Math.max(right,x);
    }
    return right<0?0:right-left+1;
   };
   return {arrow:max-min+1,rail:ctx.getImageData(2,180,1,1).data[0],glyphs,caption:[left,right],
    normalKey:keyWidth(102,102,255),hoverKey:keyWidth(255,255,255),
    hitBack:document.elementFromPoint(49,180)?.id,edge:document.elementFromPoint(52,180)?.id};
  };
 });
 const until=(cb,arg)=>page.waitForFunction(cb,arg,{timeout:12000,polling:25});
 const phase=value=>until(p=>document.body.dataset.phase===p,value);
 const click=name=>page.getByRole('button',{name,exact:true}).click({timeout:15000});
 await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});
 await click('PRESS START');await phase('songs');await until(()=>!document.querySelector('#song-picker').inert);
 await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');await until(()=>!document.querySelector('#song-picker').inert);
 await click('Re:LASER');await phase('songs');await until(()=>!document.querySelector('#song-picker').inert);
 await click('ライアーダンサー');await phase('difficulty');
 await until(()=>!document.querySelector('#song-picker').inert);
 await click('設定');await phase('settings');
 await page.mouse.move(110,90);
 await until(()=>settingsFocusPixels()?.arrow===32);
 const neutral=await page.evaluate(()=>settingsFocusPixels());
 assert.deepEqual([neutral.rail,neutral.glyphs,neutral.hitBack,neutral.normalKey],[170,0,'settings-close',24]);
 assert.notEqual(neutral.edge,'settings-close');
 await page.mouse.move(25,180);
 await until(()=>settingsFocusPixels()?.arrow===28&&settingsFocusPixels().glyphs>300);
 const back=await page.evaluate(()=>settingsFocusPixels());
 assert.deepEqual([back.rail,back.caption],[102,[117,417]]);
 await page.mouse.click(52,180);
 await until(()=>settingsFocusPixels()?.arrow===32&&settingsFocusPixels().glyphs===0);
 await phase('settings');
 await page.mouse.move(345,40);
 await until(()=>settingsFocusPixels()?.glyphs>300);
 const offset=await page.evaluate(()=>settingsFocusPixels());
 assert.deepEqual([offset.rail,offset.arrow,offset.caption],[170,32,[122,412]]);
 await page.mouse.move(140,140);
 await until(()=>settingsFocusPixels()?.hoverKey===22);
 assert.equal(await page.evaluate(()=>settingsFocusPixels().normalKey),0);
 await page.mouse.click(25,180);
 await phase('difficulty');
 assert.equal(await page.locator('#pick-title').textContent(),'ライアーダンサー');
 assert.deepEqual(errors,[]);
});
