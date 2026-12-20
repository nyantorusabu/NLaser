import {drawStageText,setStageTextMode} from './glyph-stage.mjs';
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

export function clipStageCameraSegment(a,b) {
  const near=1;
  if(!a.every(Number.isFinite)||!b.every(Number.isFinite)||a[2]<near&&b[2]<near)return null;
  const clip=(from,to)=>{
    const f=(near-from[2])/(to[2]-from[2]);
    return [from[0]+(to[0]-from[0])*f,from[1]+(to[1]-from[1])*f,near];
  };
  if(a[2]<near)a=clip(a,b);
  if(b[2]<near)b=clip(b,a);
  return [a,b];
}

export function cameraProjection(camera, width, height) {
  const toCamera=stageCameraTransform(camera);
  const scale=Math.min(width/480,height/360), focal=400;
  const pixel=([px,py,pz])=>{
    const factor=focal*scale/pz;
    return [width/2+px*factor,height/2-py*factor,factor];
  };
  const segment=(p,q)=>clipStageCameraSegment(toCamera(p),toCamera(q))?.map(pixel)??null;
  return {toCamera,segment, centerX:width/2, centerY:height/2, point:p=>{const q=toCamera(p);return q[2]>=1?pixel(q):null;}};
}

// Full stretches the authored 4:3 playfield and HUD together. Native keeps
// the projected geometry uniform and reflows the viewport controls.
export function playfieldViewport(width,height,mode){
  const unit=Math.min(width/480,height/360);
  if(mode!=='full'||!(unit>0))return {width,height,x:1,y:1};
  const laneWidth=480*unit, laneHeight=360*unit;
  return {width:laneWidth,height:laneHeight,x:width/laneWidth,y:height/laneHeight};
}

export function stretchCameraProjection(projection,x,y){
  if(x===1&&y===1)return projection;
  const stretch=([px,py,factor])=>[px*x,py*y,factor];
  return {
    ...projection,
    centerX:projection.centerX*x,centerY:projection.centerY*y,
    point(p){const point=projection.point(p);return point&&stretch(point);},
    segment(a,b){return projection.segment(a,b)?.map(stretch)??null;},
  };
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
  const ln=[left,y,depth-6], lf=[left,y,depth+6];
  const rn=[right,y,depth-6], rf=[right,y,depth+6];
  const thin=Math.abs(width-.12)<1e-6;
  if(shadow){
    visit(rn,rf);
    if(!thin){visit(ln,rn);visit(lf,rf);visit(ln,lf);}
  } else {
    visit(ln,lf);
    if(!thin){visit(lf,rf);visit(rn,rf);visit(ln,rn);}
  }
}

// PLAYER.drawNotesList bS/vU tests the *authored source* against the
// far edge, never an interchangeable endpoint. PLAYER.drawLong BA separately
// rejects spans entirely behind the judgment line. Index these intervals
// once per chart so even spans crossing the whole viewport are discoverable.
export function compileDrawableLinks(edges,records) {
  const rows=edges.map(([from,to],link)=>({link,source:records[from].z,end:Math.max(records[from].z,records[to].z)}))
    .sort((a,b)=>a.source-b.source);
  let farthest=-Infinity;
  for(const row of rows)row.prefixEnd=farthest=Math.max(farthest,row.end);
  return rows;
}

function lowerLinkBound(rows,key,threshold){
  let lo=0,hi=rows.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(rows[mid][key]<threshold)lo=mid+1;else hi=mid;}
  return lo;
}

export function visitDrawableLinks(wasm,rows,base,scroll,visit) {
  const start=base-.001/scroll,stop=base+LANE_END/scroll;
  const lo=lowerLinkBound(rows,'prefixEnd',start),hi=lowerLinkBound(rows,'source',stop);
  const seen=new Set();
  const add=link=>{
    if(seen.has(link))return;
    seen.add(link);
    if(!wasm.link_done(link))visit(link);
  };
  for(let i=hi-1;i>=lo;i--)if(rows[i].end>=start)add(rows[i].link);
  // PLAYER.drawLongList is separate: active holds do not inherit bS/vU.
  const count=wasm.active_link_count();
  for(let i=0;i<count;i++)add(wasm.active_link_index(i));
}

// Clip the visible span without reordering the authored endpoints. The
// original renderer uses endpoint 1 for the near cap and endpoint 2 for the
// far cap, including when the chart points back to an earlier note.
export function visitAuthoredLink(first, firstZ, second, secondZ, shadow, visit) {
  const a=Math.abs(firstZ)<.001?0:firstZ, b=Math.abs(secondZ)<.001?0:secondZ;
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

// Scratch's static HUD uses stage coordinates, while combo, score and feedback
// are attached to world space and move with the chart camera.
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

const missGrid=16;
const missGlyphRuns=(()=>{
  const out=[];
  // Two tapered strokes meet at the center of the drawn X.
  const slash=(row,col)=>{
    const t=(row+.5)/missGrid;
    const center=1+(missGrid-2)*t;
    const thickness=.7+2.9*Math.sin(Math.PI*t);
    return Math.abs(col+.5-center)<=thickness;
  };
  for(let row=0;row<missGrid;row++){
    let from=-1;
    for(let col=0;col<=missGrid;col++){
      const filled=col<missGrid&&(slash(row,col)||slash(row,missGrid-1-col));
      if(filled && from===-1)from=col;
      if(!filled && from!==-1){out.push([row,from,col]);from=-1;}
    }
  }
  return out;
})();

// Authored 3x5 bitmap lettering, independent of browser fonts and Scratch
// costumes. The original's position, tracking and opacity are separate.
const feedbackLetters={
  A:[2,5,7,5,5], E:[7,4,6,4,7], J:[3,1,1,5,7], L:[4,4,4,4,7],
  R:[6,5,6,5,5], S:[7,4,7,1,7], T:[7,2,2,2,2], U:[5,5,5,5,7], Y:[5,5,2,2,2]
};
const feedbackGlyphRuns=['JUST','EARLY','LATE'].map(word=> {
  const runs=[];
  for(let i=0;i<word.length;i++) {
    for(const [row,mask] of feedbackLetters[word[i]].entries()) {
      for(let from=0;from<3;) {
        if(!(mask&(4>>from))){from++;continue;}
        let to=from+1;
        while(to<3&&(mask&(4>>to)))to++;
        runs.push([row,(i-(word.length-1)/2)*4+from-1.5,to-from]);
        from=to;
      }
    }
  }
  return runs;
});
const missRuns=missGlyphRuns.map(([row,from,to])=>[row-missGrid/2,from-missGrid/2,to-from]);
function drawFeedbackGlyph(ctx,p,kind,color) {
  ctx.fillStyle=color;ctx.globalAlpha=p.alpha;
  const miss=kind===4;
  const step=miss?p.size/missGrid:p.advance/4;
  const rowStep=miss?step:p.advance/7;
  const top=p.y-(miss?0:rowStep*2.5);
  ctx.beginPath();
  for(const [row,from,length] of (miss?missRuns:feedbackGlyphRuns[kind-1])) {
    const y0=Math.round(top+row*rowStep), y1=Math.round(top+(row+1)*rowStep);
    const x0=Math.round(p.x+from*step), x1=Math.round(p.x+(from+length)*step);
    ctx.rect(x0,y0,x1-x0,y1-y0);
  }
  ctx.fill();
}

// The original flashes the lane keys during the final second of the lead-in.
export function showLeadInKeys(chartMs) {
  return chartMs < -1000 || (chartMs < 0 && ((chartMs % 200) + 200) % 200 < 100);
}

export function drawPlayHud(ctx, projection, w, h, chart, hud, effects, t, color, input, mode, status) {
  const scale=Math.min(w/480,h/360);
  setStageTextMode(ctx,mode);
  const right=mode==='native'?w-10*scale:w/2+230*scale;
  const top=mode==='native'?0:h/2-180*scale;
  const text=(value,x,y,size,alpha=.3,limit,stretch=1)=>{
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
  text(chart.title,right,top+15*scale,15*scale,.3,385*scale,1.55);
  text(chart.difficulty,right,top+30*scale,14*scale,.3,385*scale,1.55);
  if(status)text('Just% '+formatJustPercent(status.justPercent),right,top+45*scale,11*scale,.3,385*scale,1.55);
  ctx.textAlign='center';
  const combo=projection.point([0,60,0]), score=projection.point([0,37,0]);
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
  if(input && showLeadInKeys(t-chart.offset)){
    for(let i=0;i<input.labels.length;i++){
      const p=projection.point([laneX(i+1),15,0]);
      if(p)text(input.labels[i],p[0],p[1],17*p[2],(input.mask>>i&1) ? .5 : .3,undefined,1.32);
    }
  }
  for(const e of effects){
    if(!Number.isInteger(e.kind)||e.kind<1||e.kind>4)continue;
    const p=projectJudgmentFeedback(projection,e,t);
    if(p)drawFeedbackGlyph(ctx,p,e.kind,e.color);
  }
  ctx.globalAlpha=1;
}

export function touchLaneBoundaries(projection, width) {
  const dividers=[-50,0,50].map(x=>projection.point([x,0,0])?.[0]/width);
  if(dividers[0]>0&&dividers[1]>dividers[0]&&dividers[2]>dividers[1]&&dividers[2]<1)return dividers;
  return [.25,.5,.75];
}

// NYADDON default Type 1, from the four ntouch.1.* stage costumes at 100%.
const authoredTouchDividers=[151.84212,240,328.15788];
const authoredTouchOverlap=[[151,153],[239,242],[328,330]];
const equalTouchOverlap=[[119,122],[239,242],[359,362]];
const touchStageWidth=(width,height,screenMode)=>screenMode==='full'?width:Math.min(width,height*4/3);
export function normalizeTouchLayout(mode){
  return mode==='equal'||mode==='dynamic'?mode:'fixed';
}
export function touchLayoutBoundaries(mode,width,height,screenMode,projection){
  if(!(width>0&&height>0)||mode==='equal')return [.25,.5,.75];
  if(mode==='dynamic')return touchLaneBoundaries(projection,width);
  // Match the untouched 480px stage. Native Full extends around it; Full
  // stretches the original lane layer to fill the canvas.
  const stageWidth=touchStageWidth(width,height,screenMode);
  return authoredTouchDividers.map(x=>.5+(x/480-.5)*stageWidth/width);
}

export function touchLane(x,left,width,dividers) {
  if(!Number.isFinite(x)||!(width>0))return null;
  const relative=(x-left)/width;
  if(relative<0||relative>=1)return null;
  return dividers.filter(cut=>relative>=cut).length;
}

export function touchContactMask(x,{left,width,height},dividers,layout,screenMode){
  const lane=touchLane(x,left,width,dividers);
  if(lane===null)return 0;
  if(layout==='fixed'||layout==='equal'){
    const stageWidth=layout==='equal'?width:touchStageWidth(width,height,screenMode);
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

function progressLayout(w,h,mode) {
  const scale=Math.min(w/480,h/360),cx=w/2;
  const width=mode==='native'?w:480*scale;
  return {scale,cx,width,left:cx-width/2,top:mode==='native'?0:h/2-180*scale};
}

export function progressHover(clientX, clientY, rect, mode) {
  const {width:w,height:h,x:sx,y:sy}=playfieldViewport(rect.width,rect.height,mode);
  const {left,top,width,scale}=progressLayout(w,h,mode);
  if(!(scale>0))return null;
  const x=(clientX-rect.left)/sx-left,y=(clientY-rect.top)/sy-top;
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
export function timingBarLayout(w, h) {
  const scale = Math.min(w / 480, h / 360);
  const width = Math.min(220 * scale, Math.max(0, w - 24 * scale));
  const cx = w / 2, y = h - 24 * scale;
  return { scale, left: cx - width / 2, width, cx, y, height: 5 * scale };
}
export function drawTimingErrorBar(ctx, w, h, uiColor, mark) {
  const { scale, left, width, cx, y, height } = timingBarLayout(w, h);
  if (!(width > 0) || !(scale > 0)) return;
  ctx.save();
  ctx.globalAlpha = .25; ctx.fillStyle = uiColor;
  ctx.fillRect(left, y - height / 2, width, height);
  ctx.globalAlpha = .55; ctx.fillStyle = uiColor;
  ctx.fillRect(cx - .75 * scale, y - 4 * scale, 1.5 * scale, 8 * scale);
  ctx.fillRect(left, y - 3 * scale, 1.5 * scale, 6 * scale);
  ctx.fillRect(left + width - 1.5 * scale, y - 3 * scale, 1.5 * scale, 6 * scale);
  ctx.font = `900 ${5.5 * scale}px ui-monospace,monospace`;
  ctx.textBaseline = 'middle'; ctx.fillStyle = uiColor; ctx.globalAlpha = .45;
  ctx.textAlign = 'left'; ctx.fillText('EARLY', left, y + 10 * scale);
  ctx.textAlign = 'right'; ctx.fillText('LATE', left + width, y + 10 * scale);
  const fraction = mark ? timingErrorFraction(mark.ms) : null;
  if (fraction !== null) {
    const x = left + fraction * width;
    ctx.globalAlpha = 1;
    ctx.fillStyle = mark.kind === 3 ? '#ffcc55' : mark.kind === 2 ? '#55ccff' : uiColor;
    ctx.beginPath(); ctx.arc(x, y, 4.5 * scale, 0, 2 * Math.PI); ctx.fill();
    ctx.fillStyle = uiColor; ctx.globalAlpha = .7;
    ctx.textAlign = fraction < .25 ? 'left' : fraction > .75 ? 'right' : 'center';
    ctx.fillText(formatTimingErrorMs(mark.ms), x, y - 10 * scale);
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

export function drawPlaybackProgress(ctx,w,h,chartMs,endMs,uiColor,hover,marks,mode) {
  const {fraction,elapsed,total,ready}=playbackProgress(chartMs,endMs);
  const {scale,cx,left,top,width}=progressLayout(w,h,mode);
  ctx.fillStyle=uiColor;ctx.globalAlpha=.3;
  ctx.fillRect(left,top,width,6*scale);
  ctx.globalAlpha=1;ctx.fillStyle='#aaaaaa';
  ctx.fillRect(left,top,width,4*scale);
  if(fraction>0){
    ctx.fillStyle='#ffffff';
    ctx.fillRect(left,top,fraction*width,4*scale);
  }
  drawPlaybackJudgments(ctx,left,top,width,scale,endMs,marks);
  ctx.font=`900 ${5.4*scale}px ui-monospace,monospace`;
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#000000';ctx.globalAlpha=.5;
  const y=top+2*scale;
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
