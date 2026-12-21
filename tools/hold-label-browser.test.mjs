import assert from 'node:assert/strict';
import {test} from 'node:test';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseProject} from '../web/charts.mjs';
import {fixtureOriginal} from './original-pack.mjs';
import {initWithFixtureAudio,phaseWaiter,routeScratchFixtureAudio} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,wpe=process.env.RELASER_WEBKIT_PATH;
const oldWasm=process.env.NE013_HOLD_LABEL_BASE_WASM;
const audio='d299e29ce831c8417aa4256b1be64657.wav';
const catalogue=parseProject({targets:[{isStage:true},{name:'main',
 lists:{chart:['songsdata',[
  '#Steady Hold/120/0','*EASY/2','1/1/0/.12/2','2/1/0/.12/3','3/1/0/.12/null','5/3/0/.12/null',
  '#Broken Hold/120/0','*EASY/2','2/1/0/.12/2','3/2/0/.12/3','4/2/0/.12/null','6/3/0/.12/null',
 ]]},sounds:[{name:'Steady Hold',md5ext:audio},{name:'Broken Hold',md5ext:audio}]}]});
assert.deepEqual(catalogue.charts.map(c=>c.edges),[[[0,1],[1,2]],[[0,1],[1,2]]]);
const names=['JUST','MISS'];
for(const [engine,mode] of [['Chromium','scratch'],['WPE WebKit','native']]){
 test(engine+' '+mode+': the actual Canvas draws only tap success and Long misses, with held recovery intact',
  {skip:!deps||!oldWasm||engine!=='Chromium'&&!wpe,timeout:210000},async t=>{
   const original=await readFile(oldWasm),built=await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url));
   assert.notDeepEqual(original,built,'do not compare two copies of the same WASM');
   const {default:packed,GAME_FAMILY_MOUNT}=await import('../dist/server/index.js');
   const serve=async baseline=>{
    const server=createServer(async(req,res)=>{
     const url=new URL(req.url,'http://127.0.0.1');
     if(url.pathname.startsWith(GAME_FAMILY_MOUNT)){
      const local=new URL(url);local.pathname=url.pathname.slice(GAME_FAMILY_MOUNT.length-1);
      const fixture=fixtureOriginal(catalogue,local);
      if(fixture){res.setHeader('Content-Type',fixture[1]);res.end(fixture[0]);return;}
      if(baseline&&local.pathname==='/rustlaser.wasm'){
       res.setHeader('Content-Type','application/wasm');res.end(original);return;
      }
     }
     const response=await packed.fetch(new Request(url));
     res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
    }).listen(0,'127.0.0.1');
    t.after(()=>{server.closeAllConnections();server.close();});await once(server,'listening');
    return 'http://127.0.0.1:'+server.address().port+GAME_FAMILY_MOUNT;
   };
   const baseline=await serve(true),candidate=await serve(false);
   const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
   const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
   const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):
    await webkit.launch({executablePath:wpe});
   t.after(()=>browser.close());
   async function play(url){
    const page=await browser.newPage({viewport:mode==='scratch'?{width:480,height:640}:{width:412,height:840},
     reducedMotion:'reduce',deviceScaleFactor:1});
    t.after(()=>page.close());await routeScratchFixtureAudio(page);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await initWithFixtureAudio(page,mode=>{
     localStorage.setItem('rustlaser-screen-mode',mode);
     // Keep production path: the actual starter, Canvas, keys, WASM and result.
     window.paintTo=t=>{
      const music=fixtureAudio.music().at(-1);
      fixtureAudio.time=music.when-music.offset+t/1000;
      fixturePlayClock.paint();
     };
    },mode,{playClock:true});
    const wait=phaseWaiter(page),click=name=>page.getByRole('button',{name,exact:true}).click();
    await page.goto(url);await wait('title',45000);
    await click('PRESS START');await wait('packs');await click('Re:LASER');await wait('songs');
    await page.evaluate(async()=>{
     const {default:glyphs}=await import('./original-glyphs.mjs');
     const just=[...'just'].map(char=>glyphs[char].slice(0,4).join(','));
     const canvas=document.querySelector('#canvas'),ctx=canvas.getContext('2d');
     const draw=ctx.drawImage.bind(ctx);let calls=[];
     ctx.drawImage=(image,...args)=>{
      if(args.length===8)calls.push(args.slice(0,4).join(','));
      else if(args.length===4&&image.width===16&&image.height===16&&ctx.globalAlpha<.31)calls.push('MISS');
      else calls.push('');
      return draw(image,...args);
     };
     window.observe=async(t,hash=false)=>{
      calls=[];paintTo(t);
      const matching=calls.filter((_c,i)=>just.every((glyph,j)=>glyph===calls[i+j])).length;
      const report={JUST:matching,MISS:calls.filter(c=>c==='MISS').length};
      if(hash){
       const bytes=ctx.getImageData(0,0,canvas.width,canvas.height).data;
       report.raster=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
      }
      return report;
     };
    });
    const sample=(ms,hash=true)=>page.evaluate(([ms,hash])=>observe(ms,hash),[ms,hash]);
    const frames=(from,to)=>page.evaluate(([from,to])=>{for(let ms=from;ms<=to;ms+=20)paintTo(ms);},[from,to]);
    const begin=async song=>{await click(song);await wait('difficulty');await click('EASY 2');await wait('playing');};
    const result=async end=>{
     await sample(end,false);await wait('ended');
     return page.locator('#results').evaluate(el=>Object.fromEntries(['score','rank','just','far','miss'].map(k=>[k,el.querySelector('#result-'+k).textContent])));
    };
    await begin('Steady Hold');
    await sample(480,false);await page.keyboard.down('d');
    const head=await sample(500);
    await frames(520,980);const joint=await sample(1000);
    await frames(1020,1480);const tail=await sample(1500);
    await page.keyboard.up('d');
    await frames(1520,2480);await page.keyboard.down('j');
    const tap=await sample(2500);await page.keyboard.up('j');
    const heldResult=await result(3100);
    await page.locator('#result-back').click();await wait('difficulty');await page.locator('#pick-back').click();await wait('songs');
    await begin('Broken Hold');
    await sample(980,false);
    await page.keyboard.down('d');await page.keyboard.down('f');
    const brokenHead=await sample(1000);await page.keyboard.up('d');
    await frames(1020,1200);const brokenMiss=await sample(1220);
    await frames(1240,1480);const recoveredJoint=await sample(1500);
    await frames(1520,1980);const recoveredTail=await sample(2000);
    // No press between the original head and the recovered tail.
    await page.keyboard.up('f');
    await frames(2020,2980);await page.keyboard.down('j');await sample(3000,false);await page.keyboard.up('j');
    const brokenResult=await result(3600);
    assert.deepEqual(errors,[]);
    return {head,joint,tail,tap,brokenHead,brokenMiss,recoveredJoint,recoveredTail,heldResult,brokenResult};
   }
   const old=await play(baseline),next=await play(candidate);
   for(const key of ['head','tap','brokenHead','brokenMiss','recoveredJoint','heldResult','brokenResult'])
    assert.deepEqual(next[key],old[key],key+' should not change');
   for(const key of ['joint','tail','recoveredTail']){
    assert.deepEqual(names.map(n=>old[key][n]),[1,0],key+' old Canvas wrongly draws JUST');
    assert.deepEqual(names.map(n=>next[key][n]),[0,0],key+' new Canvas does not draw JUST');
    assert.notEqual(next[key].raster,old[key].raster,key+' must also change actual pixels');
   }
   for(const key of ['head','tap','brokenHead'])assert.equal(next[key].JUST,1,key+' still paints a positive glyph');
   assert.deepEqual(names.map(n=>next.brokenMiss[n]),[0,1]);
   assert.deepEqual([next.heldResult.just,next.heldResult.far,next.heldResult.miss],['4','0','0']);
   assert.deepEqual([next.brokenResult.just,next.brokenResult.far,next.brokenResult.miss],['3','0','1']);
   t.diagnostic(JSON.stringify({original:['joint','tail','recoveredTail'].map(k=>old[k].JUST),
    corrected:['joint','tail','recoveredTail'].map(k=>next[k].JUST),miss:next.brokenMiss.MISS,heldResult:next.heldResult,brokenResult:next.brokenResult}));
  });
}
