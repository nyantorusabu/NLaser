import {beatmapFixtureBlob} from './sb3-audio-fixture.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {cameraProjection, laneX, noteEdges, DEFAULT_SCROLL, LANE_START, LANE_END, drawPlayHud, playHudColor, projectJudgmentFeedback, projectMissFeedback, drawTimingErrorBar, timingErrorFraction, timingBarLayout, formatTimingErrorMs, TIMING_BAR_MISS_MS, TIMING_COLORS, TIMING_TICK_LIFETIME_MS, TIMING_BAR_PREF_KEY, timingZoneBands, timingTickColor, addTimingTick, timingBarRecordsJudgment, readTimingBarPreference, writeTimingBarPreference, MISS_COSTUME_ROWS, FEEDBACK_TEXTS} from '../web/playfield.mjs';
import {drawPauseButton,drawPauseStage,drawResumeCountIn} from '../web/pause-stage.mjs';
import {chartCamera} from '../web/camera-events.mjs';
import {parseProject} from '../web/charts.mjs';

const HOME=[0,130,-200,0,-15,0], wasmBytes=readFileSync(new URL('../web-dist/rustlaser.wasm',import.meta.url));
const close=(a,b)=>a.forEach((x,i)=>assert(Math.abs(x-b[i])<1e-8,`${x} vs ${b[i]}`));
const matrixReference=(pose,p)=>{
  const [x,y,z,rx,ry,rz]=pose;
  const [[a,s],[b,t],[c,u]]=[rx,-ry,rz].map(d=>[Math.cos(d*Math.PI/180),Math.sin(d*Math.PI/180)]);
  const rzM=[[c,u,0,0],[-u,c,0,0],[0,0,1,0],[0,0,0,1]];
  const ryM=[[1,0,0,0],[0,b,t,0],[0,-t,b,0],[0,0,0,1]];
  const rxM=[[a,0,-s,0],[0,1,0,0],[s,0,a,0],[0,0,0,1]];
  const translation=[[1,0,0,-x],[0,1,0,-y],[0,0,1,-z],[0,0,0,1]];
  const mult=(l,r)=>l.map(row=>row.map((_,j)=>row.reduce((sum,v,k)=>sum+v*r[k][j],0)));
  const [px,py,depth]=[rzM,ryM,rxM,translation].reduce(mult).map(row=>row.reduce((sum,v,i)=>sum+v*[...p,1][i],0));
  if(depth<1)return null;
  return [240+px/depth*400,180-py/depth*400,400/depth];
};
test('480x360 screen mapping, rotated points and near-plane clipped lines',()=>{
  for(const pose of [HOME,[2,-7,-100,15,-20,47],[-9,33,-600,180,60,270]]) {
    for(const world of [[50,75,70],[-100,0,0],[100,75,1000],[0,0,-800]]) {
      const actual=cameraProjection(pose,480,360).point(world), expected=matrixReference(pose,world);
      if(expected===null)assert.equal(actual,null);else close(actual,expected);
    }
  }
  const p=cameraProjection([0,0,0,0,0,0],960,360);
  assert.equal(p.segment([0,0,-2],[1,0,0]),null);
  const [near,far]=p.segment([0,0,-2],[3,6,4]);
  close(near,[1080,-1020,400]);close(far,[780,-420,100]);
  assert.deepEqual(noteEdges(1,1),[-97,-53]);
  assert.deepEqual(noteEdges(4,.12),[75,75]);
});

test('first official note coordinates and stage constants match the reference', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const source=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const stage=Object.fromEntries(Object.values(source.targets.find(t=>t.isStage).variables).map(v=>v.slice(0,2)));
  assert.deepEqual([LANE_START,LANE_END,DEFAULT_SCROLL],[stage['%PLAYER.lane.startZ'],stage['%PLAYER.lane.endZ'],Object.values(source.targets.find(t=>t.name==='main').variables).find(([name])=>name==='OPTION.speed')[1]*stage['%PLAYER.speed']]);
  assert.deepEqual([stage['%3D.bigger'],stage['%3D.screenDist']],[400,1]);
  const {charts}=parseProject(source);
  assert.equal(charts.length,29);
  for(const chart of charts) {
    const w=(await WebAssembly.instantiate(wasmBytes)).instance.exports;
    const n=chart.notes[0];
    w.configure(chart.bpm,chart.offset);
    for(const [a,b] of chart.tempo)w.tempo(a,b);
    for(const [a,b] of chart.speed)w.speed(a,b);
    w.note(n.beat,n.lane,n.width);w.compile();
    const player=chartCamera(w,chart.camera);
    const ms=w.note_time(0);
    const pose=player.sample(ms), z=(w.note_z(0)-w.position(ms))*DEFAULT_SCROLL;
    assert(Math.abs(z)<1e-6);
    for(const world of [[-100,0,0],[laneX(n.lane),n.height*.75,z],[100,75,1000]]) {
      const actual=cameraProjection(pose,480,360).point(world), expected=matrixReference(pose,world);
      if(!expected)assert.equal(actual,null);
      else close(actual,expected);
    }
    assert.equal(player.sample(ms-10),pose);
    player.reset();
    close(player.sample(ms),pose);
  }
});

test('packed player serves imported modules and draws camera changes through playback and restart',async()=>{
  const {default:app}=await import('../dist/server/index.js');
  const path=name=>new Request('https://rustlaser.invalid/'+name);
  for(const asset of ['main.mjs','play-mod-layer.mjs','mod-renderer.mjs','camera-events.mjs','color-events.mjs','chart-guides.mjs','playfield.mjs','playback-clock.mjs']) {
    const response=await app.fetch(path(asset));
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/^text\/javascript/);
    assert.equal(await response.text(),readFileSync(new URL('../web/'+asset,import.meta.url),'utf8'));
  }
  const saved={};const set=(k,v)=>{saved[k]=globalThis[k];globalThis[k]=v;};
  const elements=new Map(), canvas=new Map();
  const documentEvents={};
  let time=0, next, field, sweep;
  function createElement(){
    return {handlers:{},style:{},dataset:{},children:[],value:'',hidden:false,
      addEventListener(ev,fn){this.handlers[ev]=fn;},
      append(...nodes){this.children.push(...nodes);},replaceChildren(...nodes){this.children=nodes;},
      setAttribute(){},removeAttribute(){},getAttribute(){return null;},focus(){},blur(){}};
  }
  function element(id){
    if(!elements.has(id))elements.set(id,createElement());
    return elements.get(id);
  }
  const pickFirst=async()=>{
    assert.equal(document.body.dataset.phase,'songs');
    element('pick-list').children[0].handlers.click();
    assert.equal(document.body.dataset.phase,'difficulty');
    await element('pick-list').children[0].handlers.click();
    assert.equal(document.body.dataset.phase,'playing');
  };
  Object.assign(element('canvas'),{clientHeight:360,clientWidth:480,getContext:()=>({
    fillRect(x,y,width,height){if(x===0&&y===0&&height===360){canvas.clear();field=this.fillStyle;sweep=null;}},arc(x,y,r){sweep={x,y,r,color:this.fillStyle};},beginPath(){},moveTo(x,y){canvas.set(canvas.size,[x,y]);},lineTo(){},rect(){},closePath(){},fill(){},stroke(){},fillText(){},save(){},restore(){},scale(){},
  })});
  const pads=Array.from({length:4},(_,i)=>Object.assign(element(`lane-${i}`),{
    classList:{toggle(){}},setPointerCapture(){},
  }));
  set('document',{getElementById:element,createElement,querySelectorAll:()=>pads,body:{dataset:{}},
    addEventListener(type,fn){(documentEvents[type]??=[]).push(fn);}});
  set('fetch',()=>app.fetch(path('rustlaser.wasm')));
  set('devicePixelRatio',1);set('addEventListener',()=>{});set('cancelAnimationFrame',()=>{next=null;});
  set('requestAnimationFrame',f=>{next=f;return 1;});
  // This instrumented Canvas checks geometry, not the separate entry veil.
  set('matchMedia',query=>({matches:query==='(prefers-reduced-motion: reduce)'}));
  set('ResizeObserver',class{observe(){}});
  set('window',{AudioContext:class{get currentTime(){return time;}async resume(){}}});
  try{
    const {mountGame}=await import('../web/app.mjs');
    await mountGame();
    const project=JSON.stringify({targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
      '#Camera test/120/0','*PLAY/01','cam/1/1/50/0/0/0/0/0','col/1/1/0/16711680/res','6/1/0/1/null',
    ]]}}]});
    await element('project').handlers.change({target:{files:[beatmapFixtureBlob('fixture.sb3',project)]}});
    assert.equal(document.body.dataset.phase,'songs');
    element('pick-list').children[0].handlers.click();
    element('pick-back').handlers.click();
    await pickFirst();
    assert.equal(element('title').textContent,'Camera test');
    const resting=canvas.get(0);
    assert.equal(document.body.dataset.phase,'playing');
    time=4.5;next(); // Beat 1 after the 4 s Re:LASER preroll: the event has not started at equality.
    close(canvas.get(0),resting);
    assert.equal(field,'#ffffff');
    time=4.75;next();assert.deepEqual(sweep,{x:240,y:750,r:600,color:'#000000'});
    time=5;next();assert.equal(field,'#000000'); // Beat 2: the camera is 50 units to the right.
    assert(Math.abs(canvas.get(0)[0]-resting[0])>20);
    element('stop').handlers.click();
    close(canvas.get(0),resting);
    assert.equal(document.body.dataset.phase,'difficulty');
    await element('pick-list').children[0].handlers.click();
    close(canvas.get(0),resting);
    assert.equal(document.body.dataset.phase,'playing');
    assert.equal(field,'#ffffff');
    await element('project').handlers.change({target:{files:[beatmapFixtureBlob('guides.sb3',{targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
      '#Guides/120/0','*PLAY/01','line/0/1/20/2','line/1/4/80/null','6/1/0/1/null',
    ]]}}]})]}});
    const fallbackSize=canvas.size;
    await pickFirst();
    assert.equal(element('title').textContent,'Guides');
    assert.equal(document.body.dataset.phase,'playing');
    time+=3.8; next(); // Sample 200 ms before beat zero (4 s Re:LASER preroll).
    assert(canvas.size < fallbackSize, 'authored guides replace the default rails');
    assert(canvas.size >= 5, 'draw the authored guide and four ground judgment segments');
    const start=canvas.get(0);
    time+=.5; next();
    assert.notDeepEqual(canvas.get(0),start, 'the guide moves with the WASM scroll clock');
    element('stop').handlers.click();
    assert.equal(canvas.size,fallbackSize);
    const chord=JSON.stringify({targets:[{isStage:true,lists:{chart:['譜面データ/charts',[
      '#Chord/120/0','*PLAY/01','2/1/0/1/null','2/1/0/1/null','2/2/0/1/null','2.08/1/0/1/null',
    ]]}}]});
    await element('project').handlers.change({target:{files:[beatmapFixtureBlob('chord.sb3',chord)]}});
    await pickFirst();
    const key=(type,code,repeat=false)=>documentEvents[type].forEach(fn=>fn({code,repeat,preventDefault(){}}));
    const pointer=(type,id)=>pads[1].handlers[type]({pointerId:id,preventDefault(){}});
    const startTime=time;
    time=startTime+5; // Beat 2 of the 120 BPM chart after the 4 s Re:LASER preroll.
    key('keydown','KeyD');pointer('pointerdown',29);pointer('pointerup',29);
    next();
    assert.equal(element('combo').textContent,'3 COMBO','keyboard and released touch share the frame');
    time=startTime+5.04;key('keydown','KeyD',true);next();
    assert.equal(element('combo').textContent,'3 COMBO','held key changes no later note');
    key('keyup','KeyD');key('keydown','KeyD');next();
    assert.equal(element('combo').textContent,'4 COMBO');
    key('keyup','KeyD');key('keydown','KeyD');
    element('stop').handlers.click();
    const restartTime=time;
    await element('pick-list').children[0].handlers.click();
    time=restartTime+5;next();
    assert.equal(element('combo').textContent,'','restart drops unprocessed presses');
  } finally {for(const [k,v] of Object.entries(saved)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}}
});

test('authored HUD remains on the 480x360 stage and flashes individual lane judgments',()=>{
  const projection=cameraProjection(HOME,800,360),calls=[];
  const glyphs=[];
  const ctx={stretch:1,save(){},scale(x){this.stretch=x},restore(){this.stretch=1;},
    fillText(value,x,y){calls.push({value,x:x*this.stretch,y,color:this.fillStyle,alpha:this.globalAlpha});},
    beginPath(){this.path=[];},rect(...row){this.path.push(row);},
    fill(){glyphs.push({rects:this.path,alpha:this.globalAlpha,color:this.fillStyle});}};

  const chart={title:'Kill the Night',difficulty:'Hard',offset:280};
  const hud={combo:3,points:3003,miss:1,far:0};
  const events=[{kind:1,at:1000,lane:1,height:40,color:'#fff'},
    {kind:4,at:1000,lane:4,height:0,color:'#fff'}];
  drawPlayHud(ctx,projection,800,360,chart,hud,events,1100,playHudColor('#9f240b'));
  const find=value=>calls.find(c=>c.value===value);
  // The right 46-unit gutter is reserved for the in-Canvas Pause button.
  assert.deepEqual(find('Kill the Night'),{value:'Kill the Night',x:584,y:15,color:'#000000',alpha:.3});
  assert.equal(find('Hard').y,30);
  close([find('3').x,find('3').y],projection.point([0,60,0]).slice(0,2));
  close([find('003003').x,find('003003').y],projection.point([0,37,0]).slice(0,2));
  // Original feedback: JUST is the authored lowercase string "just" in the
  // game's glyph font (pixel atlas in the browser), MISS is the authored
  // 16x16 costume mask, not a browser/3x5 approximation.
  assert.equal(find('JUST'),undefined,'no synthetic uppercase browser text');
  const justCall=find('just');
  assert.ok(justCall,'JUST uses the original lowercase string');
  assert.equal(justCall.alpha,.175);
  const [jx,jy,zoom]=projection.point([-75,40,0]);
  assert.ok(Math.abs(justCall.x-jx)<1&&Math.abs(justCall.y-jy)<1);
  assert.equal(FEEDBACK_TEXTS.join(','),',just,early,late');
  assert.equal(MISS_COSTUME_ROWS.length,16);
  assert.ok(MISS_COSTUME_ROWS.every(row=>row.length===16));
  const glyphsAfterLetters=glyphs.length;
  assert.equal(glyphsAfterLetters,1,'only the MISS costume uses rect fills in the fallback');
  const bounds=rects=>[Math.min(...rects.map(r=>r[0])),Math.min(...rects.map(r=>r[1])),
    Math.max(...rects.map(r=>r[0]+r[2])),Math.max(...rects.map(r=>r[1]+r[3]))];
  const [x,y,scale]=projection.point([75,5,100]),radius=9*scale;
  const rects=glyphs[0].rects;
  const [ml,mt,mr,mb]=bounds(rects);
  // The authored 16x16 miss costume spans the full projected square (its widest rows touch both edges).
  assert.ok(Math.abs((ml+mr)/2-x)<1e-6);
  assert.ok(Math.abs((mt+mb)/2-y)<1e-6);
  assert.ok(Math.abs((mr-ml)-18*scale)<1e-6,`${mr-ml}`);
  assert.ok(Math.abs((mb-mt)-18*scale)<1e-6);
  assert.equal(glyphs[0].alpha,.25);
  assert.equal(ctx.globalAlpha,1);
  calls.length=0;drawPlayHud(ctx,projection,800,360,chart,hud,events,1501,'#ffffff');
  assert.equal(find('JUST'),undefined);assert.equal(glyphs.length,1);
});

test('timing error bar maps early left, zero centre and late right at the Miss boundary',()=>{
  assert.equal(TIMING_BAR_MISS_MS,133);
  assert.equal(timingErrorFraction(0),.5);
  assert.ok(timingErrorFraction(-133)===0&&timingErrorFraction(133)===1);
  assert.ok(timingErrorFraction(-66.5)<.5&&Math.abs(timingErrorFraction(-66.5)-.25)<1e-9);
  assert.ok(timingErrorFraction(66.5)>.5&&Math.abs(timingErrorFraction(66.5)-.75)<1e-9);
  assert.equal(timingErrorFraction(-500),0);
  assert.equal(timingErrorFraction(500),1);
  assert.equal(timingErrorFraction(NaN),null);
  assert.equal(formatTimingErrorMs(-42.5),'-43ms');
  assert.equal(formatTimingErrorMs(18.4),'+18ms');
  assert.equal(formatTimingErrorMs(0),'0ms');
  assert.equal(formatTimingErrorMs(-0.2),'0ms');
  assert.equal(formatTimingErrorMs(NaN),'');
  const trace=[];
  let path=[];
  const ctx={save(){},restore(){},fillRect(...a){trace.push(['rect',this.fillStyle,this.globalAlpha,...a]);},
    fillText(t,x,y){trace.push(['text',t,this.fillStyle,this.globalAlpha,this.textAlign,x,y]);},
    beginPath(){path=[];},moveTo(x,y){path.push(['M',x,y]);},lineTo(x,y){path.push(['L',x,y]);},
    stroke(){trace.push(['stroke',this.strokeStyle,this.globalAlpha,this.lineWidth,...path]);},
    arc(x,y,r){trace.push(['arc',this.fillStyle,x,y,r]);},fill(){}};
  const {left,width,cx,y}=timingBarLayout(480,360);
  assert.equal(cx,240);
  // Colored zones: JUST green centre, FAR yellow, MISS red edges.
  assert.deepEqual(TIMING_COLORS,{just:'#4ade80',far:'#facc15',miss:'#ff5566'});
  const zones=timingZoneBands();
  assert.deepEqual(zones.map(z=>z.color),['#ff5566','#facc15','#4ade80','#facc15','#ff5566']);
  assert.ok(Math.abs(zones[1].from-timingErrorFraction(-100))<1e-9&&Math.abs(zones[2].from-timingErrorFraction(-66))<1e-9);
  drawTimingErrorBar(ctx,480,360,'#000000',{kind:2,ms:-66.5});
  const earlyX=left+width*.25;
  assert.ok(trace.some(r=>r[0]==='arc'&&Math.abs(r[2]-earlyX)<1e-9&&r[3]===y),JSON.stringify(trace));
  assert.ok(trace.some(r=>r[0]==='arc'&&r[1]==='#facc15'),'EARLY marker is yellow');
  assert.ok(trace.some(r=>r[0]==='stroke'&&r[1]==='#facc15'),'EARLY tick is yellow');
  assert.ok(trace.some(r=>r[0]==='text'&&r[1]==='EARLY'&&r[5]===left));
  assert.ok(trace.some(r=>r[0]==='text'&&r[1]==='LATE'&&r[4]==='right'&&Math.abs(r[5]-(left+width))<1e-9));
  assert.ok(trace.some(r=>r[0]==='text'&&r[1]==='-67ms'));
  // Zone bands were drawn with the three colors.
  assert.ok(trace.some(r=>r[0]==='rect'&&r[1]==='#4ade80'));
  assert.ok(trace.some(r=>r[0]==='rect'&&r[1]==='#ff5566'));
  trace.length=0;
  drawTimingErrorBar(ctx,480,360,'#ffffff',{kind:3,ms:66.5});
  assert.ok(trace.some(r=>r[0]==='arc'&&Math.abs(r[2]-(left+width*.75))<1e-9),'late marker is on the right');
  assert.ok(trace.some(r=>r[0]==='arc'&&r[1]==='#facc15'),'LATE marker is yellow');
  assert.ok(trace.some(r=>r[0]==='text'&&r[1]==='+67ms'));
  trace.length=0;
  drawTimingErrorBar(ctx,480,360,'#000000',{kind:1,ms:0});
  assert.ok(trace.some(r=>r[0]==='arc'&&Math.abs(r[2]-cx)<1e-9),'zero error sits at the centre');
  assert.ok(trace.some(r=>r[0]==='arc'&&r[1]==='#4ade80'),'JUST marker is green');
  assert.ok(trace.some(r=>r[0]==='stroke'&&r[1]==='#4ade80'),'JUST tick is green');
  trace.length=0;
  drawTimingErrorBar(ctx,480,360,'#000000',null);
  assert.equal(trace.filter(r=>r[0]==='arc').length,0);
  assert.ok(trace.some(r=>r[0]==='text'&&r[1]==='EARLY'));

  // Tick history: recent inputs remain as colored lines and fade over the
  // lifetime; MISS is a red tick at the boundary/bound direction labels MISS.
  const ticks=[];
  assert.equal(addTimingTick(ticks,{kind:1,errorMs:0,at:500,source:1}),true);
  assert.equal(addTimingTick(ticks,{kind:2,errorMs:-80,at:900,source:1}),true);
  assert.equal(addTimingTick(ticks,{kind:4,errorMs:200,at:1200,source:4}),true);
  assert.equal(addTimingTick(ticks,{kind:1,errorMs:0,at:1200,source:2}),false,'held Long completion is excluded');
  assert.equal(addTimingTick(ticks,{kind:4,errorMs:-300,at:1200,source:3}),false,'Long target miss is excluded');
  assert.equal(addTimingTick(ticks,{kind:1,errorMs:0,at:1200,source:9}),false);
  assert.equal(ticks.length,3);
  assert.equal(timingBarRecordsJudgment(1),true);
  assert.equal(timingBarRecordsJudgment(4),true);
  assert.equal(timingBarRecordsJudgment(2),false);
  assert.equal(timingBarRecordsJudgment(3),false);
  assert.equal(timingTickColor(1),TIMING_COLORS.just);
  assert.equal(timingTickColor(2),TIMING_COLORS.far);
  assert.equal(timingTickColor(3),TIMING_COLORS.far);
  assert.equal(timingTickColor(4),TIMING_COLORS.miss);
  trace.length=0;
  drawTimingErrorBar(ctx,480,360,'#000000',null,{ticks,nowMs:1300});
  const lines=trace.filter(r=>r[0]==='stroke');
  assert.equal(lines.length,3,'all three recent ticks are drawn');
  assert.deepEqual(lines.map(r=>r[1]),['#4ade80','#facc15','#ff5566']);
  // Newest tick (age 100 ms) is brightest; oldest (age 800 ms) has faded.
  const byStyle=Object.fromEntries(lines.map(r=>[r[1],r[2]]));
  assert.ok(Math.abs(byStyle['#4ade80']-(1-800/TIMING_TICK_LIFETIME_MS))<1e-9);
  assert.ok(Math.abs(byStyle['#ff5566']-(1-100/TIMING_TICK_LIFETIME_MS))<1e-9);
  assert.ok(trace.some(r=>r[0]==='text'&&r[1]==='MISS'),'newest red miss reads MISS');
  // Timeout miss error >= +133 ms clamps to the right end of the bar.
  assert.equal(ticks[2].fraction,1);
  trace.length=0;
  drawTimingErrorBar(ctx,480,360,'#000000',null,{ticks,nowMs:2500});
  assert.equal(trace.filter(r=>r[0]==='stroke').length,2,'the first tick (age 2000 ms) has disappeared');
  trace.length=0;
  drawTimingErrorBar(ctx,480,360,'#000000',null,{ticks,nowMs:3500});
  assert.equal(trace.filter(r=>r[0]==='stroke').length,0);
  // Timing bar preference is off by default and persists '1'/'0'.
  const store=new Map();
  const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))};
  assert.equal(TIMING_BAR_PREF_KEY,'rustlaser-timing-bar-display');
  assert.equal(readTimingBarPreference(storage),false);
  writeTimingBarPreference(storage,true);
  assert.equal(storage.getItem(TIMING_BAR_PREF_KEY),'1');
  assert.equal(readTimingBarPreference(storage),true);
  writeTimingBarPreference(storage,false);
  assert.equal(readTimingBarPreference(storage),false);
});

test('play HUD shows Just% only when requested at the right column',()=>{
  const projection=cameraProjection(HOME,480,360),calls=[];
  const ctx={fillText(value,x,y){calls.push({value,x,y,alpha:this.globalAlpha});},
    save(){},restore(){},scale(){},beginPath(){},rect(){},fill(){}};
  const chart={title:'T',difficulty:'D',offset:0},hud={combo:0,points:0,miss:0,far:0};
  drawPlayHud(ctx,projection,480,360,chart,hud,[],0,'#000000');
  assert.equal(calls.some(c=>String(c.value).startsWith('Just%')),false);
  calls.length=0;
  drawPlayHud(ctx,projection,480,360,chart,hud,[],0,'#000000',undefined,undefined,{justPercent:99.5});
  const line=calls.find(c=>String(c.value).startsWith('Just%'));
  assert.equal(line.value,'Just% 99.50%');
  assert.equal(line.y,45);
  calls.length=0;
  drawPlayHud(ctx,projection,480,360,chart,hud,[],0,'#000000',undefined,undefined,{justPercent:null});
  assert.equal(calls.find(c=>String(c.value).startsWith('Just%')).value,'Just% --');
});

test('judgment projection preserves JUST rise and EARLY/LATE depth, tracking and fades',()=>{
  const projection=cameraProjection([7,95,-220,9,-13,5],800,600);
  const at=1240,lane=3.5,height=60;
  for (const kind of [1,2,3]) {
    const e={kind,at,lane,height};
    const life=kind===1?200:500;
    assert.equal(projectJudgmentFeedback(projection,e,at-1),null);
    for (const fraction of [0,.5,1]) {
      const world=kind===1?[50,50+10*fraction,0]:[50,50,500*fraction];
      const [x,y,scale]=projection.point(world);
      const p=projectJudgmentFeedback(projection,e,at+life*fraction);
      close([p.x,p.y,p.size,p.advance,p.alpha],[x,y,18*scale,9*scale,.3-.25*fraction]);
    }
    assert.equal(projectJudgmentFeedback(projection,e,at+life+1),null);
  }
  assert.equal(projectJudgmentFeedback(cameraProjection([0,0,100,0,0,0],480,360),{kind:1,at,lane,height},at),null);
});

test('original hit effects keep their individual lifetimes and the same centered tracking', {skip:!process.env.RELASER_REFERENCE},()=>{
  const p=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const b=p.targets.find(x=>x.name==='main').blocks;
  const inputs=(proc,keys)=>keys.map(k=>b[proc].inputs[k][1][1]);
  assert.deepEqual(inputs('pR',['xu','vu','bu','nu','mu','Wu','Eu','Ru']),['just','200','0','60','70','0','60','95']);
  assert.deepEqual(inputs('mo',['vu','bu','nu','mu','Wu','Eu','Ru']),['500','0','60','70','500','60','95']);
  assert.equal(b['a+b'].inputs.NUM2[1][1],'5');
  assert.equal(b['a+d'].inputs.NUM2[1][1],'15');
  assert.equal(b.aMH.inputs.NUM1[1][1],'0.15');
  assert.equal(b['c|'].inputs.s[1][1],'CC');
});

test('WASM exposes every simultaneous judgment without retaining old feedback',async()=>{
  const w=(await WebAssembly.instantiate(wasmBytes)).instance.exports;
  w.configure(120,0);
  w.note(1,1,1);w.note(1,2,1);w.note(1,4,1);w.compile();
  w.judge_frame(500,3,3);
  assert.equal(w.judgment_count(),2);
  assert.deepEqual([0,1].map(i=>[w.judgment_note(i),w.judgment_kind(i)]),[[0,1],[1,1]]);
  w.judge_frame(700,0,0);
  assert.deepEqual([w.judgment_count(),w.judgment_note(0),w.judgment_kind(0)],[1,2,4]);
  w.judge_frame(720,0,0);assert.equal(w.judgment_count(),0);
  w.reset();assert.equal(w.judgment_count(),0);
});

test('one missed head draws one glyph even with multiple separately scored links',async()=>{
  const w=(await WebAssembly.instantiate(wasmBytes)).instance.exports;
  w.configure(120,0);
  w.note(2,1,1);w.note(4,3,1);w.note(5,4,1);
  w.mark_head(0);w.link(0,1);w.link(0,2);w.compile();
  w.judge_frame(1140,0,0);
  assert.equal(w.stat(2),3);
  assert.equal(w.feedback_count(),1);
  assert.deepEqual([w.feedback_kind(0),w.feedback_from(0),w.feedback_to(0),w.feedback_fraction(0)],[4,0,0,0]);
  w.judge_frame(1160,0,0);
  assert.equal(w.feedback_count(),0);
  w.reset();assert.equal(w.feedback_count(),0);
});

test('a broken moving link draws its glyph at the lane and height under the judgment line',async()=>{
  const w=(await WebAssembly.instantiate(wasmBytes)).instance.exports;
  w.configure(120,0);
  w.note(2,1,1);w.note(4,3,1);
  w.mark_head(0);w.link(0,1);w.compile();
  w.judge_frame(1000,1,1);
  assert.deepEqual([w.feedback_count(),w.feedback_kind(0)],[1,1]);
  w.judge_frame(1230,0,0);
  assert.equal(w.stat(2),1);
  assert.deepEqual([w.feedback_count(),w.feedback_from(0),w.feedback_to(0)],[1,0,1]);
  assert(Math.abs(w.feedback_fraction(0)-.23)<1e-6);
  const projection=cameraProjection(HOME,800,600);
  const e={lane:1.46,height:23,at:1230};
  const start=projectMissFeedback(projection,e,1230), end=projectMissFeedback(projection,e,1730);
  close([start.x,start.y],projection.point([laneX(1.46),22.25,0]).slice(0,2));
  assert.equal(start.alpha,.3);assert(Math.abs(end.alpha-.05)<1e-12);
  assert.ok(end.size<start.size);
  assert.equal(projectMissFeedback(projection,e,1731),null);
});

test('original MISS renderer uses 500 ms depth motion and a constant glyph size', {skip:!process.env.RELASER_REFERENCE},()=>{
  const p=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const b=p.targets.find(x=>x.name==='main').blocks;
  const values=keys=>keys.map(k=>b.pQ.inputs[k][1][1]);
  assert.deepEqual(values(['xu','vu','bu','nu','mu','Wu','Eu','Ru']),[':miss:','500','0','60','70','500','60','95']);
  assert.equal(b.aNr.inputs.NUM2[1][1],'3.75');
  assert.equal(b['bWX'].fields.LIST[0],'@drawTEXT');
  assert.equal(b['c|'].inputs.d[1][1],'1');
});

test('public Scratch frames preserve MISS events and projected renderer commands', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/kill-the-night-miss-effects.json',import.meta.url),'utf8'));
  const orig=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const chart=parseProject(orig).charts.find(c=>c.title.toLowerCase()===fixture.song.toLowerCase()
    &&c.difficulty.toLowerCase()===fixture.difficulty.toLowerCase());
  const w=(await WebAssembly.instantiate(wasmBytes)).instance.exports;
  w.configure(chart.bpm,chart.offset);
  for(const x of chart.tempo)w.tempo(...x);
  for(const x of chart.speed)w.speed(...x);
  chart.notes.forEach((n,i)=>{w.note(n.beat,n.lane,n.width);if(n.links.length)w.mark_head(i);});
  for(const x of chart.edges)w.link(...x);
  w.compile();
  for(const run of fixture.runs){
    w.reset();
    let next=0,visible=[];
    for(const ms of run.frames){
      w.judge_frame(ms+chart.offset,0,0);
      for(let i=0;i<w.feedback_count();i++){
        assert.equal(w.feedback_kind(i),4);
        const a=chart.notes[w.feedback_from(i)],b=chart.notes[w.feedback_to(i)],f=w.feedback_fraction(i);
        visible.push([ms,laneX(a.lane+(b.lane-a.lane)*f),(a.height+(b.height-a.height)*f)*.75+5]);
      }
      visible=visible.filter(([at])=>ms-at<=500);
      if(run.snapshots[next]?.[0]!==ms)continue;
      const [,expected,camera,renderRows]=run.snapshots[next++];
      assert.equal(visible.length,expected.length,`chart time ${ms}`);
      visible.forEach((row,i)=>close(row,expected[i]));
      if(renderRows){
        const projection=cameraProjection(camera,480,360);
        const actual=visible.map(([at,x,y])=>projectMissFeedback(projection,{
          at,lane:(x+125)/50,height:(y-5)/.75,
        },ms)).filter(Boolean).map(p=>[1,p.x-240,180-p.y,p.size/.3,100*(1-p.alpha)]);
        assert.equal(actual.length,renderRows.length,`rendered marks at ${ms}`);
        actual.forEach((row,i)=>close(row,renderRows[i]));
      }
    }
    assert.equal(next,run.snapshots.length);
  }
});

test('public Scratch hit-effect rows match the WASM judgments and playfield camera', {skip:!process.env.RELASER_REFERENCE},async()=>{
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/kill-the-night-hit-effects.json',import.meta.url),'utf8'));
  const original=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const chart=parseProject(original).charts.find(c=>`${c.title} / ${c.difficulty}`.toLowerCase()===fixture.chart.toLowerCase());
  const w=(await WebAssembly.instantiate(wasmBytes)).instance.exports;
  w.configure(chart.bpm,chart.offset);
  for(const row of chart.tempo)w.tempo(...row);
  for(const row of chart.speed)w.speed(...row);
  chart.notes.forEach((n,i)=>{w.note(n.beat,n.lane,n.width);if(n.links.length)w.mark_head(i);});
  for(const row of chart.edges)w.link(...row);
  w.compile();
  const names=['','just','early','late'];
  for(const run of fixture.runs){
    w.reset();
    let events=[],next=0;
    for(const [ms,mask] of run.frames){
      w.judge_frame(ms+chart.offset,mask,mask);
      for(let i=0;i<w.feedback_count();i++){
        const kind=w.feedback_kind(i);
        if(!names[kind])continue;
        const a=chart.notes[w.feedback_from(i)],b=chart.notes[w.feedback_to(i)],f=w.feedback_fraction(i);
        events.push({kind,at:ms,lane:a.lane+(b.lane-a.lane)*f,height:a.height+(b.height-a.height)*f});
      }
      events=events.filter(e=>ms-e.at<=(e.kind===1?200:500));
      if(run.samples[next]?.[0]!==ms)continue;
      const [,camera,rows]=run.samples[next++];
      const projection=cameraProjection(camera,480,360);
      const candidates=events.flatMap(e=>{
        const p=projectJudgmentFeedback(projection,e,ms);
        return p?[[names[e.kind],p.x-240,180-p.y,p.size/.3,100*(1-p.alpha)]]:[];
      });
      for(const [label,...expected] of rows){
        const row=candidates.find(([name,x,y])=>name===label&&Math.abs(x-expected[0])<1e-7&&Math.abs(y-expected[1])<1e-7);
        assert.ok(row,`${run.name} ${ms}ms has ${label}`);
        close(row.slice(1),expected);
        candidates.splice(candidates.indexOf(row),1);
      }
    }
    assert.equal(next,run.samples.length);
  }
});
