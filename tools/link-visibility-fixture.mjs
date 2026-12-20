import {parseProject} from '../web/charts.mjs';

export function originalLiarEasy(project){
 const raw=Object.values(project.targets.find(t=>t.isStage).lists).find(([n])=>n==='譜面データ/charts')[1];
 const song=raw.indexOf('#ライアーダンサー/170/140'),start=raw.indexOf('*easy/3',song);
 const end=raw.findIndex((s,i)=>i>start&&String(s).startsWith('*'));
 const speed=raw.slice(start,end).filter(s=>s.startsWith('spd/')).map(s=>s.split('/').slice(1).map(Number));
 // Reference the source list directly: speed-parser compatibility is a
 // separate patch. Do not let the old parser drop the authored -2800 event.
 const parsed=parseProject(project),chart=parsed.charts.find(c=>c.title==='ライアーダンサー'&&c.difficulty==='easy');
 return {...parsed,charts:[{...chart,speed}]};
}
