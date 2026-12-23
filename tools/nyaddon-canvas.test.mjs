import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nyaddonHit,nyaddonLayout,nyaddonScene} from '../web/nyaddon-stage.mjs';

const noOp=()=>{};
function importSpec(overrides={}){
 return {page:'import',message:'',next:undefined,error:false,loading:false,importing:false,
  progress:null,deleting:false,packs:[],selection:new Set(),deletion:null,exhausted:false,
  query:'',source:'all',game:'all',panel:null,queryMode:false,sortMode:'latest',notices:[],
  emptyMessage:'',completeMessage:'',matches:[],paused:false,...overrides};
}
function importCallbacks(overrides={}){
 return {back:noOp,go:noOp,fetch:noOp,import:noOp,chooseFile:noOp,selectDelete:noOp,
  toggle:noOp,confirm:noOp,apply:noOp,cancelDelete:noOp,filter:noOp,showFilter:noOp,
  chooseFilter:noOp,more:noOp,submit:noOp,...overrides};
}

test('nyaddon import scene lays out the surface and rows',()=>{
 const L=nyaddonLayout(480,360);
 const segments=nyaddonScene(L,importSpec(),importCallbacks());
 assert.deepEqual(segments.surface[0].rect,[0,0,480,57.23076923076923]);
 assert.deepEqual(segments.content.map(i=>i.id),
  ['add-heading','file','store','id','delete-heading','reset','select-delete']);
 const file=segments.content.find(i=>i.id==='file');
 assert.equal(file.name,'ファイルを選ぶ');
 assert.equal(file.act!==undefined,true);
 const selectDelete=segments.content.find(i=>i.id==='select-delete');
 assert.equal(selectDelete.disabled,true);
});

test('nyaddon hit test finds rows, the back button, and nothing outside',()=>{
 const L=nyaddonLayout(480,360);
 const segments=nyaddonScene(L,importSpec(),importCallbacks());
 const file=segments.content.find(i=>i.id==='file');
 const [fx,fy,fw,fh]=file.rect;
 // The painted row sits head - scrollTop below its scene rect.
 assert.equal(nyaddonHit(L,segments,0,fx+fw/2,fy+fh/2+L.head)?.id,'file');
 assert.equal(nyaddonHit(L,segments,0,10,10)?.id,'back');
 assert.equal(nyaddonHit(L,segments,0,10,L.h-5),null);
 assert.equal(nyaddonHit(L,segments,0,fx+fw/2,fy+fh/2),null);
 // A scrolled row is hit at its painted position, not its scene rect.
 const scrolled=nyaddonHit(L,segments,60,fx+fw/2,fy+fh/2+L.head-60);
 assert.equal(scrolled?.id,'file');
 // A disabled row never activates.
 const gone=segments.content.find(i=>i.id==='select-delete');
 const [gx,gy,gw,gh]=gone.rect;
 assert.equal(nyaddonHit(L,segments,0,gx+gw/2,gy+gh/2+L.head),null);
});

test('nyaddon delete scene selects packs and enables the review row',()=>{
 const L=nyaddonLayout(480,360);
 const packs=[{id:'a',title:'Pack A'},{id:'b',title:'Pack B'}];
 const segments=nyaddonScene(L,importSpec({page:'delete',packs,selection:new Set(['a'])}),importCallbacks());
 const rows=segments.content.filter(i=>i.id.startsWith('installed-'));
 assert.deepEqual(rows.map(i=>i.id),['installed-a','installed-b']);
 assert.equal(rows[0].selected,true);
 assert.equal(rows[1].selected,false);
 assert.equal(rows[0].fill,'#6666ff');
 const review=segments.content.find(i=>i.id==='review-delete');
 assert.equal(review.disabled,false);
 const [rx,ry,rw,rh]=review.rect;
 assert.equal(nyaddonHit(L,segments,0,rx+rw/2,ry+rh/2+L.head)?.id,'review-delete');
});
