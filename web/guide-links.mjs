// Scratch guide links are one-based positions in the guide list.
export function guideLinkIndex(token){
 const index=Number(token);
 return Number.isSafeInteger(index)&&index>0?index-1:-1;
}

export function guideLinkTokens(row){
 return typeof row?.[3]==='string'&&row[3]!=='null'?row[3].split(','):[];
}

// Keep old row identities while arranging an edit, then emit the new positions.
// New link text refers to the rows as displayed before the edit moves anything.
export function editGuideRows(rows,index,replacement,{move=false}={}){
 const next=rows.map((row,id)=>({row,id}));
 const adding=index===rows.length;
 if(replacement===null)next.splice(index,1);
 else {
  const entry={row:replacement,id:index};
  const [beat,,height]=replacement.map(Number);
  if(!move&&!adding&&beat===Number(rows[index][0])&&height===Number(rows[index][2]))next[index]=entry;
  else{
   if(!adding)next.splice(index,1);
   const after=next.findIndex(({row})=>Number(row[0])>beat||
    (Number(row[0])===beat&&Number(row[2])>height));
   next.splice(after<0?next.length:after,0,entry);
  }
 }
 const position=new Map(next.map(({id},i)=>[id,i]));
 // main/qf restores outgoing links first and appends incoming links last.
 const outgoing=[],incoming=[];
 const result=next.map(({id,row})=>{
  const tokens=guideLinkTokens(row);
  if(!tokens.length)return row;
  const targetCount=rows.length+(adding&&id===index?1:0);
  const links=[];
  for(const token of tokens){
   const target=guideLinkIndex(token);
   if(target>=0&&target<targetCount){
    const mapped=position.get(target);
    if(mapped===undefined)continue;
    // Original MOVE (main/qf) reconnects only the moving point's edges in
    // beat order. Ties keep their direction, even when height order changes.
    if(move&&(id===index||target===index)){
     const from=position.get(id),later=Number(row[0])>Number(next[mapped].row[0]);
     (id===index?outgoing:incoming).push(later?[mapped,from]:[from,mapped]);
    }else links.push(mapped===target?token:String(mapped+1));
   }else if(target<0||target>=next.length){
    // Preserve legacy invalid text unless the edit would give it a new target.
    links.push(token);
   }
  }
  const encoded=links.join(',')||'null';
  if(row[3]===encoded)return row;
  const copy=row.slice();
  copy[3]=encoded;
  return copy;
 });
 if(move){
  const restored=new Map();
  for(const [from,to] of [...outgoing,...incoming]){
   if(!restored.has(from))restored.set(from,guideLinkTokens(result[from]));
   restored.get(from).push(String(to+1));
  }
  for(const [from,tokens] of restored){
   result[from]=result[from].slice();
   result[from][3]=tokens.join(',');
  }
 }
 return result;
}

// Original EDITOR.draw.addLink and EDITOR.line.link.add: tapping the same
// point clears its outgoing connections; a pair toggles in either direction.
export function toggleGuideConnection(rows,first,second){
 if(!Number.isInteger(first)||!Number.isInteger(second)||!rows[first]||!rows[second])return null;
 const change=(from,tokens)=>{
  const copy=rows.slice();
  copy[from]=rows[from].slice();
  copy[from][3]=tokens.join(',')||'null';
  return copy;
 };
 if(first===second)return guideLinkTokens(rows[first]).length?change(first,[]):null;
 if(Number(rows[first][0])>Number(rows[second][0]))[first,second]=[second,first];
 for(const [from,to] of [[second,first],[first,second]]){
  const tokens=guideLinkTokens(rows[from]);
  if(tokens.some(token=>guideLinkIndex(token)===to))return change(from,tokens.filter(token=>guideLinkIndex(token)!==to));
 }
 return change(first,[...guideLinkTokens(rows[first]),String(second+1)]);
}
