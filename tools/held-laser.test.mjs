import {readFileSync} from 'node:fs';
import {fixtureOriginal} from './original-pack.mjs';
import {wav} from './scratch-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {cameraProjection,DEFAULT_SCROLL,LANE_START,LANE_END,visitAuthoredLink,compileDrawableLinks,visitDrawableLinks} from '../web/playfield.mjs';

const source=process.env.RELASER_REFERENCE,deps=process.env.RELASER_BROWSER_DEPS;
const fixture=JSON.parse(await readFile(new URL('./fixtures/kill-the-night-held-laser.json',import.meta.url)));
const same=(a,b,d=1e-6)=>a.length===b.length&&a.every((n,i)=>Math.abs(n-b[i])<d);

test('held laser spans and release gates match the recorded Scratch inputs', {skip:!source}, async()=>{
  const original=parseProject(JSON.parse(await readFile(source,'utf8')));
  const c=original.charts.find(x=>x.title.toLowerCase()==='kill the night'&&x.difficulty.toLowerCase()==='hard');
  const wasm=await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url));
  for(const run of fixture.runs){
    const w=(await WebAssembly.instantiate(wasm)).instance.exports;
    w.configure(c.bpm,c.offset);
    for(const r of c.tempo)w.tempo(...r);
    for(const r of c.speed)w.speed(...r);
    c.notes.forEach((n,i)=>{w.note(n.beat,n.lane,n.width);if(n.links.length)w.mark_head(i);});
    for(const r of c.edges)w.link(...r);
    w.compile();
    const notes=c.notes.map((n,i)=>({...n,z:w.note_z(i),edges:[]}));
    c.edges.forEach(([a,b],k)=>{notes[a].edges.push([b,k]);notes[b].edges.push([a,k]);});
    const visibleLinks=compileDrawableLinks(c.edges,notes);
    const byMs=new Map(run.samples.map(s=>[s.ms,s]));
    let last=0,outside=0,matched=0;
    for(const [ms,mask] of run.frames){
      const t=ms+c.offset;
      w.judge_frame(t,mask,mask&~last);
      last=mask;
      const sample=byMs.get(ms);
      if(!sample)continue;
      assert.deepEqual([w.stat(3),w.stat(0),w.stat(1),w.stat(2)],sample.score,run.mode+' score at '+ms);
      const base=w.position(t),z=n=>(n.z-base)*DEFAULT_SCROLL;
      const visible=n=>z(n)>=LANE_START&&z(n)<LANE_END;
      const active=Array.from({length:w.active_link_count()},(_,i)=>w.active_link_index(i));
      assert.deepEqual(active.map(k=>c.edges[k].map(i=>notes[i].id)),sample.active.map(x=>[x.from,x.to]),run.mode+' active at '+ms);
      const drawn=[];
      visitDrawableLinks(w,visibleLinks,base,DEFAULT_SCROLL,k=>drawn.push(k));
      assert.equal(new Set(drawn).size,drawn.length);
      for(const [i,k] of active.entries()){
        const [from,to]=c.edges[k].map(index=>notes[index]);
        if(!visible(from)&&!visible(to))outside++;
        assert.ok(drawn.includes(k));
        const rows=[];
        for(const shadow of [false,true])visitAuthoredLink(from,z(from),to,z(to),shadow,
          (a,b)=>rows.push([shadow?-1.1:0,...a,...b,3]));
        const expected=sample.active[i].lines;
        assert.equal(rows.length,expected.length);
        rows.forEach((row,j)=>assert(same(row,expected[j]),run.mode+' geometry at '+ms));
        matched+=rows.length;
      }
    }
    assert.deepEqual([matched,outside],run.mode==='hold'?[206,30]:[63,7],run.mode);
  }
});

test('packed browser keeps a released laser visible during grace, then removes it',
  {skip:!source||!deps,timeout:30_000},async t=>{
    const {default:packed}=await import('../dist/server/index.js');
    const all=parseProject(JSON.parse(readFileSync(source,'utf8')));
    const kill=all.charts.find(c=>c.title.toLowerCase()==='kill the night'&&c.difficulty.toLowerCase()==='hard');
    const originalFixture={...all,charts:[kill],embeddedAudio:{[kill.songRow]:'1234567890abcdef1234567890abcdef.wav'}};
    const server=createServer(async(req,res)=>{
      const url=new URL(req.url,'http://127.0.0.1'),hit=fixtureOriginal(originalFixture,url);
      if(hit){res.setHeader('content-type',hit[1]);res.end(hit[0]);return;}
      const response=await packed.fetch(new Request(url));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    }).listen(0,'127.0.0.1');
    t.after(()=>server.close());
    await once(server,'listening');
    const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
    const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
    const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
    t.after(()=>browser.close());
    const page=await browser.newPage({reducedMotion:"reduce",viewport:{width:800,height:680}});
    await page.addInitScript(()=>{
      let time=0,ident=0,lastMove=null,lastLine=null;
      const callbacks=new Map(),strokes=[];
      Object.defineProperty(window,'AudioContext',{value:class{
        get currentTime(){return time}
        async resume(){}
        async decodeAudioData(){return {duration:160};}
        createGain(){return {gain:{value:1,setTargetAtTime(){},connect(){}},connect(){},disconnect(){}};}
        createBufferSource(){return {connect(){},disconnect(){},addEventListener(){},removeEventListener(){},start(){},stop(){}};}
      }});
      const nativeRAF=requestAnimationFrame.bind(window),nativeCancel=cancelAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>{
        if(document.body?.dataset?.phase==='playing'){callbacks.set(++ident,fn);return ident;}
        return nativeRAF(fn);
      };
      window.cancelAnimationFrame=id=>{if(callbacks.delete(id))return;nativeCancel(id);};
      const ctx=CanvasRenderingContext2D.prototype;
      const move=ctx.moveTo,line=ctx.lineTo,stroke=ctx.stroke;
      ctx.moveTo=function(x,y){if(this.canvas.id==='canvas')lastMove=[x,y];return move.call(this,x,y);};
      ctx.lineTo=function(x,y){if(this.canvas.id==='canvas')lastLine=[x,y];return line.call(this,x,y);};
      ctx.stroke=function(...args){
        if(this.canvas.id==='canvas'&&lastMove&&lastLine)strokes.push([...lastMove,...lastLine]);
        return stroke.apply(this,args);
      };
      window.playLaserFrames=frames=>{
        for(const [ms] of frames){
          strokes.length=0;
          time=(4000+ms)/1000;
          const queue=[...callbacks.values()];
          callbacks.clear();
          queue.forEach(fn=>fn(time*1000));
        }
        const canvas=document.getElementById('canvas');
        return {width:canvas.width,height:canvas.height,strokes};
      };
    });
    await page.route('https://assets.scratch.mit.edu/**',r=>r.fulfill({
      headers:{'Access-Control-Allow-Origin':'*'},contentType:'audio/wav',body:wav,
    }).catch(()=>{}));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{timeout:20000,polling:25});
    const readyPhase=p=>page.waitForFunction(x=>document.body.dataset.phase===x&&document.querySelector('#song-picker')?.inert===false,p,{polling:25,timeout:12000});
    await page.getByRole('button',{name:'PRESS START'}).click();await page.waitForFunction(()=>document.body.dataset.phase==='songs',null,{polling:25});await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await page.waitForFunction(()=>document.body.dataset.phase==='packs',null,{polling:25});
    await readyPhase('packs');
    await page.getByRole('button',{name:'Re:LASER',exact:true}).click();
    await readyPhase('songs');
    await page.getByRole('button',{name:/^Kill the Night$/i}).click();
    await readyPhase('difficulty');
    await page.getByRole('button',{name:/^Hard\b/i}).click();
    await page.waitForFunction(()=>document.body.dataset.phase==='playing',null,{polling:25,timeout:12000});
    const run=fixture.runs.find(r=>r.mode==='release');
    const released=run.frames.find(([ms,mask])=>ms>1900&&mask===0)[0];
    const shot=run.samples.find(s=>s.ms>=released&&s.active.some(a=>a.from===12));
    const end=run.samples.find(s=>s.ms>shot.ms&&!s.active.length);
    const row=shot.active.find(r=>r.from===12).lines.find(r=>r[0]===0&&r[3]===1000&&r[6]===1000);
    const first=run.frames.findIndex(([,mask])=>mask);
    const sample=frames=>page.evaluate(frames=>window.playLaserFrames(frames),frames);
    await sample(run.frames.slice(0,first));
    for(const key of ['d','f','j'])await page.keyboard.down(key);
    await sample(run.frames.slice(first).filter(([ms])=>ms<released));
    for(const key of ['d','f','j'])await page.keyboard.up(key);
    const drawn=await sample(run.frames.filter(([ms])=>ms>=released&&ms<=shot.ms));
    const projection=cameraProjection(shot.camera,drawn.width,drawn.height);
    const [a,b]=projection.segment(row.slice(1,4),row.slice(4,7));
    const cap=[...a.slice(0,2),...b.slice(0,2)];
    assert(drawn.strokes.some(r=>same(r,cap,.02)), 'far cap must be painted on the real canvas');
    const done=await sample(run.frames.filter(([ms])=>ms>shot.ms&&ms<=end.ms));
    assert(!done.strokes.some(r=>same(r,cap,.02)), 'link must disappear when grace expires');
  });
