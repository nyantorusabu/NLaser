import {validColorRow} from './charts.mjs';
// Re:LASER's col rows keep three independent RGBA tracks. Background
// transitions sweep in as a pen circle; lane and note colors interpolate.
export const chartDefaults = ['#ffffff', '#dfdfdf', '#6666ff'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function rgbaFromInt(value) {
  const n = Number(value);
  const i = Number.isFinite(n) && n >= 0 && n <= 0xffffffff ? Math.round(n) : 0;
  return [(i >>> 16) & 255, (i >>> 8) & 255, i & 255, (i >>> 24) || 255];
}
const defaults = chartDefaults.map(c => rgbaFromInt(Number('0x'+c.slice(1))));
const mix = (a,b,ratio) => a.map((value,i) => value+(b[i]-value)*ratio);
const hex = c => '#'+c.slice(0,c[3]===255?3:4).map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join('');
function decode(raw, i) {
  const kind=String(raw??'').trim().toLowerCase();
  if(!kind||kind==='null')return null;
  if (kind==='clear') return 'clear';
  if (kind==='res') return defaults[i];
  return rgbaFromInt(raw);
}

export function chartColors(wasm, rows) {
  const events = [];
  for(const row of rows){
    if(!validColorRow(row))continue;
    const [start,duration,...colors]=row;
    const first = Number(start), last = first+Number(duration);
    if (Number.isFinite(first) && Number.isFinite(last)) {
      events.push({first,last,values:defaults.map((_,i)=>decode(colors[i],i))});
    }
  }
  let state, next, active, prior, out;
  function render(circles) {
    // The source composites partly transparent colors against the background,
    // but the exact zero-alpha case is suppressed, not painted over it.
    const bg = state[0].slice(0,3);
    const color = state.map((c,i)=>c[3]===0 ? null :
      i && c[3]<255 ? hex([...mix(bg,c,c[3]/255),255]) : hex(c));
    const shade = Math.max(...state[1].slice(0,3)) > 128 ? 0 : 255;
    const laneBright = mix(state[1],[shade,shade,shade,255],.3);
    const lanePressed = color[1] && hex([...mix(bg,laneBright,state[1][3]/255),255]);
    return {background:color[0],lane:color[1],notes:color[2],lanePressed,circles};
  }
  function reset() {
    state=defaults.slice(); next=0; active=[]; prior=-Infinity; out=render([]);
  }
  reset();
  return {reset, sample(ms) {
    const beat=wasm.chart_beat(ms);
    if (!Number.isFinite(beat)||beat<=prior) return out;
    // Scratch's list loop stops at the first event not yet strictly started.
    while(next<events.length && beat>events[next].first)active.push(events[next++]);
    const circles=[];
    active=active.filter(({first,last,values})=>{
      const progressing=beat<last;
      if(values[0] && values[0]!=='clear') {
        if(progressing)circles.push({y:420*((beat-first)/(last-first))-780,color:hex(values[0])});
        else state[0]=values[0];
      }
      for(let i=1;i<3;i++){
        const target=values[i], from=state[i];
        if(!target)continue;
        if(!progressing){state[i]=target==='clear'?[...from.slice(0,3),0]:target;continue;}
        const ratio=Number.isFinite(prior)?clamp((beat-prior)/(last-prior),0,1):0;
        if(target==='clear')state[i]=mix(from,[...from.slice(0,3),0],ratio);
        else state[i]=mix(from[3]===0?[...target.slice(0,3),0]:from,target,ratio);
      }
      return progressing;
    });
    prior=beat;
    return out=render(circles);
  }};
}
