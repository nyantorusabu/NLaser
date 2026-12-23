import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {canvasBackLayoutInPage, clickCanvasBack} from './canvas-button-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const deps=process.env.RELASER_BROWSER_DEPS;
const engines=[['Chromium',process.env.RELASER_CHROMIUM_PATH],['WPE WebKit',process.env.RELASER_WEBKIT_PATH]];
const chart={targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
 '#VIEWPORT/120/0','*NORMAL/03','2/1/0/1/null','4/2/0/1/null','20/3/0/1/null',
]]}}]};
function close(value,wanted,area,limit=1.2){assert.ok(Math.abs(value-wanted)<limit,JSON.stringify({area,value,wanted}));}

for(const [engine,executablePath] of engines)test(engine+' reflows Native gameplay and stretches the Full HUD and pointer coordinates',
 {skip:!deps||!executablePath,timeout:210_000},async t=>{
  const {default:app}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const r=await app.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(r.status,Object.fromEntries(r.headers));
   res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const browser=await (engine==='Chromium'?chromium:webkit).launch({executablePath,
   ...(engine==='Chromium'?{args:['--no-sandbox','--no-zygote','--disable-dev-shm-usage']}:{}),
  });
  t.after(()=>browser.close());
  const address='http://127.0.0.1:'+server.address().port;
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:960,height:360},deviceScaleFactor:1});
  await page.route('**/*',r=>r.request().url().startsWith(address+'/')?r.continue():r.abort());
  await page.addInitScript(()=>{
   let time=0,base=0,id=0,current;
   const pending=new Map();
   Object.defineProperty(window,'AudioContext',{value:class{get currentTime(){return time;}async resume(){}}});
   window.requestAnimationFrame=fn=>{pending.set(++id,fn);return id;};
   window.cancelAnimationFrame=k=>pending.delete(k);
   window.rebase=()=>{base=time;};
   const live=ctx=>current&&ctx.canvas.id==='canvas'&&document.body.dataset.phase==='playing';
   const canvasPrototype=CanvasRenderingContext2D.prototype;
   const nativeTranslate=canvasPrototype.translate,nativeFill=canvasPrototype.fillRect,nativeLine=canvasPrototype.lineTo,nativeText=canvasPrototype.fillText;
   canvasPrototype.translate=function(x,y){
    if(live(this)&&this.textAlign==='right'){
     const m=this.getTransform(),p=m.transformPoint({x,y});
     current.labels.push([p.x,p.y,m.a,m.d]);
    }
    return nativeTranslate.call(this,x,y);
   };
   canvasPrototype.fillRect=function(x,y,w,h){
    if(live(this)){
     const m=this.getTransform(),from=m.transformPoint({x,y}),to=m.transformPoint({x:x+w,y:y+h});
     if(this.fillStyle==='#aaaaaa')current.bar=[from.x,from.y,to.x,to.y];
     if(this.fillStyle==='#000000'&&current.bar&&this.globalAlpha===1&&h/w===8)current.hover=[(from.x+to.x)/2,from.y,to.y];
    }
    return nativeFill.call(this,x,y,w,h);
   };
   canvasPrototype.lineTo=function(...args){
    if(live(this)&&current.laneAspect===undefined){const m=this.getTransform();current.laneAspect=m.a/m.d;}
    return nativeLine.apply(this,args);
   };
   canvasPrototype.fillText=function(text,x,y,...rest){
    if(live(this)&&current.hover)current.hoverText={text:String(text),x,align:this.textAlign};
    return nativeText.call(this,text,x,y,...rest);
   };
   window.step=ms=>{
    time=base+(4000+ms)/1000;
    const queue=[...pending.values()];pending.clear();
    current={labels:[]};for(const fn of queue)fn(time*1000);
    const canvas=document.querySelector('#canvas'),ctx=canvas.getContext('2d');
    const {x,y,width,height}=canvas.getBoundingClientRect();
    current.rect={x,y,width,height};
    if(current.bar){
     const [,y,w,b]=current.bar;
     const row=Math.min(canvas.height-1,Math.floor((y+b)/2));
     const pixel=x=>[...ctx.getImageData(x,row,1,1).data];
     current.barEdges=[pixel(1),pixel(Math.floor(w*.91)),pixel(w-2)];
     current.markPixel=pixel(Math.floor(w*.1));
    }
    const data=current;current=null;return data;
   };
  });
  const wait=phase=>page.waitForFunction(p=>document.body.dataset.phase===p,phase,{polling:25});
  await page.goto(address);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:25});
  await page.locator('#project').setInputFiles(beatmapFixture('viewport.sb3',chart));
  await page.getByRole('button',{name:'VIEWPORT',exact:true}).click();
  await wait('difficulty');
  for(const [w,h] of [[960,360],[390,780]])for(const mode of ['scratch','native','full']){
   const key=w+'×'+h+' '+mode;
   await page.setViewportSize({width:w,height:h});
   await page.evaluate(mode=>{
    const radio=document.querySelector('input[name=screen-mode][value='+mode+']');
    radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));rebase();
   },mode);
   await page.locator('#pick-list button').first().click();
   await wait('playing');
   const D=await page.evaluate(()=>step(385));
   const s=Math.min(w/480,h/360),sx=mode==='full'?w/480:s,sy=mode==='full'?h/360:s;
   const left=mode==='scratch'?(w-480*s)/2:0,top=mode==='scratch'?(h-360*s)/2:0;
   assert.ok(D.bar&&D.labels.length>=2,key);
   close(D.rect.x,left,key+' canvas left');close(D.rect.y,top,key+' canvas top');
   close(D.bar[0],0,key+' bar left');close(D.bar[1],0,key+' bar top');
   close(D.bar[2],D.rect.width,key+' bar width');close(D.bar[3],4*sy,key+' bar height');
   assert.deepEqual(D.barEdges,[[255,255,255,255],[170,170,170,255],[170,170,170,255]],key+' actual progress fill and both edges');
   close(D.laneAspect,mode==='full'?sx/sy:1,key+' lane aspect',.005);
   const [labelX,labelY,xStretch,yStretch]=D.labels[0];
   close(labelX,D.rect.width-10*sx,key+' title inset');
   close(labelY,15*sy,key+' title first baseline');
   close(xStretch/1.55/yStretch,mode==='full'?sx/sy:1,key+' HUD aspect',.007);
   const back=await canvasBackLayoutInPage(page);
   // The Canvas back button sits where backButtonLayout puts it: 30 stage
   // units from the canvas corner in scratch/native, 210/150 units from the
   // stage centre in full. The old #stop CSS put it at the same spots; the
   // old test's native-40 and full-60/80 expectations were stale (they never
   // matched the old CSS either — the old button's centre is its top/left
   // property, and in full mode the base rule anchors it to the stage
   // centre, not to the corner).
   const u=Math.min(D.rect.width/480,D.rect.height/360);
   const backCx=mode==='full'?D.rect.x+D.rect.width/2-210*u:D.rect.x+30*u;
   const backCy=mode==='full'?D.rect.y+D.rect.height/2-150*u:D.rect.y+30*u;
   close(back.cx,backCx,key+' back x');
   close(back.cy,backCy,key+' back y');
   // The hit box is max(40 stage units, 44 CSS px) on every pointer.
   close(back.halfX*2,Math.max(40*u,44),key+' back width');
   close(back.halfY*2,Math.max(40*u,44),key+' back height');
   // The arrow glyph itself is drawn on the Canvas (30 stage units wide,
   // path bounds pinned in pause-stage.test.mjs): the button centre pixel
   // differs from a point just outside the arrow, over the same background.
   const arrow=await page.evaluate(({cx,cy,u})=>{
    const c=document.querySelector('#canvas'),ctx=c.getContext('2d'),r=c.getBoundingClientRect(),ratio=c.width/r.width;
    const px=(x,y)=>[...ctx.getImageData(Math.floor((x-r.left)*ratio),Math.floor((y-r.top)*ratio),1,1).data].slice(0,3);
    return {centre:px(cx,cy),outside:px(cx+25*u,cy)};
   },{cx:back.cx,cy:back.cy,u});
   assert.ok(arrow.centre.some((v,i)=>Math.abs(v-arrow.outside[i])>10),key+' back arrow is drawn');
   const x=Math.floor(D.rect.width*.86);
   await page.mouse.move(left+x,top+Math.max(1,Math.floor(13*sy)));
   const hovered=await page.evaluate(()=>step(400));
   assert.ok(hovered.hover,key+' hover');
   close(hovered.hover[0],x,key+' pointer location');
   close(hovered.hover[2],8*sy,key+' pointer height');
   await page.mouse.move(left+x,top+Math.ceil(24*sy));
   assert.equal((await page.evaluate(()=>step(410))).hover,undefined,key+' below hit zone');
   if(mode==='native'){
    const clear=await page.evaluate(()=>{
     const b=document.querySelector('#canvas').getBoundingClientRect();
     return [b.left+1,b.left+b.width/2,b.right-1]
      .every(x=>document.elementFromPoint(x,b.top+2)?.id==='canvas');
    });
    assert.equal(clear,true,key+' all bar positions unobstructed');
    for(const [px,seconds] of [[1,'0'],[Math.floor(D.rect.width/2),'5'],[D.rect.width-2,'9']]){
     await page.mouse.move(left+px,top+Math.max(1,Math.floor(8*sy)));
     const point=await page.evaluate(()=>step(430));
     close(point.hover?.[0],px,key+' cursor at '+px);
     assert.equal(point.hoverText?.text,seconds,key+' time label at '+px);
     if(px>D.rect.width-4)assert.equal(point.hoverText.align,'right',key+' edge time stays visible');
    }
    await page.mouse.move(left+10,top+75);
    await page.evaluate(()=>step(1300)); // The current judgment appears on the next overlay frame.
    assert.deepEqual((await page.evaluate(()=>step(1316))).markPixel,[255,102,102,255],key+' actual MISS at 10% of full width');
   }
   await clickCanvasBack(page);
   await wait('difficulty');
  }
 });
