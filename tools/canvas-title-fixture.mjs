// Click helpers for the Canvas-drawn title, nyaddon and replay-overlay
// controls. The old #start / [data-nya=...] / #replay-*-dialog-* locators are
// gone; positions come from the same layout functions and scene datasets the
// app uses, so the helper cannot drift from the drawn controls.
export async function titleStartPoint(page){
 return page.evaluate(async()=>{
  const {titleStartPoint}=await import('/title-stage.mjs');
  return titleStartPoint(window.innerWidth,window.innerHeight,document.body.dataset.screenMode);
 });
}
export async function tapTitleStart(page){
 const p=await titleStartPoint(page);
 await page.touchscreen.tap(p.x,p.y);
}
export async function clickTitleStart(page){
 const p=await titleStartPoint(page);
 await page.mouse.click(p.x,p.y);
}
export async function titleVolumePoint(page,channel,part='pill'){
 return page.evaluate(async({channel,part})=>{
  const {titleVolumeLayout}=await import('/title-audio.mjs');
  const layout=titleVolumeLayout(window.innerWidth,window.innerHeight,document.body.dataset.screenMode);
  const r=layout[channel][part];
  return {x:r.x+r.w/2,y:r.y+r.h/2,rect:r};
 },{channel,part});
}
export async function titleVolumeValue(page,channel){
 return page.evaluate(channel=>{
  const saved=JSON.parse(localStorage.getItem('rustlaser-audio-volume')??'null');
  return saved?.[channel]??20;
 },channel);
}
// Boot readiness, replacing the old !document.querySelector('#start').disabled
// wait: titleReady is set where mountGame used to enable #start.
export async function waitTitleReady(page,timeout=20000){
 await page.waitForFunction(()=>document.body.dataset.titleReady==='true',null,{polling:25,timeout});
}
export async function nyaPoint(page,id){
 return page.evaluate(id=>{
  const canvas=document.querySelector('#nyaddon canvas');
  const scene=JSON.parse(canvas.dataset.nyaScene||'{}');
  const item=(scene.items||[]).find(i=>i.id===id);
  if(!item)throw new Error('no nyaddon item '+id);
  const r=canvas.getBoundingClientRect();
  return {x:r.left+scene.px+(item.x+item.w/2)*scene.scale,
   y:r.top+scene.py+(item.y+item.h/2)*scene.scale};
 },id);
}
export async function tapNya(page,id){
 const p=await nyaPoint(page,id);
 await page.touchscreen.tap(p.x,p.y);
}
export async function clickNya(page,id){
 const p=await nyaPoint(page,id);
 await page.mouse.click(p.x,p.y);
}
// CSS-pixel rect of a nyaddon scene item, or null when it is not present
// (filtered out, or on another page). Same scene mapping as nyaPoint.
export async function nyaRect(page,id){
 return page.evaluate(id=>{
  const canvas=document.querySelector('#nyaddon canvas');
  const scene=JSON.parse(canvas.dataset.nyaScene||'{}');
  const item=(scene.items||[]).find(i=>i.id===id);
  if(!item)return null;
  const r=canvas.getBoundingClientRect();
  return {x:r.left+scene.px+item.x*scene.scale,y:r.top+scene.py+item.y*scene.scale,
   w:item.w*scene.scale,h:item.h*scene.scale};
 },id);
}
export async function waitNya(page,id,timeout=20000){
 await page.waitForFunction(id=>{
  const canvas=document.querySelector('#nyaddon canvas');
  const scene=JSON.parse(canvas.dataset.nyaScene||'{}');
  return (scene.items||[]).some(i=>i.id===id);
 },id,{polling:25,timeout});
}
export async function nyaCount(page,id){
 return page.evaluate(id=>{
  const canvas=document.querySelector('#nyaddon canvas');
  const scene=JSON.parse(canvas.dataset.nyaScene||'{}');
  return (scene.items||[]).filter(i=>i.id===id).length;
 },id);
}
export async function overlayPoint(page,key){
 return page.evaluate(key=>{
  const canvas=document.querySelector('#replay-overlay-canvas');
  const scene=JSON.parse(canvas.dataset.overlayScene||'{}');
  const all=[...(scene.items||[]),...(scene.footer||[])];
  const rect=key==='close'?scene.close:all.find(i=>i.key===key)?.rect;
  if(!rect)throw new Error('no overlay control '+key);
  const r=canvas.getBoundingClientRect();
  return {x:r.left+scene.px+(rect[0]+rect[2]/2)*scene.sx,
   y:r.top+scene.py+(rect[1]+rect[3]/2)*scene.sy};
 },key);
}
export async function clickOverlay(page,key){
 const p=await overlayPoint(page,key);
 await page.mouse.click(p.x,p.y);
}
export async function tapOverlay(page,key){
 const p=await overlayPoint(page,key);
 await page.touchscreen.tap(p.x,p.y);
}
