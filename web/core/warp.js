import { interpolate } from './interpolate.js';
import { breakable } from './abort.js';

// 逐帧把备机重采样到主机时钟；分块让出事件循环以便中止长录音的对齐计算。
export async function alignSamples(track,frames,{ offset,drift },signal) {
  let padded=0;
  const samples=new Float32Array(frames);
  await breakable(signal,4096,frames,index=>{
    const position=index*(1+drift)+offset*track.rate;
    if(position<0 || position>track.samples.length-1) padded++;
    samples[index]=interpolate(track.samples,position);
  });
  return { rate:track.rate,samples,padded };
}
