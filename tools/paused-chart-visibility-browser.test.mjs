import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import {parseProject,scratchChartRows} from '../web/charts.mjs';
import {releaseSource} from './original-pack.mjs';
import {initWithFixtureAudio,routeScratchFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';

const deps=process.env.RELASER_BROWSER_DEPS;
const wpe=process.env.RELASER_WEBKIT_PATH;
const ref=process.env.RELASER_REFERENCE;
const fixtureBundle=process.env.RELASER_PALETTE_PACKED;
const mode=process.env.RELASER_PALETTE_BASELINE==='1'?'base':'candidate';
const programPath=mode==='base'?process.env.RELASER_PALETTE_BASE_APP:new URL('../web/app.mjs',import.meta.url);
const fallbackNote='#ede7fb',fallbackLane='#a397ba';
// Concrete pinned 2.17 chart and a clear interval with visible geometry
// under a top-down camera and an independently playable linked note.
const freezeBeat=119.5;
const title='kill the night';
function proof(){
 const bytes=readFileSync(ref);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),releaseSource);
 const project=JSON.parse(bytes);
 const blocks=project.targets.find(t=>t.name==='main').blocks;
 const chart=parseProject(project).charts.find(c=>c.title===title&&c.difficulty==='hard');
 assert.equal(scratchChartRows(project).rows[1295],'col/116/2/null/0/clear');
 assert.ok(chart.colors.some(([start,len,bg,lane,note])=>+start===116&&+len===2&&bg==='null'&&lane==='0'&&note==='clear'));
 assert.equal(chart.colors.find(([start,, , ,note])=>+start>118&&note!=='null')?.[0],'126');
 assert.equal(chart.bpm,165);assert.equal(chart.offset,280);
 assert.ok(chart.tempo.every(([beat])=>beat>126));
 assert.deepEqual(chart.notes.filter(n=>n.id===345||n.id===346).map(n=>[n.id,n.beat,n.lane,n.links]),[[345,120,4,[346]],[346,121,4,[]]]);
 // In the actual source the end of this row writes alpha 0; that
 // resolves to literal "clear", which gates normal-note faces.
 assert.deepEqual(blocks.bGZ.fields.LIST[0],'PLAYER.trueColors');
 assert.equal(+blocks.bGZ.inputs.INDEX[1][1],12);
 assert.equal(+blocks.bGZ.inputs.ITEM[1][1],0);
 assert.equal(blocks['bG*'].inputs.ITEM[1][1],'clear');
 assert.equal(blocks['#^'].fields.VARIABLE[0],'PLAYER.color.notes');
 assert.equal(blocks['R+'].opcode,'control_if');
 const not=blocks[blocks['R+'].inputs.CONDITION[1]];
 const comparison=blocks[not.inputs.OPERAND[1]];
 assert.equal(not.opcode,'operator_not');
 assert.equal(comparison.opcode,'operator_equals');
 assert.equal(comparison.inputs.OPERAND2[1][1],'clear');
 return chart;
}
for(const engine of ['Chromium','WPE WebKit'])test(engine+' does not reveal the original clear notes while paused or resuming', {
 skip:!ref||!deps||(engine==='WPE WebKit'&&!wpe),timeout:110000,
},async t=>{
 const chart=proof(), relative=beat=>chart.offset+beat*60000/chart.bpm;
 const {default:packed}=await import(pathToFileURL(fixtureBundle??new URL('../dist/server/index.js',import.meta.url).pathname));
 // Default route is the current built bundle; the isolated audit may reuse the
 // exact base bundle and serve only app.mjs from either checked-out revision.
 const app=fixtureBundle?readFileSync(programPath):null;
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1');
  if(app&&url.pathname==='/app.mjs'){res.setHeader('content-type','text/javascript');res.end(app);return;}
  const reply=await packed.fetch(new Request(url));
  res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(Buffer.from(await reply.arrayBuffer()));
 }).listen(0,'127.0.0.1');
 t.after(()=>{server.closeAllConnections();server.close();});
 await once(server,'listening');
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const chromiumPath=process.env.RELASER_CHROMIUM_PATH;
 const chrome=engine==='Chromium'&&!chromiumPath?(await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')))).default:null;
 const browser=engine==='Chromium'?await chromium.launch(chromiumPath?{executablePath:chromiumPath,args:['--no-sandbox']}:{executablePath:await chrome.executablePath(),args:chrome.args})
  :await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:480,height:360},deviceScaleFactor:1,reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await routeScratchFixtureAudio(page);
 await initWithFixtureAudio(page,()=>{
  localStorage.setItem('rustlaser-screen-mode','scratch');
  // The packed original chart is untouched. Use the existing controlled
  // game clock and a long placeholder recording; no asset bytes in this test.
  const decode=AudioContext.prototype.decodeAudioData;
  AudioContext.prototype.decodeAudioData=async function(...args){
   const buffer=await decode.apply(this,args);
   if(buffer.duration>1)buffer.duration=180;
   return buffer;
  };
  const proto=CanvasRenderingContext2D.prototype,fill=proto.fill,rect=proto.fillRect;
  let relevant=false;
  const frames=window.paletteFrames=[];
  function record(ctx){
   if(!relevant||ctx.canvas.id!=='canvas')return;
   const frame=frames.at(-1);
   if(frame&&!frame.veil)frame.colors[ctx.fillStyle]=(frame.colors[ctx.fillStyle]??0)+1;
  }
  proto.fill=function(...args){record(this);return fill.apply(this,args);};
  proto.fillRect=function(x,y,w,h){
   if(relevant&&this.canvas.id==='canvas'&&x===0&&y===0&&w===this.canvas.width&&h===this.canvas.height){
    if(this.globalAlpha===1&&/^#[0-9a-f]{6}$/i.test(this.fillStyle)){
     frames.push({phase:document.body.dataset.phase,background:this.fillStyle,colors:{},veil:false});
    }else if(frames.length&&this.globalAlpha===1&&document.body.dataset.phase==='paused'){
     frames.at(-1).veil=true;
    }else record(this);
   }else record(this);
   return rect.call(this,x,y,w,h);
  };
  window.palettePaint=ms=>{
   relevant=true;
   fixturePlayClock.setAt(ms);fixturePlayClock.paint();
   const last=frames.at(-1);
   if(last)last.pixel=[...document.querySelector('#canvas').getContext('2d').getImageData(1,1,1,1).data];
   return last;
  };
 },null,{playClock:true});
 await page.goto('http://127.0.0.1:'+server.address().port);
 const phase=phaseWaiter(page);
 const click=name=>page.getByRole('button',{name}).click();
 await phase('title',45000);await click('PRESS START');await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await phase('songs');await page.getByRole('button',{name:'Pack一覧',exact:true}).click();await phase('packs');
 await click('Re:LASER');await phase('songs');await click(/^KILL THE NIGHT$/i);await phase('difficulty');
 await click(/^HARD\b/i);await phase('playing',18000);
 const paint=beat=>page.evaluate(ms=>palettePaint(ms),relative(beat));
 const before=await paint(114);
 const clear=await paint(freezeBeat);
 await page.keyboard.press('Escape');await phase('paused');
 const paused=await page.evaluate(()=>paletteFrames.at(-1));
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.getElementById('pause-status').textContent.includes('拍'));
 const can=await page.evaluate(()=>paletteFrames.length);
 await page.waitForFunction(n=>paletteFrames.length>n,can,{polling:25});
 const counting=await page.evaluate(()=>paletteFrames.at(-1));
 t.diagnostic(JSON.stringify({engine,mode,before,clear,paused,counting}));
 assert.equal(clear.phase,'playing');assert.equal(paused.phase,'paused');assert.equal(counting.phase,'paused');
 assert.equal(clear.colors[fallbackNote],undefined);
 assert.ok(clear.colors['#000000']>0,'the chart keeps its opaque black lane, unlike a clear note');
 for(const [state,shot] of [['paused',paused],['count-in',counting]]){
  assert.equal(shot.colors[fallbackNote],undefined,state+' repaints clear note faces with the idle color');
  assert.equal(shot.background,clear.background,state+' changes the authored background');
  assert.equal(shot.colors[fallbackLane],undefined,state+' repaints the chart-defined black lanes as idle');
 }

 // The fix is presentation-only. Even with its head/tail hidden, the authored
 // link must start and finish from lane 4 at the same judged times.
 const resumeBeats=4; // BPM is steady across beats 119.5–125.
 await page.evaluate(ms=>fixturePlayClock.setAt(ms),relative(freezeBeat+resumeBeats)+1);
 await phase('playing',10000);
 const at=beat=>relative(beat+resumeBeats);
 await page.evaluate(ms=>fixturePlayClock.setAt(ms),at(120));
 await page.keyboard.down('k');
 await page.evaluate(ms=>palettePaint(ms),at(120));
 assert.equal(await page.locator('#combo').textContent(),'1 COMBO','hidden head can still be judged');
 await page.evaluate(ms=>palettePaint(ms),at(121));
 assert.equal(await page.locator('#combo').textContent(),'2 COMBO','hidden linked target still completes while held');
 await page.keyboard.up('k');
 await page.evaluate(ms=>palettePaint(ms),at(127.5));
 assert.deepEqual(errors,[]);
});
