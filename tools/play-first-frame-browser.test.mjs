import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {wav} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
for(const engine of ['Chromium','WPE WebKit'])test(engine+' sizes the first visible play frame before ResizeObserver delivery',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:160000},async t=>{
  const reference=process.env.RELASER_ENTRY_TEST_BUNDLE;
  const {default:bundle}=await import(reference?pathToFileURL(reference):'../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const response=await bundle.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'?await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args}):
   await webkit.launch({executablePath:webkitPath});
  t.after(()=>browser.close());
  for(const [mode,width,height,hidden] of [['full',320,618,false],['native',740,320,true]]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,reducedMotion:'reduce'});
   t.after(()=>page.close());
   await page.route('https://assets.scratch.mit.edu/**',route=>route.fulfill({
    headers:{'access-control-allow-origin':'*'},contentType:'audio/wav',body:wav,
   }).catch(()=>{}));
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(mode=>{
    localStorage.setItem('rustlaser-screen-mode',mode);
    const p=window.firstPlay={hold:false,deliveries:0,draws:[],starts:[],motion:false};
    const media=window.matchMedia;
    window.matchMedia=query=>p.motion&&query==='(prefers-reduced-motion: reduce)'?{matches:false}:media(query);
    const OriginalObserver=window.ResizeObserver;
    window.ResizeObserver=class extends OriginalObserver{
     constructor(callback){super((entries,observer)=>{
      if(p.hold&&entries.some(e=>e.target.id==='canvas')){p.deliveries++;return;}
      callback(entries,observer);
     });}
    };
    Object.defineProperty(window,'AudioContext',{value:class{
     get currentTime(){return 0;}
     get destination(){return {};}
     async resume(){}
     async decodeAudioData(){return {duration:100};}
     createGain(){return {gain:{value:1},connect(){}};}
     createBufferSource(){return {connect(){},start(t){if(Number.isFinite(t))p.starts.push(t);},stop(){}};}
    }});
    const fill=CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
     if(this.canvas.id==='canvas'&&document.body.dataset.phase==='playing'&&
       w===this.canvas.width&&h===this.canvas.height&&p.draws.length<16){
      p.draws.push({bitmap:[w,h],css:[this.canvas.clientWidth,this.canvas.clientHeight],alpha:this.globalAlpha,style:this.fillStyle});
     }
     return fill.call(this,x,y,w,h);
    };
   },mode);
   const phase=name=>page.waitForFunction(x=>document.body.dataset.phase===x,name,{polling:30,timeout:25000});
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.waitForFunction(()=>!document.querySelector('#start').disabled,null,{polling:30,timeout:25000});
   await page.getByRole('button',{name:'PRESS START'}).click({timeout:25000});
   await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
   await page.getByRole('button',{name:'Re:LASER',exact:true}).click({timeout:25000});
   await page.getByRole('button',{name:'ライアーダンサー',exact:true}).click({timeout:25000});
   await phase('difficulty');
   await page.evaluate(hide=>{
    firstPlay.hold=true;firstPlay.motion=true;
    if(hide)document.querySelector('#canvas').style.display='none';
   },hidden);
   await page.getByRole('button',{name:/^easy\b/i}).click({timeout:25000});
   await phase('playing');
   if(hidden){
    assert.deepEqual(await page.evaluate(()=>firstPlay.draws),[]);
    assert.equal(await page.evaluate(()=>firstPlay.starts.length),1);
    await page.evaluate(()=>{
     firstPlay.hold=false;document.querySelector('#canvas').style.display='';
    });
   }
   await page.waitForFunction(()=>firstPlay.draws.length>=2,null,{polling:30,timeout:20000});
   const {draws,starts}=await page.evaluate(()=>firstPlay);
   assert.deepEqual(draws[0].css,[width,height]);
   assert.deepEqual(draws[0].bitmap,[width*2,height*2]);
   assert.ok(draws.slice(0,2).some(d=>d.alpha===1&&d.style==='#ffffff'));
   assert.equal(starts.length,1);
   assert.ok(Math.abs(starts[0]-(2-140/1000))<1e-6, 'Ne:Laser four-beat preroll at 120 BPM with offset 140 ms: '+starts[0]);
   assert.deepEqual(errors,[]);
   t.diagnostic(mode+': first bitmap '+draws[0].bitmap.join('×')+', audio scheduled once at '+starts[0]+'s');
   await page.close();
  }
 });
