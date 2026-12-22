import {LANE_END,NOTE_HALF_DEPTH,noteEdges,projectNotePen,visitAuthoredNote} from './playfield.mjs';

import {MAX_EXACT_TOUCH_IDS} from './replay.mjs';
export {MAX_EXACT_TOUCH_IDS};

// Slack around the exact projected note in stage units (24 at a 480-wide
// stage is about 18 CSS px; the app converts the current canvas scale so a
// phone finger still gets a comparable CSS-pixel slot). It expands the whole
// projected face/pen rather than the lane, so a clearly different height in
// the same lane stays a miss.
export const NOTE_TOUCH_SLOT=24;
export const JOINT_TOUCH_SLOT=40;

// Mark only joints with both incoming and outgoing links. Group branches once
// at chart load, so matching a held contact never walks an entire long chain.
export function indexTouchChains(records,edges){
 const seen=new Set();
 for(const [from,to] of edges){
  records[from].hasNext=true;records[to].hasPrev=true;
 }
 for(const note of records){
  if(!note.edges.length||seen.has(note))continue;
  const queue=[note];seen.add(note);
  for(const next of queue){
   next.chain=note.index;next.joint=Boolean(next.hasNext&&next.hasPrev);
   for(const [i] of next.edges){
    if(seen.has(records[i]))continue;
    seen.add(records[i]);queue.push(records[i]);
   }
  }
 }
}
function horizontalHit(x,projection,note,depth,reach){
 const [l,r]=noteEdges(note.lane,note.width);
 const y=note.height*.75;
 const segment=projection.segment([l,y,depth],[r,y,depth]);
 return Boolean(segment&&x>=Math.min(segment[0][0],segment[1][0])-reach&&x<=Math.max(segment[0][0],segment[1][0])+reach);
}
export function jointTargets(id,point,{visible,projection,unit},records,at,window,eligible,reserved,slot,line=false){
 const picked=records[id],out=[id];
 if(!picked?.joint)return out;
 for(const [note,depth] of visible){
  if(out.length>=MAX_EXACT_TOUCH_IDS)break;
  if(note.chain!==picked.chain||note.index===id||reserved.has(note.index)||!eligible(note.index)||Math.abs(note.time-at)>window)continue;
  if(horizontalHit(point[0],projection,note,depth,slot*unit)||line&&depth!==0&&horizontalHit(point[0],projection,note,0,slot*unit))out.push(note.index);
 }
 return out;
}

// A note whose projected depth fell off the field is still tappable at the
// judgment line when it is an unhandled candidate inside the time window.
// Linked notes pass the line (depth < 0) and leave the visible depth range,
// so without this the late half of the window is unpressable for them.
export function touchLineRescue(note,z,at,window,candidate){
 return z===null&&Math.abs(note.time-at)<=window&&candidate(note.index);
}

export function touchCanvasPoint({clientX,clientY},{left,top,width,height},w,h){
 if(!(width>0&&height>0&&w>0&&h>0))return null;
 const x=(clientX-left)/width,y=(clientY-top)/height;
 return x>=0&&x<1&&y>=0&&y<1?[x*w,y*h]:null;
}
function distance2([x,y],[a,b],[c,d]){
 const dx=c-a,dy=d-b,length=dx*dx+dy*dy;
 const t=length?Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/length)):0;
 return (x-a-t*dx)**2+(y-b-t*dy)**2;
}
function containsFace([x,y],corners){
 if(corners.length<3)return false;
 let crosses=false;
 for(let i=0,j=corners.length-1;i<corners.length;j=i++){
  const [a,b]=corners[i],[c,d]=corners[j];
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)crosses=!crosses;
 }
 return crosses;
}
function penDistance(point,projection,unit,from,to,slot=0){
 const {centerX,centerY}=projection,logical=[(point[0]-centerX)/unit,(centerY-point[1])/unit];
 let minimum=Infinity;
 for(const [a,b,width] of projectNotePen(projection,unit,from,to)){
  const d=distance2(logical,a,b),radius=Math.min(1200,Math.max(1,width))/2+slot;
  if(d<=radius**2)minimum=Math.min(minimum,d);
 }
 return minimum;
}

export function hitProjectedNote(point,projection,unit,note,depth,slot=0){
 const [left,right]=noteEdges(note.lane,note.width),y=note.height*.75;
 const margin=Number.isFinite(slot)&&slot>0?slot:0;
 const corners=projection.polygon([
  [left,y,depth-NOTE_HALF_DEPTH],[left,y,depth+NOTE_HALF_DEPTH],[right,y,depth+NOTE_HALF_DEPTH],[right,y,depth-NOTE_HALF_DEPTH],
 ]);
 if(Math.abs(note.width-.12)>=1e-6&&containsFace(point,corners))return true;
 if(margin&&corners.length>=3){
  // Expand the projected face edge outwards in canvas pixels. This gives
  // the thin depth axis a finger-sized slot without widening the lane test.
  const reach=margin*unit,reach2=reach*reach;
  for(let i=0;i<corners.length;i++){
   if(distance2(point,corners[i],corners[(i+1)%corners.length])<=reach2)return true;
  }
 }
 let hit=false;
 visitAuthoredNote(note,depth,false,(from,to)=>{if(penDistance(point,projection,unit,from,to,margin)<Infinity)hit=true});
 return hit;
}

export function pickProjectedNote(point,{projection,unit,visible},t,window,eligible,reserved,slot=NOTE_TOUCH_SLOT,line=false){
 const pick=margin=>{
  let id=null,delta=Infinity;
  // Back-to-front paint order: the later-painted note wins an exact timing tie.
  for(let i=visible.length-1;i>=0;i--){
   const [note,z]=visible[i],dt=Math.abs(note.time-t);
   if(!(dt<=window)||dt>=delta||reserved.has(note.index)||!eligible(note.index))continue;
   // A discrete tap at the judgment line also tests the face where it will
   // be at depth 0: the airborne face is 24-105 px away for any tap more
   // than ~10 ms early, so testing only the airborne face makes the line
   // unpressable. Held contacts keep the airborne test only (see below).
   if(hitProjectedNote(point,projection,unit,note,z,note.joint?margin*JOINT_TOUCH_SLOT/NOTE_TOUCH_SLOT:margin)||line&&z!==0&&hitProjectedNote(point,projection,unit,note,0,note.joint?margin*JOINT_TOUCH_SLOT/NOTE_TOUCH_SLOT:margin)){id=note.index;delta=dt;}
  }
  return id;
 };
 // Exact projected shape first; only when nothing exact matches, accept the
 // nearest-time note whose slot contains the finger within the timing window.
 const exact=pick(0);
 if(exact!==null)return exact;
 return Number.isFinite(slot)&&slot>0?pick(slot):null;
}
function spanDistance(point,projection,unit,[,from,a,to,b],slot=0){
 const near=Math.min(a,b),far=Math.max(a,b);
 if(far<-.001||near>LANE_END)return Infinity;
 const depth=Math.max(0,near),back=Math.min(far,depth+2*NOTE_HALF_DEPTH,LANE_END);
 const cross=z=>{
  const fraction=a===b?0:Math.min(1,Math.max(0,(z-a)/(b-a)));
  const value=key=>from[key]+fraction*(to[key]-from[key]),width=value('width');
  const [left,right]=noteEdges(value('lane'),width),y=.75*value('height');
  return {left:[left,y,z],right:[right,y,z],thin:Math.abs(width-.12)<1e-6};
 };
 const first=cross(depth),last=cross(Math.max(depth,back));
 if(first.thin&&last.thin)return penDistance(point,projection,unit,first.left,last.left,slot);
 const corners=[first.left,last.left,last.right,first.right];
 if(containsFace(point,projection.polygon(corners)))return 0;
 return Math.min(...corners.map((p,i)=>penDistance(point,projection,unit,p,corners[(i+1)%4],slot)));
}

export function coveredProjectedLinks(points,{projection,unit,spans},active,rect,w,h,slot=0){
 const result=new Set();
 for(const contact of points){
  if(result.size>=MAX_EXACT_TOUCH_IDS)break;
  const point=touchCanvasPoint(contact,rect,w,h);if(!point)continue;
  let best=null,bestHead=null,distance=Infinity;
  const jointReach=slot*JOINT_TOUCH_SLOT/NOTE_TOUCH_SLOT;
  let chain=contact.jointChain;
  if(chain===undefined&&slot>0){
   for(const [id,,a,to,b] of spans){
    if(!active.has(id)||!to.joint||b<0||b>NOTE_HALF_DEPTH*2)continue;
    if(hitProjectedNote(point,projection,unit,to,b,jointReach)){
     chain=to.chain;contact.jointChain=chain;break;
    }
   }
  }
  if(chain!==undefined){
   for(const [id,head,a,tail,b] of spans){
    if(result.size>=MAX_EXACT_TOUCH_IDS)break;
    if(result.size>=MAX_EXACT_TOUCH_IDS)break;
    if(!active.has(id)||head.chain!==chain)continue;
    const f=a===b?0:Math.max(0,Math.min(1,-a/(b-a)));
    const lerp=k=>head[k]+(tail[k]-head[k])*f;
    if(horizontalHit(point[0],projection,{lane:lerp('lane'),width:lerp('width'),height:lerp('height')},0,jointReach*unit))result.add(id);
   }
   continue;
  }
  for(const span of spans){
   const [id,head]=span;
   if(!active.has(id)||result.has(id))continue;
   const d=spanDistance(point,projection,unit,span,slot);
   if(d===Infinity)continue;
   if(id===contact.link){best=id;break;}
   const prior=best!==null&&bestHead===contact.note;
   const current=head.index===contact.note;
   if(best===null||current&&!prior||prior===current&&d<distance){
    best=id;bestHead=head.index;distance=d;
   }
  }
  contact.link=best;if(best!==null)result.add(best);
 }
 return [...result];
}
