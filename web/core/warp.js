import { interpolate } from './interpolate.js';
import { fractionalSample } from './resample.js';

// 新交付方式：直接在备机原生采样率上做加窗 sinc 分数时延，速率差由位置仿射映射吸收。
// frames 由主机有效时段决定（frames = 主机秒数 × 备机采样率），越界位置写静音且不回绕。
// 测量约定：clock.offset 是备机内容相对主机时刻的延迟，故主机时刻 t 的内容位于
// 备机位置 (t+offset)*(1+drift) 个样本处，按该分数位置取样即重建主机时间轴。
export function alignSamples(track,frames,{ offset,drift },{ halfTaps=24,window='hann' }={}) {
  let padded=0;
  const samples=new Float32Array(frames);
  for(let index=0;index<frames;index++) {
    const hostTime=index/track.rate;
    const position=(hostTime+offset)*(1+drift)*track.rate;
    if(position<0 || position>track.samples.length-1) padded++;
    samples[index]=fractionalSample(track.samples,position,halfTaps,window);
  }
  return { rate:track.rate,samples,padded };
}

// 原交付方式：线性插值、输出跟随目标轨采样率。
// 同率 PCM16 且无实质速率差时，每个位置吸附到整数网格，逐帧等于原量化值。
export function alignSamplesLegacy(track,frames,{ offset,drift }) {
  let padded=0;
  const integerOffset=Math.round(offset*track.rate);
  const integerAligned=Math.abs(offset*track.rate-integerOffset)<0.01 && Math.abs(drift)<1e-6;
  const samples=Float32Array.from({length:frames},(_,index)=>{
    let position=(index+offset*track.rate)*(1+drift);
    if(integerAligned) position=index+integerOffset;
    if(position<0 || position>track.samples.length-1) padded++;
    return interpolate(track.samples,position);
  });
  return { rate:track.rate,samples,padded };
}
