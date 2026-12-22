// NODENOTE Style — the real NODENOTE 1.0.2 look, re-implemented from its
// described behaviour (styles/base.css, content/selectPanel.js,
// content/readyPanel.js, content/playWindow.js, content/editor.js,
// editor/craft.js in local-evidence/nodenote_1_0_2, reference only).
// No 1.0.2 code, art or assets are copied or shipped: every value below is
// re-derived here and every drawing routine is written for Ne:Laser's
// Canvas stages. The accent is #88ddff only; the earlier #99d9f9 and the
// stray #bfbfbd are gone from every NODENOTE path.
//
// Reference facts recorded for the user (remediation-plan.md, WS4):
// the 1.0.2 source itself also defines --nn-p-accent:#99d9f9 (select-panel
// tab/list strip) and --nn-u-button-bg:#bfbfbd (default button). This
// module follows the assigned direction (#88ddff only) and the discrepancy
// is flagged as unconfirmed rather than decided here.

// Dark neutral greys + the single accent. Panel chrome is #f7f9fa on ink
// #262626; the editor canvas is ink with a #333/#555 grid and #ff4d55
// highlights; unselected cards use the dim grey #a3a3a1.
export const NODE_PALETTE=Object.freeze({
 accent:'#88ddff', ink:'#262626', panel:'#f7f9fa', surface:'#333333',
 dim:'#a3a3a1', subtle:'#6f6f6d', red:'#ff4d55', head:'#ffdd88',
 line:'#555555', subgrid:'#333333', white:'#ffffff', card:'#a3a3a1',
 rail:'#dce1e4',
});
// Picker/settings chrome. Same keys as the old NODE_CHROME so existing
// callers keep working; values are the real ones now.
export const NODE_CHROME=Object.freeze({
 white:NODE_PALETTE.panel, blue:NODE_PALETTE.card, active:NODE_PALETTE.accent,
 side:NODE_PALETTE.rail, ink:NODE_PALETTE.ink,
});

// System sans-serif label with truncation at a character boundary, never
// stretched. The real NODENOTE uses a system sans-serif, never a pixel font.
export function nodeText(ctx,value,x,y,size,max,align='left',color=NODE_PALETTE.ink){
 if(!value||max<=0)return;
 ctx.save();ctx.fillStyle=color;ctx.font='700 '+size+'px system-ui,sans-serif';
 ctx.textAlign=align;ctx.textBaseline='middle';
 let copy=String(value);
 if(ctx.measureText(copy).width>max){
  const chars=Array.from(copy);
  while(chars.length&&ctx.measureText(chars.join('')+'…').width>max)chars.pop();
  copy=chars.length?chars.join('')+'…':'';
 }
 if(copy)ctx.fillText(copy,x,y);
 ctx.restore();
}

// The ink window frame: 1.6-unit stroke, square corners, never rounded.
// The frame is stroked centred on the given rect so it stays inside it.
export function drawNodeWindowFrame(ctx,x,y,w,h,frame=1.6){
 ctx.save();ctx.strokeStyle=NODE_PALETTE.ink;ctx.lineWidth=frame;
 ctx.strokeRect(x+frame/2,y+frame/2,Math.max(0,w-frame),Math.max(0,h-frame));
 ctx.restore();
}

// The dark header band: ink fill with a white title and a dim subtitle.
export function drawNodeHeaderBand(ctx,x,y,w,h,title,sub=''){
 ctx.save();
 ctx.fillStyle=NODE_PALETTE.ink;ctx.fillRect(x,y,w,h);
 if(title)nodeText(ctx,title,x+8,y+h/2-((sub)?5:0),Math.min(16,h*0.45),w-16,'left',NODE_PALETTE.white);
 if(sub)nodeText(ctx,sub,x+8,y+h/2+9,10,w-16,'left',NODE_PALETTE.dim);
 ctx.restore();
}

// The N button: 72x72 rounded square (radius 12), ink background, the N
// glyph in panel white, a 1.6 grey outline. `size` is the drawn side;
// the glyph is 0.62 of the background, as in the real launcher.
export function drawNButton(ctx,x,y,size=72){
 const r=12*size/72;
 ctx.save();
 ctx.beginPath();ctx.roundRect(x,y,size,size,r);
 ctx.fillStyle=NODE_PALETTE.ink;ctx.fill();
 ctx.strokeStyle=NODE_PALETTE.dim;ctx.lineWidth=1.6*size/72;ctx.stroke();
 nodeText(ctx,'N',x+size/2,y+size/2+size*0.02,size*0.62,size*0.8,'center',NODE_PALETTE.panel);
 ctx.restore();
 return {x,y,size,radius:r};
}

// Search matching for the select panel: every whitespace-separated term
// must appear in the title, the author or the level. Empty query matches.
export function nodeSearchMatch({title='',author='',level=''}={},query=''){
 const terms=String(query??'').toLowerCase().split(/\s+/).filter(Boolean);
 if(!terms.length)return true;
 const hay=[String(title??''),String(author??''),String(level??'')].join(' ').toLowerCase();
 return terms.every(term=>hay.includes(term));
}

// Difficulty-card spanner zone: the rightmost 40 units of the card, full
// row height. Hovering a card turns it ink and shows a grey rectangle with
// a spanner there; the left part plays, the spanner opens the editor.
export const NODE_SPANNER_WIDTH=40;
export function nodeSpannerZone(cardX,cardRight,rowY,rowHeight=50){
 return [cardRight-NODE_SPANNER_WIDTH,rowY-rowHeight/2,NODE_SPANNER_WIDTH,rowHeight];
}
// The spanner glyph itself: a grey rectangle with an ink wrench.
export function drawNodeSpanner(ctx,x,y,w,h){
 ctx.save();
 ctx.fillStyle=NODE_PALETTE.dim;ctx.fillRect(x,y,w,h);
 ctx.strokeStyle=NODE_PALETTE.ink;ctx.lineWidth=2;ctx.lineCap='round';ctx.lineJoin='round';
 const cx=x+w/2,cy=y+h/2;
 // Open jaw + handle, drawn as one small wrench.
 ctx.beginPath();ctx.arc(cx-2,cy-5,5,Math.PI*0.15,Math.PI*1.25);ctx.stroke();
 ctx.beginPath();ctx.moveTo(cx+1,cy-1);ctx.lineTo(cx+6,cy+8);ctx.stroke();
 ctx.restore();
}

// In-screen play window (decided B2): the playfield is framed as a window
// inside the fullscreen frame. Returns the frame rect and the two
// top-left button rects (back, reset) in stage units of the 480x360 plane.
export function nodePlayWindowGeometry(){
 return {
  frame:{x:0,y:0,w:480,h:360},
  back:{x:8,y:8,w:36,h:36},
  reset:{x:48,y:8,w:36,h:36},
 };
}

// The floating chart thumbnail: a miniature of the visible notes as white
// plates on the #262626 edit canvas, with an ink frame. The same view
// renders to an offscreen canvas for the clipboard PNG.
export function drawNodeThumbnail(ctx,x,y,w,h,notes,beatMin,beatMax){
 ctx.save();
 ctx.fillStyle=NODE_PALETTE.background;ctx.fillRect(x,y,w,h);
 const span=Math.max(1e-9,beatMax-beatMin);
 for(const note of notes){
  if(note.beat<beatMin||note.beat>beatMax)continue;
  const nx=x+((note.lane-0.5)/4)*w,nw=Math.max(2,((note.width??1)/4)*w);
  const ny=y+h-((note.beat-beatMin)/span)*h;
  const nh=Math.max(2,((note.height??0)/span)*h);
  ctx.fillStyle='#ffffff';ctx.fillRect(nx,ny-nh,nw,nh);
  ctx.strokeStyle=NODE_PALETTE.ink;ctx.lineWidth=1;ctx.strokeRect(nx+0.5,ny-nh+0.5,nw-1,nh-1);
 }
 ctx.strokeStyle=NODE_PALETTE.ink;ctx.lineWidth=1.6;ctx.strokeRect(x+0.8,y+0.8,w-1.6,h-1.6);
 ctx.restore();
 return {x,y,w,h};
}
export function nodeThumbnailGeometry(editX,editW,editTop){
 return {x:editX+editW-96,y:editTop,w:96,h:96};
}
