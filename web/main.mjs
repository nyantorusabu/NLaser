import {createRankedTransport} from './ranked-score-policy.mjs';
import {rankedScoresEnabled} from './ranked-score-settings.mjs';
const loader=document.getElementById('boot-loader');
const progress=document.getElementById('boot-progress');
const message=document.getElementById('boot-message');
const retry=document.getElementById('boot-retry');
const complete=new Set();
let failed=false;
const onBootStep=name=>{
 if(failed)return;
 complete.add(name);
 progress.value=complete.size;
};
retry.addEventListener('click',()=>location.reload());
try{
 const {mountGame,bootAssetCount}=await import('./app.mjs');
 progress.max=bootAssetCount;
 onBootStep('application');
 const replayExporter=async(record,hooks)=>{
  const {exportReplayWebM}=await import('./replay-webm.mjs');
  const name=[record.locator?.title,record.locator?.difficulty,'Replay'].filter(Boolean).join('-');
  return exportReplayWebM(record,{...hooks,filename:name});
 };
 const rankedTransport=createRankedTransport(rankedScoresEnabled);
 const scoreboards=rankedTransport?{transport:rankedTransport}:undefined;
 await mountGame({onBootStep,replayExporter,scoreboards});
 loader.hidden=true;
}catch(error){
 failed=true;
 console.error('Ne:Laser could not start',error);
 message.textContent='Ne:Laserを読み込めませんでした。';
 progress.hidden=true;
 retry.hidden=false;
}
