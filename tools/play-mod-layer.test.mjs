import {beatmapFixture} from './sb3-audio-fixture.mjs';
import {clickCanvasBack, clickCanvasResultBack} from './canvas-button-fixture.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileNekoImage} from '../web/neko-image.mjs';
import {createPlayModLayer} from '../web/play-mod-layer.mjs';

const header=Array(20).fill('');
const row=(...cells)=>[...cells,...Array(20-cells.length).fill('')];
const guide=color=>row(10000,0,-45,45,200,45,45,200,7,color);
const source=process.env.RELASER_REFERENCE,addon=process.env.RELASER_NEKOIMAGE_REFERENCE;
const deps=process.env.RELASER_BROWSER_DEPS;
async function project(path,sha){
  const bytes=await readFile(path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
  return JSON.parse(bytes);
}

test('only known foreground type and ordered, bounded data snapshots enter play',()=>{
  assert.throws(()=>createPlayModLayer(Array(61)),RangeError);
  assert.throws(()=>createPlayModLayer([{at:0,rows:header},{at:0,rows:header}]),RangeError);
  assert.throws(()=>createPlayModLayer([{at:0,rows:[...header,...row(1,0,0,0,3,1,1,3,1,'#123456')]}]),RangeError);
  assert.throws(()=>createPlayModLayer([{at:0,rows:[...header,...row(10000,4,0,0,1,1,'#123456')]}]),RangeError);
  assert.throws(()=>createPlayModLayer([{at:0,rows:[...header,...guide('invalid')]}]),RangeError);
  assert.doesNotThrow(()=>createPlayModLayer([{at:0,rows:header},{at:1,rows:[...header,...guide('#123456')]}]));
});

test('original implemented HUD and note primitives precede NekoImage layer',
    {skip:!source},async()=>{
  const original=await project(source,'7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const B=original.targets.find(t=>t.name==='main').blocks;
  function walk(id,all){
    for(;id;id=B[id].next){
      const b=B[id];
      all.push(b);
      for(const key of ['SUBSTACK','SUBSTACK2'])if(b.inputs[key])walk(b.inputs[key][1],all);
    }
  }
  const layers=prefix=>{
    const proto=Object.values(B).find(b=>b.opcode==='procedures_prototype'&&b.mutation.proccode.startsWith(prefix));
    assert.ok(proto,prefix);
    const nodes=[];
    walk(B[proto.parent].next,nodes);
    return nodes.filter(b=>b.opcode==='procedures_call'&&/^easyRenderer\.(?:line3D|text)\(/.test(b.mutation.proccode))
      .map(b=>{
        const ids=JSON.parse(b.mutation.argumentids);
        const id=ids.at(b.mutation.proccode.startsWith('easyRenderer.text(')?-3:-1);
        const literal=b.inputs[id][1];
        assert.ok(Array.isArray(literal));
        return Number(literal[1]);
      });
  };
  assert.deepEqual([...new Set(layers('PLAYER.drawNotes('))],[-1.1,0]);
  assert.deepEqual([...new Set(layers('PLAYER.drawLong('))],[0,-1.1]);
  assert.deepEqual([...new Set(layers('PLAYER.drawUI.playing('))],[900]);
});

test('real app composites data-only foreground with its camera and clears it on stop, replay and results',
    {skip:!addon||!deps},async t=>{
  const {default:packed}=await import('../dist/server/index.js');
  const mod=await project(addon,'71fc2b798839b5138facf217366d7f85c0a01311c83d9d0d069e42f832411992');
  const saved=new Map(Object.values(mod.targets.find(x=>x.name==='MOD-NekoImage').lists));
  const data={info:saved.get('NI.Image.Info'),colors:saved.get('NI.Image.Color'),
    transparency:saved.get('NI.Image.Transparency'),data:saved.get('NI.Image.Data')};
  const frames=[0,1].map((seconds,i)=>({at:i?999:499,rows:[
    ...compileNekoImage(data,{angleX:15*seconds,angleY:30*seconds,angleZ:45*seconds,size:80}),
    ...guide(i?'#00ff32':'#ff00e7'),
  ]}));
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname==='/fixture.mjs'){
      res.writeHead(200,{'Content-Type':'text/javascript'});
      res.end("import {mountGame} from './app.mjs'; await mountGame({modFrames:"+JSON.stringify(frames)+"});");
      return;
    }
    const r=await packed.fetch(new Request(url));
    res.writeHead(r.status,Object.fromEntries(r.headers));
    if(url.pathname==='/'&&url.searchParams.has('fixture')){
      res.end((await r.text()).replace('./main.mjs','./fixture.mjs'));
    }else res.end(Buffer.from(await r.arrayBuffer()));
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const {chromium}=await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome}=await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  t.after(()=>browser.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const plain=await browser.newPage({reducedMotion:"reduce"});
  const requested=new Set();
  plain.on('request',req=>requested.add(new URL(req.url()).pathname));
  await plain.goto(origin+'/');
  await plain.waitForFunction(()=>!document.querySelector('#start').disabled);
  assert.ok(requested.has('/main.mjs')&&requested.has('/app.mjs')&&requested.has('/rustlaser.wasm'));
  for(const path of ['/fixture.mjs','/play-mod-layer.mjs','/mod-renderer.mjs']){
    assert.equal(requested.has(path),false,'ordinary play must not request '+path);
  }
  await plain.close();
  const page=await browser.newPage({reducedMotion:"reduce",viewport:{width:440,height:740}, deviceScaleFactor:2});
  await page.addInitScript(()=>{
    let time=0,id=0;
    const pending=new Map(), order=[];
    Object.defineProperty(window,'AudioContext',{value:class{
      get currentTime(){return time;}
      async resume(){}
    }});
    window.requestAnimationFrame = fn=>{pending.set(++id,fn);return id;};
    window.cancelAnimationFrame = k=>pending.delete(k);
    window.drawAt = sec=>{
      time=sec;
      order.length=0;
      const frames=[...pending.values()];
      pending.clear();
      frames.forEach(fn=>fn(sec*1000));
    };
    for(const method of ['fillText','stroke','fill']){
      const original=CanvasRenderingContext2D.prototype[method];
      CanvasRenderingContext2D.prototype[method]=function(...args){
        if(this.canvas.id==='canvas'){
          if(method==='fillText')order.push('hud');
          else if(['#ff00e7','#00ff32'].includes(this.strokeStyle))order.push('foreground');
        }
        return original.apply(this,args);
      };
    }
    window.measure=()=>{
      const canvas=document.querySelector('#canvas'),{width,height}=canvas;
      const {data}=canvas.getContext('2d').getImageData(0,0,width,height);
      const stats={pink:0,green:0,pinkSum:0,greenSum:0};
      for(let i=0;i<data.length;i+=4){
        const color=data[i]===255&&data[i+1]===0&&data[i+2]===231?'pink':
          data[i]===0&&data[i+1]===255&&data[i+2]===50?'green':null;
        if(color){stats[color]++;stats[color+'Sum']+=(i/4)%width;}
      }
      return {...stats,width,phase:document.body.dataset.phase,
        aboveHud:order.indexOf('foreground')>order.lastIndexOf('hud')&&order.includes('hud')};
    };
  });
  await page.goto(origin+'/?fixture');
  await page.waitForFunction(()=>!document.querySelector('#start').disabled,{}, {polling:25});
  const chart={targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
    '#Mod camera/120/0','*PLAY/01','cam/1/1/50/0/0/0/0/0','6/1/0/1/null',
  ]]}}]};
  await page.locator('#project').setInputFiles(beatmapFixture('fixture.sb3',chart));
  await page.getByRole('button',{name:'Mod camera',exact:true}).click();
  await page.locator('#pick-list button').first().click();
  await page.waitForFunction(()=>document.body.dataset.phase==='playing',{}, {polling:25});
  const step=sec=>page.evaluate(sec=>{window.drawAt(sec);return window.measure();},sec);
  const first=await step(4.5), second=await step(5);
  assert.equal(first.phase,'playing');
  assert.ok(first.aboveHud&&second.aboveHud);
  assert.ok(first.pink>100&&first.green===0);
  assert.ok(second.green>100&&second.pink===0);
  const delta=first.pinkSum/first.pink-second.greenSum/second.green;
  assert.ok(delta>15,JSON.stringify({first,second}));
  t.diagnostic(`foreground camera move: ${delta.toFixed(1)} backing pixels; ${first.pink}/${second.green} sampled marker pixels`);
  await clickCanvasBack(page);
  const stop=await page.evaluate(()=>window.measure());
  assert.deepEqual([stop.phase,stop.pink,stop.green],['difficulty',0,0]);
  await page.locator('#pick-list button').first().click();
  await page.waitForFunction(()=>document.body.dataset.phase==='playing',{}, {polling:25});
  const lead=await step(5.1);
  assert.deepEqual([lead.phase,lead.pink,lead.green],['playing',0,0]);
  const replay=await step(9.5);
  assert.ok(replay.pink>100&&replay.green===0);
  const end=await step(13);
  assert.equal(end.phase,'ended');
  assert.deepEqual([end.pink,end.green],[0,0]);
  await clickCanvasResultBack(page);
  const back=await page.evaluate(()=>window.measure());
  assert.deepEqual([back.phase,back.pink,back.green],['difficulty',0,0]);
});
