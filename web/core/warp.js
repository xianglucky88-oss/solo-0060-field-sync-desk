import { interpolate } from './interpolate.js';
export function alignSamples(track,frames,{ offset,drift }) {
  const shift=offset*track.rate, stretch=1+drift;
  const channels=track.channels.map(samples=>{
    let padded=0;
    const aligned=new Float32Array(frames);
    for(let index=0;index<frames;index++) {
      const position=index*stretch+shift;
      if(position<0 || position>samples.length-1) padded++;
      aligned[index]=interpolate(samples,position);
    }
    return { aligned,padded };
  });
  return { rate:track.rate,channels:channels.map(part=>part.aligned),padded:channels[0].padded };
}
