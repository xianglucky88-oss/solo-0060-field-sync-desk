import { interpolate } from './interpolate.js';
import { decimate,resample } from './resample.js';

// 原交付方式（同率 PCM16）保留的朴素转换：仅用于 legacy 路径与演示对照。
export function toRate(track,rate) {
  if(track.rate===rate) return track;
  return {rate,samples:Float32Array.from({length:Math.floor(track.samples.length*rate/track.rate)},(_,index)=>interpolate(track.samples,index*track.rate/rate))};
}

// 测量用：把任意轨转到共通频带（两机都能录下的频带）。
// 宽频备机先经抗混叠低通再抽取，13 kHz 一类的高频干扰不会折回 3 kHz 冒充拍板。
export function toCommonBand(track,bandRate) {
  if(track.rate===bandRate) return { rate:bandRate,samples:track.samples };
  if(track.rate>bandRate && Number.isInteger(track.rate/bandRate)) {
    return { rate:bandRate,samples:decimate(track.samples,track.rate/bandRate) };
  }
  const frames=Math.round(track.samples.length*bandRate/track.rate);
  return { rate:bandRate,samples:resample(track.samples,track.rate,bandRate,frames,{halfTaps:24}) };
}
