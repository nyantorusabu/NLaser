import {clipStageCameraSegment, spatialLineStrokes} from './playfield.mjs';
export {spatialLineStrokes} from './playfield.mjs';

// The Scratch stage's easyRenderer list starts with 20 bookkeeping cells.
// Each following 20-cell row is already ordered by the original producer.
const ROW_CELLS = 20, LINE_3D = 0, LINE = 1, RECTANGLE = 4, MAX_ROWS = 512;
const coordinate = value => {
  if (typeof value !== 'number' &&
      !(typeof value === 'string' && value.trim() !== '')) return NaN;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= 10_000 ? n : NaN;
};
const hexColor = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);

function rowCount(list) {
  if(!Array.isArray(list)||list.length<ROW_CELLS||
      list.length%ROW_CELLS||list.length>(1+MAX_ROWS)*ROW_CELLS)return -1;
  return list.length/ROW_CELLS-1;
}

// An internal subset, not a Scratch interpreter or a public add-on loader.
export function decodeModDrawCommands(list) {
  if(rowCount(list)<0)throw new RangeError('Invalid easyRenderer frame length');
  const commands = [];
  for (let i = ROW_CELLS; i < list.length; i += ROW_CELLS) {
    const type = coordinate(list[i + 1]);
    const layer = coordinate(list[i]);
    if (!Number.isFinite(layer)) continue;
    if (type === LINE_3D) {
      // Unlike LINE, size follows both xyz positions, and is in world units.
      // Preserve the original endpoints for the camera-aware stage.
      const values = Array.from({length:7}, (_, j) => coordinate(list[i+2+j]));
      // In the original, only a literal empty endpoint starts the dot branch.
      if (list[i+5] === '') values.splice(3,3,...values.slice(0,3));
      const [x,y,z,a,b,c,weight] = values;
      const color = list[i+9];
      if (values.every(Number.isFinite) && weight > 0 && hexColor(color)) {
        commands.push({type,layer,color,from:[x,y,z],to:[a,b,c],weight});
      }
      continue;
    }
    if (type === LINE) {
      // Row order is x1, y1, width1, x2, y2, width2, color.
      const x = coordinate(list[i+2]), y = coordinate(list[i+3]), weight = coordinate(list[i+4]);
      const point = list[i+5] === '';
      const a = point ? x : coordinate(list[i+5]), b = point ? y : coordinate(list[i+6]);
      const endWidth = list[i+7] === '' ? weight : coordinate(list[i+7]);
      const color = list[i+8];
      if ([x,y,a,b,weight].every(Number.isFinite) && weight >= .1 &&
          weight === endWidth && hexColor(color)) {
        commands.push({type,layer,color,stroke:[[x,y],[a,b],weight]});
      }
      continue;
    }
    if (type !== RECTANGLE) continue;
    const [x,y,width,height] = [i+2,i+3,i+4,i+5].map(j => coordinate(list[j]));
    const color = list[i + 6];
    if (![x,y,width,height].every(Number.isFinite) || width <= 0 ||
        height <= 0 || !hexColor(color)) continue;
    commands.push({type,layer,x,y,width,height,color});
  }
  return commands;
}

// Geometry passed to original drawLINE, in Scratch stage units (+y up).
// Keep both widths; the actual tapered pen renderer is a separate operation.
export function projectModLine3D({from,to,weight},toCamera,[offsetX=0,offsetY=0,zoom=1]=[]) {
  if (![offsetX,offsetY,zoom].every(Number.isFinite)||zoom<=0) return null;
  const clipped=clipStageCameraSegment(toCamera(from),toCamera(to));
  if(!clipped)return null;
  const focal=400*zoom;
  const end=([x,y,z])=>[x/z*focal+offsetX,y/z*focal+offsetY,(focal/z)*weight];
  const projected=clipped.map(end);
  return projected.flat().every(Number.isFinite)?projected:null;
}

export function rectangleStrokes({x,y,width,height}) {
  const strokes = [];
  // Original drawRECT paints four round-ended strokes per pass, not fillRect.
  // Its drawLINE discards widths below 0.1 stage unit.
  for (let weight = Math.min(width,height); weight >= .1; weight *= .15) {
    const dx = (width-weight)*.5, dy = (height-weight)*.5;
    const corners = [[x+dx,y-dy],[x+dx,y+dy],[x-dx,y+dy],[x-dx,y-dy]];
    for (let i=0;i<4;i++) strokes.push([corners[i],corners[(i+3)%4],weight]);
  }
  return strokes;
}

// Host boundary for already-produced frames. No callbacks or Scratch code run
// here. An oversized producer cannot discard accepted rows from other sources.
export function createModDrawFrame() {
  let rows=0, commands=[];
  return Object.freeze({
    submit(list) {
      const count=rowCount(list);
      if(count<0||rows+count>MAX_ROWS)return false;
      const decoded=decodeModDrawCommands(list);
      rows+=count;
      commands.push(...decoded);
      return true;
    },
    draw(ctx,width,height,camera) {
      const pending=commands;
      rows=0;
      commands=[];
      // Stable sort matches easyRenderer's insertion after equal layers.
      paintModCommands(ctx,pending.sort((a,b)=>a.layer-b.layer),width,height,camera);
    },
  });
}

// Predecode one immutable snapshot. The playfield can paint it without parsing
// rows again on each animation tick.
export function prepareModDrawFrame(list, accepts=()=>true) {
  const commands=decodeModDrawCommands(list);
  if(commands.length!==rowCount(list)||!commands.every(accepts))throw new RangeError('Unsupported Mod layer rows');
  commands.sort((a,b)=>a.layer-b.layer);
  return (ctx,width,height,camera)=>paintModCommands(ctx,commands,width,height,camera);
}

// Pass the Canvas logical size, not its backing-store dimensions.
export function drawModCommands(ctx, list, width, height, camera) {
  paintModCommands(ctx,decodeModDrawCommands(list),width,height,camera);
}

function paintModCommands(ctx,commands,width,height,camera) {
  // No implicit camera for callers using only the original 2D commands.
  const hasCamera=typeof camera?.toCamera==='function';
  if(!commands.some(command=>hasCamera||command.type!==LINE_3D)||
      !(width>0&&height>0)||!Number.isFinite(width+height))return;
  const scale = Math.min(width/480,height/360);
  ctx.save();
  try {
    ctx.translate(width/2,height/2);
    ctx.scale(scale,-scale);
    ctx.beginPath();
    ctx.rect(-240,-180,480,360);
    ctx.clip();
    ctx.lineCap='round';
    ctx.globalAlpha=1;
    for (const command of commands) {
      if(command.type===LINE_3D&&!hasCamera)continue;
      ctx.strokeStyle=ctx.fillStyle=command.color;
      let strokes;
      if(command.type===LINE_3D) {
        const projected=projectModLine3D(command,camera.toCamera,camera.lens);
        if(!projected)continue;
        strokes=spatialLineStrokes(...projected);
      } else {
        strokes=command.type===LINE?[command.stroke]:rectangleStrokes(command);
      }
      for (const [[x,y],[a,b],requested] of strokes) {
        // Scratch Pen clamps its own diameter after the game filters small commands.
        const weight = Math.min(1200,Math.max(1,requested));
        ctx.beginPath();
        if (x===a && y===b) {
          ctx.arc(x,y,weight/2,0,Math.PI*2);
          ctx.fill();
        } else {
          ctx.lineWidth=weight;
          ctx.moveTo(x,y);
          ctx.lineTo(a,b);
          ctx.stroke();
        }
      }
    }
  } finally { ctx.restore(); }
}
