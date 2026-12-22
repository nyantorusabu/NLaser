import assert from 'node:assert/strict';

// Test-only trace of the pinned original blocks. No extension modules, IO,
// listeners, or untrusted projects run; drawLINE calls are captured, not run.
export function originalOracle(project,{camera,matrix}={}) {
  const stage=project.targets.find(t=>t.isStage);
  const main=project.targets.find(t=>t.name==='main');
  const lists=new Map([...Object.values(stage.lists),...Object.values(main.lists)].map(([name,items])=>[name,items.slice()]));
  if(camera)lists.set('3D.camera',camera);
  if(matrix)lists.set('3D.camMatrix',matrix);
  // The stage's 3D.camera at rest: items 1-6 are the authored camera, items
  // 7-9 are the neutral lens [0,0,1]. traceTutorial restores this baseline.
  const initialCamera=(lists.get('3D.camera')??[]).slice();
  const vars=new Map(Object.values(stage.variables));
  const draws=[], spatial=[], penTrace=[], noteLines=[];
  let penWidth=0, pos=[0,0], down=false, moved=false;

  let budget=20_000;
  const procedures=new WeakMap();
  function pair(target,prefix) {
    if(!procedures.has(target))procedures.set(target,new Map());
    const remembered=procedures.get(target);
    if(remembered.has(prefix))return remembered.get(prefix);
    const match=Object.values(target.blocks).filter(b=>b.opcode==='procedures_definition')
      .map(b=>[b,target.blocks[b.inputs.custom_block[1]].mutation])
      .filter(([,m])=>m.proccode.startsWith(prefix));
    assert.equal(match.length,1,prefix);
    remembered.set(prefix,match[0]);
    return match[0];
  }
  function call(target,prefix,args) {
    const [def,proto]=pair(target,prefix);
    const names=JSON.parse(proto.argumentnames);
    const scope=Object.fromEntries(names.map((name,i)=>[name,args[i]??'']));
    const num = v => Number(v) || 0;
    const value = raw => {
      if (Array.isArray(raw)) return raw[0]===12?vars.get(raw[1]):raw[1];
      const b=target.blocks[raw]; assert.ok(b,raw);
      const v=k=>value(b.inputs[k][1]);
      switch(b.opcode) {
        case 'argument_reporter_string_number':return scope[b.fields.VALUE[0]];
        case 'data_lengthoflist':return list(b).length;
        case 'data_itemoflist':return list(b)[Math.floor(num(v('INDEX')))-1]??'';
        case 'operator_add':return num(v('NUM1'))+num(v('NUM2'));
        case 'operator_subtract':return num(v('NUM1'))-num(v('NUM2'));
        case 'operator_multiply':return num(v('NUM1'))*num(v('NUM2'));
        case 'operator_divide':return num(v('NUM1'))/num(v('NUM2'));
        case 'operator_mod':{const a=num(v('NUM1')),b=num(v('NUM2'));return b===0?0:((a%b)+b)%b;}
        case 'operator_lt':return num(v('OPERAND1'))<num(v('OPERAND2'));
        case 'operator_gt':return num(v('OPERAND1'))>num(v('OPERAND2'));
        case 'operator_equals':return String(v('OPERAND1'))===String(v('OPERAND2'));
        case 'operator_and':return v('OPERAND1')&&v('OPERAND2');
        case 'operator_or':return v('OPERAND1')||v('OPERAND2');
        case 'operator_not':return !v('OPERAND');
        case 'operator_join':return String(v('STRING1'))+String(v('STRING2'));
        case 'operator_letter_of':return String(v('STRING'))[num(v('LETTER'))-1]??'';
        case 'operator_mathop':{
          const op=b.fields.OPERATOR[0];
          assert.ok(['floor','sqrt','sin','cos','abs'].includes(op));
          const n=num(v('NUM'));
          return Math[op](op==='sin'||op==='cos'?n*Math.PI/180:n);
        }
        default:assert.fail(b.opcode);
      }
    };
    const list=b=>{
      const key=b.fields.LIST[0];
      if (!lists.has(key)) lists.set(key,[]);
      return lists.get(key);
    };
    function run(id){
      for(;id;){
        assert.ok(--budget>0,'source trace step budget');
        const b=target.blocks[id], v=k=>value(b.inputs[k][1]), body=k=>b.inputs[k]?.[1];
        switch(b.opcode){
          case 'data_deletealloflist':list(b).length=0;break;
          case 'data_addtolist':list(b).push(v('ITEM'));break;
          case 'data_replaceitemoflist':{
            const a=list(b), i=Math.floor(num(v('INDEX')))-1;
            if(i>=0&&i<a.length)a[i]=v('ITEM');
            break;
          }
          case 'data_insertatlist':{
            const a=list(b), i=Math.floor(num(v('INDEX')))-1;
            if(i>=0&&i<=a.length)a.splice(i,0,v('ITEM'));
            break;
          }
          case 'pen_setPenColorToColor':case 'pen_setPenColorParamTo':break;
          case 'pen_setPenSizeTo':penWidth=num(v('SIZE'));break;
          case 'motion_gotoxy':{
            const end=[num(v('X')),num(v('Y'))];
            if(down){penTrace.push([pos,end,penWidth]);moved=true;}
            pos=end;break;
          }
          case 'pen_penDown':down=true;moved=false;break;
          case 'pen_penUp':
            if(down&&!moved)penTrace.push([pos,pos,penWidth]);
            down=false;break;
          case 'looks_switchcostumeto':break;
          case 'data_changevariableby':{
            const name=b.fields.VARIABLE[0];vars.set(name,num(vars.get(name))+num(v('VALUE')));break;
          }
          case 'data_setvariableto':vars.set(b.fields.VARIABLE[0],v('VALUE'));break;
          case 'control_stop':assert.equal(b.fields.STOP_OPTION[0],'this script');return true;
          case 'control_if':if(v('CONDITION')&&run(body('SUBSTACK')))return true;break;
          case 'control_if_else':if(run(body(v('CONDITION')?'SUBSTACK':'SUBSTACK2')))return true;break;
          case 'control_repeat':for(let i=num(v('TIMES'));i>0;i--)run(body('SUBSTACK'));break;
          case 'control_repeat_until':while(!v('CONDITION'))run(body('SUBSTACK'));break;
          case 'procedures_call':{
            const p=b.mutation.proccode;
            const a=JSON.parse(b.mutation.argumentids).map(v);
            if ((prefix.startsWith('PLAYER.drawNotes(')||prefix.startsWith('PLAYER.drawLong('))&&p.startsWith('easyRenderer.line3D(')) {
              noteLines.push(a);
            } else if (p.startsWith('drawLINE(')) {
              if (prefix.startsWith('drawLINE(')) call(target,p,a);
              else if (prefix.startsWith('drawLine3D(')) {
                spatial.push([[a[0],a[1],a[4]],[a[2],a[3],a[5]]]);
              } else if(a[4]>=.1)draws.push([[a[0],a[1]],[a[2],a[3]],a[4]]);
            } else if (p.trimStart().startsWith('//')) {
              // The source uses this no-op Scratch procedure as a comment.
            } else if (prefix.startsWith('drawLINE(')&&(p==='maxsize()'||p.startsWith('@COLOR.'))) {
              // Neither costume bounds nor color conversion changes this pen geometry.
            } else {
              assert.ok(['easyRenderer.add(','easyRenderer.line(','easyRenderer.text(','easyRenderer.image(','easyRenderer.line3D(','PLAYER.drawLong.sub(','@3D.','@CALC.map(','list1.set(','list2.set(','drawLine3D(','frame(']
                .some(pre=>p.startsWith(pre)),p);
              call(target,p,a);
            }
            break;
          }
          default:assert.fail(b.opcode);
        }
        id=b.next;
      }
    }
    run(def.next);
  }
  const how=project.targets.find(t=>t.name==='MOD-HOW2');
  call(main,'easyRenderer.reset(',[]);
  // Execute the normal rectangle producer on literal values from real HOW2 calls.
  const inputs=Object.values(how.blocks).filter(b=>b.opcode==='procedures_call' &&
    b.mutation.proccode.startsWith('easyRenderer.rect(') &&
    Object.values(b.inputs).every(v=>v[0]===1&&Array.isArray(v[1])))
    .map(b=>JSON.parse(b.mutation.argumentids).map(k=>b.inputs[k][1][1]));
  for (const args of inputs) call(how,'easyRenderer.rect(',args);
  const frame=lists.get('easyRenderer').slice();
  const tutorial=project.targets.find(t=>t.name==='MOD-playtutorial');
  const lineCalls=Object.values(tutorial.blocks).filter(b=>b.opcode==='procedures_call' &&
    b.mutation.proccode.startsWith('easyRenderer.line('));
  const lineInputs=lineCalls.map(b=>JSON.parse(b.mutation.argumentids).map(k=>{
    const input=b.inputs[k][1];
    assert.ok(Array.isArray(input));
    if (input[0]===12) return tutorial.variables[input[2]][1];
    return input[1];
  }));
  for (const args of lineInputs) call(tutorial,'easyRenderer.line(',args);
  return {inputs,frame,lineInputs,traceNeko(target,seconds){
    // Pin the public source before calling. No timer/IO/events are executed.
    budget=200_000;
    for(const [name,items] of Object.values(target.lists))lists.set(name,items.slice());
    for(const [name,value] of Object.values(target.variables))vars.set(name,value);
    call(main,'easyRenderer.reset(',[]);
    call(target,'NekoImage.Image.Draw X ',[0,0,300,15*seconds,30*seconds,45*seconds,80,10000,'']);
    return lists.get('easyRenderer').slice();
  },traceTutorial(haku,keys){
    // One MOD-playtutorial draw() frame from the pinned original, with the
    // host state the loader feeds: chart beat, lane keys, camera at rest.
    // Returns the easyRenderer rows and the 3D.camera list after the draw.
    budget=200_000;
    for(const [name,value] of Object.values(stage.variables))vars.set(name,value);
    for(const [name,value] of Object.values(tutorial.variables))vars.set(name,value);
    vars.set('CHART.haku',haku);
    lists.set('PLAYER.keys.config',keys.slice());
    lists.set('3D.camera',initialCamera.slice());
    lists.set('easyRenderer',Array(20).fill(''));
    call(tutorial,'draw',[]);
    return {rows:lists.get('easyRenderer').slice(),camera:lists.get('3D.camera').slice()};
  },traceLong(args){
    budget=20_000;
    noteLines.length=0;
    call(main,'PLAYER.drawLong(',args);
    return noteLines.slice();
  },traceNote(args){
    budget=20_000;
    noteLines.length=0;
    call(main,'PLAYER.drawNotes(',args);
    return noteLines.slice();
  },tracePen(a,b){
    budget=20_000;
    penTrace.length=0;
    call(main,'drawLINE(',[a[0],a[1],b[0],b[1],a[2],b[2],'#ffffff']);
    assert.ok(!down);
    return penTrace.slice();
  },traceSpatial(args){
    budget=20_000;
    spatial.length=0;
    call(main,'drawLine3D(',args);
    return spatial[0]??null;
  },mixedFrame:lists.get('easyRenderer').slice(),render:(target,procedure,args)=>{
    call(target,procedure,args);return lists.get('easyRenderer').slice();
  },trace:(rect)=>{
    draws.length=0;
    call(main,'drawRECT(',rect);
    return draws.slice();
  }};
}
