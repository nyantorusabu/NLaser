import {test} from 'node:test';
import assert from 'node:assert/strict';
import {overlayFocusKeys,overlayHit,overlayScene} from '../web/replay-overlay.mjs';
import {uiStageViewport} from '../web/picker-stage.mjs';

const L=()=>uiStageViewport(540,1170,'native');
function historyModel(rows,overrides={}){
 return {kind:'history',title:'リプレイ履歴',rows,loaded:true,more:false,status:'',...overrides};
}
function exportModel(overrides={}){
 return {kind:'export',title:'リプレイを書き出す',
  sections:[
   {id:'aspect',title:'画面の比率',options:[
    {id:'4:3',label:'4:3',selected:true},{id:'16:9',label:'16:9',selected:false}]},
   {id:'quality',title:'画質',options:[
    {id:'360',label:'軽量 360p',selected:true},{id:'720',label:'標準 720p',selected:false}]},
  ],
  detail:'出力サイズ：640×480・WebM（VP8 + Opus）',
  buttons:[{id:'cancel',label:'キャンセル'},{id:'start',label:'書き出す',primary:true}],
  ...overrides};
}
const centre=([x,y,w,h])=>[x+w/2,y+h/2];

test('overlay history hit test finds close, play, download, and nothing else',()=>{
 const rows=[
  {id:'r1',sub:'2026-12-23 · 1234567',main:'シャイニングスター / EASY',download:true},
  {id:'r2',sub:'2026-12-22 · 7654321',main:'Another Song / HARD',download:false},
 ];
 const scene=overlayScene(L(),historyModel(rows));
 assert.equal(overlayHit(scene,...centre(scene.close)),'close');
 const first=scene.items.find(i=>i.kind==='historyRow');
 assert.equal(overlayHit(scene,...centre(first.drawPlay)),'play|r1');
 assert.equal(overlayHit(scene,...centre(first.drawDownload)),'download|r1');
 const second=scene.items.filter(i=>i.kind==='historyRow')[1];
 assert.equal(overlayHit(scene,...centre(second.drawPlay)),'play|r2');
 assert.equal(second.drawDownload,null);
 // Below the rows but inside the viewport, and outside the panel, nothing activates.
 const [vx,vy,vw,vh]=scene.viewport;
 assert.equal(overlayHit(scene,vx+vw/2,vy+vh-5),null);
 assert.equal(overlayHit(scene,2,2),null);
 assert.deepEqual(overlayFocusKeys(scene),['close','play|r1','download|r1','play|r2']);
});

test('overlay history hit test respects the scroll offset',()=>{
 const rows=Array.from({length:12},(_,i)=>({id:'r'+i,sub:'s'+i,main:'m'+i,download:true}));
 const scene=overlayScene(L(),historyModel(rows),0);
 const first=scene.items.find(i=>i.kind==='historyRow');
 const [x,y]=centre(first.drawPlay);
 const scrolled=overlayScene(L(),historyModel(rows),50);
 // One row pitch (50) later, the second row sits where the first row was,
 // and the first row has scrolled out of the viewport.
 assert.equal(overlayHit(scrolled,x,y),'play|r1');
 assert.equal(overlayHit(scrolled,x,y-50),null);
});

test('overlay export hit test finds chips and footer actions',()=>{
 const scene=overlayScene(L(),exportModel());
 const chip=scene.items.find(i=>i.kind==='chip'&&i.group==='aspect'&&i.option.id==='16:9');
 assert.equal(overlayHit(scene,...centre(chip.drawRect)),'aspect|16:9');
 const quality=scene.items.find(i=>i.kind==='chip'&&i.group==='quality'&&i.option.id==='720');
 assert.equal(overlayHit(scene,...centre(quality.drawRect)),'quality|720');
 const start=scene.footer.find(b=>b.id==='start');
 const cancel=scene.footer.find(b=>b.id==='cancel');
 assert.equal(overlayHit(scene,...centre(start.rect)),'footer|start');
 assert.equal(overlayHit(scene,...centre(cancel.rect)),'footer|cancel');
 assert.equal(overlayHit(scene,...centre(scene.close)),'close');
 const keys=overlayFocusKeys(scene);
 assert.ok(keys.includes('aspect|4:3'));
 assert.ok(keys.includes('quality|720'));
 assert.equal(keys.at(-1),'footer|start');
});

test('overlay progress has no close button and a footer abort',()=>{
 const scene=overlayScene(L(),{kind:'progress',title:'リプレイを書き出しています…',percent:42,
  progressText:'42%',buttons:[{id:'abort',label:'キャンセル'}]});
 assert.equal(scene.close,null);
 assert.equal(overlayHit(scene,...centre(scene.footer[0].rect)),'footer|abort');
 assert.deepEqual(overlayFocusKeys(scene),['footer|abort']);
});
