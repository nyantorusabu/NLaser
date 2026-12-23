import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {clickCanvasBack} from './canvas-button-fixture.mjs';
import {beatmapFixture} from './sb3-audio-fixture.mjs';

const chart={targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
 '#Camera test/120/0','*NORMAL/01','cam/1/1/50/0/0/0/0/0','col/1/1/0/16711680/res','6/1/0/1/null',
 '#Guides/120/0','*NORMAL/01','line/0/1/20/2','line/1/4/80/null','6/1/0/1/null',
 '#Chord/120/0','*NORMAL/01','2/1/0/1/null','2/1/0/1/null','2/2/0/1/null','2.08/1/0/1/null','8/4/0/1/null',
]]}}]};
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;

for(const engine of ['Chromium','WPE WebKit'])test(engine+' plays the packaged camera, guide, and simultaneous input chart through Canvas',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:200_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
    const response=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    :await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  await routeScratchFixtureAudio(page);
  await initWithFixtureAudio(page,()=>{
    localStorage.setItem('rustlaser-screen-mode','scratch');
    const proto=CanvasRenderingContext2D.prototype;
    let shot=null,path,arc;
    const screen=ctx=>shot&&ctx.canvas.id==='canvas';
    const begin=proto.beginPath,move=proto.moveTo,line=proto.lineTo,fill=proto.fill,rect=proto.fillRect,circle=proto.arc;
    proto.beginPath=function(...args){if(screen(this)){path=[];arc=null;}return begin.apply(this,args);};
    proto.moveTo=function(x,y){if(screen(this))path?.push([x,y]);return move.call(this,x,y);};
    proto.lineTo=function(x,y){if(screen(this))path?.push([x,y]);return line.call(this,x,y);};
    proto.arc=function(x,y,r,...args){if(screen(this))arc={x,y,r};return circle.call(this,x,y,r,...args);};
    proto.fill=function(...args){
      if(screen(this)){
        if(arc)shot.arcs.push({...arc,color:this.fillStyle});
        if(path?.length===4)shot.quads.push({path,color:this.fillStyle});
      }
      return fill.apply(this,args);
    };
    proto.fillRect=function(x,y,w,h){
      if(screen(this)&&x===0&&y===0&&w===this.canvas.width&&h===this.canvas.height)
        shot.background=this.fillStyle;
      return rect.call(this,x,y,w,h);
    };
    window.inspectFrame=chartMs=>{
      shot={arcs:[],quads:[]};path=null;arc=null;
      fixturePlayClock.setAt(chartMs);
      fixturePlayClock.paint();
      const canvas=document.querySelector('#canvas'),ctx=canvas.getContext('2d');
      shot.pixel=[...ctx.getImageData(8,80,1,1).data];
      const result=shot;shot=null;
      return result;
    };
  },null,{playClock:true});

  const wait=phaseWaiter(page);
  const start=async()=>{
    await page.evaluate(()=>fixturePlayClock.rebase());
    await page.getByRole('button',{name:/^NORMAL\b/i}).click();await wait('playing');
  };
  const stop=async()=>{await clickCanvasBack(page);await wait('difficulty');};
  const open=async title=>{
    await page.getByRole('button',{name:title,exact:true}).click();await wait('difficulty');
    await start();
  };
  const frame=ms=>page.evaluate(value=>inspectFrame(value),ms);
  const laneQuads=(shot,color='#dfdfdf')=>shot.quads.filter(q=>q.color===color);
  const hud=()=>page.locator('#combo').textContent();
  await page.goto('http://127.0.0.1:'+server.address().port);
  await wait('title',85_000);
  await page.locator('#project').setInputFiles(beatmapFixture('playfield.sb3',chart));
  await wait('songs');
  await open('Camera test');
  const rest=await frame(-200);
  assert.ok(laneQuads(rest).length>10,'default rails and ground lines are painted');
  assert.deepEqual(rest.pixel,[255,255,255,255]);
  const boundary=await frame(500);
  assert.deepEqual(laneQuads(boundary)[0],laneQuads(rest)[0]);
  assert.equal(boundary.background,'#ffffff');
  const transition=await frame(750);
  assert.ok(transition.arcs.some(arc=>arc.x===240&&arc.y===750&&arc.r===600&&arc.color==='#000000'),JSON.stringify(transition.arcs));
  const arrived=await frame(1000);
  assert.deepEqual(arrived.pixel,[0,0,0,255]);
  assert.ok(Math.abs(laneQuads(arrived,'#ff0000')[0].path[0][0]-laneQuads(rest)[0].path[0][0])>20);
  await stop();await start();
  const restart=await frame(500);
  assert.deepEqual(laneQuads(restart)[0],laneQuads(rest)[0]);
  assert.deepEqual(restart.pixel,[255,255,255,255]);

  await stop();await page.keyboard.press('Escape');await wait('songs');
  await open('Guides');
  const pre=laneQuads(await frame(-200));
  assert.equal(pre.length,5,'one guide and four ground judgment lanes replace the default rails');
  const moving=laneQuads(await frame(300));
  assert.equal(moving.length,6,'the guide crosses the judgment plane and adds a height line');
  assert.notDeepEqual(moving[0].path,pre[0].path,'guide travels in world space');
  await stop();await page.keyboard.press('Escape');await wait('songs');

  await open('Chord');
  await page.evaluate(()=>fixturePlayClock.setAt(1000));
  await page.keyboard.down('d');
  await page.touchscreen.tap(180,240);
  await frame(1000);
  assert.equal(await hud(),'3 COMBO','a released tap and a held keyboard key share one judgment frame');
  await frame(1040);
  assert.equal(await hud(),'3 COMBO','holding the key does not hit the next note');
  await page.keyboard.up('d');await page.keyboard.down('d');
  await frame(1040);
  assert.equal(await hud(),'4 COMBO','a fresh press re-arms the lane');
  await page.keyboard.up('d');await page.keyboard.down('d');
  await stop();await start();
  await frame(1000);
  assert.equal(await hud(),'','restart discards queued and held input');
  await page.keyboard.up('d');
  assert.deepEqual(errors,[]);
 });
