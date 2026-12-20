import {prepareModDrawFrame} from './mod-renderer.mjs';

// Only the tested NekoImage foreground layer. Other layers cannot yet be
// interleaved with the game's own drawing, and there is no external loader.
export function createPlayModLayer(frames) {
  if(!Array.isArray(frames)||frames.length>60)throw new RangeError('Invalid play Mod snapshots');
  let last=-Infinity;
  const snapshots=Array.from(frames,frame=>{
    const {at,rows}=frame??{};
    if(!Number.isFinite(at)||at<=last)throw new RangeError('Unordered play Mod snapshots');
    last=at;
    return {at,paint:prepareModDrawFrame(rows,cmd=>cmd.type===0&&cmd.layer===10000)};
  });
  return {
    draw(time,ctx,width,height,camera) {
      let lo=0,hi=snapshots.length;
      while(lo<hi) {
        const mid=(lo+hi)>>>1;
        if(snapshots[mid].at<=time)lo=mid+1;
        else hi=mid;
      }
      snapshots[lo-1]?.paint(ctx,width,height,camera);
    },
  };
}
