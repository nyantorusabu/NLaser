import {ARRIVAL_CLAMP_STAGE,LANE_END,NOTE_HALF_DEPTH,laneX,noteEdges,projectNotePen,visitAuthoredNote} from './playfield.mjs';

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
  // The chain's start point: the member no link feeds into (earliest if
  // several feed one joint; the BFS root if the chain is a cycle). A
  // mid-link tap claims this head, so it must be the true start, not the
  // arbitrary BFS root.
  let head=queue[0];
  for(const m of queue)if(!m.hasPrev&&(head.hasPrev||(m.time??Infinity)<(head.time??Infinity)))head=m;
  for(const m of queue)m.chainHead=head.index;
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

// A tap on a link stroke claims the chain's start point when that head is
// within horizontal tap range of the tap, ignoring height/depth: the player
// taps the visible stroke, not the head's exact face, and cannot tell where
// the stroke starts. The head must still be inside the timing window and an
// unhandled candidate; the tap time decides its grade, the geometry only
// decides the claim. A tap on a stroke whose head is outside horizontal
// range (e.g. the far end of a long diagonal) claims nothing.
// The lane a tap falls on along a link stroke, in field (lane) units.
// Screen pixels are the wrong axis for this: perspective compresses a far
// tap toward the vanishing point, so a far tap on the stroke looks
// horizontally distant from the head at the line even when it is in the
// next lane. The horizontal check is a lane check, ignoring height/depth.
// The tap's parameter f along a link span (0 = `from`, 1 = `to`), solved
// exactly in screen space. The screen point moves along the segment as f
// goes 0->1, but not linearly (perspective), so the screen-linear fraction
// overestimates the lane of a far tap. Solve the rational equation
// screen = K*(a+b*f)/(az+bz*f) on the longer screen axis (y is flipped:
// screen y = C - K*(...), so use -y to share the x form).
function spanFractionAt(point,projection,[,from,a,to,b]){
 const near=Math.max(0,Math.min(a,b)),far=Math.min(Math.max(a,b),LANE_END);
 const at=z=>{
  const f=a===b?0:Math.min(1,Math.max(0,(z-a)/(b-a)));
  return [from.lane+(to.lane-from.lane)*f,from.height+(to.height-from.height)*f];
 };
 const [laneN,heightN]=at(near),[laneF,heightF]=at(far);
 const p0=projection.point([laneX(laneN),.75*heightN,near]);
 const p1=projection.point([laneX(laneF),.75*heightF,far]);
 if(!p0||!p1)return 0;
 const q0=projection.toCamera([laneX(laneN),.75*heightN,near]);
 const q1=projection.toCamera([laneX(laneF),.75*heightF,far]);
 const dx=p1[0]-p0[0],dy=p1[1]-p0[1],len=dx*dx+dy*dy;
 const s=len===0?0:Math.min(1,Math.max(0,((point[0]-p0[0])*dx+(point[1]-p0[1])*dy)/len));
 const on=[p0[0]+s*dx,p0[1]+s*dy];
 const axis=Math.abs(p1[0]-p0[0])>=Math.abs(p1[1]-p0[1])?0:1;
 const c=v=>axis===0?v[0]:-v[1];
 const ct=c(on),c0=c(p0),c1=c(p1);
 const az=q0[2],bz=q1[2]-q0[2];
 const denom=az*(c1-c0)+bz*(c1-ct);
 let f=denom===0?0:az*(ct-c0)/denom;
 if(!Number.isFinite(f))f=0;
 return Math.min(1,Math.max(0,f));
}
function spanLaneAt(point,projection,[,from,a,to,b]){
 const f=spanFractionAt(point,projection,[,from,a,to,b]);
 return from.lane+(to.lane-from.lane)*f;
}

// A tap on a link stroke claims the chain member at the tap's position:
// the span endpoint nearest the tap along the stroke, when that member is
// inside the timing window and an unhandled candidate. The tap time decides
// its grade, the geometry only decides the claim. The chain's start point
// is also a candidate (a tap anywhere on the stroke near the head's time
// claims the head, as before): the member nearest in time to the tap wins,
// so an early tap on a later segment still claims the head, while a tap
// that lands mid-segment as that member arrives claims that member —
// tracing the stroke registers the link instead of missing every relay.
// A tap on a stroke whose members are all outside the timing window
// claims nothing.
export function pickLinkStart(point,{projection,unit,spans},records,t,window,eligible,reserved,slot=NOTE_TOUCH_SLOT){
 let best=null,bestDt=Infinity;
 const consider=(member)=>{
  if(!member||reserved.has(member.index)||!eligible(member.index))return;
  const dt=Math.abs(member.time-t);
  if(dt>window||dt>=bestDt)return;
  best=member.index;bestDt=dt;
 };
 for(const span of spans??[]){
  if(strokeDistance(point,projection,unit,span,slot)===Infinity)continue;
  const [,first,,second]=span,head=records[first.chainHead??first.chain];
  if(head&&!reserved.has(head.index)&&eligible(head.index)){
   const dt=Math.abs(head.time-t);
   if(dt<=window){
    // Horizontal range is a lane check, ignoring height/depth: the tap's
    // lane along the stroke must fall inside the head's lane span at the
    // line, widened by the finger slot (stage units; one lane is 50).
    // Screen pixels are the wrong axis here — perspective compresses a far
    // tap toward the vanishing point, so a far tap on the stroke looks
    // horizontally distant from the head even when it is in the next lane.
    const [lo,hi]=noteEdges(head.lane,head.width);
    const x=laneX(spanLaneAt(point,projection,span));
    if(x>=lo-slot&&x<=hi+slot)consider(head);
   }
  }
  // The members adjacent to the tap along this span: either endpoint is a
  // valid claim when it is inside the timing window, and the one nearest
  // in time to the tap is the note the player is hitting now. (A tap
  // midway along a segment must claim the in-window endpoint, not the
  // out-of-window one the tap's parameter happens to sit nearer.)
  consider(first);
  consider(second);
 }
 return best;
}

// The relay (joint) notes of a claimed link, in time order: a tap that
// claims a link's start point claims its relays with it, so one tap on the
// stroke registers the start point and its relays together. Joints only —
// the chain end is scored by its incoming edge completing, not by a
// separate tap. The whole connected chain is claimed, matching a hold-all
// in 4-key play where every branch of the stroke registers.
export function chainRelayTargets(headId,records,eligible,reserved){
 const head=records[headId],out=[headId];
 if(!head||head.chain===undefined)return out;
 // Every downstream member of the chain, joints AND the chain end: the
 // engine only holds an edge whose target is in the exact set, so leaving
 // the end out would let its edge break and the end MISS even though the
 // tap claimed the stroke. (The end is not flagged `joint` — a joint is
 // hasNext && hasPrev — so filter on hasPrev, not on joint.)
 const members=records.filter(n=>n.chain===head.chain&&n.index!==headId&&n.hasPrev&&!reserved.has(n.index)&&eligible(n.index));
 members.sort((a,b)=>(a.time??0)-(b.time??0));
 for(const n of members){
  if(out.length>=MAX_EXACT_TOUCH_IDS)break;
  out.push(n.index);
 }
 return out;
}

// The same relay claim starting from any chain member, not just the head:
// the member itself plus every downstream member (later in time, joints
// AND the chain end), in time order. A face tap on a chain member claims
// its relays with it, so the chain does not break the moment the finger
// lifts or traces on — the head is only the special case where every
// member is downstream.
export function chainRelayTargetsFrom(startId,records,eligible,reserved){
 const start=records[startId],out=[startId];
 if(!start||start.chain===undefined)return out;
 const members=records.filter(n=>n.chain===start.chain&&n.index!==startId&&n.hasPrev&&(n.time??0)>=(start.time??0)&&!reserved.has(n.index)&&eligible(n.index));
 members.sort((a,b)=>(a.time??0)-(b.time??0));
 for(const n of members){
  if(out.length>=MAX_EXACT_TOUCH_IDS)break;
  out.push(n.index);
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

export function pickProjectedNote(point,{projection,unit,visible,h},t,window,eligible,reserved,slot=NOTE_TOUCH_SLOT,line=false){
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
   // A very high note's arrival (depth 0) projects above the screen, so
   // its face and its line position are both untappable at the arrival
   // time — the note can only be hit early, while its face is still on
   // screen. The arrival indicator is clamped to the top edge (see
   // paintNotePenClamped), so a tap at that clamped arrival — the note's
   // lane, at the top edge — claims the note, as long as the position
   // matches. Only in the slotted pass: the exact pass needs a real hit.
   if(margin>0&&id===null){
    const arrival=projection.point([laneX(note.lane),note.height*.75,0]);
    if(arrival&&arrival[1]<0){
     const reach=margin*unit*(note.joint?JOINT_TOUCH_SLOT/NOTE_TOUCH_SLOT:1);
     const dx=point[0]-arrival[0],dy=point[1]-ARRIVAL_CLAMP_STAGE*unit;
     if(dx*dx+dy*dy<=reach*reach){id=note.index;delta=dt;}
    }
   }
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

// Distance from a tap point to a link stroke's whole visible length. Unlike
// spanDistance (hold coverage, which only tests the 12-unit slice at the
// line the link is currently crossing), a tap targets the stroke as drawn:
// from the judgment line to the far end (or LANE_END). A tap anywhere on
// the visible stroke counts as touching the stroke.
function strokeDistance(point,projection,unit,[,from,a,to,b],slot=0){
 const near=Math.min(a,b),far=Math.max(a,b);
 if(far<-.001||near>LANE_END)return Infinity;
 const depth=Math.max(0,near),back=Math.min(far,LANE_END);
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
