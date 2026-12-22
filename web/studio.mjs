import {importedGlyphsFrom} from './glyph-stage.mjs';
import {parseProject} from './charts.mjs';
import {SCRATCH_RELAY_READ,scratchID,scratchImagePath,scratchProjectURL,scratchStudioURL,studioOffset,isStudioSnapshot} from './scratch-relay.mjs';

// Wrap for the available card width without truncating the display data.
export function studioTitleLines(title,columns){
 const chars=Array.from(title),n=Math.max(1,Math.floor(columns)),lines=[];
 for(let at=0;at<chars.length;at+=n)lines.push(chars.slice(at,at+n).join(''));
 return lines;
}

export function studioCardMetadata(entry){
 if(!scratchID(entry?.id)||typeof entry.title!=='string'||!entry.title.trim())return null;
 const {id,title}=entry;
 return {id,title,author:typeof entry.author==='string'?entry.author:'',
  cardAuthor:typeof entry.cardAuthor==='string'?entry.cardAuthor:'',
  thumbnail:scratchImagePath(entry.thumbnail,'thumbnails',id),avatar:scratchImagePath(entry.avatar,'avatars')};
}

export async function studioPage(getJson,offset,{q='',snapshot,signal}={}){
 const raw=await getJson(scratchStudioURL(q,offset,snapshot),1_000_000,15000,{...SCRATCH_RELAY_READ,signal});
 if(!Array.isArray(raw?.projects)||raw.projects.length>24||typeof raw.exhausted!=='boolean'||
    (raw.nextOffset!==null&&(!studioOffset(raw.nextOffset)||raw.nextOffset<=offset))||
    (raw.exhausted&&raw.nextOffset!==null)||
    (raw.snapshot!==undefined&&!isStudioSnapshot(raw.snapshot))||
    (snapshot!==undefined&&raw.snapshot!==snapshot))throw Error('スタジオの応答が無効です。');
 const projects=raw.projects.map(studioCardMetadata).filter(Boolean);
 return {projects,nextOffset:raw.nextOffset,exhausted:raw.exhausted,...(raw.snapshot?{snapshot:raw.snapshot}:{})};
}

// Public project JSON is data. The browser never receives a Scratch project
// token, runs Scratch blocks or tries the old upstream hosts as a fallback.
export async function studioProject(getJson,id,signal,expectedDigest){
 const data=await getJson(scratchProjectURL(id),20*1024*1024,22000,{...SCRATCH_RELAY_READ,signal,expectedDigest});
 if(!Array.isArray(data?.targets))throw Error('譜面データが無効です。');
 return {...parseProject(data),glyphs:importedGlyphsFrom(data)};
}

export function scratchProjectID(value){
 const match=/^https:\/\/scratch\.mit\.edu\/projects\/(\d+)\/?(?:[?#][^\s]*)?$/i.exec(value.trim());
 if(!match)return null;
 const id=Number(match[1]);
 return scratchID(id)?id:null;
}
