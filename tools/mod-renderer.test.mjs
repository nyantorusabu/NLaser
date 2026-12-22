import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createModDrawFrame, decodeModDrawCommands, drawModCommands, parseModText, projectModLine3D, rectangleStrokes, spatialLineStrokes} from '../web/mod-renderer.mjs';

import {originalOracle} from './mod-scratch-trace.mjs';
import {stageCameraTransform} from '../web/playfield.mjs';

function row(layer,type,x,y,width,height,color) {
  return [layer,type,x,y,width,height,color,...Array(13).fill('')];
}

test('decodes 20-cell rows in original submission order and clips stage coordinates',()=>{
  const list=[...Array(20).fill(''),...row('10','4',0,0,8,4,'#6969ff'),
    ...row(10,4,2,3,4,4,'#ffffff'),...row(11,5,0,0,4,4,'#ffffff')];
  const rectangles=decodeModDrawCommands(list);
  assert.deepEqual(rectangles.map(r=>[r.x,r.y,r.color]),[[0,0,'#6969ff'],[2,3,'#ffffff']]);
  const calls=[];
  const ctx=new Proxy({}, {get:(_,name)=> (...args)=>calls.push([name,...args])});
  drawModCommands(ctx,list,960,360);
  assert.deepEqual(calls.slice(0,6),[
    ['save'],['translate',480,180],['scale',1,-1],['beginPath'],['rect',-240,-180,480,360],['clip'],
  ]);
  assert.deepEqual(calls.find(x=>x[0]==='moveTo'),['moveTo',2,0]);
  assert.ok(calls.some(x=>x[0]==='arc'&&x[1]===2&&x[2]===3&&x[3]===2));
  assert.deepEqual(calls.at(-1),['restore']);
});

test('bounds frame size; ignores unimplemented or invalid rows without coercing objects',()=>{
  assert.throws(()=>decodeModDrawCommands([]),RangeError);
  assert.throws(()=>decodeModDrawCommands(Array(20*514)),RangeError);
  assert.throws(()=>decodeModDrawCommands(Array(21)),RangeError);
  const header=Array(20).fill('');
  assert.deepEqual(decodeModDrawCommands([...header,...row(1,4,0,0,-3,4,'#aabbcc'),
    ...row(1,4,{},0,3,4,'#aabbcc'),...row(1,4,0,0,3,4,'red')]),[]);
  assert.deepEqual(rectangleStrokes({x:0,y:0,width:1,height:.09}),[]);
});

test('line rows preserve layer order; a blank end or equal widths work without enabling tapers',()=>{
  const line=(...args)=>[...args,...Array(11).fill('')];
  const frame=[...Array(20).fill(''),
    ...line(-1,1,10,4,.4,30,2,'','#ff0000'),
    ...row(0,4,0,0,2,2,'#ff00ff'),
    ...line(0,1,0,0,4,10,10,7,'#00ff00'),
    ...line(1,1,0,0,6,'','',6,'#0000ff'),
    ...line(2,1,0,0,.05,1,1,'','#ffffff'),
  ];
  const commands=decodeModDrawCommands(frame);
  assert.deepEqual(commands.map(({type,layer,color})=>[type,layer,color]),
    [[1,-1,'#ff0000'],[4,0,'#ff00ff'],[1,1,'#0000ff']]);
  assert.deepEqual(commands[0].stroke,[[10,4],[30,2],.4]);
  assert.deepEqual(commands[2].stroke,[[0,0],[0,0],6]);
  const calls=[];
  const ctx=new Proxy({}, {get:(_,name)=>(...args)=>calls.push([name,...args]),
    set:(_,name,value)=>(calls.push([name,value]),true)});
  drawModCommands(ctx,frame,480,360);
  assert.deepEqual(calls.find(x=>x[0]==='lineWidth'),['lineWidth',1]);
  assert.ok(calls.some(x=>x[0]==='arc'&&x[1]===0&&x[2]===0&&x[3]===3));
});

test('real Re:LASER MOD-HOW2 command rows and original drawRECT stroke trace agree', {skip:!process.env.RELASER_REFERENCE},()=>{
  const data=readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(data).digest('hex'),
    '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const {inputs,frame,trace}=originalOracle(JSON.parse(data));
  assert.equal(inputs.length,7);
  const decoded=decodeModDrawCommands(frame);
  assert.deepEqual(decoded.map(r=>[r.x,r.y,r.width,r.height,r.color,r.layer]),
    inputs.map(([x,y,w,h,c,l])=>[+x,+y,+w,+h,c,+l]).sort((a,b)=>a[5]-b[5]));
  for (const r of decoded) {
    assert.deepEqual(rectangleStrokes(r),trace([r.x,r.y,r.width,r.height,r.color]));
  }
});

test('actual playtutorial producer lays out its equal-width line before the HOW2 rectangles', {skip:!process.env.RELASER_REFERENCE},()=>{
  const data=readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(data).digest('hex'),
    '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const {lineInputs,mixedFrame}=originalOracle(JSON.parse(data));
  assert.deepEqual(lineInputs,[
    ['240','180','240','-180',.9927095,'','#888888','3'],
    ['-240','-180','240','-180',.9927095,'','#888888','3'],
  ]);
  const draw=decodeModDrawCommands(mixedFrame);
  assert.deepEqual(draw.slice(0,2),[
    {type:1,layer:3,color:'#888888',stroke:[[240,180],[240,-180],.9927095]},
    {type:1,layer:3,color:'#888888',stroke:[[-240,-180],[240,-180],.9927095]},
  ]);
  assert.equal(draw.slice(2).filter(c=>c.type===4).length,7);
});

test('NekoImage line3D producer agrees with the decoded world-space row', {skip:!process.env.RELASER_REFERENCE||!process.env.RELASER_NEKOIMAGE_REFERENCE},()=>{
  const data=readFileSync(process.env.RELASER_NEKOIMAGE_REFERENCE);
  assert.equal(createHash('sha256').update(data).digest('hex'),
    '71fc2b798839b5138facf217366d7f85c0a01311c83d9d0d069e42f832411992');
  const target=JSON.parse(data).targets.find(t=>t.name==='MOD-NekoImage');
  const original=JSON.parse(readFileSync(process.env.RELASER_REFERENCE));
  const {render,mixedFrame}=originalOracle(original);
  const out=render(target,'easyRenderer.line3D(',[10,20,30,40,50,60,3,'#ffffff',1]);
  assert.deepEqual(out.slice(20,30).map(String),['1','0','10','20','30','40','50','60','3','#ffffff']);
  assert.deepEqual(decodeModDrawCommands(out),[
    {type:0,layer:1,from:[10,20,30],to:[40,50,60],weight:3,color:'#ffffff'},
    ...decodeModDrawCommands(mixedFrame),
  ]);
});

test('retains signed 3D endpoints and world width, without painting them as 2D',()=>{
  const head=Array(20).fill('');
  const line3d=(...values)=>[...values,...Array(10).fill('')];
  const line=line3d(0,'0','-10',20,0,40,'-50',60,'0.05','#a1b2c3');
  assert.deepEqual(decodeModDrawCommands([...head,...line]),[{
    type:0,layer:0,from:[-10,20,0],to:[40,-50,60],weight:.05,color:'#a1b2c3',
  }]);
  const calls=[];
  const context=new Proxy({}, {get:(_,key)=>(...args)=>calls.push([key,...args])});
  drawModCommands(context,[...head,...line],480,360);
  assert.deepEqual(calls,[]);
  assert.deepEqual(decodeModDrawCommands([...head,
    ...line3d(0,0,0,0,0,1,'',1,3,'#000000'),
    ...line3d(0,0,0,0,0,1,1,1,0,'#000000'),
    ...line3d(0,0,0,0,0,1,1,1,-7,'#000000'),
    ...line3d(0,0,0,0,0,1,1,Infinity,8,'#000000'),
    ...line3d(0,0,0,0,0,1,1,1,8,'not a color'),
  ]),[]);
});

test('original drawLine3D confirms exact near-plane clipping and separate pen widths',
    {skip:!process.env.RELASER_REFERENCE},()=>{
  const data=readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(data).digest('hex'),
    '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const original=JSON.parse(data);
  const camera=[0,250,80,0,-90,0,13,-8,1.5];
  const {traceSpatial}=originalOracle(original,{camera});
  const toCamera=stageCameraTransform(camera);
  const line=(...args)=>[0,0,...args,...Array(10).fill('')];
  const cases=[
    [10,20,30,40,50,60,3,'#ffffff'],
    [10,252,30,40,200,60,3,'#ffffff'],
    [40,200,60,10,252,30,3,'#ffffff'],
    [10,252,30,40,251,60,3,'#ffffff'],
    [40,249,60,10,248,30,3,'#ffffff'],
    [0,20,30,'','','',.05,'#ffffff'],
    [10,20,30,0,20,30,3,'#ffffff'],
  ];
  for(const args of cases){
    const [command]=decodeModDrawCommands([...Array(20).fill(''),...line(...args)]);
    const actual=projectModLine3D(command,toCamera,camera.slice(6));
    const expected=traceSpatial(args);
    assert.equal(actual===null,expected===null,JSON.stringify(args));
    if(actual) for(let end=0;end<2;end++)for(let i=0;i<3;i++)
      assert.ok(Math.abs(actual[end][i]-expected[end][i])<1e-8,
        JSON.stringify({args,actual,expected}));
  }
});

test('varying-width lines match the original pen stroke sequence, not a flat substitute',
    {skip:!process.env.RELASER_REFERENCE},()=>{
  const data=readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(data).digest('hex'),
    '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const {tracePen}=originalOracle(JSON.parse(data));
  for (const [a,b] of [
    [[0,0,1],[20,20,11]],
    [[20,80,9],[-40,-12,.02]],
    [[0,0,1],[1,0,20]],
    [[0,0,1],[1,0,3]], // internal tangency
    [[0,0,2],[0,0,4]],
    [[10,30,.02],[-20,0,.08]],
    [[10,0,4],[0,10,4]],
  ]){
    const expected=tracePen(a,b), actual=spatialLineStrokes(a,b);
    assert.equal(actual.length,expected.length,JSON.stringify({a,b,actual,expected}));
    for(let i=0;i<actual.length;i++) actual[i].flat().forEach((n,j)=>
      assert.ok(Math.abs(n-expected[i].flat()[j])<1e-8,JSON.stringify({a,b,i,actual,expected})));
  }
});

test('the saved NekoImage actually emits complete type-0 frames',
    {skip:!process.env.RELASER_REFERENCE||!process.env.RELASER_NEKOIMAGE_REFERENCE},()=>{
  const neko=readFileSync(process.env.RELASER_NEKOIMAGE_REFERENCE);
  const source=readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(neko).digest('hex'),
    '71fc2b798839b5138facf217366d7f85c0a01311c83d9d0d069e42f832411992');
  assert.equal(createHash('sha256').update(source).digest('hex'),
    '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const target=JSON.parse(neko).targets.find(t=>t.name==='MOD-NekoImage');
  const {traceNeko}=originalOracle(JSON.parse(source));
  let previous=null;
  for(const t of [0,.25,1,8]){
    const frame=traceNeko(target,t);
    const commands=decodeModDrawCommands(frame);
    assert.equal(frame.length,20*(1+358));
    assert.equal(commands.length,358);
    assert.ok(commands.every(c=>c.type===0&&c.layer===10000&&c.weight===.8));
    assert.notDeepEqual(commands,previous);
    previous=commands;
  }
});

test('frame host keeps submission order on equal layers and never carries data forward',()=>{
  const host=createModDrawFrame();
  const header=Array(20).fill('');
  const cyan=row(10000,4,1,2,3,4,'#00ffff');
  const amber=row(10000,4,1,2,3,4,'#ffcc00');
  const blue=row(5,4,1,2,3,4,'#0000ff');
  const commands=[];
  const ctx=new Proxy({}, {get:()=>()=>{},set:(_,name,val)=>(name==='strokeStyle'&&commands.push(val),true)});
  assert.equal(host.submit([...header,...cyan]),true);
  assert.equal(host.submit([...header,5,4]),false);
  assert.equal(host.submit([...header,...Array.from({length:512},()=>cyan).flat()]),false);
  assert.equal(host.submit([...header,...amber,...blue]),true);
  host.draw(ctx,480,360);
  assert.deepEqual(commands,['#0000ff','#00ffff','#ffcc00']);
  host.draw(ctx,480,360);
  assert.deepEqual(commands,['#0000ff','#00ffff','#ffcc00']);
});

test('type 2 is text and type 3 is image, with the original row layouts',()=>{
  const header=Array(20).fill('');
  const textRow=[3,2,'hi',-92,-170,'',28,70,'#ffffff','','LC','','',...Array(7).fill('')];
  const imageRow=[4,3,'013chan',190,-128,-90,80,'','',...Array(11).fill('')];
  const badText=[3,2,'hi','','-170','',28,70,'#ffffff','','LC','','',...Array(7).fill('')];
  const commands=decodeModDrawCommands([...header,...textRow,...imageRow,...badText]);
  assert.equal(commands.length,2);
  assert.deepEqual(commands[0],{type:2,layer:3,text:'hi',x:-92,y:-170,dx:10.5,dy:28,size:70,
    color:'#ffffff',ghost:0,align:'LC',cut1:'',cut2:''});
  assert.deepEqual(commands[1],{type:3,layer:4,name:'013chan',x:190,y:-128,dir:-90,size:80,color:'',ghost:0});
});

test('drawTEXT markup parses colour spans, literal colons, breaks and cuts',()=>{
  const {lines}=parseModText('a:#ffcc88:re::laser:#:b\\nc', '', '');
  assert.equal(lines.length,2);
  assert.deepEqual(lines[0].cells,[
    {char:'a'},{color:'#ffcc88'},{char:'r'},{char:'e'},{char:':'},{char:'l'},{char:'a'},{char:'s'},{char:'e'},{char:'r'},{color:null},{char:'b'},
  ]);
  assert.equal(lines[0].displayWidth,10);
  assert.deepEqual(lines[1].cells,[{char:'c'}]);
  const cut=parseModText('abcdef','',3);
  assert.deepEqual(cut.lines[0].cells,[{char:'a'},{char:'b'},{char:'c'}]);
  const cut2=parseModText('abcdef',2,4);
  assert.deepEqual(cut2.lines[0].cells,[{char:'b'},{char:'c'},{char:'d'}]);
  assert.deepEqual(parseModText('a:#ffcc88:bc','').lines[0].cells[0],{char:'a'});
  assert.deepEqual(parseModText('a:unclosed','').lines[0].cells.map(c=>c.char).join(''),'syntax error!');
  assert.deepEqual(parseModText('a\\','').lines[0].cells.map(c=>c.char).join(''),'syntax error!');
});

test('tutorial rows at haku 50 all decode, text and image included', {skip:!process.env.RELASER_REFERENCE},()=>{
  const data=readFileSync(process.env.RELASER_REFERENCE);
  assert.equal(createHash('sha256').update(data).digest('hex'),
    '7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
  const {traceTutorial}=originalOracle(JSON.parse(data));
  const {rows}=traceTutorial(50,['d','f','j','k']);
  assert.equal(rows.length,200);
  const commands=decodeModDrawCommands(rows);
  assert.equal(commands.length,9);
  assert.deepEqual(commands.map(c=>c.type),[1,1,2,2,2,2,2,2,3]);
  const texts=commands.filter(c=>c.type===2);
  assert.equal(texts[0].text,':#dddddd:(キーコンフィグは　せっていで　かえられます)');
  assert.equal(texts[0].align,'LC');
  assert.equal(texts[1].text,'じゅんびは　いい？\\nいくわよー！');
  assert.deepEqual(texts.slice(2).map(c=>c.text),['d','f','j','k']);
  assert.deepEqual(commands.at(-1),{type:3,layer:4,name:'013chan',x:190,y:-128,dir:-90,size:80,color:'',ghost:0});
});

test('text rows paint their runs through the glyph stage in pixel space',()=>{
  const header=Array(20).fill('');
  const textRow=[3,2,'a:#ffcc88:bc',-92,-170,'',28,70,'#ffffff','','LC','','',...Array(7).fill('')];
  const calls=[];
  const ctx=new Proxy({}, {get:(_,name)=> (...args)=>calls.push([name,...args]),
    set:(_,name,value)=>(calls.push([name,value]),true)});
  drawModCommands(ctx,[...header,...textRow],960,720);
  // Pixel space: stage centre (480,360), scale 2, first centre at x=-92.
  // drawStageText draws one fillText per letter at its translated origin;
  // the run origins are the translates: run 'a' then run 'bc'.
  const fills=calls.filter(x=>x[0]==='fillText');
  assert.deepEqual(fills.map(x=>x[1]),['a','b','c']);
  assert.deepEqual(calls.filter(x=>x[0]==='translate').slice(1),
    [['translate',480+(-92)*2-10.5,360-(-170)*2],['translate',480+(-92+10.5)*2-10.5,360-(-170)*2]]);
  assert.deepEqual(calls.filter(x=>x[0]==='fillStyle').map(x=>x[1]),['#ffffff','#ffcc88']);
});
