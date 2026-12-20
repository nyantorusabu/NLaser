import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadCameraEvents, stepCameraEvents} from '../web/camera-events.mjs';
import {parseProject} from '../web/charts.mjs';

const bytes = readFileSync(new URL('../web-dist/rustlaser.wasm', import.meta.url));
async function engine() { return (await WebAssembly.instantiate(bytes)).instance.exports; }
const HOME = [0, 130, -200, 0, -15, 0];

test('camera follows strict start/end, move/abs/res semantics, and supports restart', async () => {
  const w = await engine();
  const rows = [
    ['-1','0','1','0','0','0','0','0'],
    ['1','2','8','0','0','0','0','0'],
    ['2','0','abs','0','10','20','0','-50','0'],
    ['4','2','res','3','5','0','-12','0','5'],
    ['8','0','res'],
  ];
  assert.equal(loadCameraEvents(w, rows, {mirror:true}), rows.length);
  assert.deepEqual(stepCameraEvents(w, -Infinity, -1), HOME);
  assert.equal(stepCameraEvents(w, -1, 0)[0], -1);
  assert.equal(stepCameraEvents(w, 0, 1)[0], -1);
  assert.equal(stepCameraEvents(w, 1, 2)[0], -5);
  assert.deepEqual(stepCameraEvents(w, 2, 3).map(x=>x===0 ? 0 : x), [0,10,20,0,-50,0]);
  assert.deepEqual(stepCameraEvents(w, 3, 5), [-1.5,72.5,-90,6,-32.5,-2.5]);
  assert.deepEqual(stepCameraEvents(w, 5, 6), [-3,135,-200,12,-15,-5]);
  assert.deepEqual(stepCameraEvents(w, 6, 9).map(x=>x===0 ? 0 : x), HOME);
  assert.throws(() => stepCameraEvents(w, 9, 3), RangeError);
  w.camera_events_reset();
  assert.equal(stepCameraEvents(w, -Infinity, 0)[0], -1);
});

test('camera clock crosses BPM while scroll freezes and reverses', async () => {
  const w = await engine();
  w.configure(120,135);
  w.tempo(-1,240);
  w.tempo(4,60);
  w.speed(2,0);
  w.speed(4,-1);
  w.compile();
  assert.equal(w.chart_beat(-115),-1);
  assert.equal(w.chart_beat(135),0);
  assert.equal(w.chart_beat(1635),4.5);
  assert.equal(w.position(635),w.position(1135));
  assert(w.position(1635)<w.position(1135));
  loadCameraEvents(w,[['2','2','20','0','0','0','0','0']]);
  assert.equal(stepCameraEvents(w, w.chart_beat(635), w.chart_beat(885))[0],10);
  assert.equal(stepCameraEvents(w, w.chart_beat(885), w.chart_beat(1635))[0],20);
});

// Independent reference loop modeled on the Scratch procedure: shift expired
// entries from a list while scanning it from index zero, not a persistent cursor.
function originalCamera(rows, mirror, defaults) {
  const pose = defaults.slice();
  const events = rows.map(([start,length,mode,...args]) => {
    const values = mode==='res'||mode==='abs' ? args : [mode,...args];
    return [+start, +length, mode === 'res' || mode === 'abs',
      Array.from({length:6},(_,i)=>{
        const absolute = +(values[i] ?? 0) + (mode==='res' ? defaults[i] : 0);
        return mirror && [0,3,5].includes(i) ? -absolute : absolute;
      })];
  });
  function clamp(from,to,value) { if (value < from) return from; if (value > to) return to; return value; }
  return (previous, beat) => {
    for (let i=0; i<events.length; i++) {
      const [start, length, absolute, values] = events[i];
      if (!(beat>start)) break;
      const end=start+length;
      for (let axis=0;axis<6;axis++) {
        const from=pose[axis], to=values[axis];
        if (absolute) {
          const lo=previous<start ? start : previous;
          let scaled=(to-from)*((beat-lo)/(end-lo));
          if (Number.isNaN(scaled)) scaled=0;
          pose[axis]=clamp(Math.min(from,to),Math.max(from,to),from+scaled);
        } else if (length===0) {
          pose[axis]=from+to;
        } else {
          pose[axis]=from+(to/length)*(clamp(start,end,beat)-clamp(start,end,previous));
        }
      }
      if (beat>end) events.splice(i--,1);
    }
    return pose;
  };
}

test('all official camera rows agree with a Scratch-block transcription', {skip:!process.env.RELASER_REFERENCE}, async () => {
  const project=JSON.parse(readFileSync(process.env.RELASER_REFERENCE,'utf8'));
  const {charts}=parseProject(project);
  const main=project.targets.find(t=>t.name==='main');
  const originalDefaults=Object.values(main.lists).find(([name])=>name==='PLAYER.defaultCamera')[1].slice(0,6);
  assert.deepEqual(originalDefaults,HOME);
  const originalMirrors=Object.values(main.lists).find(([name])=>name==='%CAMERA.mirrorIndex')[1];
  assert.deepEqual(originalMirrors,[1,4,6]);
  assert.equal(charts.length,29);
  assert.equal(charts.reduce((n,c)=>n+c.camera.length,0),1611);
  const w=await engine();
  for (const chart of charts) for (const mirror of [false,true]) {
    assert.equal(loadCameraEvents(w,chart.camera,{mirror}),chart.camera.length,chart.title);
    const original=originalCamera(chart.camera,mirror,originalDefaults);
    const timings=chart.camera.flatMap(([start,len])=>{
      const end=+start + +len;
      return [+start, +start+0.000001, (+start+end)/2, end, end+0.000001];
    }).sort((a,b)=>a-b);
    let previous=-Infinity;
    for (const beat of new Set(timings)) {
      const actual=stepCameraEvents(w,previous,beat);
      original(previous,beat).forEach((x,i)=>assert(Math.abs(actual[i]-x)<1e-9,
        `${chart.title}/${chart.difficulty} beat ${beat} axis ${i}: ${actual[i]} vs ${x}`));
      previous=beat;
    }
  }
});
