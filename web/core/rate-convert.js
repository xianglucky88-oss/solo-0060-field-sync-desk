import { interpolate } from './interpolate.js';
export function toRate(track,rate) {
  if(track.rate===rate) return track;
  const scale=track.rate/rate;
  const channels=track.channels.map(samples=>Float32Array.from(
    {length:Math.floor(samples.length*rate/track.rate)},(_,index)=>interpolate(samples,index*scale)));
  return {rate,channels};
}
