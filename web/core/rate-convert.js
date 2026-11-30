import { interpolate } from './interpolate.js';
import { readSourceFrames } from './source.js';

export function toRate(track,rate) {
  if(track.rate===rate) return track;
  return {rate,samples:Float32Array.from({length:Math.floor(track.samples.length*rate/track.rate)},(_,index)=>interpolate(track.samples,index*track.rate/rate))};
}

/** Frames a source occupies on a timeline running at `rate` (same formula as `toRate`). */
export function normalizedLength(source,rate) {
  const frames=source.samples instanceof Float32Array ? source.samples.length : source.frames;
  return source.rate===rate ? frames : Math.floor(frames*rate/source.rate);
}

/** Normalized index -> raw position, written exactly as `toRate` writes it. */
function rawPosition(index,sourceRate,rate) {
  return index*sourceRate/rate;
}

/**
 * Returns `[from,from+count)` of a source resampled onto `rate`, computed the way `toRate`
 * computes it: index `j` of the normalized track is `interpolate(raw, j*sourceRate/rate)`.
 * Only the raw frames feeding that range are read, so a long file costs one window per call.
 * Indices outside the normalized track read as silence.
 */
export async function readResampled(source,rate,from,count,budget) {
  const length=normalizedLength(source,rate);
  if(from<0) throw new Error('重采样起点不能为负。');
  const samples=new Float32Array(Math.max(0,count));
  if(count<=0) return samples;
  const usable=Math.min(count,length-from);
  if(usable<=0) return samples;
  if(source.rate===rate) {
    const raw=await readSourceFrames(source,from,usable,budget);
    samples.set(raw.subarray(0,Math.min(usable,raw.length)));
    return samples;
  }
  const lastIndex=from+usable-1;
  const firstRaw=Math.floor(rawPosition(from,source.rate,rate));
  const lastRaw=Math.min(source.frames-1,Math.floor(rawPosition(lastIndex,source.rate,rate))+1);
  if(lastRaw<firstRaw) return samples;
  const raw=await readSourceFrames(source,firstRaw,lastRaw-firstRaw+1,budget);
  for(let index=0;index<usable;index++) {
    const position=rawPosition(from+index,source.rate,rate);
    if(position>source.frames-1) break;
    samples[index]=interpolate(raw,position-firstRaw);
  }
  return samples;
}
