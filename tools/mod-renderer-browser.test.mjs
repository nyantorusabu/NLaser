import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {originalOracle} from './mod-scratch-trace.mjs';

const deps = process.env.RELASER_BROWSER_DEPS;

test('Chromium Canvas pixels preserve stage position, clip, pen widths, mixed layer order and spatial taper', {skip:!deps},async t=>{
  const {chromium} = await import(pathToFileURL(join(deps,'playwright-core/index.mjs')));
  const {default:chrome} = await import(pathToFileURL(join(deps,'@sparticuz/chromium/build/index.js')));
  const src=await readFile(new URL('../web/mod-renderer.mjs',import.meta.url));
  const nekoModule=await readFile(new URL('../web/neko-image.mjs',import.meta.url));
  const projection=await readFile(new URL('../web/playfield.mjs',import.meta.url));
  const glyph=await readFile(new URL('../web/glyph-stage.mjs',import.meta.url));
  const charts=await readFile(new URL('../web/charts.mjs',import.meta.url));
  const glyphIndex=await readFile(new URL('../web/original-glyphs.mjs',import.meta.url));
  const server=createServer((req,res)=>{
    if (req.url==='/mod.mjs') {res.setHeader('Content-Type','text/javascript');res.end(src);}
    else if(req.url==='/neko-image.mjs'){res.setHeader('Content-Type','text/javascript');res.end(nekoModule);}
    else if(req.url==='/charts.mjs'){res.setHeader('Content-Type','text/javascript');res.end(charts);}
    else if(req.url==='/glyph-stage.mjs'){res.setHeader('Content-Type','text/javascript');res.end(glyph);}
    else if(req.url==='/original-glyphs.mjs'){res.setHeader('Content-Type','text/javascript');res.end(glyphIndex);}
    else if(req.url==='/playfield.mjs'){res.setHeader('Content-Type','text/javascript');res.end(projection);}
    else {res.setHeader('Content-Type','text/html');res.end('<!doctype html><canvas width="600" height="360"></canvas>');}
  }).listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:chrome.args});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:'+server.address().port);
  const points=await page.evaluate(async()=>{
    const {stageCameraTransform}=await import('/playfield.mjs');
    const {drawModCommands}=await import('/mod.mjs');
    const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d');
    const row=(values)=>[...values,...Array(20-values.length).fill('')];
    const header=Array(20).fill('');
    const frame=[...header,
      ...row([-2,1,-300,60,8,120,60,'','#ff0000']),
      ...row([-1,4,0,60,30,30,'#0000ff']),
      ...row([0,1,-3,60,4,3,60,4,'#00ff00']),
      ...row([1,1,-100,-50,3,100,-50,10,'#ffffff']),
    ];
    drawModCommands(ctx,frame,600,360);
    const pixels=(points)=>points.map(([x,y])=>[...ctx.getImageData(x,y,1,1).data]);
    const flat=pixels([[59,120],[61,120],[320,110],[197,123],[197,125],
      [298,112],[300,120],[300,230],[421,120]]);
    ctx.clearRect(0,0,600,360);
    const spatial=[...header,
      ...row([0,0,-25,0,100,12.5,0,50,1,'#00ff00']),
      ...row([1,0,0,-50,-10,0,50,-5,2,'#ff0000']),
    ];
    const toCamera=stageCameraTransform([0,0,0,0,0,0]);
    drawModCommands(ctx,spatial,600,360,{toCamera});
    return [...flat,...pixels([[200,180],[200,183],[400,180],[400,183],[400,186],[300,180],[300,140]])];
  });
  const thickEdge=points[12];
  assert.deepEqual(thickEdge.slice(0,3),[0,255,0]);
  assert.ok(thickEdge[3]>=240,'the wider end covers this antialiased edge');
  assert.deepEqual(points.map((p,i)=>i===12?[...p.slice(0,3),255]:p),[
    [0,0,0,0],[255,0,0,255],[0,0,0,0],[255,0,0,255],[0,0,0,0],
    [0,0,255,255],[0,255,0,255],[0,0,0,0],[255,0,0,255],
    [0,255,0,255],[0,0,0,0],[0,255,0,255],[0,255,0,255],[0,0,0,0],[0,255,0,255],[0,0,0,0],
  ]);
  if(process.env.RELASER_REFERENCE&&process.env.RELASER_NEKOIMAGE_REFERENCE){
    const [source,addon]=await Promise.all([
      readFile(process.env.RELASER_REFERENCE),readFile(process.env.RELASER_NEKOIMAGE_REFERENCE),
    ]);
    assert.equal(createHash('sha256').update(source).digest('hex'),
      '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
    assert.equal(createHash('sha256').update(addon).digest('hex'),
      '71fc2b798839b5138facf217366d7f85c0a01311c83d9d0d069e42f832411992');
    const target=JSON.parse(addon).targets.find(t=>t.name==='MOD-NekoImage');
    const {traceNeko}=originalOracle(JSON.parse(source));
    const frames=[0,1].map(seconds=>traceNeko(target,seconds));
    const byName=new Map(Object.values(target.lists));
    const lists={info:byName.get('NI.Image.Info'), colors:byName.get('NI.Image.Color'),
      transparency:byName.get('NI.Image.Transparency'),data:byName.get('NI.Image.Data')};
    const report=await page.evaluate(async ({frames,lists})=>{
      const {stageCameraTransform}=await import('/playfield.mjs');
      const {createModDrawFrame}=await import('/mod.mjs');
      const toCamera=stageCameraTransform([0,0,0,0,0,0]);
      const {compileNekoImage}=await import('/neko-image.mjs');
      const host=createModDrawFrame(), ctx=document.querySelector('canvas').getContext('2d');
      const paint=()=>{
        ctx.clearRect(0,0,600,360);
        host.draw(ctx,600,360,{toCamera});
        return ctx.getImageData(0,0,600,360).data;
      };
      const accepted=[];
      const [first,second]=frames.map(frame=>{
        accepted.push(host.submit(frame));
        // 358 + 155 exceeds the host limit. Discard only that contribution.
        accepted.push(host.submit(frame.slice(0,20*(1+155))));
        return paint();
      });
      const empty=paint();
      const matches=frames.map((_,t)=>{
        const compiled=compileNekoImage(lists,{angleX:15*t,angleY:30*t,angleZ:45*t,size:80});
        if(!host.submit(compiled))return false;
        return paint().every((v,i)=>v===(t===0?first:second)[i]);
      });
      const lit=data=>data.reduce((sum,x,i)=>sum+(i%4===3&&x>0),0);
      return {accepted,lit:[lit(first),lit(second),lit(empty)],matches,
        changed:first.some((v,i)=>v!==second[i])};
    },{frames,lists});
    assert.deepEqual(report.accepted,[true,false,true,false]);
    assert.ok(report.lit[0]>=200&&report.lit[1]>=200,JSON.stringify(report));
    assert.equal(report.lit[2],0);
    assert.equal(report.changed,true);
    assert.deepEqual(report.matches,[true,true]);
    t.diagnostic('NekoImage: direct and traced rows rendered identical Canvas pixels at two angles');
  }

});
