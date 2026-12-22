import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 JUDGE_WINDOW_MS,NJUST_LIMIT_MS,JUDGE_DISPLAY_MODES,JUDGE_DISPLAY_LABELS,JUDGE_COLORS,
 JUDGE_DISPLAY_MODE_KEY,JUDGE_DISPLAY_COLOR_KEY,
 normalizeJudgeDisplayMode,nextJudgeDisplayMode,readJudgeDisplayPrefs,writeJudgeDisplayPrefs,
 isNJust,judgeGroup,formatJudgeErrorMs,judgmentFeedback,judgementTimingText,
} from '../web/judge-display.mjs';
import {resultCountRows} from '../web/result-stage.mjs';
import {drawFeedbackGlyph} from '../web/playfield.mjs';
import {JUST_PERCENT_PREF_KEY} from '../web/just-percent.mjs';

test('judgement display settings default to Just / colour off and persist locally under their own keys',()=>{
 assert.equal(JUDGE_WINDOW_MS,66);
 assert.equal(NJUST_LIMIT_MS,22);
 assert.deepEqual([...JUDGE_DISPLAY_MODES],['just','eljust','ms','per']);
 assert.deepEqual([...Object.values(JUDGE_DISPLAY_LABELS)],['Just','E/LJust','Ms','Per']);
 let store={};
 const storage={getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}};
 assert.deepEqual(readJudgeDisplayPrefs(storage),{mode:'just',color:false,njust:false});
 assert.equal(storage.getItem(JUDGE_DISPLAY_MODE_KEY),null);
 assert.equal(storage.getItem(JUDGE_DISPLAY_COLOR_KEY),null);
 assert.equal(nextJudgeDisplayMode('just'),'eljust');
 assert.equal(nextJudgeDisplayMode('eljust'),'ms');
 assert.equal(nextJudgeDisplayMode('ms'),'per');
 assert.equal(nextJudgeDisplayMode('per'),'just');
 assert.deepEqual(writeJudgeDisplayPrefs(storage,{mode:'eljust',color:true,njust:true}),{mode:'eljust',color:true,njust:true});
 assert.equal(store[JUDGE_DISPLAY_MODE_KEY],'eljust');
 assert.equal(store[JUDGE_DISPLAY_COLOR_KEY],'1');
 assert.deepEqual(readJudgeDisplayPrefs(storage),{mode:'eljust',color:true,njust:true});
 // Unknown/corrupt values fall back; old Just% key stays unrelated.
 store={[JUDGE_DISPLAY_MODE_KEY]:'bogus',[JUDGE_DISPLAY_COLOR_KEY]:'yes',[JUST_PERCENT_PREF_KEY]:'1'};
 assert.deepEqual(readJudgeDisplayPrefs(storage),{mode:'just',color:false,njust:false});
 const broken={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
 assert.deepEqual(readJudgeDisplayPrefs(broken),{mode:'just',color:false,njust:false});
 assert.deepEqual(writeJudgeDisplayPrefs(broken,{mode:'ms',color:true,njust:false}),{mode:'ms',color:true,njust:false});
});

test('Just / E-LJust / Ms / Per classify and label judgements as specified',()=>{
 // Default Just
 assert.deepEqual(judgmentFeedback(1,-12,{mode:'just'}),{label:'Just',group:'just',color:'#000000'});
 assert.deepEqual(judgmentFeedback(2,-80,{mode:'just'}),{label:'Early',group:'far',color:'#000000'});
 assert.deepEqual(judgmentFeedback(3,80,{mode:'just'}),{label:'Late',group:'far',color:'#000000'});
 assert.deepEqual(judgmentFeedback(4,150,{mode:'just'}),{label:null,group:'miss',color:'#000000'});
 // E/LJust: centre third (±22 ms) is pure Just; outer thirds are EJust/LJust.
 assert.equal(isNJust(1,-22),true);assert.equal(isNJust(1,22),true);
 assert.equal(isNJust(1,-22.1),false);assert.equal(isNJust(1,22.1),false);
 assert.deepEqual(judgmentFeedback(1,0,{mode:'eljust'}),{label:'Just',group:'just',color:'#000000'});
 assert.deepEqual(judgmentFeedback(1,22,{mode:'eljust'}),{label:'Just',group:'just',color:'#000000'});
 assert.deepEqual(judgmentFeedback(1,-30,{mode:'eljust'}),{label:'EJust',group:'just',color:'#000000'});
 assert.deepEqual(judgmentFeedback(1,40,{mode:'eljust'}),{label:'LJust',group:'just',color:'#000000'});
 for(const mode of JUDGE_DISPLAY_MODES){
  assert.equal(judgmentFeedback(1,22,{mode,color:true,njust:true}).color,JUDGE_COLORS.njust);
  assert.equal(judgmentFeedback(1,22,{mode,color:true,njust:false}).color,JUDGE_COLORS.just);
 }
 assert.equal(judgmentFeedback(1,-23,{njust:true}).label,'EJust');
 // Outside the Just window FAR judgements keep Early/Late labels and are Far.
 assert.deepEqual(judgmentFeedback(2,-80,{mode:'eljust'}),{label:'Early',group:'far',color:'#000000'});
 assert.deepEqual(judgmentFeedback(3,80,{mode:'eljust'}),{label:'Late',group:'far',color:'#000000'});
 // Ms: signed millisecond error.
 assert.equal(formatJudgeErrorMs(-12.4),'-12ms');
 assert.equal(formatJudgeErrorMs(8.2),'+8ms');
 assert.equal(formatJudgeErrorMs(0),'0ms');
 assert.equal(formatJudgeErrorMs(-0.2),'0ms');
 assert.deepEqual(judgmentFeedback(1,-12,{mode:'ms'}),{label:'-12ms',group:'just',color:'#000000'});
 assert.deepEqual(judgmentFeedback(2,35,{mode:'ms'}),{label:'+35ms',group:'far',color:'#000000'});
 assert.deepEqual(judgmentFeedback(4,133,{mode:'ms'}),{label:null,group:'miss',color:'#000000'});
 // Per: running Just%.
 assert.deepEqual(judgmentFeedback(1,0,{mode:'per',percent:98.5}),{label:'Just% 98.50%',group:'just',color:'#000000'});
 assert.deepEqual(judgmentFeedback(3,80,{mode:'per',percent:null}),{label:'Just% --',group:'far',color:'#000000'});
 // Colour on: NJust purple, Just green, Far yellow, Miss red.
 assert.equal(JUDGE_COLORS.njust,'#c084fc');assert.equal(JUDGE_COLORS.just,'#4ade80');
 assert.equal(JUDGE_COLORS.far,'#facc15');assert.equal(JUDGE_COLORS.miss,'#ff5566');
 assert.equal(judgmentFeedback(1,-40,{mode:'eljust',color:true,njust:true}).color,'#4ade80');
 assert.equal(judgmentFeedback(1,0,{mode:'eljust',color:true}).color,'#4ade80');
 assert.equal(judgmentFeedback(2,80,{mode:'just',color:true}).color,'#facc15');
 assert.equal(judgmentFeedback(4,0,{mode:'just',color:true,baseColor:'#123456'}).color,'#ff5566');
 assert.equal(judgmentFeedback(1,-40,{mode:'eljust',color:false,baseColor:'#123456'}).color,'#123456');
 assert.equal(judgeGroup(1,-40,'eljust',true),'just');assert.equal(judgeGroup(1,-40,'ms'),'just');
});

test('timing readout text follows the display mode while default stays JUST/EARLY/LATE with ms',()=>{
 assert.equal(judgementTimingText(null),'');
 assert.equal(judgementTimingText({kind:1,ms:0}),'JUST 0ms');
 assert.equal(judgementTimingText({kind:2,ms:-80}),'EARLY -80ms');
 assert.equal(judgementTimingText({kind:3,ms:80}),'LATE +80ms');
 assert.equal(judgementTimingText({kind:1,ms:-40},{mode:'eljust'}),'EJUST -40ms');
 assert.equal(judgementTimingText({kind:1,ms:40},{mode:'eljust'}),'LJUST +40ms');
 assert.equal(judgementTimingText({kind:1,ms:10},{mode:'eljust'}),'JUST +10ms');
 assert.equal(judgementTimingText({kind:2,ms:-80},{mode:'eljust'}),'EARLY -80ms');
 assert.equal(judgementTimingText({kind:1,ms:-12},{mode:'ms'}),'-12ms');
 assert.equal(judgementTimingText({kind:3,ms:8},{mode:'ms'}),'+8ms');
 assert.equal(judgementTimingText({kind:1,ms:0},{mode:'per',percent:97.125}),'Just% 97.13%');
});

test('result count rows add NJUST only in E/LJust mode and keep the authored default layout',()=>{
 assert.deepEqual(resultCountRows([10,2,1]),[
  {id:'just',label:'JUST',value:10,labelX:20,x:125,y:306,group:'just'},
  {id:'far',label:'FAR',value:2,labelX:15,x:120,y:326,group:'far'},
  {id:'miss',label:'MISS',value:1,labelX:10,x:115,y:346,group:'miss'},
 ]);
 const rows=resultCountRows([10,2,1],{judgeMode:'eljust',njust:3});
 assert.deepEqual(rows.map(r=>[r.label,r.value]),[['JUST',7],['NJUST',3],['FAR',2],['MISS',1]]);
 assert.deepEqual(rows.map(r=>r.group),['just','njust','far','miss']);
 assert.deepEqual(rows.map(r=>r.y),[300,316,332,348]);
 // A mode switch with fewer Just than tracked NJust never shows a negative count.
 assert.equal(resultCountRows([2,0,0],{judgeMode:'eljust',njust:3})[0].value,0);
});

test('custom feedback labels (EJust / signed ms / Just%) draw with the requested colour',()=>{
 const calls=[];
 const ctx={fillStyle:'',font:'',textAlign:'',textBaseline:'',globalAlpha:1,save(){},restore(){},scale(){},translate(){},
  fillText(value,x,y){calls.push({value:String(value),color:this.fillStyle});}};
 drawFeedbackGlyph(ctx,{x:10,y:20,size:18,advance:9,alpha:.2,label:'EJust'},1,'#c084fc');
 drawFeedbackGlyph(ctx,{x:10,y:20,size:18,advance:9,alpha:.2,label:'-12ms'},1,'#4ade80');
 drawFeedbackGlyph(ctx,{x:10,y:20,size:18,advance:9,alpha:.2,label:'Just% 98.50%'},1,'#000000');
 assert.deepEqual(calls,[
  {value:'EJust',color:'#c084fc'},
  {value:'-12ms',color:'#4ade80'},
  {value:'Just% 98.50%',color:'#000000'},
 ]);
 calls.length=0;
 // Effects without a custom label keep the original Just / Early / Late words.
 drawFeedbackGlyph(ctx,{x:10,y:20,size:18,advance:9,alpha:.2},2,'#000000');
 assert.deepEqual(calls,[{value:'early',color:'#000000'}]);
});
