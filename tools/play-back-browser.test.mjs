import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const source=process.env.RELASER_REFERENCE,deps=process.env.RELASER_BROWSER_DEPS;

test('packed play places Back on the 4:3 stage and returns to the current difficulty menu',
  {skip:!source||!deps,timeout:60_000},async t=>{
    const {default:packed}=await import('../dist/server/index.js');
    const server=createServer(async(req,res)=>{
      const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    }).listen(0,'127.0.0.1');
    t.after(()=>server.close());
    await once(server,'listening');
    const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
    const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
    const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
    t.after(()=>browser.close());
    for(const viewport of [{width:1000,height:600},{width:390,height:844},{width:844,height:390}]){
      const touch=viewport.width===390||viewport.height===390;
      const page=await browser.newPage({reducedMotion:"reduce",viewport,hasTouch:touch});
      await page.addInitScript(()=>{
        let time=0,serial=0;
        const pending=new Map();
        Object.defineProperty(window,'AudioContext',{value:class{
          get currentTime(){return time}
          async resume(){if(window.holdResume)await new Promise(resolve=>window.releaseResume=resolve);}
        }});
        window.requestAnimationFrame=callback=>{pending.set(++serial,callback);return serial;};
        window.cancelAnimationFrame=id=>pending.delete(id);
        window.advanceClock=seconds=>{
          time+=seconds;
          const callbacks=[...pending.values()];
          pending.clear();callbacks.forEach(fn=>fn(time*1000));
        };
      });
      const wait=phase=>page.waitForFunction(phase=>document.body.dataset.phase===phase,phase,{timeout:8000,polling:30});
      await page.goto('http://127.0.0.1:'+server.address().port);
      await wait('title');
      await page.locator('#project').setInputFiles(beatmapFixture('reference.sb3',readFileSync(source)));
      await wait('songs');
      await page.getByRole('button',{name:/^Kill the Night$/i}).click();
      await wait('difficulty');
      const hard=page.getByRole('button',{name:/^hard/i});
      await hard.click();
      await wait('playing');
      await page.evaluate(()=>advanceClock(5.6));
      const back=page.locator('#stop');
      const geometry=await page.evaluate(()=>{
        const rect=id=>document.getElementById(id).getBoundingClientRect().toJSON();
        return {canvas:rect('canvas'),back:rect('stop')};
      });
      const {canvas:c,back:b}=geometry,scale=Math.min(c.width/480,c.height/360);
      const approx=(a,n)=>assert.ok(Math.abs(a-n)<1,`${viewport.width}×${viewport.height}: ${a} ≠ ${n}`);
      approx(b.x+b.width/2,c.left+Math.max(b.width/2,c.width/2-210*scale));
      approx(b.y+b.height/2,c.top+Math.max(b.height/2,c.height/2-150*scale));
      approx(b.width,touch?Math.max(44,40*scale):40*scale);
      const glyph=back.locator('svg');
      approx((await glyph.boundingBox()).width,32*scale);
      assert.equal(await glyph.evaluate(svg=>getComputedStyle(svg).opacity),'0.3');
      if(touch){
        await page.touchscreen.tap(c.left+5,c.top+5);
        await wait('playing');
        await back.tap();
      }else{
        await page.mouse.click(c.left+5,c.top+5);
        await wait('playing');
        await back.hover();
        assert.equal(await glyph.evaluate(svg=>getComputedStyle(svg).opacity),'0.5');
        await back.click();
      }
      await wait('difficulty');
      assert.match(await page.locator('#pick-title').textContent(),/Kill the Night/i);
      assert.ok(await hard.evaluate(button=>document.activeElement===button));
      assert.equal(await page.locator('#results').isVisible(),false);
      await page.evaluate(()=>advanceClock(500));
      await wait('difficulty');
      await hard.press('Enter');
      await wait('playing');
      assert.equal(await page.locator('#play-score').textContent(),'スコア 000000');
      await page.keyboard.press('Escape');
      await wait('difficulty');
      if(!touch){
        await page.evaluate(()=>window.holdResume=true);
        await hard.press('Enter');
        await wait('starting');
        await back.click();
        await wait('difficulty');
        await page.evaluate(()=>{window.holdResume=false;window.releaseResume();advanceClock(20);});
        await wait('difficulty');
      }
      await page.close();
    }
  });
