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
function storeSpec(overrides={}){
 return importSpec({page:'store',query:'',source:'all',game:'all',sortMode:'relevance',queryMode:true,
  view:'map',detail:null,installed:new Set(),hover:null,focusId:null,swipe:null,...overrides});
}
const storeCallbacks=(overrides={})=>importCallbacks({toggleView:noOp,openDetail:noOp,openPackageDetail:noOp,
 importPackage:noOp,...overrides});
const mgdRow=(id,author)=>({key:'scratch:'+id+':'+'b'.repeat(64)+':row:16',source:'scratch',id,revision:'b'.repeat(64),
 mapKey:'row:16',sourceRow:16,position:16,game:'relaser',title:'マシンガンポエムドール',author,cardAuthor:author,
 parentTitle:'',popularity:{metric:'scratch_loves',value:10},publishedAt:'2024-01-02T00:00:00Z',rating:null,
 difficulties:[{ordinal:0,name:'HARD',level:'16',chartDigest:'b254107870e4d172'}]});

test('store installed state is per Map, not per Package',()=>{
 const L=nyaddonLayout(540,1170);
 const a=mgdRow(611841091,'OKIGUMO-K');
 const b={...a,key:'scratch:611841091:'+'b'.repeat(64)+':row:20',mapKey:'row:20',sourceRow:20,position:20};
 // Importing Map A records only A's key: B (same Package) stays importable.
 const installed=new Set([a.key]);
 const segA=nyaddonScene(L,storeSpec({matches:[a],installed,hover:'project-'+a.key}),storeCallbacks());
 assert.equal(segA.content.find(i=>i.id==='import-project-'+a.key).name,'取り込み済み');
 const segB=nyaddonScene(L,storeSpec({matches:[b],installed,hover:'project-'+b.key}),storeCallbacks());
 assert.equal(segB.content.find(i=>i.id==='import-project-'+b.key).name,'取り込む');
 // A whole-Package import (or a Pack saved before per-Map keys) still
 // marks every Map of the Pack installed.
 const segWhole=nyaddonScene(L,storeSpec({matches:[b],installed,installedPacks:new Set(['studio:611841091']),hover:'project-'+b.key}),storeCallbacks());
 assert.equal(segWhole.content.find(i=>i.id==='import-project-'+b.key).name,'取り込み済み');
 // The Package row's import icon follows the same rule: one Map installed
 // does not mark the whole Package installed.
 const groups=[{key:'scratch:611841091',source:'scratch',id:611841091,name:'@OKIGUMO-K',author:'OKIGUMO-K',cardAuthor:'OKIGUMO-K',rows:[a,b]}];
 const segPkg=nyaddonScene(L,storeSpec({view:'package',matches:groups,installed,hover:'package-scratch:611841091'}),storeCallbacks());
 assert.equal(segPkg.content.find(i=>i.id==='import-package-scratch:611841091').name,'取り込む');
});

test('store scene has the Map/Package toggle above the source tabs and starts on Map',()=>{
 const L=nyaddonLayout(540,1170);
 const segments=nyaddonScene(L,storeSpec({matches:[]}),storeCallbacks());
 const ids=segments.content.map(i=>i.id);
 assert.ok(ids.includes('view-toggle'));
 assert.ok(ids.indexOf('view-toggle')<ids.indexOf('source-all'));
 assert.equal(segments.content.find(i=>i.id==='view-toggle').name,'表示：Map');
 assert.equal(segments.content.find(i=>i.id==='game-menu').name,'ゲーム：すべて');
 // Ne:Laser is not offered as a game.
 assert.equal(segments.content.some(i=>i.id==='option-nelaser'),false);
});
test('store Map row shows Package chips and the hover import icon wins the hit test',()=>{
 const L=nyaddonLayout(540,1170);
 const a=mgdRow(611841091,'OKIGUMO-K'),b=mgdRow(621217909,'MANAPP');
 const merged={...a,variants:[b]};
 const calls=[];
 const segments=nyaddonScene(L,storeSpec({matches:[merged],hover:'project-'+a.key}),
  storeCallbacks({import:row=>calls.push(['import',row.key]),openDetail:row=>calls.push(['detail',row.key])}));
 const chips=segments.content.filter(i=>i.id?.startsWith('chip-'));
 assert.equal(chips.length,2);
 assert.equal(chips[0].name,'@OKIGUMO-K,');
 assert.equal(chips[1].name,'@MANAPP');
 // Chips are a list of Package names, not Map rows: no fill, so the
 // variantRow paint path (small left-aligned text) runs instead of the
 // generic centered row.
 assert.ok(chips.every(c=>!c.fill));
 assert.ok(chips.every(c=>c.variantRow!==undefined));
 const icon=segments.content.find(i=>i.id==='import-project-'+a.key);
 assert.ok(icon);
 assert.equal(icon.importIcon,'download');
 // The first card's icon sits below the fold at scroll 0 (the toggle,
 // tabs and menus take the first ~240 units), so hit-test scrolled.
 const scroll=120,offset=L.head-scroll/ L.scale;
 // The icon sits inside the card rect: last-match hit testing finds it.
 const [ix,iy,iw,ih]=icon.rect;
 assert.equal(nyaddonHit(L,segments,scroll,ix+iw/2,iy+ih/2+offset)?.id,icon.id);
 // The chip also beats the card at its own rect.
 const [cx,cy,cw,ch]=chips[1].rect;
 assert.equal(nyaddonHit(L,segments,scroll,cx+cw/2,cy+ch/2+offset)?.id,chips[1].id);
 // A tap on the card itself (away from icon and chips) opens the detail.
 const card=segments.content.find(i=>i.id==='project-'+a.key);
 const [px,py,pw,ph]=card.rect;
 assert.equal(nyaddonHit(L,segments,scroll,px+pw/2,py+20+offset)?.id,card.id);
 nyaddonHit(L,segments,scroll,px+pw/2,py+20+offset).act();
 assert.deepEqual(calls,[['detail',a.key]]);
 // The row carries its swipe import (same flow as the icon button).
 assert.equal(typeof card.onSwipe,'function');
 card.onSwipe();
 assert.deepEqual(calls,[['detail',a.key],['import',a.key]]);
});
test('store Package view lists one row per Package and the detail replaces the list',()=>{
 const L=nyaddonLayout(540,1170);
 const a=mgdRow(611841091,'OKIGUMO-K'),b=mgdRow(621217909,'MANAPP');
 const groups=[{key:'scratch:611841091',source:'scratch',id:611841091,title:'@OKIGUMO-K',author:'OKIGUMO-K',cardAuthor:'OKIGUMO-K',rows:[a]},
  {key:'scratch:621217909',source:'scratch',id:621217909,title:'@MANAPP',author:'MANAPP',cardAuthor:'MANAPP',rows:[b]}];
 const segments=nyaddonScene(L,storeSpec({view:'package',matches:groups}),storeCallbacks());
 assert.deepEqual(segments.content.filter(i=>i.id?.startsWith('package-')).map(i=>i.id),
  ['package-scratch:611841091','package-scratch:621217909']);
 assert.equal(segments.content.find(i=>i.id==='view-toggle').name,'表示：Package');
 // A Package row carries the group (not a project): the group paint path
 // draws the representative Map's thumbnail with left-aligned text,
 // instead of the generic centered row. The row keeps its fill.
 const first=segments.content.find(i=>i.id==='package-scratch:611841091');
 assert.ok(first.group!==undefined);
 assert.equal(first.project,undefined);
 assert.equal(first.fill,'#e6efff');
 assert.equal(first.detail,'@OKIGUMO-K、Scratch、1譜面');
 const detail=nyaddonScene(L,storeSpec({matches:[{...a,variants:[b]}],detail:{kind:'map',row:{...a,variants:[b]}}}),storeCallbacks());
 assert.ok(detail.content.some(i=>i.id==='detail-back'));
 assert.equal(detail.content.filter(i=>i.id?.startsWith('detail-import-')).length,2);
 assert.equal(detail.content.some(i=>i.id?.startsWith('project-')),true);
});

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

test('nyaddon delete scene selects Maps and enables the review row',()=>{
 const L=nyaddonLayout(480,360);
 const packs=[{id:'a',title:'Pack A',songs:[{title:'Song A1',charts:[]},{title:'Song A2',charts:[]}]},
  {id:'b',title:'Pack B',songs:[{title:'Song B1',charts:[]}]}];
 const segments=nyaddonScene(L,importSpec({page:'delete',packs,selection:new Set(['a:1'])}),importCallbacks());
 const rows=segments.content.filter(i=>i.id.startsWith('installed-'));
 assert.deepEqual(rows.map(i=>i.id),['installed-a:0','installed-a:1','installed-b:0']);
 assert.deepEqual(rows.map(i=>i.name),['Song A1','Song A2','Song B1']);
 assert.deepEqual(rows.map(i=>i.detail),['Pack A','Pack A','Pack B']);
 assert.equal(rows[0].selected,false);
 assert.equal(rows[1].selected,true);
 assert.equal(rows[1].fill,'#6666ff');
 const review=segments.content.find(i=>i.id==='review-delete');
 assert.equal(review.disabled,false);
 const [rx,ry,rw,rh]=review.rect;
 assert.equal(nyaddonHit(L,segments,0,rx+rw/2,ry+rh/2+L.head)?.id,'review-delete');
});

test('nyaddon confirm scene counts Maps for a Map deletion',()=>{
 const L=nyaddonLayout(480,360);
 const segments=nyaddonScene(L,importSpec({page:'confirm',deletion:['a:0','a:1']}),importCallbacks());
 const labels=segments.content.filter(i=>i.text!==undefined).map(i=>i.text);
 assert.ok(labels.includes('2件のMapと保存データを削除します。'));
 const reset=nyaddonScene(L,importSpec({page:'confirm',deletion:null}),importCallbacks());
 const resetLabels=reset.content.filter(i=>i.text!==undefined).map(i=>i.text);
 assert.ok(resetLabels.includes('追加したPackageと保存データを削除します。'));
});
