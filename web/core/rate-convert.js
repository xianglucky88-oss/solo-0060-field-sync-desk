import { interpolate } from './interpolate.js';
export function toRate(track,rate) {
  if(track.rate===rate) return track;
  return {rate,samples:Float32Array.from({length:Math.floor(track.samples.length*rate/track.rate)},(_,index)=>interpolate(track.samples,index*track.rate/rate))};
}
