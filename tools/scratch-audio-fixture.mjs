export const wav=Buffer.alloc(44+96000);
wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);
wav.writeUInt16LE(1,22);wav.writeUInt32LE(48000,24);wav.writeUInt32LE(96000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
for(let i=44;i<wav.length;i+=2)wav.writeInt16LE(Math.sin(i*.08)*8000|0,i);

// These tests simulate the gameplay clock, not network availability. Give the
// unchanged startup/OfflineAudioContext path a real, decodable WAV for every
// built-in Scratch recording. Do not allow arbitrary external requests.
const fixtureFailures=new WeakMap();
export async function routeScratchFixtureAudio(page,recordings=new Map()){
 const failures=[];
 page.on('console',message=>{if(message.type()==='error')failures.push(message.text());});
 page.on('pageerror',error=>failures.push(error.message));
 page.on('requestfailed',request=>failures.push(request.failure()?.errorText+' '+request.url()));
 fixtureFailures.set(page,failures);
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.hostname==='127.0.0.1')return route.continue();
  const match=url.origin==='https://ne-api.nyaitter.jp'&&
      /^\/api\/relay\/scratch\/projects\/[1-9]\d*\/assets\/([0-9a-f]{32}\.(?:wav|mp3))$/.exec(url.pathname);
  if(match){
   const recorded=recordings.get(match[1]);
   return route.fulfill({body:recorded??wav,contentType:recorded&&match[1].endsWith('.mp3')?'audio/mpeg':'audio/wav',
    headers:{'access-control-allow-origin':'*'}});
  }
  return route.abort();
 });
}

function installFixtureAudio(){
 const audio={
  time:0,sources:[],
  // Exclude prelisten/title loops from one-shot gameplay music and cues.
  music(){return this.sources.filter(s=>s.buffer?.duration>1&&!s.loop&&s.when>0);},
  cues(){return this.sources.filter(s=>s.buffer?.duration<1&&s.when>0);},
 };
 class FixtureAudio {
  constructor(){this.state='running';this.destination={};}
  get currentTime(){return audio.time;}
  async resume(){this.state='running';}
  addEventListener(){}
  async decodeAudioData(bytes){return {duration:bytes.byteLength>50000?30:.17};}
  createGain(){return {gain:{value:1,setTargetAtTime(){},setValueAtTime(){}},connect(){},disconnect(){}};}
  createBufferSource(){
   return {context:this,buffer:null,loop:false,connect(){},disconnect(){},addEventListener(){},removeEventListener(){},
    start(when=0,offset=0){this.when=when;this.offset=offset;audio.sources.push(this);},
    stop(){this.stopped=true;this.stopCount=(this.stopCount??0)+1;},
   };
  }
 }
 Object.defineProperty(window,'AudioContext',{value:FixtureAudio});
 window.fixtureAudio=audio;
}

function installFixturePlayClock(){
 let origin=0,first=0,id=0;
 const pending=new Map(),nativeFrame=window.requestAnimationFrame.bind(window),nativeCancel=window.cancelAnimationFrame.bind(window);
 window.requestAnimationFrame=fn=>{
  if(['playing','ended'].includes(document.body?.dataset.phase)){const n=--id;pending.set(n,fn);return n;}
  return nativeFrame(fn);
 };
 window.cancelAnimationFrame=n=>n<0?pending.delete(n):nativeCancel(n);
 window.fixturePlayClock={
  rebase(){origin=window.fixtureAudio.time;first=window.fixtureAudio.music().length;},
  setAt(audioMs){
   // Tests supply a chart sample relative to audio zero, not to an assumed lead-in.
   const source=window.fixtureAudio.music()[first];
   window.fixtureAudio.time=(source?source.when-source.offset:origin)+audioMs/1000;
  },
  paint(){
   const queue=[...pending.values()];pending.clear();
   for(const fn of queue)fn(window.fixtureAudio.time*1000);
  },
 };
}

export function initWithFixtureAudio(page,init,arg=null,{playClock=false}={}){
 // Playwright does not guarantee ordering across separate init scripts.
 return page.addInitScript({content:`(${installFixtureAudio})();${playClock?`(${installFixturePlayClock})();`:''}(${init})(${JSON.stringify(arg)});`});
}

export function phaseWaiter(page){
 return async (phase,timeout=12000)=>{
  try{
   const outcome=await page.waitForFunction(expected=>{
    if(document.querySelector('#boot-retry')?.hidden===false)return 'boot-failed';
    if(document.body.dataset.phase===expected&&(expected!=='title'||!document.querySelector('#start').disabled))return 'ready';
    return false;
   },phase,{polling:25,timeout});
   try{
    if(await outcome.jsonValue()==='boot-failed')throw Error('The application reported a boot failure');
   }finally{await outcome.dispose();}
  }catch(error){
   const actual=await page.evaluate(()=>({
    phase:document.body.dataset.phase,
    boot:document.querySelector('#boot-message')?.textContent,
    progress:document.querySelector('#boot-progress')?.value,
    total:document.querySelector('#boot-progress')?.max,
    status:document.querySelector('#status')?.textContent,
    sources:window.fixtureAudio?.sources.map(s=>({when:s.when,offset:s.offset,duration:s.buffer?.duration,loop:s.loop,stopped:!!s.stopped})),
   }));
   throw new Error(`Expected ${phase}; ${JSON.stringify({actual,failures:fixtureFailures.get(page)})}`,{cause:error});
  }
 };
}
