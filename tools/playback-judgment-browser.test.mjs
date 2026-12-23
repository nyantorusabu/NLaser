import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {clickCanvasBack} from './canvas-button-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const deps=process.env.RELASER_BROWSER_DEPS;
test('packed play draws each judgment at the note position and resets on replay', {skip:!deps},async t=>{
  const {default:app}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
    const r=await app.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
    res.writeHead(r.status,Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  t.after(()=>browser.close());
  const page=await browser.newPage({reducedMotion:"reduce",viewport:{width:800,height:680}});
  await page.addInitScript(()=>{
    let time=0,id=0,origin=0;
    const pending=new Map();
    Object.defineProperty(window,'AudioContext',{value:class{get currentTime(){return time;}async resume(){}}});
    window.requestAnimationFrame=fn=>{pending.set(++id,fn);return id;};
    window.cancelAnimationFrame=k=>pending.delete(k);
    window.rebase=()=>{origin=time;};
    window.drawAt=ms=>{
      time=origin+(4000+ms)/1000;
      const queue=[...pending.values()];pending.clear();queue.forEach(fn=>fn(time*1000));
      const canvas=document.querySelector('#canvas'), {width,height}=canvas;
      const ctx=canvas.getContext('2d'), scale=Math.min(width/480,height/360);
      const y=Math.floor(2*scale), left=0;
      const result={};
      for(const [kind,ms,color] of [['early',1000,[85,204,255]],['late',2000,[255,204,85]],['miss',3000,[255,102,102]]]){
        const x=Math.floor(left+width*ms/5000);
        result[kind]=color.every((value,i)=>ctx.getImageData(x,y,1,1).data[i]===value);
      }
      return result;
    };
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25});
  const chart={targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
    '#Judgment colors/120/320','*PLAY/01','2/1/0/1/null','4/2/0/1/null','6/3/0/1/null','10/4/0/1/null',
  ]]}}]};
  await page.locator('#project').setInputFiles(beatmapFixture('fixture.sb3',chart));
  await page.getByRole('button',{name:'Judgment colors',exact:true}).click();
  await page.locator('#pick-list button').first().click();
  await page.waitForFunction(()=>document.body.dataset.phase==='playing',null,{polling:25});
  const draw=ms=>page.evaluate(ms=>window.drawAt(ms),ms);
  await draw(900);
  await page.keyboard.down('d');
  assert.deepEqual(await draw(925),{early:false,late:false,miss:false});
  assert.deepEqual(await draw(941),{early:true,late:false,miss:false});
  await page.keyboard.up('d');
  await draw(2040);
  await page.keyboard.down('f');
  assert.deepEqual(await draw(2075),{early:true,late:false,miss:false});
  assert.deepEqual(await draw(2091),{early:true,late:true,miss:false});
  await page.keyboard.up('f');
  assert.deepEqual(await draw(3200),{early:true,late:true,miss:false});
  assert.deepEqual(await draw(3216),{early:true,late:true,miss:true});
  await clickCanvasBack(page);
  await page.evaluate(()=>rebase());
  await page.locator('#pick-list button').first().click();
  await page.waitForFunction(()=>document.body.dataset.phase==='playing',null,{polling:25});
  assert.deepEqual(await draw(-1000),{early:false,late:false,miss:false});
});
