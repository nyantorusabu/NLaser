import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {compileNekoImage} from '../web/neko-image.mjs';
import {decodeModDrawCommands} from '../web/mod-renderer.mjs';
import {originalOracle} from './mod-scratch-trace.mjs';

const unit = {info:[1,3,2],colors:['ff0000','0000ff','ffffff'],
  transparency:[0,100,25],data:[1,4,2,1,3,1]};
const geometry = {size:100,layer:11};

test('NekoImage preserves wrapping, segment order, full transparency, and fractional alpha coverage',()=>{
  const commands=decodeModDrawCommands(compileNekoImage(unit,geometry));
  const stroke=(from,to,color)=>({type:0,layer:11,color,from,to,weight:1});
  assert.deepEqual(commands,[
    stroke([-1.5,1,300],[1.5,1,300],'#ff0000'),
    stroke([-1.5,0,300],[-1.5,0,300],'#ff0000'),
    stroke([.5,0,300],[.5,0,300],'#ffffff'),
  ]);
  const boundary=decodeModDrawCommands(compileNekoImage({...unit,data:[1,3,1,3]},geometry));
  assert.equal(boundary.length,3);
  assert.equal(boundary[0].to[0],.5,'exact width ends at the final pixel');
  assert.deepEqual(boundary[1].from,boundary[1].to,'next run at the boundary emits the original edge dot');
  assert.equal(boundary[1].from[0],1.5);
  assert.equal(boundary[2].from[1],0);
});

test('NekoImage rejects incomplete or oversized data before it can become a partial frame',()=>{
  const attempt=(extra,options=geometry)=>compileNekoImage({...unit,...extra},options);
  for(const extra of [
    {info:[2,3,2]}, {info:[1,300,300]}, {data:[1,5]}, {data:[1,7]},
    {data:[0,6]}, {data:[1,-6]}, {data:[1,5,3]}, {data:[1,6.1]},
    {colors:['ff000g','0000ff','ffffff']},{transparency:[0,101,0]},
    {data:[false,6]},{data:[1,'6e0']},
  ]) assert.throws(()=>attempt(extra),RangeError);
  assert.throws(()=>attempt({}, {...geometry,angleY:Infinity}),RangeError);
  assert.throws(()=>attempt({}, {...geometry,x:10000}),RangeError);
  assert.throws(()=>attempt({info:[1,1,513],data:[1,513]}),/draw row limit/);
  const blank=attempt({info:[1,1,513],data:[2,513]});
  assert.equal(blank.length,20,'invisible runs never consume renderer rows');
});

const source=process.env.RELASER_REFERENCE, addon=process.env.RELASER_NEKOIMAGE_REFERENCE;
function pinned(path, sha) {
  const bytes=readFileSync(path);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
  return JSON.parse(bytes);
}
const original=()=>pinned(source,'7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68');
test('the original starts MOD and RENDER separately and has an explicit draw/reset boundary',
    {skip:!source},()=>{
  const {targets}=original();
  const main=targets.find(t=>t.name==='main').blocks;
  const head=targets.find(t=>t.name==='head').blocks;
  assert.equal(head.qL.opcode,'event_whenflagclicked');
  const initial=[];
  for(let id=head.qL.next;id;id=head[id].next) {
    const node=head[id];
    if(node.opcode==='event_broadcast')initial.push(node.inputs.BROADCAST_INPUT[1][1]);
  }
  assert.ok(initial.includes('MOD')&&initial.includes('RENDER'));
  const render=main.bXg, forever=main[render.next], draw=main[forever.inputs.SUBSTACK[1]];
  assert.equal(render.fields.BROADCAST_OPTION[0],'RENDER');
  assert.equal(forever.opcode,'control_forever');
  assert.equal(draw.mutation.proccode,'easyRenderer.draw()');
  assert.equal(main[draw.next].opcode,'control_if');
  assert.equal(main.aib.mutation.proccode,'easyRenderer.reset()');
  assert.equal(main[main['ay!'].next].mutation.proccode,'easyRenderer.reset()');
});

test('saved NekoImage compiles every row directly, matching the pinned original at four rotations',
    {skip:!source||!addon},()=>{
  const project=pinned(addon,'71fc2b798839b5138facf217366d7f85c0a01311c83d9d0d069e42f832411992');
  const target=project.targets.find(t=>t.name==='MOD-NekoImage');
  const byName=new Map(Object.values(target.lists));
  const lists={info:byName.get('NI.Image.Info'), colors:byName.get('NI.Image.Color'),
    transparency:byName.get('NI.Image.Transparency'),data:byName.get('NI.Image.Data')};
  const {traceNeko}=originalOracle(original());
  for(const t of [0,.25,1,8]){
    const expected=decodeModDrawCommands(traceNeko(target,t));
    const actual=decodeModDrawCommands(compileNekoImage(lists,{
      angleX:15*t,angleY:30*t,angleZ:45*t,size:80,
    }));
    assert.equal(actual.length,358);
    assert.equal(actual.length,expected.length);
    actual.forEach(({from,to,...style},i)=>{
      const want=expected[i];
      assert.deepEqual(style,{type:want.type,layer:want.layer,weight:want.weight,color:want.color});
      [...from,...to].forEach((v,j)=>assert.ok(Math.abs(v-[...want.from,...want.to][j])<1e-9,
        `rotation ${t}, row ${i}, axis ${j}`));
    });
  }
});
