import {LANE_END,NOTE_HALF_DEPTH,noteEdges,projectNotePen,visitAuthoredNote} from './playfield.mjs';

import {MAX_EXACT_TOUCH_IDS} from './replay.mjs';
export {MAX_EXACT_TOUCH_IDS};

// Slack around the exact projected note in stage units (18 at a 480-wide
// stage is about 18 CSS px; the app converts the current canvas scale so a
// phone finger still gets a comparable CSS-pixel slot). It expands the whole
// projected face/pen rather than the lane, so a clearly different height in
// the same lane stays a miss.
export const NOTE_TOUCH_SLOT=18;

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

export function pickProjectedNote(point,{projection,unit,visible},t,window,eligible,reserved,slot=NOTE_TOUCH_SLOT){
 const pick=margin=>{
  let id=null,delta=Infinity;
  // Back-to-front paint order: the later-painted note wins an exact timing tie.
  for(let i=visible.length-1;i>=0;i--){
   const [note,z]=visible[i],dt=Math.abs(note.time-t);
   if(!(dt<=window)||dt>=delta||reserved.has(note.index)||!eligible(note.index))continue;
   if(hitProjectedNote(point,projection,unit,note,z,margin)){id=note.index;delta=dt;}
  }
  return id;
 };
 // Exact projected shape first; only when nothing exact matches, accept the
 // nearest-time note whose slot contains the finger within the timing window.
 const exact=pick(0);
 if(exact!==null)return exact;
 return Number.isFinite(slot)&&slot>0?pick(slot):null;
}
function spanDistance(point,projection,unit,[,from,a,to,b]){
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
 if(first.thin&&last.thin)return penDistance(point,projection,unit,first.left,last.left);
 const corners=[first.left,last.left,last.right,first.right];
 if(containsFace(point,projection.polygon(corners)))return 0;
 return Math.min(...corners.map((p,i)=>penDistance(point,projection,unit,p,corners[(i+1)%4])));
}

export function coveredProjectedLinks(points,{projection,unit,spans},active,rect,w,h){
 const result=new Set();
 for(const contact of points){
  if(result.size>=MAX_EXACT_TOUCH_IDS)break;
  const point=touchCanvasPoint(contact,rect,w,h);if(!point)continue;
  let best=null,bestHead=null,distance=Infinity;
  for(const span of spans){
   const [id,head]=span;
   if(!active.has(id)||result.has(id))continue;
   const d=spanDistance(point,projection,unit,span);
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
