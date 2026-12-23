import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tapCanvasBack} from './canvas-button-fixture.mjs';
import {wav,routeScratchFixtureAudio,initWithFixtureAudio,phaseWaiter} from './scratch-audio-fixture.mjs';
import {scratchZip} from './sb3-audio-fixture.mjs';
const deps=process.env.RELASER_BROWSER_DEPS, wpe=process.env.RELASER_WEBKIT_PATH;
const chartName='First note count',asset='1234567890abcdef1234567890abcdef.wav';
const cases=[
 {id:'off',bpm:120,beat:0,ms:[-2000,-1500,-1000,-500,0],off:true,mode:'scratch',style:'nelaser'},
 {id:'zero',bpm:120,beat:0,ms:[-2000,-1500,-1000,-500,0],mode:'scratch',style:'nelaser'},
 {id:'one',bpm:60,beat:1,ms:[-3000,-2000,-1000,0,1000],mode:'native',style:'nelaser'},
 {id:'late',bpm:120,beat:8,ms:[2000,2500,3000,3500,4000],mode:'scratch',style:'nodenote'},
 {id:'tempo',bpm:120,beat:4,tempo:['bpm/1/60','bpm/3/240'],offset:125,ms:[125,625,1625,2625,2875],mode:'native',style:'nodenote'},
 {id:'muted',bpm:240,beat:0,offset:-350,ms:[-1350,-1100,-850,-600,-350],muted:true,mode:'native',style:'nelaser'},
 {id:'skip',bpm:120,beat:8,notes:['0/2/0/1/null'],skip:4,ms:[2000,2500,3000,3500,4000],mode:'native',style:'nelaser'},
 {id:'skip-partial',bpm:120,beat:8,tempo:['bpm/8/240'],notes:['0/2/0/1/null'],skip:4,ms:[2000,2500,3000,3500,4000],mode:'native',style:'nodenote'},
 {id:'practice',bpm:30,beat:1,tempo:['bpm/0/240'],practice:true,ms:[-6000,-4000,-2000,0,250],mode:'native',style:'nodenote'},
 {id:'negative-preparation',bpm:30,beat:1,tempo:['bpm/0/240'],ms:[-6000,-4000,-2000,0,250],mode:'native',style:'nelaser'},
 {id:'dark',bpm:120,beat:4,tempo:['col/-4/0/0/null/null'],dark:true,ms:[0,500,1000,1500,2000],mode:'scratch',style:'nodenote'},
 {id:'replay',bpm:120,beat:1,ms:[-1500,-1000,-500,0,500],mode:'scratch',style:'nelaser'},
 {id:'pause',bpm:120,beat:4,ms:[0,500,1000,1500,2000],mode:'scratch',style:'nodenote'},
 {id:'offset',bpm:120,beat:4,offset:125,ms:[125,625,1125,1625,2125],judgeOffset:-180,sfxOffset:40,mode:'native',style:'nelaser'}
];
function fixture(c){
 const project={targets:[{isStage:true,lists:{a:['譜面データ/charts',[
  '#'+chartName+'/'+c.bpm+'/'+(c.offset??0),'*NORMAL/3',...(c.tempo??[]),...(c.notes??[]),c.beat+'/1/0/1/null','22/4/0/1/null'
 ]]}},{name:'MUSIC',sounds:[{name:chartName,md5ext:asset}]}]};
 return {name:'initial-count.sb3',mimeType:'application/zip',buffer:scratchZip([{name:'project.json',bytes:Buffer.from(JSON.stringify(project))},{name:asset,bytes:wav}])};
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001,a+' != '+b);
for(const engine of ['Chromium','WPE'])test(engine+' real import, Settings controls, sample schedule and visible first-note digits',
 {skip:!deps||engine==='WPE'&&!wpe,timeout:250000},async t=>{
 const {createNe013Handler}=await import('../dist/server/index.js'),packed=createNe013Handler({mountPath:'/play/013/'});
 const srv=createServer(async(req,res)=>{const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}).listen(0,'127.0.0.1');
 await once(srv,'listening');t.after(()=>{srv.closeAllConnections();srv.close()});
 const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
 const browser=engine==='Chromium'?await chromium.launch({executablePath:process.env.RELASER_CHROMIUM_PATH,args:['--disable-quic']}):await webkit.launch({executablePath:wpe});
 t.after(()=>browser.close());
 for(const c of cases)await t.test(c.id+' '+c.mode+'/'+c.style,async()=>{
  const page=await browser.newPage({hasTouch:true,reducedMotion:'reduce',viewport:c.mode==='scratch'?{width:640,height:480}:{width:800,height:400}});
  try{
   const errors=[];page.on('pageerror',x=>errors.push(x.message));await routeScratchFixtureAudio(page);
   await initWithFixtureAudio(page,()=>{
    // Observe the actual glyph draw at the selected canvas coordinate; DOM text alone is insufficient.
    let target=0;
    const proto=CanvasRenderingContext2D.prototype,tr=proto.translate,di=proto.drawImage,ft=proto.fillText;
    const match=ctx=>ctx.canvas.id==='canvas';
    window.drawnCount=[];
    proto.translate=function(x,y){if(match(this))target=Math.abs(x-this.canvas.width/2)<.01&&Math.abs(y-this.canvas.height*.26)<.01?1:0;return tr.call(this,x,y)};
    proto.drawImage=function(...args){if(match(this)&&target)drawnCount.push('image');return di.apply(this,args)};
    proto.fillText=function(...args){if(match(this)&&target)drawnCount.push(String(args[0]));return ft.apply(this,args)};
   },null,{playClock:true});
   const phase=phaseWaiter(page);await page.goto('http://127.0.0.1:'+srv.address().port+'/play/013/');await phase('title',35000);
   await page.locator('#project').setInputFiles(fixture(c));await phase('songs');
   await page.locator('#picker-settings').tap();await phase('settings');
   if(c.judgeOffset)await page.locator('#option-offset').evaluate((el,v)=>{
    el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));
   },c.judgeOffset);
   if(c.sfxOffset)await page.locator('#option-sfx-offset').evaluate((el,v)=>{
    el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));
   },c.sfxOffset);
   await page.locator('#option-mode-'+c.mode).tap();
   if(c.muted){const snd=page.locator('#option-sfx');await snd.focus();await snd.press('Home');assert.equal(await snd.inputValue(),'0');}
   await page.locator('#settings-ui-style').tap();await page.locator('[data-ui-style-choice="'+c.style+'"]').tap();
   await page.locator('#settings-display').tap();const toggle=page.getByRole('button',{name:'開始前4カウント',exact:true});
   assert.equal(await toggle.getAttribute('aria-pressed'),'false');
   if(!c.off){await toggle.tap();assert.equal(await toggle.getAttribute('aria-pressed'),'true');assert.equal(await page.evaluate(()=>localStorage.getItem('nelaser-initial-four-count')),'1');}
   await page.locator('#settings-close').tap();await phase('songs');
   await page.getByRole('button',{name:chartName,exact:true}).tap();await phase('difficulty');
   if(c.practice){await page.locator('#picker-practice').tap();assert.match(await page.locator('#picker-practice').getAttribute('aria-label'),/FC/);}
   if(c.skip){const inp=page.locator('#picker-skip-intro');await inp.fill(String(c.skip));await inp.press('Tab');}
   await page.evaluate(()=>{fixtureAudio.time=10;fixturePlayClock.rebase()});
   await page.getByRole('button',{name:/^NORMAL\b/i}).tap();await phase('playing');
   const native=await page.evaluate(()=>{
    const m=fixtureAudio.music().at(-1),all=fixtureAudio.sources,idx=all.indexOf(m);
    return {when:m.when,offset:m.offset,pre:all.slice(0,idx).filter(s=>!s.loop&&s.when>=10&&s.buffer?.duration<1).map(s=>s.when)};
   });
   const epoch=10,judge=c.judgeOffset??0,sfxLead=-90+(c.sfxOffset??0);
   const targetMs=(c.offset??0)+(c.skip??0)*1000;
   const startAt=epoch+Math.max(.2,4-targetMs/1000);
   const audioStartMs=c.skip?Math.max(0,targetMs-3800):0;
   const origin=native.when-native.offset,expectedOrigin=startAt-audioStartMs/1000;
   close(native.when,startAt);close(native.offset,audioStartMs/1000);close(origin,expectedOrigin);
   const displayMs=c.ms.map(ms=>ms+judge);
   // Fixed four-second preroll: beats stay on the original start timeline and
   // any beat before the start epoch is dropped. Count sounds use the note
   // hit-sound lead (-90 + SFX OFFSET) and never start before the epoch.
   const audioExpected=[];
   if(!c.off&&!c.muted)for(let i=0;i<4;i++){
    if(origin+displayMs[i]/1000<epoch-1e-7)continue;
    audioExpected.push(Math.max(origin+(c.ms[i]+sfxLead)/1000,epoch));
   }
   assert.equal(native.pre.length,audioExpected.length,JSON.stringify({native,audioExpected}));native.pre.forEach((x,i)=>close(x,audioExpected[i]));
   if(c.skip){assert.equal(audioExpected.length,4);}
   if(c.practice||c.id==='negative-preparation')assert.equal(audioExpected.length,3);
   const frame=ms=>page.evaluate(ms=>{fixturePlayClock.setAt(ms);window.drawnCount=[];fixturePlayClock.paint();
    const canvas=document.querySelector('#canvas'),r=canvas.getContext('2d').getImageData(Math.round(canvas.width/2)-26,Math.round(canvas.height*.26)-26,52,52);
    let ink=0,white=0;for(let i=0;i<r.data.length;i+=4){if(r.data[i]===34&&r.data[i+1]===36&&r.data[i+2]===62)ink++;if(r.data[i]===255&&r.data[i+1]===255&&r.data[i+2]===255)white++;}
    return {digit:document.querySelector('#play-start-count').textContent,drawn:drawnCount.length,ink,white,combo:document.querySelector('#combo').textContent}},ms);
   if(c.id==='pause'){
    await frame(c.ms[0]);await page.keyboard.press('Escape');await phase('paused');
    assert.equal(await page.locator('#play-start-count').textContent(),'');
    let f=await page.evaluate(()=>({old:fixtureAudio.cues().every(s=>s.stopped),n:fixtureAudio.cues().length}));assert.equal(f.old,true);
    await page.keyboard.press('Enter');await page.waitForFunction(n=>fixtureAudio.cues().length>=n+4,f.n);
    assert.equal(await page.locator('#play-start-count').textContent(),'');
    const fresh=await page.evaluate(n=>fixtureAudio.cues().slice(n,n+4).map(s=>s.when),f.n);
    for(let i=1;i<4;i++)close(fresh[i]-fresh[i-1],.5);
    await page.keyboard.press('Escape');const stopped=await page.evaluate(n=>fixtureAudio.cues().slice(n,n+4).every(s=>s.stopped),f.n);assert.equal(stopped,true);
    // Real paused menu → retry; only the new attempt's four counts survive.
    const seen=await page.evaluate(()=>fixtureAudio.sources.length);await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await phase('playing');
    const restarted=await page.evaluate(seen=>{const a=fixtureAudio.sources.slice(seen),i=a.findIndex(s=>s.buffer?.duration>1&&!s.loop);return {hits:a.slice(0,i).filter(s=>s.when>0&&s.buffer.duration<1).length,old:fixtureAudio.sources.slice(0,seen).filter(s=>!s.loop&&s.when>0).every(s=>s.stopped)}} ,seen);
    assert.deepEqual(restarted,{hits:4,old:true});await tapCanvasBack(page);await phase('difficulty');
    assert.equal(await page.evaluate(()=>fixtureAudio.cues().every(s=>s.stopped)),true);
   }else{
    for(const [i] of c.ms.entries()){
     const ms=displayMs[i];
     if(origin+ms/1000<epoch-.00001)continue;
     const got=await frame(ms+.01),want=c.off||i===4?'':String(4-i);
     assert.equal(got.digit,want,'display at '+c.ms[i]+' (offset '+judge+')');assert.equal(got.drawn>0,!!want,'glyph at upper center '+c.ms[i]);
     assert.equal(got.combo,'','a scheduled sound is not input');if(want)assert.ok((c.dark?got.white:got.ink)>110,'visible glyph ink: '+JSON.stringify(got));
     if(!c.off&&i===1&&!c.muted&&!c.skip&&process.env.NE_COUNT_SHOTS)await page.locator('#canvas').screenshot({path:join(process.env.NE_COUNT_SHOTS,engine+'-'+c.id+'.png')});
    }
   }
   if(c.id==='replay'){
    // The countdown cannot record presses. Only these two deliberate player inputs score.
    await page.keyboard.down('d');await frame(500.1);await page.keyboard.up('d');await frame(525);
    await page.evaluate(()=>fixturePlayClock.setAt(11000));
    const box=await page.locator('#canvas').boundingBox();await page.touchscreen.tap(box.x+box.width*.87,box.y+box.height*.75);await frame(11000.1);
    await frame(11600);await phase('ended');
    assert.equal(await page.locator('#result-just').textContent(),'2');assert.equal(await page.locator('#result-miss').textContent(),'0');
    const rec=await page.evaluate(async()=>{const db=await import('/play/013/replay-library.mjs'),rows=await db.listReplayHistory();return rows.length?await db.readReplay(rows[0].id):null});
    assert.ok(rec);assert.equal(rec.frames.filter(f=>f[2]!==0).length,2);
    const seen=await page.evaluate(()=>fixtureAudio.sources.length);await clickCanvasResultAction(page,'replay');await phase('replay');await page.waitForFunction(n=>fixtureAudio.sources.slice(n).some(s=>s.buffer?.duration>1&&!s.loop),seen);
    assert.equal(await page.evaluate(n=>{const a=fixtureAudio.sources.slice(n),i=a.findIndex(s=>s.buffer?.duration>1&&!s.loop);return a.slice(0,i).filter(s=>s.when>0&&s.buffer.duration<1).length},seen),0);
    assert.equal(await page.locator('#play-start-count').textContent(),'');
   }
   assert.deepEqual(errors,[]);
  }finally{await page.close()}
 });
});
