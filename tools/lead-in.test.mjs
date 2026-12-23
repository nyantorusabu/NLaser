import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {readFileSync} from 'node:fs';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';
import {clickCanvasResultBack} from './canvas-button-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {cameraProjection,showLeadInKeys} from '../web/playfield.mjs';

const source=process.env.RELASER_REFERENCE, deps=process.env.RELASER_BROWSER_DEPS;
const cases=[[-4000,true],[-1001,true],[-1000,true],[-901,true],[-900,false],
  [-801,false],[-800,true],[-701,true],[-700,false],[-301,true],[-300,false],
  [-201,false],[-200,true],[-101,true],[-100,false],[-1,false],[0,false],[1,false]];
test('lane key lead-in follows the chart clock and strict blink boundaries',()=>{
  for(const [ms,visible] of cases)assert.equal(showLeadInKeys(ms),visible, 'CHART.ms='+ms);
});

test('reference PLAYER.drawLanes key hint threshold, position and ghost match the port', {skip:!source}, async()=>{
  const p=JSON.parse(await readFile(source,'utf8'));
  const stage=p.targets.find(t=>t.isStage), blocks=p.targets.find(t=>t.name==='main').blocks;
  const literal=(id,key)=>Number(blocks[id].inputs[key][1][1]);
  assert.deepEqual([blocks.Sb.inputs.CONDITION[1],blocks.Sc.opcode,blocks.Sf.opcode],
    ['Sc','operator_or','operator_and']);
  assert.deepEqual([literal('be@','OPERAND2'),literal('be[','OPERAND2'),
    literal('ajf','OPERAND2'),literal('be]','NUM2')],[-1000,0,100,200]);
  assert.deepEqual([literal('ajh','NUM1'),literal('be^','NUM2'),literal('Sg','#e'),literal('Sg','rr')],[-125,50,15,0]);
  assert.deepEqual([literal('bfc','VALUE'),literal('bfd','VALUE')],[50,70]);
  assert.deepEqual(Object.values(stage.lists).find(l=>l[0]==='PLAYER.keys.config')[1],['d','f','j','k']);
});

test('packed KILL THE NIGHT / Hard renders the lead-in and uses the original playback clock', {skip:!source||!deps},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const all=parseProject(JSON.parse(readFileSync(source,'utf8')));
  const kill=all.charts.find(c=>c.title.toLowerCase()==='kill the night'&&c.difficulty.toLowerCase()==='hard');
  const fixture={...all,charts:[kill],embeddedAudio:{[kill.songRow]:'1234567890abcdef1234567890abcdef.wav'}};
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1'),hit=fixtureOriginal(fixture,url);
    if(hit){res.setHeader('content-type',hit[1]);res.end(hit[0]);return;}
    const r=await packed.fetch(new Request(url));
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
    localStorage.setItem('rustlaser-screen-mode','scratch');
    let time=0,id=0;
    const pending=new Map(), calls=[],labels=[];
    Object.defineProperty(window,'AudioContext',{value:class{
      get currentTime(){return time}
      async resume(){}
      async decodeAudioData(){return {duration:160};}
      createGain(){return {gain:{value:1,setTargetAtTime(){},connect(){}},connect(){},disconnect(){}};}
      createBufferSource(){return {connect(){},disconnect(){},addEventListener(){},removeEventListener(){},start(){},stop(){}};}
    }});
    const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
    window.requestAnimationFrame=fn=>{
      if(document.body?.dataset?.phase==='playing'){pending.set(++id,fn);return id;}
      return nativeRAF(fn);
    };
    window.cancelAnimationFrame=k=>{if(pending.delete(k))return;nativeCancel(k);};
    const draw=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(value,x,y,...rest){
      if(this.canvas.id==='canvas'){
        if(/^[DFJK]$/.test(value)&&y>this.canvas.height*.25)calls.push([value,x*this.getTransform().a,y,this.globalAlpha]);
        const {width,height}=this.canvas,scale=Math.min(width/480,height/360),top=height/2-180*scale;
        if(y>=top&&y<top+6*scale&&(/^(READY|[0-9]+|\/)$/.test(value)))labels.push(value);
      }
      return draw.call(this,value,x,y,...rest);
    };
    const drawImage=CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...r){
      if(this.canvas.id==='canvas'&&r.length===8&&window.probeGlyphs){
        const [sx,sy,sw,sh,dx,dy,dw,dh]=r;
        for(const [char,[ax,ay,aw,ah,cx,cy]] of Object.entries(window.probeGlyphs)){
          if(sx!==ax||sy!==ay||sw!==aw||sh!==ah)continue;
          const m=this.getTransform(),x=dx+dw*cx/sw,y=dy+dh*cy/sh;
          const py=m.b*x+m.d*y+m.f;
          if(py>this.canvas.height*.25)calls.push([char,m.a*x+m.c*y+m.e,py,this.globalAlpha]);break;
        }
      }
      return drawImage.call(this,image,...r);
    };
    window.sampleLeadIn=ms=>{
      time=(4000+ms)/1000;calls.length=0;labels.length=0;
      const queue=[...pending.values()];pending.clear();queue.forEach(fn=>fn(time*1000));
      const c=document.querySelector('#canvas');
      return {calls,labels,width:c.width,height:c.height,phase:document.body.dataset.phase};
    };
  });
  await page.route('https://assets.scratch.mit.edu/**',r=>r.fulfill({
    headers:{'Access-Control-Allow-Origin':'*'},contentType:'audio/wav',body:wav,
  }).catch(()=>{}));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:20000,polling:25});
  await page.evaluate(async()=>{const m=await import('/original-glyphs.mjs');window.probeGlyphs=Object.fromEntries([... 'DFJK'].map(x=>[x,m.default[x]]));});
  const readyPhase=p=>page.waitForFunction(x=>document.body.dataset.phase===x&&document.querySelector('#song-picker')?.inert===false,p,{polling:25,timeout:12000});
  await page.getByRole('button',{name:'PRESS START'}).click();await page.waitForFunction(()=>document.body.dataset.phase==='songs',null,{polling:25});await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await page.waitForFunction(()=>document.body.dataset.phase==='packs',null,{polling:25});
  await readyPhase('packs');
  await page.getByRole('button',{name:'Re:LASER',exact:true}).click();
  await readyPhase('songs');
  await page.getByRole('button',{name:/^Kill the Night$/i}).click();
  await readyPhase('difficulty');
  await page.getByRole('button',{name:/^Hard\b/i}).click();
  await page.waitForFunction(()=>document.body.dataset.phase==='playing',{},{polling:25,timeout:12000});
  const sample=async ms=>{
    const frame=await page.evaluate(ms=>window.sampleLeadIn(ms),ms);
    const projection=cameraProjection([0,130,-200,0,-15,0],frame.width,frame.height);
    frame.calls=frame.calls.filter(([label,x,y])=>{
      const lane='DFJK'.indexOf(label);
      const [px,py]=projection.point([-75+lane*50,15,0]);
      return Math.abs(x-px)<1e-3&&Math.abs(y-py)<1e-3;
    });
    return frame;
  };
  await page.keyboard.down('d');
  const early=await sample(-1900);
  assert.equal(early.phase,'playing');
  assert.deepEqual(early.labels,['READY']);
  assert.deepEqual(early.calls.map(([label,,,opacity])=>[label,opacity]),
    [['D',.5],['F',.3],['J',.3],['K',.3]]);
  const projection=cameraProjection([0,130,-200,0,-15,0],early.width,early.height);
  early.calls.forEach(([,x,y],i)=>{
    const [px,py]=projection.point([-75+i*50,15,0]);
    assert.ok(Math.abs(x-px)<1e-3&&Math.abs(y-py)<1e-3);
  });
  await page.keyboard.up('d');
  assert.deepEqual((await sample(-850)).calls,[]);
  assert.deepEqual((await sample(-750)).calls.map(call=>call[3]),[.3,.3,.3,.3]);
  assert.deepEqual((await sample(-550)).calls.map(call=>call[0]),['D','F','J','K']);
  assert.deepEqual((await sample(-50)).calls,[]);
  assert.deepEqual((await sample(0)).calls,[]);
  assert.deepEqual((await sample(1000)).calls,[]);
  assert.deepEqual((await sample(10831)).labels,['10','/','118']);
  const bar=await page.locator('#canvas').evaluate(el=>{
    const r=el.getBoundingClientRect(),scale=Math.min(r.width/480,r.height/360);
    return [r.left+r.width/2+120*scale,r.top+r.height/2-178*scale];
  });
  await page.mouse.move(...bar);
  assert.deepEqual((await sample(11000)).labels,['88']);
  await page.mouse.click(...bar);
  await page.mouse.move(600,260);
  assert.deepEqual((await sample(11200)).labels,['11','/','118']);
  assert.deepEqual((await sample(118547)).labels,['118','/','118']);
  assert.equal((await sample(119120)).phase,'ended');
  await clickCanvasResultBack(page);
  assert.deepEqual((await sample(119200)).labels,[]);
  await page.locator('#pick-list button').first().click();
  await page.waitForFunction(()=>document.body.dataset.phase==='playing',{},{polling:25});
  assert.deepEqual((await sample(119300)).labels,['READY']);
});
