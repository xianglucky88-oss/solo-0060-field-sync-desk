import { interpolate } from './interpolate.js';
export function alignSamples(track,frames,{ offset,drift }) {
  let padded=0, first=-1, last=-1;
  const samples=Float32Array.from({length:frames},(_,index)=>{
    const position=index*(1+drift)+offset*track.rate;
    if(position<0 || position>track.samples.length-1) padded++;
    else { if(first<0) first=index; last=index; }
    return interpolate(track.samples,position);
  });
  return { rate:track.rate,samples,padded,covered:{ first,last } };
}
