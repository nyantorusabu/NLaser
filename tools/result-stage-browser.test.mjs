import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {canvasButtonPoint, tapCanvasResultBack} from './canvas-button-fixture.mjs';
import {wav} from './scratch-audio-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {drawResultStage,resultMotion} from '../web/result-stage.mjs';

const source=process.env.RELASER_REFERENCE;
const deps=process.env.RELASER_BROWSER_DEPS,webkitPath=process.env.RELASER_WEBKIT_PATH;
test('result stage uses original angle, timing and untouched, attributed character pixels',async()=>{
 const bytes=await readFile(new URL('../web-dist/rustlaser.wasm',import.meta.url));
 const {instance:{exports:wasm}}=await WebAssembly.instantiate(bytes);
 const base=[235,-90,260,360,180,390,200,380,220,400,270,202];
 assert.deepEqual(Array.from(resultMotion(wasm,0)),base);
 assert.deepEqual(Array.from(resultMotion(wasm,124998,true)),base);
 const at450=resultMotion(wasm,450);
 assert.equal(at450[11],206);assert.ok(Math.abs(at450[0]-(235-4*Math.sqrt(.5)))<.001);
 const png=await readFile(new URL('../web/original-art/result-character.png',import.meta.url));
 assert.equal(createHash('md5').update(png).digest('hex'),'ab263270492b1beaddf4869a123e161a');
 const ops=[],ctx=new Proxy({}, {get(r,k){return r[k]??((...a)=>ops.push([k,...a]));}});
 drawResultStage(ctx,480,360,{title:'Song',difficulty:'Hard',rank:'S',score:'970000',counts:[10,2,0]},at450);
 assert.deepEqual(ops.find(r=>r[0]==='fillRect'),['fillRect',0,0,480,360]);
 assert.ok(ops.some(r=>r[0]==='arc'&&r[1]===240&&r[2]===360&&r[3]===103));
 for(const [x,y] of [[125,306],[120,326],[115,346]])assert.ok(ops.some(r=>r[0]==='translate'&&r[1]===x&&r[2]===y));
 if(!source)return;
 const p=JSON.parse(await readFile(source,'utf8')),main=p.targets.find(t=>t.name==='main'),b=main.blocks;
 assert.equal(main.costumes.find(c=>c.name==='013chan').md5ext,'ab263270492b1beaddf4869a123e161a.png');
 assert.equal(b['a;E'].inputs.b[1][1],'#00000088');
 assert.equal(Number(b['a;W'].inputs.k[1][1]),114);
 assert.equal(Number(b.cho.inputs.VALUE[1][1]),202);
 assert.equal(b.bjq.parent,'mJ');
 assert.equal(b.mJ.inputs.CONDITION[1],'TR'); // no added result-entry transition clock
 assert.deepEqual([b.bjt.fields.LIST[0],b.bju.fields.LIST[0]],['notes.ID','long.ID']);
 assert.equal(b.bjs.inputs.OPERAND2[1][1],'wait');
 assert.equal(b.bjM.inputs.fq[1][1],'nanido_init_fromplayer');
 assert.equal(b['b:!'].opcode,'operator_gt');
 assert.equal(Number(b['b:!'].inputs.OPERAND2[1][1]),0.6);
 assert.equal(b.aiI.opcode,'operator_subtract');
 assert.equal(b.aiI.inputs.NUM2[1][1],'CHART.ms');
 assert.equal(b.hD.opcode,'operator_round');
 for(const call of ['@z','@C','@G','@U'])
  assert.equal(b[call].mutation.proccode,'PLAYER.recommendOffset.calc.add(MS %s )');
 assert.equal(b['a]+'].opcode,'operator_round');
 assert.equal(Number(b['a]*'].inputs.NUM2[1][1]),-1);
 assert.equal(b.cok.inputs.NUM1[1][1],'PLAYER.option.offset');
 assert.equal(Number(b['a;:'].inputs.OPERAND2[1][1]),20);
 assert.equal(Number(b['cg-'].inputs.NUM2[1][1]),0.4);

});

for(const engine of ['Chromium','WPE WebKit'])test(engine+' renders a whole chart’s score, original Canvas result motion, Back, and retry',
 {skip:!deps||(engine==='WPE WebKit'&&!webkitPath),timeout:145_000},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const server=createServer(async(req,res)=>{
   const r=await packed.fetch(new Request(new URL(req.url,'http://127.0.0.1')));
   res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0,'127.0.0.1');t.after(()=>server.close());await once(server,'listening');
  const {chromium,webkit}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=engine==='Chromium'
    ? await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args})
    : await webkit.launch({executablePath:webkitPath,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:698},hasTouch:true,deviceScaleFactor:1,reducedMotion:'reduce'});
  await page.route('https://**',route=>route.abort());
  await page.addInitScript(()=>{
    localStorage.setItem('rustlaser-screen-mode','native');
    localStorage.setItem('rustlaser-offset','25');
    let t=0, id=0;const pending=new Map(),schedule=requestAnimationFrame,cancel=cancelAnimationFrame;
    window.resultSoundEvents=[];
    Object.defineProperty(window,'AudioContext',{value:class{
      get currentTime(){return t}
      async resume(){}
      createGain(){return {gain:{value:1},connect(){}}}
      async decodeAudioData(){return {duration:20}}
      createBufferSource(){return {connect(){},
       start(at){resultSoundEvents.push(['start',at]);},stop(){resultSoundEvents.push(['stop',t]);},
      };}
    }});
    Object.defineProperty(performance,'now',{value:()=>t*1000});
    window.requestAnimationFrame=fn=>{
      if(!['playing','ended'].includes(document.body?.dataset.phase))return schedule(fn);
      pending.set(--id,fn);return id;
    };
    window.cancelAnimationFrame=n=>n<0?pending.delete(n):cancel(n);
    window.stepResult=(sec)=>{
      t=sec;const batch=[...pending.values()];pending.clear();batch.forEach(fn=>fn(t*1000));
    };
    window.pickerPixels=()=>{
      const c=document.querySelector('#picker-canvas'),ctx=c.getContext('2d'), px=(proportion,y)=>
        [...ctx.getImageData(c.width*proportion,c.height*y/360,1,1).data];
      return {high:px(.53,20),low:px(.53,76),inert:document.querySelector('#song-picker').inert};
    };
    window.resultPixels=()=>{
      const c=document.querySelector('#canvas'), ctx=c.getContext('2d');
      const mode=document.body.dataset.screenMode,scale=Math.min(c.width/480,c.height/360);
      const sx=mode==='full'?c.width/480:scale,sy=mode==='full'?c.height/360:scale;
      const left=(c.width-480*sx)/2,bottom=c.height-360*sy;
      const header=[...ctx.getImageData(20*sx,12*sy,1,1).data];
      let blue=0;
      const d=ctx.getImageData(left+147*sx,bottom+260*sy,186*sx,99*sy).data;
      for(let i=0;i<d.length;i+=4)if(d[i]===102&&d[i+1]===102&&d[i+2]===255)blue++;
      let red=0,gold=0;
      const labels=ctx.getImageData(3*sx,bottom+235*sy,97*sx,52*sy).data;
      for(let i=0;i<labels.length;i+=4){
       if(labels[i]===255&&labels[i+1]===102&&labels[i+2]===102)red++;
       if(labels[i]===238&&labels[i+1]===170&&labels[i+2]===0)gold++;
      }
      return {header,blue,red,gold,width:c.clientWidth,height:c.clientHeight};
    };
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.waitForFunction(()=>!document.querySelector('#start').disabled);
  const chart={targets:[{isStage:true,lists:{c:['譜面データ/charts',[
    '#リザルトテスト/120/140','*NORMAL/3','1/1/0/1/null','3/4/0/1/null',
  ]]}}]};
  await page.locator('#project').setInputFiles(beatmapFixture('score.sb3',chart));
  await page.getByRole('button',{name:'リザルトテスト',exact:true}).click();
  await page.locator('#picker-settings').click();
  await page.locator('#settings-files').click();
  await page.locator('#music').setInputFiles({name:'result-tail.wav',mimeType:'audio/wav',buffer:wav});
  await page.getByText('result-tail.wav',{exact:true}).waitFor();
  await page.locator('#settings-close').click();
  await page.getByRole('button',{name:/^normal\b/i}).click();
  const wait=x=>page.waitForFunction(x=>document.body.dataset.phase===x,x,{polling:25});
  await wait('playing');
  assert.deepEqual(await page.evaluate(()=>resultSoundEvents.map(x=>x[0])),['start']);
  await page.keyboard.down('d');
  await page.evaluate(()=>stepResult(4.5));
  await page.keyboard.up('d');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.evaluate(()=>stepResult(6.5)); // Deterministic audio clock, then a normal result.
  await wait('ended');
  assert.deepEqual(await page.evaluate(()=>resultSoundEvents.map(x=>x[0])),['start'],'result must not stop the current recording');
  const data=async()=>page.evaluate(()=>Object.fromEntries(['title','difficulty','score','rank','just','far','miss','offset'].map(x=>[x,document.getElementById('result-'+x).textContent])));
  assert.deepEqual(await data(),{title:'リザルトテスト',difficulty:'NORMAL',rank:'F',score:'500000',just:'1',far:'0',miss:'1',offset:'0 (-25)'});
  const portrait=await page.evaluate(()=>resultPixels());
  assert.deepEqual(portrait.header,[102,102,255,255]);
  assert.deepEqual([portrait.width,portrait.height],[320,698]);
  assert.ok(portrait.red>0&&portrait.gold===0,'large offset displays source red on its first half-cycle');
  await page.evaluate(()=>stepResult(6.65));
  const gold=await page.evaluate(()=>resultPixels());
  assert.ok(gold.gold>0&&gold.red===0,'large offset alternates to source gold');
  const preference=()=>page.evaluate(()=>[localStorage.getItem('rustlaser-offset'),document.getElementById('offset-readout').textContent]);
  assert.deepEqual(await preference(),['25','+25'],'recommendation must not apply itself');
  await page.evaluate(()=>stepResult(6.95));
  assert.notEqual((await page.evaluate(()=>resultPixels())).blue,portrait.blue);
  assert.equal(await page.locator('#result-title').evaluate(el=>el===document.activeElement),true);
  await page.evaluate(()=>{
    const radio=document.querySelector('input[name=screen-mode][value=native]');radio.checked=true;
    radio.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.setViewportSize({width:740,height:320});
  await page.evaluate(()=>stepResult(7.4));
  const full=await page.evaluate(()=>resultPixels());
  assert.deepEqual(full.header,[102,102,255,255]);
  assert.deepEqual([full.width,full.height],[740,320]);
  const back=await canvasButtonPoint(page,'result-back');
  const resultCanvas=await page.locator('#canvas').boundingBox();
  assert.ok(Math.abs(back.x-(resultCanvas.x+resultCanvas.width/16))<1);
  assert.ok(Math.abs(back.y-(resultCanvas.y+resultCanvas.height/12))<1);
  await tapCanvasResultBack(page);await wait('difficulty');
  assert.deepEqual(await page.evaluate(()=>resultSoundEvents.map(x=>x[0])),['start','stop']);
  assert.equal(await page.evaluate(()=>resultSoundEvents.at(-1)[1]),7.4);
  assert.equal(await page.locator('#pick-title').textContent(),'リザルトテスト');
  const rgbWhite=[255,255,255,255],rgbBlue=[170,204,255,255];
  const frame0=await page.evaluate(()=>pickerPixels());
  assert.deepEqual(frame0,{high:rgbWhite,low:rgbWhite,inert:true});
  // A second Back (a pointerdown at the back button's spot) or direct queued
  // click cannot overtake/restart the return. The Canvas pointer handler
  // takes no back action outside the ended phase, like the old hidden
  // button's leaveResult guard.
  await page.keyboard.press('Escape');
  await page.evaluate((back)=>{
   document.querySelector('#canvas').dispatchEvent(new PointerEvent('pointerdown',{clientX:back.x,clientY:back.y,bubbles:true}));
   document.querySelector('#pick-list button').click();
   stepResult(7.7);
  },back);
  await page.waitForFunction(()=>pickerPixels().high[0]===170,undefined,{polling:25});
  assert.deepEqual(await page.evaluate(()=>pickerPixels()),{high:rgbBlue,low:rgbWhite,inert:true});
  await page.evaluate(()=>stepResult(8.0));
  await page.waitForFunction(()=>pickerPixels().low[0]===170,undefined,{polling:25});
  assert.equal(await page.evaluate(()=>pickerPixels().inert),true);
  await page.evaluate(()=>stepResult(8.033));
  await page.waitForFunction(()=>!pickerPixels().inert,undefined,{polling:25});
  assert.equal(await page.locator('#pick-list button').first().evaluate(el=>el===document.activeElement),true);
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.getByRole('button',{name:/^normal\b/i}).click();await wait('playing');
  assert.equal(await page.locator('#results').isVisible(),false);
  assert.equal(await page.locator('#combo').textContent(),'');

  // One long browser stall crosses the result threshold before a backward
  // link revisits the already-passed row. Keep playing for the next sweep.
  const lagged={targets:[{isStage:true,lists:{c:['譜面データ/charts',[
    '#遅延テスト/120/140','*NORMAL/3','0/2/0/1/null','0/3/0/1/1','0/1/0/1/2',
  ]]}}]};
  await page.locator('#project').setInputFiles(beatmapFixture('lagged.sb3',lagged));
  await page.getByRole('button',{name:'遅延テスト',exact:true}).click();
  await page.getByRole('button',{name:/^normal\b/i}).click();await wait('playing');
  await page.evaluate(()=>stepResult(12.758));
  assert.equal(await page.locator('body').getAttribute('data-phase'),'playing');
  assert.equal(await page.locator('#results').isVisible(),false);
  await page.evaluate(()=>stepResult(12.774));await wait('ended');
  assert.equal((await data()).miss,'3');
  assert.equal((await data()).offset,'-');
  const noSample=await page.evaluate(()=>resultPixels());
  assert.ok(noSample.gold>0&&noSample.red===0);
  await tapCanvasResultBack(page);await wait('difficulty');
  assert.equal(await page.locator('#pick-title').textContent(),'遅延テスト');
  assert.equal(await page.evaluate(()=>pickerPixels().inert),false,'reduced motion returns immediately');

  // The source samples both regular FARs and the held chain's manual head,
  // but never the automatically resolved joint/tail, nor a repeated press.
  const chain={targets:[{isStage:true,lists:{c:['譜面データ/charts',[
   '#OFFSET検証/120/140','*NORMAL/3',
   '1/1/0/1/null','2/2/0/1/null','3/3/0/1/4','4/3/0/1/5','5/3/0/1/null',
  ]]}}]};
  await page.locator('#project').setInputFiles(beatmapFixture('offset-chain.sb3',chain));
  await page.getByRole('button',{name:'OFFSET検証',exact:true}).click();
  await page.getByRole('button',{name:/^normal\b/i}).click();await wait('playing');
  const playAt=12.774, step=seconds=>page.evaluate(t=>stepResult(t),playAt+seconds);
  for(const [key,when] of [['d',4.445],['f',5.115]]) {
   await page.keyboard.down(key);await step(when);await page.keyboard.up(key);
  }
  await page.keyboard.down('j');await step(5.565);
  await page.keyboard.down('j');await step(5.57);
  for(let ms=5600;ms<=6700;ms+=20)await step(ms/1000);
  await page.keyboard.up('j');await step(7.3);await wait('ended');
  const linked=await data();
  assert.deepEqual([linked.just,linked.far,linked.miss,linked.offset],['3','2','0','42 (+17)']);
  assert.deepEqual(await preference(),['25','+25']);
});

test('result stage draws Just% beside the counts only when the display setting is on',()=>{
 const texts=[],ctx={save(){},restore(){},translate(){},scale(){},fillRect(){},fill(){},stroke(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},arc(){},rotate(){},fillText(value){texts.push(String(value));}};
 const state={title:'Song',difficulty:'Hard',rank:'S',score:'970000',counts:[10,2,0]};
 const frame=[235,-90,260,360,180,390,200,380,220,400,270,202];
 drawResultStage(ctx,480,360,state,frame,{});
 assert.equal(texts.includes('Just%'),false);
 texts.length=0;
 drawResultStage(ctx,480,360,{...state,justPercentText:'99.50%'},frame,{showJustPercent:true,justPercent:'99.50%'});
 assert.ok(texts.includes('Just%'));
 assert.ok(texts.includes('99.50%'));
 texts.length=0;
 drawResultStage(ctx,480,360,state,frame,{showJustPercent:true});
 assert.ok(texts.includes('--'));
});
