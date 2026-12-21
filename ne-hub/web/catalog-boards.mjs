// Links represent server-confirmed, visible boards, never filenames, titles or publication IDs.
export function linkedBoards(item){
 if(item?.kind!=='map'||item.status!=='published'||!['rlpack','rlmap'].includes(item.format)||(item.rankingAvailability&&item.rankingAvailability!=='available')||!Array.isArray(item.rankedMaps))return [];
 const out=[],seen=new Set();
 for(const b of item.rankedMaps){
  const hash=b?.mapHash;if(typeof hash!=='string'||!/^[0-9a-f]{64}$/.test(hash)||seen.has(hash))continue;
  seen.add(hash);out.push({hash,title:typeof b.title==='string'?b.title:'',difficulty:typeof b.difficulty==='string'?b.difficulty:''});
 }
 return out;
}
