import {importedGlyphsFrom} from './glyph-stage.mjs';
// Only public Scratch project data is requested. A studio entry is data,
// never executed as JS or as a Scratch Mod by this import path.
import {parseProject} from './charts.mjs';
const trampolineOrigin='https://trampoline.turbowarp.org';
const trampoline=trampolineOrigin+'/api';
const projectsHost='https://projects.scratch.mit.edu';
const studioPath='/studios/26812335/projects';
const pageSize=24,maxOffset=2400;
const guest={credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'};
const validId=id=>Number.isSafeInteger(id)&&id>0;
const dropHalfSurrogate=value=>value.replace(/[\uD800-\uDBFF]$/u,'');
// Wrap for the available card width, never truncate the display/search data.
export function studioTitleLines(title,columns){
 const chars=Array.from(title),n=Math.max(1,Math.floor(columns)),lines=[];
 for(let at=0;at<chars.length;at+=n)lines.push(chars.slice(at,at+n).join(''));
 return lines;
}
export function studioCardMetadata(entry){
 if(!validId(entry?.id)||typeof entry.title!=='string')return null;
 const id=entry.id;
 // Preserve SetCStore's ordered cleanup. The browser does not need Scratch's
 // colon escaping or its old display-only ten-code-unit truncation.
 const title=entry.title.replaceAll('音ゲー','').replaceAll('：','')
  .replaceAll('ZERONEIII','').replaceAll('ZERONEⅢ','').replaceAll('ZERONE','')
  .replaceAll('ReLASER','').replaceAll('[]','').trim()||'Scratch #'+id;
 const author=typeof entry.username==='string'?dropHalfSurrogate(entry.username.slice(0,80)):'';
 return {id,title,author,cardAuthor:dropHalfSurrogate(author.slice(0,9)),
  thumbnail:trampolineOrigin+'/thumbnails/'+id+'?width=240&height=180',
  avatar:validId(entry.creator_id)?trampolineOrigin+'/avatars/'+entry.creator_id+'?width=32&height=32':null};
}
export async function studioPage(getJson,offset){
 if(!Number.isSafeInteger(offset)||offset<0||offset>maxOffset||offset%pageSize)throw Error('ページが無効です。');
 const raw=await getJson(trampoline+studioPath+'?limit='+pageSize+'&offset='+offset,1_000_000,15000,guest);
 if(!Array.isArray(raw))throw Error('スタジオの応答が無効です。');
 return {projects:raw.slice(0,pageSize).map(studioCardMetadata).filter(Boolean),
  nextOffset:raw.length>=pageSize&&offset<maxOffset?offset+pageSize:null,exhausted:raw.length<pageSize};
}
export async function studioProject(getJson,id){
 if(!Number.isSafeInteger(id)||id<=0)throw Error('作品IDが無効です。');
 const meta=await getJson(trampoline+'/projects/'+id,200_000,15000,guest);
 const token=meta?.project_token;
 if(typeof token!=='string'||!token||token.length>2048)throw Error('公開されていない作品です。');
 const data=await getJson(projectsHost+'/'+id+'?token='+encodeURIComponent(token),20*1024*1024,22000,guest);
 return {...parseProject(data),glyphs:importedGlyphsFrom(data)};
}

export function scratchProjectID(value){
 const match=/^https:\/\/scratch\.mit\.edu\/projects\/(\d+)\/?(?:[?#][^\s]*)?$/i.exec(value.trim());
 if(!match)return null;
 const id=Number(match[1]);
 return Number.isSafeInteger(id)&&id>0?id:null;
}
