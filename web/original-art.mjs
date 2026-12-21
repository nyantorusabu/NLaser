// [file key, original Scratch bitmap rotation center].
const art={
 creator:['creator',24,10],icon:['icon',328,328],logo:['logo',49,11],
 back:['back',8,8],settings:['settings',8,8],miss:['miss',8,8],
 'option-game':['option-game',8,5],'option-voice':['option-voice',6,5],
 resultCharacter:['result-character',476,206],
 'sort-up':['sort-up',3,3],'sort-down':['sort-down',3,3],
 edit:['edit',8,8],'editor-save':['editor-save',8,8],'editor-move':['editor-move',8,8],
 'editor-home':['editor-home',8,8],'editor-note':['editor-note',8,2],
 'editor-wrench':['editor-wrench',8,8],'event-add':['event-add',8,8],'guide-add':['guide-add',8,8],'link-add':['link-add',8,8],'event-speed':['event-speed',4,8],
 'event-tempo':['event-tempo',5,8],'event-camera':['event-camera',5,9],'event-colors':['event-colors',6,9],
};
const images=new Map(), recolors=new Map();
const optionArt=['option-game','option-voice'];
const editorArt=['edit','editor-save','editor-move','editor-home','editor-note','editor-wrench','event-add','guide-add','link-add','event-speed','event-tempo','event-camera','event-colors'];
let ready,optionsReady,resultReady,editorReady;
function load(names){
 if(typeof globalThis.Image!=='function')return Promise.resolve(true);
 return Promise.all(names.map(name=>new Promise(resolve=>{
  const [path]=art[name],img=new Image();
  img.onload=()=>{images.set(name,img);resolve(true);};img.onerror=()=>resolve(false);
  img.src=new URL('./original-art/'+path+'.png',import.meta.url).href;
 }))).then(loaded=>loaded.every(Boolean));
}
export function loadOriginalArt(){return ready??=load(Object.keys(art).filter(name=>!optionArt.includes(name)&&!editorArt.includes(name)&&name!=='resultCharacter'));}
export function loadEditorArt(){return editorReady??=load(editorArt);}
export function loadOptionArt(){return optionsReady??=load(optionArt);}
export function loadResultArt(){
 return resultReady??=load(['resultCharacter']).then(ready=>{
  if(!ready)resultReady=null;
  return ready;
 });
}
export function drawOriginalArt(ctx,name,x,y,size,{color,angle=0,alpha=1}={}){
 let image=images.get(name);if(!image)return false;
 if(color){
  const key=name+'|'+color;
  if(!recolors.has(key)){
   const mask=document.createElement('canvas');
   mask.width=image.naturalWidth;mask.height=image.naturalHeight;
   const c=mask.getContext('2d');c.drawImage(image,0,0);c.globalCompositeOperation='source-in';
   c.fillStyle=color;c.fillRect(0,0,mask.width,mask.height);recolors.set(key,mask);
  }
  image=recolors.get(key);
 }
 const [,cx,cy]=art[name],factor=size/200; // Original bitmapResolution 2.
 ctx.save();ctx.translate(x,y);if(angle)ctx.rotate(angle*Math.PI/180);
 ctx.globalAlpha=alpha;ctx.imageSmoothingEnabled=name==='icon';
 const w=image.naturalWidth??image.width,h=image.naturalHeight??image.height;
 ctx.drawImage(image,-cx*factor,-cy*factor,w*factor,h*factor);ctx.restore();
 return true;
}
