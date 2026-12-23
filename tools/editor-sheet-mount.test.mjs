import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openChartEdit} from '../web/editor-model.mjs';

// Canvas-only sheet mount test, against a minimal fake DOM. The real
// browser DOM audit runs in tools/editor-sheet-browser.test.mjs; this
// file proves the same invariants in Node: only a canvas + one textarea
// exist, rows edit in place with no drill-down, a whole drag is one
// undo step, and keyframe-by-playhead creates the event.

function makeCtx(){
 const target={};
 return new Proxy(target,{
  get(t,prop){
   if(prop==='measureText')return text=>({width:String(text).length*7});
   if(prop==='createLinearGradient')return ()=>({addColorStop(){}});
   if(prop in t)return t[prop];
   return ()=>{};
  },
  set(t,prop,value){t[prop]=value;return true;},
 });
}
function makeElement(tag,host){
 const styleObj={};
 Object.defineProperty(styleObj,'cssText',{enumerable:true,
  set(v){for(const part of String(v).split(';')){const [raw,val]=part.split(':').map(s=>s?.trim());if(!raw)continue;const k=raw.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());styleObj[k]=val;}},
  get(){return Object.entries(styleObj).filter(([k])=>k!=='cssText').map(([k,v])=>`${k}:${v}`).join(';');}});
 const el={
  tagName:tag.toUpperCase(),children:[],style:styleObj,dataset:{},attributes:{},
  listeners:{},value:'',selectionStart:0,hidden:false,tabIndex:-1,
  _w:412,_h:329,
  get clientWidth(){return this._w;},
  get clientHeight(){return this._h;},
  setAttribute(k,v){this.attributes[k]=String(v);},
  getAttribute(k){return this.attributes[k]??null;},
  addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);},
  removeEventListener(){},
  append(...kids){for(const k of kids)this.children.push(k);},
  focus(){this._focused=true;},
  blur(){this._focused=false;},
  setPointerCapture(){},
  setSelectionRange(a){this.selectionStart=a;},
  getContext(){return this._ctx??(this._ctx=makeCtx());},
  getBoundingClientRect(){return {left:0,top:0,width:this._w,height:this._h};},
 };
 if(tag==='canvas')el._ctx=makeCtx();
 return el;
}
function dispatch(el,type,event={}){
 for(const fn of el.listeners[type]??[])fn({preventDefault(){},stopPropagation(){},...event});
}
function pointer(el,type,x,y,extra={}){
 dispatch(el,type,{clientX:x,clientY:y,pointerId:1,shiftKey:false,altKey:false,...extra});
}
function clickNode(canvas,node){
 const cx=node.x+node.w/2,cy=node.y+node.h/2;
 pointer(canvas,'pointerdown',cx,cy);
 pointer(canvas,'pointerup',cx,cy);
}
function dragNode(canvas,node,dx,extra={}){
 const cx=node.x+node.w/2,cy=node.y+node.h/2;
 pointer(canvas,'pointerdown',cx,cy,extra);
 pointer(canvas,'pointermove',cx+dx,cy,extra);
 pointer(canvas,'pointerup',cx+dx,cy,extra);
}

let panelsModule=null;
async function loadPanels(){
 if(panelsModule)return panelsModule;
 globalThis.document={createElement:tag=>makeElement(tag)};
 globalThis.devicePixelRatio=1;
 panelsModule=await import('../web/editor-panels.mjs');
 return panelsModule;
}
function chartFixture(){
 return openChartEdit({
  notes:[{id:1,beat:0,lane:1,width:1,height:0},{id:2,beat:4,lane:3,width:1,height:0}],
  edges:[],tempo:[[0,'120']],speed:[],camera:[],colors:[],guides:[],
  title:'Test',difficulty:'EASY',level:'1',bpm:120,offset:0,
 });
}
function makeApi(model,overrides={}){
 let beat=0,lane=2;
 const api={
  getModel:()=>model,
  getStyle:()=>'ne013',
  getCurrent:()=>({beat,lane}),
  getDivide:()=>4,
  getGuideHeight:()=>50,
  edit:action=>action(),
  status:()=>'',
  save:()=>{},changed:()=>{},
  repaint:()=>{},
  panelsChanged:()=>{},
  dockChanged:()=>{api.dockChangedCalls++;},
  dockChangedCalls:0,
  confirmSave:()=>{},discardAndClose:()=>{},cancelConfirm:()=>{},
  focusAfterClose:()=>{},
  pickModFile:()=>{},removeMod:()=>{},isModBusy:()=>false,
  getExportState:()=>({}),
  exportSave:()=>{},exportPickTemplate:()=>{},exportSetTemplateApproval:()=>{},
  exportSetHubRights:()=>{},exportStartHub:()=>{},exportSubmit:()=>{},
  exportOpenReceipt:()=>{},
  getBase:()=>0,
  jumpToBeat:value=>{api.jumped.push(value);},
  jumped:[],
  isMetronomeOn:()=>false,
  toggleMetronome:()=>{},
  getAutosaveState:()=>({hasBackup:false}),
  restoreAutosave:()=>{},
  setBeat(next){beat=next;},
  ...overrides,
 };
 return api;
}
async function mount(model,apiOverrides){
 const {mountEditorPanels}=await loadPanels();
 const host=makeElement('section');
 const root=makeElement('div');
 root.querySelector=()=>host;
 const api=makeApi(model,apiOverrides);
 const panels=mountEditorPanels(root,api);
 panels.setBounds({x:0,y:586,w:412,h:329,side:'bottom'});
 return {panels,api,host,canvas:host.children[0],bridge:host.children[1]};
}

test('DOM audit: only a canvas and one invisible textarea exist, no DOM buttons/inputs/divs',async()=>{
 const {panels,host,canvas,bridge}=await mount(chartFixture());
 panels.open('events',{type:'tempo'});
 const seen=[];
 (function walk(el){
  seen.push(el.tagName);
  for(const child of el.children)walk(child);
 })(host);
 assert.deepEqual(seen,['SECTION','CANVAS','TEXTAREA']);
 assert.equal(canvas.tagName,'CANVAS');
 assert.equal(bridge.tagName,'TEXTAREA');
 assert.equal(bridge.style.position,'fixed');
 assert.equal(bridge.style.opacity,'0');
 assert.equal(bridge.style.fontSize,'16px');
 assert.notEqual(bridge.style.width,'0px');
 assert.notEqual(bridge.style.display,'none');
 panels.close();
});

test('public API shape is exactly the preserved set',async()=>{
 const {panels}=await mount(chartFixture());
 assert.deepEqual(Object.keys(panels).sort(),['close','details','isOpen','kind','open','paint','refresh','setBounds','setExportState','setMessage','state'].sort());
 panels.close();
});

test("open('event') opens the events sheet focused on that row, with no drill-down kind",async()=>{
 const {panels}=await mount(chartFixture());
 panels.open('event',{type:'tempo',index:0});
 assert.equal(panels.kind(),'events');
 assert.equal(panels.state().focusIndex,0);
 assert.equal(panels.state().tab,'tempo');
 assert.notEqual(panels.kind(),'event');
 panels.close();
});

test('event rows edit in place: scrubbing BPM is one undo step',async()=>{
 const model=chartFixture();
 const {panels,canvas}=await mount(model);
 panels.open('events',{type:'tempo',index:0});
 // Focus the row's BPM scrub field (peek shows it for the focused row).
 const scrub=panels.debugNodes().find(n=>n.key==='ev:tempo:0:bpm');
 assert.ok(scrub,'BPM scrub node exists: '+panels.debugNodes().map(n=>n.key).join(','));
 const before=model.events().tempo[0][1];
 assert.equal(model.canUndo,false);
 dragNode(canvas,scrub,100); // +10 BPM at step 1 (100px * 1 * 0.1)
 assert.equal(Number(model.events().tempo[0][1]),Number(before)+10);
 assert.equal(model.canUndo,true);
 model.undo();
 assert.equal(model.events().tempo[0][1],before);
 assert.equal(model.canUndo,false);
 panels.close();
});

test('keyframe-by-playhead: changing the playhead BPM stages, it does not create an event',async()=>{
 const model=chartFixture();
 const {panels,api,canvas}=await mount(model);
 api.setBeat(8);
 panels.open('events',{type:'tempo'});
 assert.equal(model.events().tempo.length,1);
 const scrub=panels.debugNodes().find(n=>n.key==='ph:tempo:bpm');
 assert.ok(scrub,'playhead BPM scrub exists: '+panels.debugNodes().map(n=>n.key).join(','));
 dragNode(canvas,scrub,50); // +5 BPM
 // No event was created: the value is staged in the sheet only.
 assert.equal(model.events().tempo.length,1);
 assert.equal(panels.state().pendingKey?.bpm,125);
 assert.equal(panels.state().newEvent?.beat,8);
 // The explicit "+ Keyframe" step lives at half detent: expand from
 // peek first (the peek row only stages and names the pending state).
 const identity=panels.debugNodes().find(n=>n.key==='ph:tempo:bpm:identity');
 assert.ok(identity,'identity node exists');
 clickNode(canvas,identity);
 assert.equal(panels.state().detent,'half');
 panels.paint();
 const add=panels.debugNodes().find(n=>n.key==='ph:tempo:addKeyframe');
 assert.ok(add,'addKeyframe button exists: '+panels.debugNodes().map(n=>n.key).join(','));
 clickNode(canvas,add);
 const rows=model.events().tempo;
 assert.equal(rows.length,2);
 const created=rows.find(r=>Number(r[0])===8);
 assert.ok(created,'tempo event created at beat 8: '+JSON.stringify(rows));
 assert.equal(Number(created[1]),125);
 // The sheet now focuses the created event as an existing one.
 assert.equal(panels.state().newEvent,null);
 assert.equal(panels.state().focusIndex,1);
 panels.paint();
 assert.equal(panels.debugNodes().length>0,true);
 panels.close();
});

test('inspector detent is kept when the selection swaps, reset when the kind changes',async()=>{
 const model=chartFixture();
 const {panels,canvas}=await mount(model);
 // Events browser opens at peek; expand it to half via the identity row.
 panels.open('events',{type:'tempo'});
 assert.equal(panels.state().detent,'peek');
 const identity=panels.debugNodes().find(n=>n.key==='ph:tempo:bpm:identity');
 assert.ok(identity,'identity node exists');
 clickNode(canvas,identity);
 assert.equal(panels.state().detent,'half');
 // Tapping another event type swaps the contents WITHOUT closing the
 // sheet and KEEPS the detent (InferHub §10).
 panels.open('events',{type:'speed'});
 assert.equal(panels.isOpen(),true);
 assert.equal(panels.state().detent,'half');
 assert.equal(panels.state().tab,'speed');
 // A different kind uses its own default detent (note opens at peek).
 panels.open('note',{note:model.notes[0]});
 assert.equal(panels.state().detent,'peek');
 const noteIdentity=panels.debugNodes().find(n=>n.key==='note:beat:identity');
 assert.ok(noteIdentity,'note identity node exists');
 clickNode(canvas,noteIdentity);
 assert.equal(panels.state().detent,'half');
 // Swapping to another note keeps the detent too.
 panels.open('note',{note:model.notes[1]});
 assert.equal(panels.state().detent,'half');
 assert.equal(panels.state().details.note.id,2);
 panels.close();
});

test('deselect collapses the inspector; the events browser never closes from refresh',async()=>{
 const model=chartFixture();
 const {panels}=await mount(model);
 // Note sheet: deleting the note it shows collapses the sheet (§D6).
 panels.open('note',{note:model.notes[0]});
 assert.equal(panels.isOpen(),true);
 model.toggleNote(model.notes[0]);
 panels.refresh();
 assert.equal(panels.isOpen(),false);
 // Selection sheet: clearing the selection collapses it. (The note
 // above was deleted, so the surviving note is notes[0].)
 model.selectOnly(model.notes[0]);
 panels.open('selection');
 assert.equal(panels.isOpen(),true);
 model.selectOnly(null);
 panels.refresh();
 assert.equal(panels.isOpen(),false);
 // Events browser: refresh never closes it — its focus is
 // sheet-internal navigation, not a chart selection.
 panels.open('events',{type:'tempo'});
 panels.refresh();
 assert.equal(panels.isOpen(),true);
 panels.close();
});

test('inspector header names Edit vs New event',async()=>{
 const model=chartFixture();
 const {panels,api,host}=await mount(model);
 // Focused existing event: "Edit event @ m.<bar>".
 panels.open('event',{type:'tempo',index:0});
 panels.paint();
 assert.equal(host.getAttribute('aria-label'),'Edit event @ m.0');
 // New event at the playhead: "New event @ playhead".
 api.setBeat(8);
 panels.open('events',{type:'tempo',beat:8,newEvent:true});
 panels.paint();
 assert.equal(host.getAttribute('aria-label'),'New event @ playhead');
 // New event away from the playhead: "New event @ m.<bar>".
 api.setBeat(0);
 panels.open('events',{type:'tempo',beat:12,newEvent:true});
 panels.paint();
 assert.equal(host.getAttribute('aria-label'),'New event @ m.3');
 // Browser with no focus: the plain editor title.
 panels.open('events',{type:'tempo'});
 panels.paint();
 assert.equal(host.getAttribute('aria-label'),'イベント編集');
 panels.close();
});

test('column tap on empty time opens the new-event form at that beat',async()=>{
 const model=chartFixture();
 const {panels,api,canvas,host}=await mount(model);
 api.setBeat(0); // playhead is elsewhere: the form fixes beat 8.
 panels.open('events',{type:'tempo',beat:8,newEvent:true});
 assert.equal(panels.state().detent,'half');
 assert.deepEqual(panels.state().newEvent,{type:'tempo',beat:8});
 assert.ok(panels.state().pendingKey,'pending keyframe staged');
 assert.equal(panels.state().pendingKey.bpm,120); // carried from the previous tempo event
 panels.paint();
 assert.equal(host.getAttribute('aria-label'),'New event @ m.2');
 // The playhead row is fixed at beat 8, not the playhead.
 const add=panels.debugNodes().find(n=>n.key==='ph:tempo:addKeyframe');
 assert.ok(add,'addKeyframe button exists in the new-event form');
 clickNode(canvas,add);
 assert.equal(model.events().tempo.length,2);
 assert.equal(Number(model.events().tempo[1][0]),8);
 panels.paint();
 assert.equal(host.getAttribute('aria-label'),'Edit event @ m.2');
 panels.close();
});

test('Lock Notes: note mutations from the sheets are refused, event edits are not',async()=>{
 const model=chartFixture();
 model.selectOnly(model.notes[1]);
 const {panels,canvas}=await mount(model,{notesLocked:()=>true});
 // Selection delete is refused with the in-sheet message; notes stay.
 panels.open('selection');
 const del=panels.debugNodes().find(n=>n.key==='selDelete');
 assert.ok(del,'selDelete exists');
 clickNode(canvas,del);
 assert.equal(model.notes.length,2);
 assert.equal(panels.state().message,'Notes locked');
 assert.equal(panels.isOpen(),true);
 // A note scrub is refused the same way.
 panels.open('note',{note:model.notes[0]});
 const scrub=panels.debugNodes().find(n=>n.key==='note:beat');
 assert.ok(scrub,'note beat scrub exists');
 dragNode(canvas,scrub,50);
 assert.equal(model.notes[0].beat,0);
 assert.equal(panels.state().message,'Notes locked');
 // An event delete still works while notes are locked.
 panels.open('events',{type:'tempo'});
 const identity=panels.debugNodes().find(n=>n.key==='ph:tempo:bpm:identity');
 clickNode(canvas,identity);
 panels.paint();
 const rowDel=panels.debugNodes().find(n=>n.key==='del:tempo:0');
 assert.ok(rowDel,'event row delete exists: '+panels.debugNodes().map(n=>n.key).join(','));
 clickNode(canvas,rowDel);
 assert.equal(model.events().tempo.length,0);
 panels.close();
});

test('tapping a scrub value (no drag) opens the textarea bridge to type',async()=>{
 const model=chartFixture();
 const {panels,canvas,bridge}=await mount(model);
 panels.open('events',{type:'tempo',index:0});
 const scrub=panels.debugNodes().find(n=>n.key==='ev:tempo:0:bpm');
 assert.ok(scrub);
 assert.ok(!bridge._focused);
 clickNode(canvas,scrub); // tap, no movement
 assert.equal(bridge._focused,true);
 assert.equal(model.events().tempo[0][1],'120'); // a tap commits nothing
 panels.close();
});

test('peek is one row: identity + playhead value + close, no header bar',async()=>{
 const model=chartFixture();
 const {panels}=await mount(model);
 panels.open('events',{type:'tempo'});
 assert.equal(panels.state().detent,'peek');
 const keys=panels.debugNodes().map(n=>n.key);
 assert.ok(keys.includes('ph:tempo:bpm'),'playhead scrub in peek: '+keys.join(','));
 assert.ok(keys.includes('ph:tempo:bpm:identity'),'identity expands to half');
 assert.ok(keys.includes('ph:tempo:bpm:close'),'peek row has a close control');
 assert.ok(!keys.includes('button:close'),'no header close button at peek');
 panels.close();
});

test('stepper tap is one undo step and detent drag reports via dockChanged',async()=>{
 const model=chartFixture();
 const {panels,api,canvas}=await mount(model);
 panels.open('events',{type:'tempo',index:0});
 const step=panels.debugNodes().find(n=>n.key==='ev:tempo:0:bpm:step1');
 assert.ok(step,'stepper node exists');
 const before=Number(model.events().tempo[0][1]);
 clickNode(canvas,step);
 assert.equal(Number(model.events().tempo[0][1]),before+1);
 model.undo();
 assert.equal(Number(model.events().tempo[0][1]),before);
 // Drag the handle up past the half/full boundary: half -> full, and
 // the stage is told.
 const dockBefore=api.dockChangedCalls;
 const handle=panels.debugHandle();
 assert.ok(handle);
 const cx=206,cy=handle.y+handle.h/2;
 pointer(canvas,'pointerdown',cx,cy);
 pointer(canvas,'pointermove',cx,cy-150);
 pointer(canvas,'pointerup',cx,cy-150);
 assert.equal(panels.state().detent,'full');
 assert.ok(api.dockChangedCalls>dockBefore);
 panels.close();
});

test('Canvas scroll follows the finger; the wheel keeps its own direction',async()=>{
 const model=chartFixture();
 // Many tempo rows so the sheet content overflows the body.
 for(let i=1;i<=12;i++)model.addEventObj('tempo',{kind:'tempo',beat:i*4,bpm:120+i});
 const {panels,canvas}=await mount(model);
 panels.open('events',{type:'tempo'});
 // Go to full detent so the list is scrollable in the test host.
 panels.state().detent='full';
 panels.refresh();
 const nodes=panels.debugNodes();
 assert.ok(nodes.length>0);
 // Drag down on empty body space: content follows the finger, so a
 // drag down decreases the scroll offset (after scrolling down first).
 dispatch(canvas,'wheel',{deltaY:120});
 const afterWheel=panels.state().scrollTop;
 assert.ok(afterWheel>0,'wheel down scrolls content down, got '+afterWheel);
 // Find a point in the body that hits no node (a gap between rows) and
 // drag down there: content follows the finger, so the offset decreases.
 const {hitTestNode}=await import('../web/editor-panels.mjs');
 let emptyY=-1;
 for(let y=60;y<315;y++){
  if(!hitTestNode(panels.debugNodes(),200,y)){emptyY=y;break;}
 }
 assert.ok(emptyY>0,'an empty drag point exists in the body');
 pointer(canvas,'pointerdown',200,emptyY);
 pointer(canvas,'pointermove',200,emptyY+50);
 pointer(canvas,'pointerup',200,emptyY+50);
 assert.ok(panels.state().scrollTop<afterWheel,'finger drag down moves content down, got '+panels.state().scrollTop+' vs '+afterWheel);
 panels.close();
});

test('timing sheet: tap tempo records taps and confirm calls api.confirmTiming',async()=>{
 const model=chartFixture();
 const confirmed=[];
 const {panels,canvas}=await mount(model,{confirmTiming:async p=>{confirmed.push(p);},timingState:()=>({confirmed:false,bpm:120,offset:0})});
 panels.open('timing');
 assert.equal(panels.kind(),'timing');
 assert.equal(panels.state().timing.confirmed,false);
 const tap=panels.debugNodes().find(n=>n.key==='timingTap');
 assert.ok(tap,'tap tempo button exists');
 clickNode(canvas,tap);
 clickNode(canvas,tap);
 assert.ok(panels.state().timing.taps.length>=2);
 const confirm=panels.debugNodes().find(n=>n.key==='timingConfirm');
 assert.ok(confirm,'confirm button exists');
 clickNode(canvas,confirm);
 await new Promise(r=>setTimeout(r,10));
 assert.equal(confirmed.length,1);
 assert.equal(confirmed[0].bpm,panels.state().timing.bpm);
 assert.equal(panels.state().timing.confirmed,true);
 panels.close();
});

test('checker sheet rows jump to the issue beat',async()=>{
 const model=chartFixture();
 const {panels,api,canvas}=await mount(model);
 panels.open('check',{findings:[
  {beat:8,lane:2,kind:'unsnapped',message:'スナップからずれています'},
  {beat:16,lane:1,kind:'overlap',message:'ノーツが重なっています'},
 ]});
 assert.equal(panels.kind(),'check');
 const jump=panels.debugNodes().find(n=>n.key==='checkJump:0');
 assert.ok(jump,'jump button exists');
 clickNode(canvas,jump);
 assert.deepEqual(api.jumped,[8]);
 panels.close();
});

test('selection sheet mirrors and quantizes through the model, undoably',async()=>{
 const model=chartFixture();
 model.selectOnly(model.notes[1]);
 const {panels,canvas}=await mount(model);
 panels.open('selection');
 assert.equal(panels.kind(),'selection');
 const mirror=panels.debugNodes().find(n=>n.key==='selMirror');
 assert.ok(mirror,'mirror button exists');
 clickNode(canvas,mirror);
 assert.equal(model.notes[1].lane,2); // 5-3
 model.undo();
 assert.equal(model.notes[1].lane,3);
 panels.close();
});

test('detent fractions use the full dock height, not the visible host height',async()=>{
 const model=chartFixture();
 const {panels,api,host,canvas}=await mount(model);
 // The stage sizes the host to the visible sheet height (peek: 82 of a
 // 329 dock) and passes the dock as dockH; detents stay fractions of
 // the dock, so the peek sheet still fills its host.
 panels.setBounds({x:0,y:833,w:412,h:82,side:'bottom',dockH:329});
 host._h=82;
 panels.open('events',{type:'tempo'});
 assert.equal(panels.state().detent,'peek');
 assert.equal(panels.debugHandle().y,0,'peek sheet fills the 82 host, not 25% of it');
 // Drag the handle up 100: the override clamps to the 329 dock, not
 // the 82 host, so the detent lands on half and the stage is told live.
 const dockBefore=api.dockChangedCalls;
 const handle=panels.debugHandle();
 pointer(canvas,'pointerdown',206,handle.y+handle.h/2);
 pointer(canvas,'pointermove',206,handle.y+handle.h/2-100);
 assert.ok(api.dockChangedCalls>dockBefore,'stage follows the drag live');
 pointer(canvas,'pointerup',206,handle.y+handle.h/2-100);
 assert.equal(panels.state().detent,'half');
 panels.close();
});

test('More sheet lists the moved entries and routes them through api.openSheet',async()=>{
 const model=chartFixture();
 const opened=[];
 const {panels,canvas}=await mount(model,{
  openSheet:kind=>{opened.push(kind);},
  pickRecording:()=>{opened.push('recording');},
  isRecordingAvailable:()=>true,
 });
 panels.open('more');
 assert.equal(panels.kind(),'more');
 const keys=panels.debugNodes().map(n=>n.key);
 for(const key of ['moreMeta','moreInspect','moreMods','moreExport','moreRecording','close'])
  assert.ok(keys.includes(key),key+' in '+keys.join(','));
 const mods=panels.debugNodes().find(n=>n.key==='moreMods');
 clickNode(canvas,mods);
 assert.deepEqual(opened,['mods']);
 panels.close();
 // With no recording available the audio entry is not offered.
 const second=await mount(model,{isRecordingAvailable:()=>false});
 second.panels.open('more');
 assert.ok(!second.panels.debugNodes().some(n=>n.key==='moreRecording'));
 second.panels.close();
});

test('text field focuses the textarea bridge synchronously inside the gesture',async()=>{
 const model=chartFixture();
 const {panels,canvas,bridge}=await mount(model);
 panels.open('meta');
 const field=panels.debugNodes().find(n=>n.key==='meta:title');
 assert.ok(field,'title text field exists');
 assert.ok(!bridge._focused);
 clickNode(canvas,field);
 assert.equal(bridge._focused,true);
 // Typing through the bridge updates the draft; Enter commits.
 bridge.value='New Title';
 dispatch(bridge,'input',{});
 assert.equal(panels.state().draft.title,'New Title');
 dispatch(bridge,'keydown',{key:'Enter'});
 assert.equal(model.meta().title,'Test'); // meta applies on the Apply button, not on typing
 panels.close();
});

test('selection sheet links exactly two notes with Slide, and hides it otherwise',async()=>{
 const model=chartFixture();
 model.selectOnly(model.notes[0]);
 const first=await mount(model);
 first.panels.open('selection');
 // One note: no Slide action (it needs exactly two).
 assert.ok(!first.panels.debugNodes().some(n=>n.key==='selSlide'));
 first.panels.close();
 // Two notes: the Slide action links them.
 model.select(model.notes[1],{additive:true});
 const second=await mount(model);
 second.panels.open('selection');
 const slide=second.panels.debugNodes().find(n=>n.key==='selSlide');
 assert.ok(slide,'Slide action exists with two selected');
 clickNode(second.canvas,slide);
 assert.equal(model.connections.length,1);
 assert.equal(second.panels.state().message,'スライドにしました。');
 // Tapping it again unlinks the pair.
 const again=second.panels.debugNodes().find(n=>n.key==='selSlide');
 clickNode(second.canvas,again);
 assert.equal(model.connections.length,0);
 assert.equal(second.panels.state().message,'スライドを外しました。');
 model.undo();
 assert.equal(model.connections.length,1);
 second.panels.close();
});

test('selection sheet reports how many notes a bulk action changed',async()=>{
 const model=chartFixture();
 model.selectAll();
 const {panels,canvas}=await mount(model);
 panels.open('selection');
 const mirror=panels.debugNodes().find(n=>n.key==='selMirror');
 assert.ok(mirror);
 clickNode(canvas,mirror);
 assert.equal(panels.state().message,'左右を反転しました（2件）。');
 panels.close();
});
