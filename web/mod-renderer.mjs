import {clipStageCameraSegment, spatialLineStrokes} from './playfield.mjs';
import {drawStageText} from './glyph-stage.mjs';
import {drawOriginalArt} from './original-art.mjs';
export {spatialLineStrokes} from './playfield.mjs';

// The Scratch stage's easyRenderer list starts with 20 bookkeeping cells.
// Each following 20-cell row is already ordered by the original producer.
const ROW_CELLS = 20, LINE_3D = 0, LINE = 1, TEXT = 2, IMAGE = 3, RECTANGLE = 4, MAX_ROWS = 512;
// Type numbers are the original's, not the docs': 2 is text, 3 is image.
const coordinate = value => {
  if (typeof value !== 'number' &&
      !(typeof value === 'string' && value.trim() !== '')) return NaN;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= 10_000 ? n : NaN;
};
const hexColor = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const positiveOr = (value, fallback) => {
  const n = coordinate(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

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
    if (type === TEXT) {
      // Row order is text, x, y, Dx, Dy, size, color, ghost, align, cut1, cut2.
      // Dx/Dy default to 0.15*size, size to 100, color to white, ghost to 0.
      const x = coordinate(list[i+3]), y = coordinate(list[i+4]);
      const size = positiveOr(list[i+7], 100);
      const color = hexColor(list[i+8]) ? list[i+8] : '#ffffff';
      if (![x, y].every(Number.isFinite)) continue;
      commands.push({
        type, layer, text: list[i+2] === undefined || list[i+2] === null ? '' : String(list[i+2]),
        x, y, dx: positiveOr(list[i+5], .15 * size), dy: positiveOr(list[i+6], .15 * size),
        size, color, ghost: Math.max(0, Math.min(100, coordinate(list[i+9]) || 0)),
        align: typeof list[i+10] === 'string' ? list[i+10] : '',
        cut1: list[i+11] === '' || list[i+11] === undefined ? '' : list[i+11],
        cut2: list[i+12] === '' || list[i+12] === undefined ? '' : list[i+12],
      });
      continue;
    }
    if (type === IMAGE) {
      // Row order is name, x, y, dir, size, color, ghost.
      const name = list[i+2];
      const x = coordinate(list[i+3]), y = coordinate(list[i+4]);
      if (typeof name !== 'string' || !name || ![x, y].every(Number.isFinite)) continue;
      commands.push({
        type, layer, name, x, y,
        dir: coordinate(list[i+5]) || 0,
        size: positiveOr(list[i+6], 100),
        color: hexColor(list[i+7]) ? list[i+7] : '',
        ghost: Math.max(0, Math.min(100, coordinate(list[i+8]) || 0)),
      });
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

// The original main drawTEXT markup, as a pure parse. `:` opens a span that
// closes at the next `:`: `:#rrggbb:` changes the colour (a bare `#` resets
// to the row colour), `:r:` is one random character, `:name:` is a named
// costume cell, `::` is a literal colon. `\n` breaks the line, `\\` is a
// literal backslash. Characters are counted for the cut range; colour cells
// are not. An unterminated span or escape draws `syntax error!` instead,
// which is what the original does. Returns lines of cells; a line's display
// width counts drawn cells only (chars and emoji), never colour cells.
const RANDOM_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモラリルレロワヲン';
export function parseModText(text, cut1, cut2) {
  const str = typeof text === 'string' ? text : '';
  const from = cut1 === '' || cut1 === undefined || cut1 === null || !Number.isFinite(Number(cut1)) ? -Infinity : Number(cut1);
  const to = cut2 === '' || cut2 === undefined || cut2 === null || !Number.isFinite(Number(cut2)) ? Infinity : Number(cut2);
  const lines = [[]];
  let count = 0, status = '-', span = '';
  const addCell = cell => { lines[lines.length - 1].push(cell); };
  const addDrawn = cell => { count++; if (count >= from && count <= to) addCell(cell); };
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    if (status === '-') {
      if (ch === ':') { status = ':'; span = ''; }
      else if (ch === '\\') { status = '\\'; span = ''; }
      else addDrawn({char: ch});
      i++;
    } else if (status === ':') {
      if (ch === ':') {
        if (span === '') addDrawn({char: ':'});
        else if (span === 'r') addDrawn({char: RANDOM_CHARS[Math.floor(Math.random() * RANDOM_CHARS.length)]});
        else if (span.startsWith('#')) addCell({color: span === '#' ? null : span});
        else addDrawn({emoji: span});
        status = '-';
        i++;
      } else { span += ch; i++; }
    } else {
      if (ch === 'n') lines.push([]);
      else addDrawn({char: ch});
      status = '-';
      i++;
    }
  }
  if (status !== '-') return parseModText('syntax error!', '', '');
  return {lines: lines.map(cells => ({
    cells,
    displayWidth: cells.filter(cell => cell.char !== undefined || cell.emoji !== undefined).length,
  }))};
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

// Paint commands already decoded by a sandbox tick. The loader keeps the
// decoded rows from its tick instead of re-parsing the raw 20-cell list.
export function drawModDrawCommands(ctx, commands, width, height, camera) {
  if (!Array.isArray(commands)) return;
  paintModCommands(ctx, commands, width, height, camera);
}

function paintModCommands(ctx,commands,width,height,camera) {
  // No implicit camera for callers using only the original 2D commands.
  const hasCamera=typeof camera?.toCamera==='function';
  if(!commands.some(command=>hasCamera||command.type!==LINE_3D)||
      !(width>0&&height>0)||!Number.isFinite(width+height))return;
  const scale = Math.min(width/480,height/360);
  const strokes=commands.filter(command=>command.type===LINE_3D||command.type===LINE||command.type===RECTANGLE);
  const overlays=commands.filter(command=>command.type===TEXT||command.type===IMAGE);
  ctx.save();
  try {
    ctx.translate(width/2,height/2);
    ctx.scale(scale,-scale);
    ctx.beginPath();
    ctx.rect(-240,-180,480,360);
    ctx.clip();
    ctx.lineCap='round';
    ctx.globalAlpha=1;
    for (const command of strokes) {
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
  if (!overlays.length) return;
  // Text and images paint in pixel space: the stage transform above flips y,
  // which would mirror glyphs and costumes. Positions and advances convert
  // from stage units (480x360, +y up) to pixels here.
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(width/2-240*scale,height/2-180*scale,480*scale,360*scale);
    ctx.clip();
    for (const command of overlays) {
      if (command.type===TEXT) paintModText(ctx,command,width,height,scale);
      else paintModImage(ctx,command,width,height,scale);
    }
  } finally { ctx.restore(); }
}

// Only the two allow-listed costumes paint. Anything else is a row the
// producer wrote but the host has no art for, and is skipped, not guessed.
const MOD_IMAGE_COSTUMES = {arrow: 'arrow', '013chan': 'resultCharacter'};
function paintModImage(ctx,command,width,height,scale) {
  const key = MOD_IMAGE_COSTUMES[command.name];
  if (!key) return;
  const px = width/2 + command.x*scale, py = height/2 - command.y*scale;
  // drawOriginalArt takes a Scratch size (100 is native, bitmapResolution 2
  // is inside its size/200 factor); scale it to pixels here. Its angle is
  // clockwise on screen in this unflipped ctx, and the original's dir is
  // exactly that visual clockwise rotation (dir 180 points the arrow down,
  // dir -90 leaves 013chan upright).
  drawOriginalArt(ctx,key,px,py,command.size*scale,{
    color: command.color || undefined,
    angle: command.dir,
    alpha: Math.max(0,Math.min(1,1-command.ghost*0.01)),
  });
}

function paintModText(ctx,command,width,height,scale) {
  const {lines} = parseModText(command.text,command.cut1,command.cut2);
  if (!lines.some(line => line.displayWidth > 0)) return;
  const alignX = (command.align?.[0] ?? 'L').toUpperCase();
  const alignY = (command.align?.[1] ?? 'U').toUpperCase();
  const dx = command.dx*scale, dy = command.dy*scale;
  // drawTEXT anchors: x is the first/last/centre column per alignX, y is the
  // first/last/centre line per alignY; each line is placed from line 1 down.
  const alignYOffset = alignY === 'U' ? 0 : (lines.length-1)*command.dy*(alignY === 'C' ? .5 : 1);
  ctx.save();
  ctx.globalAlpha = Math.max(0,Math.min(1,1-command.ghost*0.01));
  try {
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      if (!line.displayWidth) continue;
      const yStage = command.y + (1-(li+1))*command.dy + alignYOffset;
      const py = height/2 - yStage*scale;
      const alignXOffset = alignX === 'L' ? 0 : (line.displayWidth-1)*command.dx*(alignX === 'C' ? .5 : 1);
      let col = 0, color = command.color, run = '';
      const flushRun = () => {
        if (!run) return;
        // drawStageText's left alignment starts at its x; the first costume
        // centre sits half an advance in, which is the drawTEXT anchor.
        const px = width/2 + (command.x + col*command.dx - alignXOffset)*scale - dx/2;
        drawStageText(ctx,run,px,py,dx,Infinity,'left',color);
        col += Array.from(run).length;
        run = '';
      };
      for (const cell of line.cells) {
        if (cell.color !== undefined) { flushRun(); color = cell.color ?? command.color; continue; }
        if (cell.emoji !== undefined) {
          flushRun();
          const px = width/2 + (command.x + col*command.dx - alignXOffset)*scale;
          drawOriginalArt(ctx,cell.emoji,px,py,command.size*3.75*scale,{alpha: 1});
          col++;
          continue;
        }
        run += cell.char;
      }
      flushRun();
    }
  } finally { ctx.restore(); }
}
