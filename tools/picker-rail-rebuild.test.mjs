import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pickerLayout,drawPicker,PICK_COLORS} from '../web/picker-stage.mjs';

const overlaps=([ax,ay,aw,ah],[bx,by,bw,bh])=>ax<bx+bw&&bx<ax+aw&&ay<by+bh&&by<ay+ah;
const cases=[
 [[480,360,'scratch'],[720,360,'native'],[844,390,'native']],
 [[390,780,'native'],[960,540,'native'],[786,1702,'native']],
];

test('the rebuilt rail gives every control its own row with no overlap',()=>{
 for(const sizes of cases)for(const [w,h,mode] of sizes){
  for(const phase of ['packs','songs','difficulty']){
   for(const isAll of [false,true]){
    const L=pickerLayout(w,h,mode,phase,isAll);
    const ids=Object.keys(L.controls);
    // The header bar is the back control; the gear plate overlaps its
    // top edge by 5 units (authored, pre-existing) and the gear wins
    // taps there by DOM order, so the header is excluded here — what
    // must never overlap it are the rail chips (the PACK chip used to
    // cover the BACK icon).
    for(const id of ['picker-filter','picker-sort-type','picker-sort-order','picker-packs'])
     if(L.controls[id])assert.equal(overlaps(L.controls[id],L.controls['picker-back']??[0,0,0,0]),false,id+' vs header');
    const rail=['picker-filter','picker-sort-type','picker-sort-order','picker-packs','picker-edit','picker-settings','picker-auto','picker-replay-history','offset-minus','offset-plus','picker-skip-intro','picker-practice'];
    for(let i=0;i<rail.length;i++)for(let j=i+1;j<rail.length;j++){
     const a=L.controls[rail[i]],b=L.controls[rail[j]];
     if(a&&b)assert.equal(overlaps(a,b),false,rail[i]+' vs '+rail[j]+' at '+w+'x'+h+' '+phase);
    }
    // 44px coarse targets: consecutive chip tops are at least 44 stage
    // units apart, so the centred 44px hit expansion cannot collide.
    const tops=['picker-filter','picker-sort-type','picker-packs'].map(id=>L.controls[id]?.[1]).filter(y=>y!==undefined).sort((a,b)=>a-b);
    for(let i=1;i<tops.length;i++)assert.ok(tops[i]-tops[i-1]>=44,'chip pitch '+tops);
    assert.ok(!ids.includes('picker-filter')||L.controls['picker-filter'][3]>=28);
    if(phase==='difficulty'){
     assert.equal(Object.hasOwn(L.controls,'picker-auto'),false);
     assert.equal(Object.hasOwn(L.controls,'picker-replay-history'),false);
    }else{
     assert.ok(L.controls['picker-auto']);
     assert.ok(L.controls['picker-replay-history']);
    }
   }
  }
 }
});

test('short stages move the settings rows to a strip under the list',()=>{
 for(const [w,h,mode] of [[480,360,'scratch'],[720,360,'native'],[844,390,'native']]){
  const L=pickerLayout(w,h,mode,'songs',true);
  assert.ok(L.strip,'strip exists at '+w+'x'+h);
  assert.equal(L.listBottom,L.strip.y);
  assert.deepEqual(L.rows,[111,L.top,L.right-111,L.strip.y-L.top]);
  assert.equal(L.strip.y+52,L.height);
  for(const id of ['offset-minus','offset-plus','picker-skip-intro','picker-practice']){
   const [x,y,sw,sh]=L.controls[id];
   assert.ok(x>=L.strip.x&&x+sw<=L.strip.x+L.strip.w&&y>=L.strip.y&&y+sh<=L.strip.y+L.strip.h,id+' inside the strip');
  }
  // The strip groups are one per third, label above control.
  const [ocx,scx,pcx]=L.strip.cx;
  assert.ok(ocx<L.strip.x+L.strip.w/3&&scx>L.strip.x+L.strip.w/3&&scx<L.strip.x+2*L.strip.w/3&&pcx>L.strip.x+2*L.strip.w/3);
 }
 for(const [w,h,mode] of [[390,780,'native'],[960,1080,'native']]){
  const L=pickerLayout(w,h,mode,'songs',true);
  assert.equal(L.strip,null);
  assert.equal(L.listBottom,L.height);
  assert.deepEqual(L.controls['offset-minus'],[0,152,20,20]);
 }
});

test('rail chips are bordered buttons with an icon, a label and a SORT caption',()=>{
 for(const [w,h,mode] of [[480,360,'scratch'],[390,780,'native']]){
  const L=pickerLayout(w,h,mode,'songs',true),ops=[];
  const ctx=new Proxy({},{get(t,k){
   if(k==='drawImage')return undefined;
   if(k==='roundRect')return (...a)=>ops.push(['roundRect',...a]);
   return t[k]??((...a)=>ops.push([k,...a]));
  },set(t,k,v){ops.push(['set',k,v]);t[k]=v;return true;}});
  drawPicker(ctx,L,{offset:'0',scroll:0,focus:'',selected:-1,hovered:-1,rows:[],sortType:'pack',sortOrder:'↑'});
  // Each chip gets a roundRect chrome with a stroke (the border that
  // makes it a button instead of a bare white box).
  for(const id of ['picker-filter','picker-sort-type','picker-sort-order','picker-packs']){
   const [x,y,sw,sh]=L.controls[id];
   assert.ok(ops.some(o=>o[0]==='roundRect'&&o[1]===x&&o[2]===y&&o[3]===sw&&o[4]===sh),id+' chrome');
   assert.ok(ops.some(o=>o[0]==='stroke'),id+' border');
  }
  // The SORT caption labels the sort pair's function, and the sort-type
  // chip shows its criterion next to the chevron (left-aligned after it).
  assert.ok(ops.some(o=>o[0]==='fillText'&&o[1]==='SORT'),'SORT caption');
  assert.ok(ops.some(o=>o[0]==='fillText'&&o[1]==='pack'&&o[2]===21),'sort criterion at x+17');
  assert.ok(ops.some(o=>o[0]==='fillText'&&o[1]==='FILTER'&&o[2]===32),'FILTER label at x+28');
  assert.ok(ops.some(o=>o[0]==='fillText'&&o[1]==='PACK'&&o[2]===32),'PACK label at x+28');
  // The two PACKs are no longer identical text at the same place: the
  // sort criterion sits in the 64-wide sort chip, the manager in its
  // own 100-wide chip below.
  assert.notEqual(L.controls['picker-sort-type'][2],L.controls['picker-packs'][2]);
  assert.ok(L.controls['picker-sort-type'][1]<L.controls['picker-packs'][1]);
 }
});
