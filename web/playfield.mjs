import {drawStageText,setStageTextMode} from './glyph-stage.mjs';
import {drawOriginalArt} from './original-art.mjs';
import {formatJustPercent,JUST_PERCENT_MISS_MS} from './just-percent.mjs';
// Re:LASER's Scratch stage uses a 480x360 logical viewport and a 400 focal
// length. World units are independent of the browser's device pixel ratio.
const radians = degrees => (degrees % 360) * Math.PI / 180;
// PLAYER.option.speed is assigned from main's OPTION.speed on entering play.
export const LANE_START=-100, LANE_END=1000, DEFAULT_SCROLL=4*.35;
export const MIN_SCROLL_SPEED=1, MAX_SCROLL_SPEED=9, SCROLL_SPEED_STEP=.1;
export function normalizeScrollSpeed(value){
 const numeric=value==null||String(value).trim()===''?4:Number(value);
 const finite=Number.isFinite(numeric)?numeric:4;
 return Math.round(Math.min(MAX_SCROLL_SPEED,Math.max(MIN_SCROLL_SPEED,finite))*10)/10;
}
export const laneX = lane => -125 + lane*50;
export const NOTE_HALF_DEPTH=6;
const snapAuthoredDepth=z=>Math.abs(z)<.001?0:z;
// PLAYER.drawNotesList: vz snaps near zero, then vB / vF gate both inclusive bounds;
// f= additionally clips a linked note face at the judgement line.
export function authoredNoteDepth(z,linked){
 const depth=snapAuthoredDepth(z);
 return Number.isFinite(depth)&&depth>=LANE_START&&depth<=LANE_END&&(!linked||depth>=0)?depth:null;
}
export const noteEdges = (lane, width) => [laneX(lane)-width*25+3, laneX(lane)+width*25-3];

export function stageCameraTransform([x,y,z,rx,ry,rz]) {
  const a=radians(rx), b=radians(-ry), c=radians(rz);
  const A=Math.cos(a), U=Math.sin(a), B=Math.cos(b), V=Math.sin(b), C=Math.cos(c), W=Math.sin(c);
  // Apply Rz * Rx(-ry) * Ry(rx) * T(-position), right to left.
  return ([px,py,pz])=>{
    const dx=px-x, dy=py-y, dz=pz-z;
    const u=A*dx-U*dz, v=dy, w=U*dx+A*dz;
    const k=B*v+V*w;
    return [C*u+W*k,-W*u+C*k,-V*v+B*w];
  };
}

const near=1;
export function clipStageCameraSegment(a,b) {
  if(!a.every(Number.isFinite)||!b.every(Number.isFinite)||a[2]<near&&b[2]<near)return null;
  const clip=(from,to)=>{
    const f=(near-from[2])/(to[2]-from[2]);
    return [from[0]+(to[0]-from[0])*f,from[1]+(to[1]-from[1])*f,near];
  };
  if(a[2]<near)a=clip(a,b);
  if(b[2]<near)b=clip(b,a);
  return [a,b];
}

export function cameraProjection(camera, width, height, lens) {
  const toCamera=stageCameraTransform(camera);
  const scale=Math.min(width/480,height/360), focal=400;
  // The Mod lens (3D.camera items 7-9: screen X offset, screen Y offset,
  // zoom) is a visual-only overlay on the projection: it shifts and zooms
  // the projected notes and lanes, and never touches the camera axes.
  const zoom=lens&&Number.isFinite(lens[2])&&lens[2]>0?lens[2]:1;
  const offsetX=lens&&Number.isFinite(lens[0])?lens[0]:0;
  const offsetY=lens&&Number.isFinite(lens[1])?lens[1]:0;
  const pixel=([px,py,pz])=>{
    const factor=focal*scale*zoom/pz;
    return [width/2+px*factor+offsetX*scale,height/2-py*factor-offsetY*scale,factor];
  };
  const segment=(p,q)=>clipStageCameraSegment(toCamera(p),toCamera(q))?.map(pixel)??null;
  const polygon=points=>{
    const ring=points.map(toCamera), result=[];
    if(!ring.every(q=>q.every(Number.isFinite)))return result;
    for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length],visible=a[2]>=near;
      if(visible)result.push(pixel(a));
      if(visible!==(b[2]>=near)){
        const clipped=clipStageCameraSegment(a,b);
        if(clipped)result.push(pixel(clipped[visible?1:0]));
      }
    }
    return result;
  };
  return {toCamera,segment,polygon,centerX:width/2,centerY:height/2,point:p=>{const q=toCamera(p);return q[2]>=near?pixel(q):null;}};
}

// Reproduce the original tapered drawLINE as a series of round pen strokes.
// A wider end that contains the smaller circle needs only the final dot.
export function spatialLineStrokes(first,second) {
  let [x1,y1,w1]=first, [x2,y2,w2]=second;
  if(w1>w2) {
    [x1,x2]=[x2,x1]; [y1,y2]=[y2,y1]; [w1,w2]=[w2,w1];
  }
  if(w2<.1)return [];
  w1=Math.max(.1,w1);
  const start=[x1,y1], finish=[x2,y2];
  if(w1===w2)return [[start,finish,w1]];
  const dx=x2-x1, dy=y2-y1, dw=w2-w1, squared=4*(dx*dx+dy*dy);
  const strokes=[];
  const stretch=2/(1-dw/Math.sqrt(squared));
  if(stretch>1) {
    const root=Math.sqrt(Math.max(0,squared-dw*dw));
    const leftX=(dx*dw-dy*root)/squared, leftY=(dx*root+dy*dw)/squared;
    const rightX=(dx*dw+dy*root)/squared, rightY=(dx*root-dy*dw)/squared;
    const spanX=dx/dw, spanY=dy/dw;
    const pass=(width,reach)=>{
      const old=width-w1, difference=reach-old;
      const a=[x1+spanX*reach-leftX*difference,y1+spanY*reach-leftY*difference];
      const b=[x1+spanX*old,y1+spanY*old];
      const c=[x1+spanX*reach-rightX*difference,y1+spanY*reach+rightY*difference];
      strokes.push([a,b,width],[b,c,width]);
    };
    let width=w1;
    // At least doubles per pass. This also bounds operations for extreme inputs.
    for(let i=0;i<64&&width*stretch<=w2;i++) {
      pass(width,width*stretch-w1);
      width*=stretch;
    }
    pass(width,w2-w1);
  }
  strokes.push([finish,finish,w2]);
  return strokes;
}

// The normal-note producer emits the shadow and face on different layers.
// Coordinates are logical world units. The visitor receives authored edge
// order, which differs between the ground shadow and the face.
export function visitAuthoredNote({lane,width,height}, depth, shadow, visit) {
  if(shadow&&!(height>0))return;
  const [left,right]=noteEdges(lane,width), y=shadow?0:height*.75;
  const ln=[left,y,depth-NOTE_HALF_DEPTH], lf=[left,y,depth+NOTE_HALF_DEPTH];
  const rn=[right,y,depth-NOTE_HALF_DEPTH], rf=[right,y,depth+NOTE_HALF_DEPTH];
  const thin=Math.abs(width-.12)<1e-6;
  if(shadow){
    visit(rn,rf);
    if(!thin){visit(ln,rn);visit(lf,rf);visit(ln,lf);}
  } else {
    visit(ln,lf);
    if(!thin){visit(lf,rf);visit(rn,rf);visit(ln,rn);}
  }
}

// PLAYER.drawNotesList first rejects the source outside vB/vF. Its bS/vU
// additionally excludes the exact far endpoint for pending links. BA in
// PLAYER.drawLong then drops spans with no intersection at/above the hit line.
export function compileDrawableLinks(edges,records) {
  return edges.map(([from,to],link)=>({link,source:records[from].z,end:Math.max(records[from].z,records[to].z)}))
    .sort((a,b)=>a.source-b.source);
}

function lowerLinkBound(rows,key,threshold){
  let lo=0,hi=rows.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(rows[mid][key]<threshold)lo=mid+1;else hi=mid;}
  return lo;
}

export function visitDrawableLinks(wasm,rows,base,scroll,visit) {
  const back=base+LANE_START/scroll,stop=base+LANE_END/scroll;
  const lo=lowerLinkBound(rows,'source',back),hi=lowerLinkBound(rows,'source',stop);
  const seen=new Set();
  const add=link=>{
    if(seen.has(link))return;
    seen.add(link);
    if(!wasm.link_done(link))visit(link);
  };
  for(let i=hi-1;i>=lo;i--)if(snapAuthoredDepth((rows[i].end-base)*scroll)>=0)add(rows[i].link);
  // PLAYER.drawLongList is separate: active holds do not inherit bS/vU.
  const count=wasm.active_link_count();
  for(let i=0;i<count;i++)add(wasm.active_link_index(i));
}

// Clip the visible span without reordering the authored endpoints. The
// original renderer uses endpoint 1 for the near cap and endpoint 2 for the
// far cap, including when the chart points back to an earlier note.
export function visitAuthoredLink(first, firstZ, second, secondZ, shadow, visit) {
  const a=snapAuthoredDepth(firstZ),b=snapAuthoredDepth(secondZ);
  const near=Math.min(a,b), far=Math.max(a,b);
  if(far<0||near>LANE_END||shadow&&!(first.height>0||second.height>0))return;
  const cross=(p,z,q,other)=>{
    const depth=Math.max(0,Math.min(LANE_END,z));
    const t=depth===z?0:(depth-z)/(other-z);
    const mix=name=>p[name]+t*(q[name]-p[name]);
    const [left,right]=noteEdges(mix('lane'),mix('width'));
    const y=shadow?0:mix('height')*.75;
    return [[left,y,depth],[right,y,depth]];
  };
  const [p1,p2]=cross(first,a,second,b), [q1,q2]=cross(second,b,first,a);
  visit(p1,q1);
  if(Math.abs(first.width-.12)<1e-6&&Math.abs(second.width-.12)<1e-6)return;
  visit(p2,q2);
  if(!shadow&&near<0&&far>0)visit([p1[0],p1[1],0],[p2[0],p2[1],0]);
  if(near<LANE_END&&far>LANE_END)visit([q1[0],q1[1],LANE_END],[q2[0],q2[1],LANE_END]);
}

export function projectNotePen(projection,unit,from,to) {
  const segment=projection.segment(from,to);
  if(!segment||!(unit>0))return [];
  // Pen is measured in stage units. Apply its original size limits before
  // multiplying by the canvas backing scale (including device-pixel ratio).
  return spatialLineStrokes(...segment.map(([x,y,depthScale])=>
    [(x-projection.centerX)/unit,(projection.centerY-y)/unit,3*depthScale/unit]));
}

export function paintNotePen(ctx,projection,unit,from,to) {
  for(const [[x,y],[u,v],width] of projectNotePen(projection,unit,from,to)){
    const px=projection.centerX+x*unit, py=projection.centerY-y*unit;
    const qx=projection.centerX+u*unit, qy=projection.centerY-v*unit;
    const radius=Math.min(1200,Math.max(1,width))*unit/2;
    ctx.beginPath();
    if(x===u&&y===v){ctx.arc(px,py,radius,0,2*Math.PI);ctx.fill();}
    else {ctx.lineWidth=2*radius;ctx.moveTo(px,py);ctx.lineTo(qx,qy);ctx.stroke();}
  }
}

// How far below the screen's top edge a very high note's arrival indicator
// is clamped, in stage units (multiplied by the canvas scale where used).
// A note floated high enough that its arrival (depth 0) projects above the
// screen would otherwise have no visible arrival and no tappable position
// at all; clamping it to the top edge keeps both. The pick (note-touch.mjs)
// tests a tap against this same clamped point, so display and pick agree.
export const ARRIVAL_CLAMP_STAGE=6;

export function paintNotePenClamped(ctx,projection,unit,from,to) {
  const minY=ARRIVAL_CLAMP_STAGE*unit;
  for(const [[x,y],[u,v],width] of projectNotePen(projection,unit,from,to)){
    const px=projection.centerX+x*unit, py=Math.max(minY,projection.centerY-y*unit);
    const qx=projection.centerX+u*unit, qy=Math.max(minY,projection.centerY-v*unit);
    const radius=Math.min(1200,Math.max(1,width))*unit/2;
    ctx.beginPath();
    if(x===u&&y===v){ctx.arc(px,py,radius,0,2*Math.PI);ctx.fill();}
    else {ctx.lineWidth=2*radius;ctx.moveTo(px,py);ctx.lineTo(qx,qy);ctx.stroke();}
  }
}

// Scratch's static HUD uses stage coordinates; combo and score sit in a
// fixed top-left HUD column, while judgment feedback is attached to world
// space and moves with the chart camera.
export const formatScore = n => String(n).padStart(6,'0');
export const judgmentLife = kind => kind===1 ? 200 : 500;
export function playHudColor(background) {
  const c=background?.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i);
  return c && c.slice(1).some(x=>parseInt(x,16)>128) ? '#000000' : '#ffffff';
}

export function projectJudgmentFeedback(projection,e,t) {
  const fraction=(t-e.at)/judgmentLife(e.kind);
  if(fraction<0||fraction>1)return null;
  const just=e.kind===1;
  const point=projection.point([
    laneX(e.lane),e.height*.75+5+(just?10*fraction:0),just?0:500*fraction
  ]);
  if(!point)return null;
  const [x,y,scale]=point;
  // The stage projects the 60% text size before applying its glyph size
  // (8 units at 375%) and default tracking (0.15 per percent).
  return {x,y,size:18*scale,advance:9*scale,alpha:.3-.25*fraction};
}

// Retain the geometry-only API used by the miss parity tests.
export function projectMissFeedback(projection,e,t) {
  const p=projectJudgmentFeedback(projection,{...e,kind:4},t);
  return p && {x:p.x,y:p.y,size:p.size,alpha:p.alpha};
}

// Original Re:LASER judgement feedback (PLAYER.hanteiText.add / addeffect.far):
// - JUST / EARLY / LATE pass the lowercase strings "just", "early", "late"
//   to easyRenderer.text and draw them with the game's authored glyph costumes
//   (the same pixel font as the HUD: lowercase and uppercase costumes share
//   the same bitmap). Glyph cells are 6/16 of the MISS costume height and the
//   authored tracking advances one cell by 4/3.
// - MISS passes ":miss:" which selects the original `miss` costume (tapered
//   16x16 X, asset 7b10185740b0d1bf16a64d5ed7ddb554.png), tinted and faded
//   like the other feedback. It is not a procedural cross.
export const MISS_COSTUME_ROWS = [
  '  #          #  ',
  ' ###        ### ',
  '#####      #####',
  ' #####    ##### ',
  '  #####  #####  ',
  '   ##########   ',
  '    ########    ',
  '     ######     ',
  '     ######     ',
  '    ########    ',
  '   ##########   ',
  '  #####  #####  ',
  ' #####    ##### ',
  '#####      #####',
  ' ###        ### ',
  '  #          #  ',
];
export const MISS_GLYPH_RUNS = (() => {
  const runs=[];
  MISS_COSTUME_ROWS.forEach((row,index)=>{
    for(let from=0;from<row.length;){
      if(row[from]!=='#'){from++;continue;}
      let to=from+1;while(to<row.length&&row[to]==='#')to++;
      runs.push([index,from,to-from]);from=to;
    }
  });
  return runs;
})();
export const FEEDBACK_TEXTS = ['', 'just', 'early', 'late'];
function drawMissCostumeMask(ctx,p,color) {
  const cell=p.size/16, left=p.x-p.size/2, top=p.y-p.size/2;
  ctx.save();
  ctx.fillStyle=color;ctx.globalAlpha=p.alpha;
  ctx.beginPath();
  for(const [row,from,length] of MISS_GLYPH_RUNS)ctx.rect(left+from*cell,top+row*cell,length*cell,cell);
  ctx.fill();
  ctx.restore();
}
export function drawFeedbackGlyph(ctx,p,kind,color) {
  if(kind===4){
    // Original miss.png is 16x16; drawOriginalArt scales by size/200.
    if(!drawOriginalArt(ctx,'miss',p.x,p.y,p.size*12.5,{color,alpha:p.alpha}))drawMissCostumeMask(ctx,p,color);
    return;
  }
  const word=typeof p.label==='string'&&p.label?p.label:FEEDBACK_TEXTS[kind];
  if(!word)return;
  ctx.save();
  ctx.globalAlpha=p.alpha;
  drawStageText(ctx,word,p.x,p.y,p.advance,Infinity,'center',color);
  ctx.restore();
}

// The original flashes the lane keys during the final second of the lead-in.
export function showLeadInKeys(chartMs) {
  return chartMs < -1000 || (chartMs < 0 && ((chartMs % 200) + 200) % 200 < 100);
}

export function drawPlayHud(ctx, projection, w, h, chart, hud, effects, t, color, input, mode, status, options={}) {
  const scale=Math.min(w/480,h/360);
  setStageTextMode(ctx,mode);
  const safe=options.safe??{};
  const hudOpts=options.hud??{};
  // The title, difficulty and optional Just% column sit flush against the
  // right edge: the in-Canvas Pause button moved below the top-left back
  // button, so no right gutter is reserved for it any more. 4:3 keeps the
  // authored centered stage; Full anchors the same rows to the real viewport
  // edges with the safe-area insets instead of the centered 4:3 box.
  const right=mode==='native'?w-(Number.isFinite(safe.right)?safe.right:0):w/2+240*scale;
  const limit=339*scale;
  const top=mode==='native'?(Number.isFinite(safe.top)?safe.top:0)+4*scale:h/2-180*scale;
  const text=(value,x,y,size,alpha=.3,limit,authoredStretch=1)=>{
    const stretch=mode==='native'?1:authoredStretch;
    if(typeof ctx.drawImage==='function'&&typeof ctx.translate==='function'){
      ctx.save();ctx.globalAlpha=alpha;
      if(stretch!==1)ctx.scale(stretch,1);
      drawStageText(ctx,value,x/stretch,y,Math.min(size,48*scale),limit?limit/stretch:Infinity,ctx.textAlign,color);
      ctx.restore();
      return;
    }
    ctx.font=`900 ${Math.min(size,48*scale)}px ui-monospace,monospace`;
    ctx.globalAlpha=alpha;
    if(stretch!==1){ctx.save();ctx.scale(stretch,1);}
    if(limit)ctx.fillText(value,x/stretch,y,limit/stretch);
    else ctx.fillText(value,x/stretch,y);
    if(stretch!==1)ctx.restore();
  };
  ctx.fillStyle=color;ctx.textBaseline='middle';ctx.textAlign='right';
  if(hudOpts.titleDifficulty!==false){
    text(chart.title,right,top+15*scale,15*scale,.3,limit,1.55);
    text(chart.difficulty,right,top+30*scale,14*scale,.3,limit,1.55);
  }
  if(status&&hudOpts.justPercent!==false)text('Just% '+formatJustPercent(status.justPercent),right,top+45*scale,11*scale,.3,limit,1.55);
  ctx.textAlign='center';
  // Combo, score, FC and AJ are drawn at the original's projected world
  // points [0,60,0] / [0,37,0] (project.json PLAYER.drawLanes, SHA
  // 7eff6921…b2b68): centred on the stage at the home camera — combo
  // (240,210), score (240,250) on the 480x360 stage — and they ride the
  // chart camera like the notes do. A fixed top-left column (5cb0e7b) was
  // wrong: the original has no fixed HUD column. FC/AJ sit at the same
  // projected height as the score, offset by z*(30+r6) either side, with
  // r6=4 once the score passes 6 digits, so the offsets use the same live
  // projected factor z as the score itself.
  const combo=projection.point([0,60,0]), score=projection.point([0,37,0]);
  if(hudOpts.scoreCombo!==false){
    if(combo)text(String(hud.combo),combo[0],combo[1],19*combo[2],.3,undefined,1.45);
    if(score){
      const [x,y,z]=score, value=formatScore(hud.points), previous=t-chart.offset<-700;
      const edge=z*(value.length>6 ? 34 : 30);
      text(value,x,y,6.5*z,.3,undefined,1.95);
      if(!hud.miss){
        text(previous?'FC':'·',x-edge,y,(previous?3:5.5)*z);
        if(!hud.far)text(previous?'AJ':'·',x+edge,y,(previous?3:5.5)*z);
      }
    }
  }
  if(input && hudOpts.keyGuide!==false && showLeadInKeys(t-chart.offset)){
    for(let i=0;i<input.labels.length;i++){
      const p=projection.point([laneX(i+1),15,0]);
      if(p)text(input.labels[i],p[0],p[1],17*p[2],(input.mask>>i&1) ? .5 : .3,undefined,1.32);
    }
  }
  for(const e of effects){
    if(!Number.isInteger(e.kind)||e.kind<1||e.kind>4)continue;
    const p=projectJudgmentFeedback(projection,e,t);
    if(p)drawFeedbackGlyph(ctx,e.label?{...p,label:e.label}:p,e.kind,e.color);
  }
  ctx.globalAlpha=1;
}

// NYADDON default Type 1, from the four ntouch.1.* stage costumes at 100%.
const authoredTouchDividers=[151.84212,240,328.15788];
const authoredTouchOverlap=[[151,153],[239,242],[328,330]];
const equalTouchOverlap=[[119,122],[239,242],[359,362]];
const touchStageWidth=(width,height)=>Math.min(width,height*4/3);
export function normalizeTouchLayout(mode){
  return mode==='dynamic'?'note':mode==='equal'||mode==='note'?mode:'fixed';
}
export function touchLayoutBoundaries(mode,width,height){
  if(!(width>0&&height>0)||mode==='equal')return [.25,.5,.75];
  if(mode==='note'||mode==='dynamic')return [];
  // Match the untouched 480px stage in either mode.
  const stageWidth=touchStageWidth(width,height);
  return authoredTouchDividers.map(x=>.5+(x/480-.5)*stageWidth/width);
}

export function touchLane(x,left,width,dividers) {
  if(!Number.isFinite(x)||!(width>0))return null;
  const relative=(x-left)/width;
  if(relative<0||relative>=1)return null;
  return dividers.filter(cut=>relative>=cut).length;
}

export function touchContactMask(x,{left,width,height},dividers,layout,screenMode){
  if(layout==='note'||layout==='dynamic')return 0;
  const lane=touchLane(x,left,width,dividers);
  if(lane===null)return 0;
  if(layout==='fixed'||layout==='equal'){
    const stageWidth=layout==='equal'?width:touchStageWidth(width,height);
    if(stageWidth>0){
      const pixel=Math.floor(240+(x-left-width/2)*480/stageWidth);
      // The original Type 1 and Type 2 costumes are hit-tested individually.
      // Measured Scratch alpha bins include both adjacent lanes at the stroke.
      const overlap=layout==='equal'?equalTouchOverlap:authoredTouchOverlap;
      const edge=overlap.findIndex(([first,last])=>pixel>=first&&pixel<=last);
      if(edge>=0)return 3<<edge;
    }
  }
  return 1<<lane;
}

// NYADDON PR → hH → jg/l;: a rise in an already-touched lane's finger
// count leaves that lane up for one sampled step, then requests it again.
export function sampleTouchRearm(fingers,previous,interrupted){
  const counts=[0,0,0,0];
  for(const bits of fingers)for(let lane=0;lane<4;lane++){
    if(bits&(1<<lane))counts[lane]++;
  }
  let release=0,repress=0;
  for(let lane=0;lane<4;lane++){
    const bit=1<<lane,count=counts[lane];
    if(previous[lane]>0&&count>previous[lane])release|=bit;
    else if(count>0&&(interrupted&bit))repress|=bit;
  }
  return {counts,release,repress};
}

// The normal-play bar is a stage overlay, not a camera object or a seek control.
export function playbackProgress(chartMs, endMs) {
  const duration=Math.max(0,endMs);
  const elapsed=Math.max(0,Math.min(duration,chartMs));
  return {fraction:duration>0?elapsed/duration:0,
    elapsed:Math.floor(elapsed/1000),total:Math.floor(duration/1000),ready:chartMs<0};
}

function progressLayout(w,h,mode,safe={}) {
  const scale=Math.min(w/480,h/360),cx=w/2;
  const width=mode==='native'?w:480*scale;
  // Full keeps the whole real viewport width; offset the bar below the
  // safe-area top so READY/time labels are never clipped by the screen edge.
  const top=mode==='native'?(Number.isFinite(safe.top)?safe.top:0)+3*scale:h/2-180*scale;
  return {scale,cx,width,left:cx-width/2,top};
}

export function progressHover(clientX, clientY, rect, mode, safe={}) {
  const {width:w,height:h}=rect;
  const {left,top,width,scale}=progressLayout(w,h,mode,safe);
  if(!(scale>0))return null;
  const x=clientX-rect.left-left,y=clientY-rect.top-top;
  return x>=0&&x<=width&&y>=0&&y<20*scale ? 480*x/width-240 : null;
}

// Timing Error Bar: the latest input's signed timing error, separate from the
// playback progress bar and its judgment marks above. Early (negative) is on
// the left, 0 ms at the centre, and late (positive) on the right; +/-MISS ms
// spans the bar. Non-interactive: no seek or hover behaviour.
export const TIMING_BAR_MISS_MS = JUST_PERCENT_MISS_MS;
export function timingErrorFraction(errorMs, missMs = TIMING_BAR_MISS_MS) {
  if (typeof errorMs !== 'number' || !Number.isFinite(errorMs) || !(missMs > 0)) return null;
  return .5 + Math.max(-missMs, Math.min(missMs, errorMs)) / (2 * missMs);
}
export function formatTimingErrorMs(errorMs) {
  if (typeof errorMs !== 'number' || !Number.isFinite(errorMs)) return '';
  const rounded = Math.round(Math.abs(errorMs));
  const value = rounded === 0 ? 0 : (errorMs < 0 ? -rounded : rounded);
  return (value > 0 ? '+' : '') + value + 'ms';
}
export function timingBarLayout(w, h, {mode = 'scratch', safe = {}} = {}) {
  const scale = Math.min(w / 480, h / 360);
  // Full sizes the bar to the real viewport width and lifts it above the
  // bottom safe-area; 4:3 keeps the authored 220-unit bar and baseline.
  const authoredWidth = mode === 'native'
    ? Math.max(220 * scale, w * .46)
    : 220 * scale;
  const width = Math.min(authoredWidth, Math.max(0, w - 24 * scale));
  const bottom = mode === 'native' && Number.isFinite(safe.bottom) ? safe.bottom : 0;
  const cx = w / 2, y = h - bottom - 24 * scale;
  return { scale, left: cx - width / 2, width, cx, y, height: 5 * scale };
}
// Timing bar display (off by default; enabled from Settings -> 表示).
// Colours: JUST green, EARLY/LATE yellow, MISS red. Recent inputs leave a
// fading vertical tick; Long completion/target events are not recorded.
export const TIMING_JUST_MS = 66;
export const TIMING_NJUST_MS = TIMING_JUST_MS / 3; // centre third of Just: NJust
export const TIMING_FAR_MS = 100;
export const TIMING_TICK_LIFETIME_MS = 2000;
export const TIMING_BAR_PREF_KEY = 'rustlaser-timing-bar-display';
export const TIMING_COLORS = {njust: '#c084fc', just: '#4ade80', far: '#facc15', miss: '#ff5566'};
export function readTimingBarPreference(storage) {
  try { return storage?.getItem(TIMING_BAR_PREF_KEY) === '1'; } catch { return false; }
}
export function writeTimingBarPreference(storage, enabled) {
  try { storage?.setItem(TIMING_BAR_PREF_KEY, enabled ? '1' : '0'); } catch {}
}
export function timingZoneBands(missMs = TIMING_BAR_MISS_MS, njust = false) {
  const at = ms => timingErrorFraction(ms, missMs);
  // The purple NJust centre third only appears while the independent NJust
  // setting is enabled; otherwise the whole Just window stays green.
  const edges = njust
    ? [0, at(-TIMING_FAR_MS), at(-TIMING_JUST_MS), at(-TIMING_NJUST_MS), at(TIMING_NJUST_MS), at(TIMING_JUST_MS), at(TIMING_FAR_MS), 1]
    : [0, at(-TIMING_FAR_MS), at(-TIMING_JUST_MS), at(TIMING_JUST_MS), at(TIMING_FAR_MS), 1];
  const colors = njust
    ? [TIMING_COLORS.miss, TIMING_COLORS.far, TIMING_COLORS.just, TIMING_COLORS.njust, TIMING_COLORS.just, TIMING_COLORS.far, TIMING_COLORS.miss]
    : [TIMING_COLORS.miss, TIMING_COLORS.far, TIMING_COLORS.just, TIMING_COLORS.far, TIMING_COLORS.miss];
  return colors.map((color, i) => ({color, from: edges[i], to: edges[i + 1]}));
}
export function timingTickColor(kind, errorMs, njust = false) {
  if (kind === 1) return njust && Number.isFinite(errorMs) && Math.abs(errorMs) <= TIMING_NJUST_MS ? TIMING_COLORS.njust : TIMING_COLORS.just;
  return kind === 4 ? TIMING_COLORS.miss : TIMING_COLORS.far;
}
export function timingTickFraction(kind, errorMs) {
  if (kind === 4) return Number.isFinite(errorMs) ? timingErrorFraction(errorMs) ?? 1 : 1;
  return timingErrorFraction(errorMs);
}
// WASM judgment sources: 1 manual press (tap/link head), 2 held link
// completion, 3 link break/target miss, 4 timeout/far miss of a non-target
// note. Empty presses create no judgment event at all.
export function timingBarRecordsJudgment(source) {
  return source === 1 || source === 4;
}
export function addTimingTick(ticks, {kind, errorMs, at, source}) {
  if (!Array.isArray(ticks) || !timingBarRecordsJudgment(source)) return false;
  if (kind !== 1 && kind !== 2 && kind !== 3 && kind !== 4) return false;
  const fraction = timingTickFraction(kind, errorMs);
  if (fraction === null) return false;
  const time = Number.isFinite(at) ? at : 0;
  ticks.push({kind, ms: Number.isFinite(errorMs) ? errorMs : null, fraction, at: time});
  while (ticks.length && time - ticks[0].at >= TIMING_TICK_LIFETIME_MS) ticks.shift();
  if (ticks.length > 64) ticks.splice(0, ticks.length - 64);
  return true;
}
export function drawTimingErrorBar(ctx, w, h, uiColor, mark, {ticks = [], nowMs = null, mode = 'scratch', safe = {}, njust = false} = {}) {
  const { scale, left, width, cx, y, height } = timingBarLayout(w, h, {mode, safe});
  if (!(width > 0) || !(scale > 0)) return;
  ctx.save();
  // Track and authored judgment-window zones: red MISS edges, yellow
  // EARLY/LATE, green EJust/LJust, purple NJust centre third.
  ctx.globalAlpha = .25; ctx.fillStyle = uiColor;
  ctx.fillRect(left, y - height / 2, width, height);
  ctx.globalAlpha = .5;
  for (const zone of timingZoneBands(TIMING_BAR_MISS_MS, njust)) {
    ctx.fillStyle = zone.color;
    ctx.fillRect(left + zone.from * width, y - height / 2, (zone.to - zone.from) * width, height);
  }
  ctx.globalAlpha = .55; ctx.fillStyle = uiColor;
  ctx.fillRect(cx - .75 * scale, y - 4 * scale, 1.5 * scale, 8 * scale);
  ctx.fillRect(left, y - 3 * scale, 1.5 * scale, 6 * scale);
  ctx.fillRect(left + width - 1.5 * scale, y - 3 * scale, 1.5 * scale, 6 * scale);
  // Game pixel-glyph labels instead of the browser monospace font.
  ctx.fillStyle = uiColor; ctx.globalAlpha = .45;
  drawStageText(ctx, 'EARLY', left, y + 10 * scale, 5.5 * scale, 40 * scale, 'left', uiColor);
  drawStageText(ctx, 'LATE', left + width, y + 10 * scale, 5.5 * scale, 40 * scale, 'right', uiColor);
  const source = ticks?.length ? ticks
    : mark ? [{kind: mark.kind, ms: mark.ms, fraction: timingTickFraction(mark.kind, mark.ms), at: nowMs ?? 0}]
    : [];
  const now = nowMs ?? (source.length ? Math.max(...source.map(t => t.at)) : 0);
  let newest = null;
  for (const tick of source) {
    const age = now - tick.at;
    if (!(age >= 0) || age >= TIMING_TICK_LIFETIME_MS) continue;
    const alpha = Math.max(0, 1 - age / TIMING_TICK_LIFETIME_MS);
    const fraction = tick.fraction ?? timingTickFraction(tick.kind, tick.ms);
    if (fraction === null) continue;
    const x = left + fraction * width;
    const color = timingTickColor(tick.kind, tick.ms, njust);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color; ctx.lineWidth = 2.5 * scale; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(x, y - 9 * scale); ctx.lineTo(x, y + 9 * scale); ctx.stroke();
    newest = {...tick, fraction, x, color, alpha};
  }
  if (newest) {
    ctx.globalAlpha = newest.alpha;
    ctx.fillStyle = newest.color;
    ctx.beginPath(); ctx.arc(newest.x, y, 4.5 * scale, 0, 2 * Math.PI); ctx.fill();
    ctx.globalAlpha = .75 * newest.alpha;
    const align = newest.fraction < .25 ? 'left' : newest.fraction > .75 ? 'right' : 'center';
    const label = newest.kind === 4 ? 'MISS' : formatTimingErrorMs(newest.ms);
    drawStageText(ctx, label, newest.x, y - 10 * scale, 5.5 * scale, 60 * scale, align, uiColor);
  }
  ctx.restore();
}

const judgmentMarkColors={2:'#55ccff',3:'#ffcc55',4:'#ff6666'};
const judgmentMarkSize=4;

export function addPlaybackJudgment(marks,kind,noteMs,endMs) {
  if(!judgmentMarkColors[kind]||!Number.isFinite(noteMs)||noteMs<0||!(endMs>0))return;
  const radius=endMs*judgmentMarkSize/960;
  // Re:LASER replaces the first overlapping row of the same judgment.
  const mark=marks.find(m=>m.kind===kind&&Math.abs(m.center-noteMs)<m.radius+radius);
  if(!mark){marks.push({kind,center:noteMs,radius});return;}
  const left=Math.min(mark.center-mark.radius,noteMs-radius);
  const right=Math.max(mark.center+mark.radius,noteMs+radius);
  mark.center=(left+right)*.5;
  mark.radius=(right-left)*.5;
}

function drawPlaybackJudgments(ctx,left,top,width,scale,endMs,marks) {
  if(!marks?.length||!(endMs>0))return;
  const halfMark=judgmentMarkSize/2*scale, y=top+halfMark;
  const toX=ms=>Math.min(1,Math.max(0,ms/endMs))*width;
  ctx.save();
  ctx.beginPath();ctx.rect(left,top,width,judgmentMarkSize*scale);ctx.clip();
  ctx.lineWidth=2*halfMark;ctx.lineCap='round';
  // MISS sits one layer above EARLY and LATE, regardless of insertion order.
  for(const missLayer of [false,true])for(const {kind,center,radius} of marks){
    if((kind===4)!==missLayer)continue;
    const x=left+toX(center),r=Math.max(0,toX(radius)-halfMark);
    ctx.beginPath();
    if(r<1e-8){
      ctx.fillStyle=judgmentMarkColors[kind];
      ctx.arc(x,y,halfMark,0,2*Math.PI);ctx.fill();
    }else{
      ctx.strokeStyle=judgmentMarkColors[kind];
      ctx.moveTo(x-r,y);ctx.lineTo(x+r,y);ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawPlaybackProgress(ctx,w,h,chartMs,endMs,uiColor,hover,marks,mode,safe={}) {
  const {fraction,elapsed,total,ready}=playbackProgress(chartMs,endMs);
  const {scale,cx,left,top,width}=progressLayout(w,h,mode,safe);
  // The bar sits on the top edge, so it needs weight to read at a glance:
  // a stronger track and a taller bar than the old 6/4-unit faint strip.
  ctx.fillStyle=uiColor;ctx.globalAlpha=.5;
  ctx.fillRect(left,top,width,8*scale);
  ctx.globalAlpha=1;ctx.fillStyle='#aaaaaa';
  ctx.fillRect(left,top,width,6*scale);
  if(fraction>0){
    ctx.fillStyle='#ffffff';
    ctx.fillRect(left,top,fraction*width,6*scale);
  }
  drawPlaybackJudgments(ctx,left,top,width,scale,endMs,marks);
  const labelSize=mode==='native'?6*scale:5.4*scale;
  ctx.font=`900 ${labelSize}px ui-monospace,monospace`;
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#000000';ctx.globalAlpha=.5;
  const y=top+(mode==='native'?3:2)*scale;
  if(hover!==null&&hover!==undefined){
    const x=left+(hover+240)*width/480;
    ctx.save();ctx.beginPath();ctx.rect(left,top,width,8*scale);ctx.clip();
    ctx.globalAlpha=1;ctx.fillRect(x-.5*scale,top,scale,8*scale);
    const label=String(Math.floor((hover+240)/480*Math.max(0,endMs)/1000));
    const gap=6*scale;
    const atRight=mode==='native'&&x+gap+ctx.measureText(label).width>left+width;
    ctx.globalAlpha=.5;ctx.textAlign=atRight?'right':'left';
    ctx.fillText(label,x+(atRight?-gap:gap),y);
    ctx.restore();
  }else if(ready){
    ctx.fillText('READY',cx,y);
  }else{
    ctx.fillText(String(elapsed),cx-14*scale,y);
    ctx.fillText('/',cx,y);
    ctx.fillText(String(total),cx+14*scale,y);
  }
  ctx.globalAlpha=1;
}
