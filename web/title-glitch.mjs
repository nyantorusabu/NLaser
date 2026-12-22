// Title wordmark glitch: the original Re:Laser logo costume is a bitmap whose
// bottom rows are fragmented and displaced, so the settled title reads noisy
// rather than clean. Ne:Laser draws the brand with clean pixel glyphs, which
// loses that noise. This module recreates it as a deterministic frame-varying
// offset / colour shift / speckle band below the wordmark. Pure function of
// elapsed time, so the frames are testable; disabled under reduced motion.
const FRAME_MS=50;
const BASE_COLOR='#6666ff';
const SHIFT_COLORS=['#6666ff','#7a6cff','#66aaff','#5f5fff'];
function hash(n){
 let h=(n|0)^0x9e3779b9;
 h=Math.imul(h^(h>>>16),0x21f0aaad);
 h=Math.imul(h^(h>>>15),0x735a2d97);
 return (h^(h>>>15))>>>0;
}
function pick(hashValue,values){return values[hashValue%values.length];}
export function titleGlitchFrame(elapsedMs,{reducedMotion=false}={}){
 const off={dx:0,dy:0,color:BASE_COLOR,ghostDx:0,ghostAlpha:0,ghostColor:BASE_COLOR,speckles:[]};
 if(reducedMotion||!Number.isFinite(elapsedMs)||elapsedMs<0)return off;
 const frame=Math.floor(elapsedMs/FRAME_MS);
 const h0=hash(frame),h1=hash(frame+101),h2=hash(frame+202);
 // Small horizontal/vertical displacement most frames; a hard jump rarely.
 off.dx=pick(h0,[-2,-1,0,0,0,1,2]);
 off.dy=pick(h1,[-1,0,0,0,1]);
 // Colour shift roughly one frame in eight.
 off.color=h2%8===0?pick(h2>>>3,SHIFT_COLORS.slice(1)):BASE_COLOR;
 // Ghost copy: a displaced faint second wordmark roughly one frame in six.
 if(h1%6===0){
  off.ghostDx=pick(h1>>>3,[-4,-3,3,4]);
  off.ghostAlpha=0.25;
  off.ghostColor='#aaccff';
 }
 // Speckles in the band below the wordmark, echoing the costume's broken
 // bottom rows. Positions are wordmark-local: x relative to the centred
 // wordmark, y below its baseline.
 const count=h0%4===0?3+ (h1%3):h0%5===0?2:0;
 for(let i=0;i<count;i++){
  const h=hash(frame*7+i*31);
  off.speckles.push({
   x:-100+(h%200),
   y:8+((h>>>8)%8),
   w:2+((h>>>16)%4),
   h:1+((h>>>20)%2),
   color:(h>>>24)%3===0?'#aaccff':BASE_COLOR,
  });
 }
 return off;
}
