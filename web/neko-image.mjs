// Data-only reader for the saved v1 NekoImage lists. This neither parses the
// optional Code string nor executes a Scratch script or extension.
const MAX_PIXELS = 65536, MAX_RUNS = 16384, MAX_COLORS = 4096, MAX_ROWS = 512;
const integer = v => (typeof v === 'number' ||
  (typeof v === 'string' && /^\d{1,6}$/.test(v))) && Number.isSafeInteger(Number(v))
  ? Number(v) : NaN;
const between = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;

/** Convert one saved image into internal type-0 easyRenderer rows. */
export function compileNekoImage({info, colors, transparency, data}, {
  x=0,y=0,z=300,angleX=0,angleY=0,angleZ=0,size=100,layer=10000,
}={}) {
  if(!Array.isArray(info)||info.length!==3||integer(info[0])!==1||
      !Array.isArray(colors)||colors.length===0||colors.length>MAX_COLORS||
      !Array.isArray(transparency)||transparency.length!==colors.length||
      !Array.isArray(data)||data.length===0||data.length%2||data.length>2*MAX_RUNS) {
    throw new RangeError('Invalid NekoImage lists');
  }
  const width=integer(info[1]), height=integer(info[2]), pixels=width*height;
  if(!between(width,1,MAX_PIXELS)||!between(height,1,MAX_PIXELS)||pixels>MAX_PIXELS||
      ![x,y,z,angleX,angleY,angleZ,layer].every(v=>typeof v==='number'&&Number.isFinite(v))||
      !between(size,.01,10000)||Math.abs(layer)>10000) throw new RangeError('Invalid NekoImage geometry');
  const palette=Array.from(colors,(value,i)=>{
    const alpha=integer(transparency[i]);
    if(typeof value!=='string'||!/^[\da-f]{6}$/i.test(value)||
        !between(alpha,0,100)) throw new RangeError('Invalid NekoImage palette');
    // The saved Draw procedure skips 100; all other values draw as solid.
    return alpha===100?null:'#'+value;
  });
  const step=.01*size, halfWidth=.5*width*step;
  const rad=degrees=>degrees*Math.PI/180;
  const [a,b,c]=[angleX,angleY,angleZ].map(rad);
  const [sx,sy,sz]=[a,b,c].map(Math.sin), [cx,cy,cz]=[a,b,c].map(Math.cos);
  const project=(u,v)=>{
    const vy=v*cx, vz=v*sx;
    const ux=u*cy-vz*sy, uz=u*sy+vz*cy;
    const point=[x+(ux*cz+vy*sz),y+(-ux*sz+vy*cz),z+uz];
    if(!point.every(n=>between(n,-10000,10000))) throw new RangeError('NekoImage endpoint outside renderer range');
    return point;
  };
  const frame=Array(20).fill('');
  let count=0, penX=-halfWidth, penY=.5*height*step, col=0;
  for(let i=0;i<data.length;i+=2){
    const index=integer(data[i])-1;
    let amount=integer(data[i+1]);
    if(!between(index,0,palette.length-1)||!between(amount,1,pixels-count)) {
      throw new RangeError('Invalid NekoImage run');
    }
    count+=amount;
    const color=palette[index];
    while(amount>0){
      const crosses=col+amount>width;
      const part=crosses?width-col:amount;
      if(color!==null){
        if(frame.length/20-1===MAX_ROWS) throw new RangeError('NekoImage draw row limit');
        // The original emits to the far edge only when the run crosses the
        // row; a run ending exactly at width emits to the last pixel center.
        const endX=crosses?halfWidth:penX+(part-1)*step;
        frame.push(layer,0,...project(penX,penY),...project(endX,penY),step,color,
          '','','','','','','','','','');
      }
      if(crosses){
        penX=-halfWidth;
        penY+=-.01*size;
        col=0;
      }else{
        penX+=part*step;
        col+=part;
      }
      amount-=part;
    }
  }
  if(count!==pixels) throw new RangeError('Incomplete NekoImage pixel data');
  return frame;
}
