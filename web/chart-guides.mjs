import {laneX, DEFAULT_SCROLL, LANE_START, LANE_END} from './playfield.mjs';

function point(wasm, row, mirror) {
  if(!Array.isArray(row)||row.length<3||row.slice(0,3).some(v=>typeof v!=='string'||!v.trim()||!Number.isFinite(Number(v))))return null;
  const [beat,lane,height]=row.map(Number);
  if(Math.abs(beat)>10000||Math.abs(lane)>10000||Math.abs(height)>10000)return null;
  const z=wasm.chart_position_at_beat(beat)*DEFAULT_SCROLL;
  return Number.isFinite(z)?[laneX(mirror?5-lane:lane),height*.75,z || 0]:null;
}

/** Guide links address the one-based guide list, not chart rows or notes.
 * Keep the source drawing order even when a negative speed reverses endpoints. */
export function compileGuides(wasm, rows, {mirror=false}={}) {
  const points=rows.map(row=>point(wasm,row,mirror));
  const segments=[];
  for(let i=0;i<rows.length;i++){
    const a=points[i],links=typeof rows[i]?.[3]==='string'?rows[i][3].split(','):[];
    if(!a)continue;
    for(const token of links){
      const index=Number(token),b=Number.isSafeInteger(index)&&index>0?points[index-1]:null;
      if(b)segments.push(a[2]>b[2]?[b,a]:[a,b]);
    }
  }
  return segments;
}

export function createGuideTrack(segments) {
  // Bounding tree in source order. Dense custom charts can skip whole spans
  // without sorting the visible links or traversing every link each frame.
  let base=1;
  while(base<segments.length)base*=2;
  const near=new Float64Array(base*2).fill(Infinity),far=new Float64Array(base*2).fill(-Infinity);
  for(let i=0;i<segments.length;i++){
    near[base+i]=segments[i][0][2];far[base+i]=segments[i][1][2];
  }
  for(let i=base-1;i>0;i--){
    near[i]=Math.min(near[i*2],near[i*2+1]);far[i]=Math.max(far[i*2],far[i*2+1]);
  }
  return {
    hasGuides:segments.length>0,
    /** Return the highest guide at the judgment plane, in world units. */
    visit(scroll, draw) {
      const min=scroll+LANE_START, max=scroll+LANE_END;
      let height=0;
      function visitNode(i){
        if(near[i]>max||far[i]<min)return;
        if(i<base){visitNode(i*2);visitNode(i*2+1);return;}
        const [a,b]=segments[i-base],az=a[2],bz=b[2];
        const interpolate=(x,y,z)=>x+(y-x)*(z-az)/(bz-az);
        if(az<=scroll&&scroll<=bz&&az!==bz)height=Math.max(height,interpolate(a[1],b[1],scroll));
        const start=az<min?[interpolate(a[0],b[0],min),interpolate(a[1],b[1],min),LANE_START]:[a[0],a[1],az-scroll];
        const end=bz>max?[interpolate(a[0],b[0],max),interpolate(a[1],b[1],max),LANE_END]:[b[0],b[1],bz-scroll];
        draw(start,end);
      }
      visitNode(1);
      return height;
    },
  };
}
