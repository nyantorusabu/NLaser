import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {canvasBackLayoutInPage, clickCanvasBack, tapCanvasBack} from './canvas-button-fixture.mjs';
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
      const back=await canvasBackLayoutInPage(page);
      const c=await page.locator('#canvas').boundingBox();
      const scale=Math.min(c.width/480,c.height/360);
      const approx=(a,n)=>assert.ok(Math.abs(a-n)<1,`${viewport.width}×${viewport.height}: ${a} ≠ ${n}`);
      approx(back.cx,c.x+Math.max(back.halfX,c.width/2-210*scale));
      approx(back.cy,c.y+Math.max(back.halfY,c.height/2-150*scale));
      approx(back.halfX*2,touch?Math.max(44,40*scale):40*scale);
      // The arrow glyph is drawn on the Canvas (30 stage units, path bounds
      // in pause-stage.test.mjs): the button centre pixel differs from a
      // point just outside the arrow, over the same background.
      const arrow=await page.evaluate(({cx,cy,scale})=>{
       const cv=document.querySelector('#canvas'),ctx=cv.getContext('2d'),r=cv.getBoundingClientRect(),ratio=cv.width/r.width;
       const px=(x,y)=>[...ctx.getImageData(Math.floor((x-r.left)*ratio),Math.floor((y-r.top)*ratio),1,1).data].slice(0,3);
       return {centre:px(cx,cy),outside:px(cx+25*scale,cy)};
      },{cx:back.cx,cy:back.cy,scale});
      assert.ok(arrow.centre.some((v,i)=>Math.abs(v-arrow.outside[i])>10),`${viewport.width}×${viewport.height}: back arrow is drawn`);
      if(touch){
        // The 44px hit box now covers the canvas corner, so the
        // outside-the-button tap moves to the top-right corner.
        await page.touchscreen.tap(c.x+c.width-5,c.y+5);
        await wait('playing');
        await tapCanvasBack(page);
      }else{
        await page.mouse.click(c.x+c.width-5,c.y+5);
        await wait('playing');
        await page.mouse.move(back.cx,back.cy);
        assert.equal(await page.evaluate(()=>document.querySelector('#canvas').style.cursor),'pointer','hovering the back button shows the pointer cursor');
        await clickCanvasBack(page);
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
      await clickCanvasBack(page);
      await wait('difficulty');
      if(!touch){
        await page.evaluate(()=>window.holdResume=true);
        await hard.press('Enter');
        await wait('starting');
        await clickCanvasBack(page);
        await wait('difficulty');
        await page.evaluate(()=>{window.holdResume=false;window.releaseResume();advanceClock(20);});
        await wait('difficulty');
      }
      await page.close();
    }
  });
