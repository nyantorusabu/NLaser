// Map identity is the gameplay hash returned by the scoreboard, never a catalogue-object ID or descriptive text.
export const summaryFields=[['title','曲名'],['difficulty','難易度'],['author','譜面作者']];
export function boardOverview(raw,fallback={}){
 const result={};for(const [k] of summaryFields){const x=raw?.[k]??fallback?.[k];if(typeof x==='string'&&x.trim())result[k]=x;}
 return result;
}
export function differences(raw,baseline={}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return [];
 const diff=[];for(const [key,label] of summaryFields){if(!Object.hasOwn(raw,key))continue;const value=raw[key];if(typeof value==='string'&&value!==baseline[key])diff.push({key,label,value:value||'（記載なし）'});}
 return diff;
}
