// ALL now presents one row per Map/difficulty/source; in EDIT mode a tap opens the editor.
// Drive the user-visible selection directly.
export async function enterEditorFromAll(page,{title,level,copy=false}){
 const candidates=page.locator('#pick-list button').filter({has:page.getByText(title,{exact:true})});
 await candidates.first().waitFor({state:'visible'});
 const copySelector='#pick-list button:is([aria-label*="cpy"],[aria-label*="編集コピー"])';
 const baseSelector='#pick-list button:not([aria-label*="cpy"]):not([aria-label*="編集コピー"])';
 const pool=page.locator(copy?copySelector:baseSelector).filter({has:page.getByText(title,{exact:true})});
 const rows=pool;
 const count=await rows.count();
 for(let i=0;i<count;i++){
  const row=rows.nth(i);
  const value=(await row.locator('.pick-level strong').textContent().catch(()=>''))?.trim();
  if(value!==String(level))continue;
  await row.tap();
  await page.waitForFunction(()=>document.body.dataset.phase==='editor',undefined,{timeout:22000});
  return;
 }
 throw new Error('Matching difficulty row not found: '+title+' level '+level);
}

// The editor canvas is the one transparent hit layer: every toolbar tool,
// slider and event track is drawn on it and hit-tested in layout units.
// These helpers drive it by the same dock rects the canvas paints, instead
// of the removed [data-tool] DOM buttons.
export const editorCanvas=page=>page.locator('#chart-editor > canvas');
// Live state the hit layer needs to decide visibility/disabled. Tests that
// tap a tool which is disabled in the current state pass the matching field.
export const editorHitState=(over={})=>({style:'ne013',mode:'note',guideActive:false,previewing:false,
 confirming:false,saving:false,modVisible:false,exportOpen:false,recordingBusy:false,
 canUndo:true,canRedo:true,selectedCount:99,recordingAvailable:true,
 eventCounts:{tempo:1,speed:1,camera:1,colors:1},...over});
export async function editorTargetPoint(page,id,state={}){
 const point=await editorTargetBox(page,id,state);
 return {x:point.x+point.width/2,y:point.y+point.height/2,disabled:point.disabled};
}
export async function editorTargetBox(page,id,state={}){
 const box=await page.evaluate(async({id,state})=>{
  const {editorViewport,editorHitTargets}=await import('./editor-stage.mjs');
  const root=document.querySelector('#chart-editor');
  const rect=root.getBoundingClientRect();
  const style=root.dataset.editStyle||document.querySelector('#chart-editor > canvas').dataset.editStyle||'ne013';
  const layout=editorViewport(rect.width,rect.height,document.body.dataset.screenMode||'scratch',style);
  // The transport strip is collapsed by default: the live expanded
  // state decides whether the playtest tools exist as hit targets.
  const liveExpanded=document.querySelector('#chart-editor > canvas').dataset.transportExpanded==='true';
  const targets=editorHitTargets(layout,{...state,transportExpanded:state.transportExpanded??liveExpanded,style});
  const target=targets.find(t=>t.id===id);
  if(!target)return null;
  const [x,y,w,h]=target.rect;
  const {px,py,sx,sy}=layout;
  return {x:rect.left+px+x*sx,y:rect.top+py+y*sy,width:w*sx,height:h*sy,disabled:target.disabled};
 }, {id,state});
 if(!box)throw new Error('no editor hit target '+id);
 return box;
}
export async function tapEditorTool(page,id,state={}){
 const point=await editorTargetPoint(page,id,state);
 if(point.disabled)throw new Error('editor tool is disabled: '+id);
 await page.mouse.click(point.x,point.y);
}
// Open the collapsed transport strip (one tap on the expand affordance
// above the toolbar); a no-op when it is already expanded or when the
// style has no strip, so playtest taps can call it unconditionally.
export async function expandTransportStrip(page){
 const state=await page.evaluate(()=>{
  const canvas=document.querySelector('#chart-editor > canvas');
  return {expanded:canvas.dataset.transportExpanded==='true',
   hasStrip:(canvas.dataset.visibleTools??'').split(',').includes('transportExpand')};
 });
 if(state.hasStrip&&!state.expanded)await tapEditorTool(page,'transportExpand');
}
// Tap a button row in the open bottom sheet by its 0-based row index.
// The sheet opens at half, so drag the handle up to full first, where
// every row is visible without scrolling: rows are 38 tall with an 8
// gap under a 24 handle and a 34 header (ne013; re013 headers are 28).
export async function tapSheetButton(page,index){
 const sheet=page.locator('[data-editor-panels] > canvas');
 const box=await sheet.boundingBox();
 const handleX=box.x+box.width/2,handleY=box.y+12;
 await page.mouse.move(handleX,handleY);
 await page.mouse.down();
 await page.mouse.move(handleX,handleY-200,{steps:12});
 await page.mouse.up();
 await page.waitForTimeout(300);
 const full=await sheet.boundingBox();
 await page.mouse.click(full.x+full.width/2,full.y+24+34+index*46+19);
}
export async function editorToolAt(page,x,y,state={}){
 return page.evaluate(async({x,y,state})=>{
  const {editorViewport,editorHitTargets,hitEditorTarget}=await import('./editor-stage.mjs');
  const root=document.querySelector('#chart-editor');
  const rect=root.getBoundingClientRect();
  const style=root.dataset.editStyle||'ne013';
  const layout=editorViewport(rect.width,rect.height,document.body.dataset.screenMode||'scratch',style);
  const {px,py,sx,sy}=layout;
  return hitEditorTarget(editorHitTargets(layout,{...state,style}),(x-rect.left-px)/sx,(y-rect.top-py)/sy)?.id??null;
 },{x,y,state});
}
export const editorToolDisabled=async(page,id)=>{
 const canvas=editorCanvas(page);
 const key={save:'saveDisabled',undo:'undoDisabled',redo:'redoDisabled',copyNotes:'copyDisabled'}[id];
 if(key)return (await canvas.getAttribute('data-'+key.replace(/([A-Z])/g,'-$1').toLowerCase()))==='true';
 return !(await editorToolVisible(page,id));
};
export const editorToolVisible=async(page,id)=>(await editorCanvas(page).getAttribute('data-visible-tools'))?.split(',').includes(id)??false;
export const editorMode=async page=>editorCanvas(page).getAttribute('data-editor-mode');
export const editorSliderValue=async(page,id)=>Number(await editorCanvas(page).getAttribute('data-'+id.replace(/([A-Z])/g,'-$1').toLowerCase()));
export async function setEditorSlider(page,id,value,state={}){
 const point=await page.evaluate(async({id,value,state})=>{
  const {editorViewport,editorHitTargets}=await import('./editor-stage.mjs');
  const root=document.querySelector('#chart-editor');
  const rect=root.getBoundingClientRect();
  const style=root.dataset.editStyle||'ne013';
  const layout=editorViewport(rect.width,rect.height,document.body.dataset.screenMode||'scratch',style);
  const target=editorHitTargets(layout,{...state,style}).find(t=>t.id===id);
  if(!target)throw new Error('no editor slider '+id);
  const range={zoom:{min:Math.sqrt(10),max:Math.sqrt(1000)},snap:{min:1,max:16},
   xGrid:{min:1,max:16},guideHeight:{min:0,max:100}}[id];
  if(!range)throw new Error('no test range for editor slider '+id);
  const fraction=(value-range.min)/(range.max-range.min);
  const [x,y,w]=target.rect,{px,py,sx,sy}=layout;
  return {x:rect.left+px+(x+7+fraction*(w-14))*sx,y:rect.top+py+(y+target.rect[3]/2)*sy};
 },{id,value,state});
 await page.mouse.click(point.x,point.y);
}
export async function setEditStyle(page,style){
 for(let i=0;i<3;i++){
  if(await editorCanvas(page).getAttribute('data-edit-style')===style)return;
  await tapEditorTool(page,'editStyle');
 }
 throw new Error('could not switch Edit Style to '+style);
}
export const waitEditorSaveIdle=page=>page.waitForFunction(
 ()=>document.querySelector('#chart-editor > canvas').dataset.saveDisabled==='false',{timeout:10000});
