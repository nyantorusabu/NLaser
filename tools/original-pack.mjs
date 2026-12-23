import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {parseProject} from '../web/charts.mjs';

import {playRecordRevision} from '../web/play-records.mjs';

export const releaseSource='7eff6921b08fdabab94f8c197926375140614bdaf63ad2d5adf6ef882d8b2b68';
const catalogueRevision=(charts,audio)=>createHash('sha256').update(JSON.stringify([charts,audio])).digest('hex');
const scorePayload=(chart,revision)=>JSON.stringify({...chart,catalogueRevision:revision});
export function catalogueJson(charts,audio={}){
 const revision=catalogueRevision(charts,audio);
 return '['+charts.map(chart=>scorePayload(chart,revision)).join(',')+']';
}
export function indexModule(charts,audio={}){
 const rows=charts.map((chart,id)=>{
  const {title,difficulty,sortTitle,sortDifficulty,level,bpm,offset,songRow,difficultyColor}=chart;
  return {title,difficulty,sortTitle,sortDifficulty,level,bpm,offset,songRow,originalId:id,audioAsset:audio[songRow],recordRevision:playRecordRevision(chart),...(difficultyColor?{difficultyColor}:{})};
 });
 return 'export default '+JSON.stringify(rows)+';\nexport const revision='+JSON.stringify(catalogueRevision(charts,audio))+';\n';
}
// Small synthetic catalogues replace the same boot contract as the packed app.
export function withBootFixtureAudio(fixture){
 const fallback='55f806f84774057868313f0b7f7ee00f.mp3';
 return {...fixture,embeddedAudio:Object.assign(
  Object.fromEntries(fixture.charts.map(chart=>[chart.songRow,fallback])),fixture.embeddedAudio)};
}
export function fixtureOriginal(chart,response){
 if(response.pathname==='/api/original-catalogue')return [catalogueJson(chart.charts,chart.embeddedAudio),'application/json'];
 if(response.pathname==='/original-index.mjs')return [indexModule(chart.charts,chart.embeddedAudio),'text/javascript'];
 const id=/^\/api\/original-chart\/(\d+)$/.exec(response.pathname);
 return id&&chart.charts[Number(id[1])]? [scorePayload(chart.charts[Number(id[1])],catalogueRevision(chart.charts,chart.embeddedAudio)),'application/json']:null;
}
if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1]){
 const file=process.env.RELASER_REFERENCE;
 if(!file)throw Error('Set RELASER_REFERENCE to the pinned Re:LASER project.json (see README).');
 const bytes=readFileSync(file);
 if(createHash('sha256').update(bytes).digest('hex')!==releaseSource)throw Error('Original project does not match the pinned revision.');
 const {charts,embeddedAudio}=parseProject(JSON.parse(bytes));
 if(charts.length!==29)throw Error('Unexpected official catalogue length.');
 const revision=catalogueRevision(charts,embeddedAudio);
 mkdirSync('web-dist/api',{recursive:true});
 mkdirSync('web-dist/original-charts',{recursive:true});
 writeFileSync('web-dist/original-index.mjs',indexModule(charts,embeddedAudio));
 writeFileSync('web-dist/api/original-catalogue',catalogueJson(charts,embeddedAudio));
 for(const [i,chart] of charts.entries())writeFileSync('web-dist/original-charts/'+i+'.json',scorePayload(chart,revision));
}
