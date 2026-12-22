// Difficulty chips must name difficulties, not charts. Howto packs name their
// charts after the lesson (a chart with difficulty 'start!' on the song
// 'start!'), and those names leaked into the FILTER difficulty column. A
// difficulty value that is exactly its own song's title is a chart name, not
// a difficulty name, so it contributes no chip. The same value still counts
// when another song uses it as a real difficulty under a different title.
export function collectFilterDifficulties(packs){
 const difficulties=new Set();
 for(const pack of packs??[]){
  for(const song of pack.songs??[])for(const entry of song.charts??[]){
   const value=entry?.difficulty;
   if(value==null||String(value)==='')continue;
   const title=song?.title;
   if(typeof title==='string'&&title!==''&&String(value)===title)continue;
   difficulties.add(String(value));
  }
 }
 return difficulties;
}
