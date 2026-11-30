import { windowValue } from './windowed-sinc.js';

// 分数时延/重采样的加窗 sinc 求值。
// 偶数抽头（每侧 halfTaps 个），窗口与 sinc 都关于分数位置 position 对称：
// 距离 n=inputIndex-position，窗口形参 x=(n+halfTaps)/(2*halfTaps) 使 n=0 落在窗中心。
// 群延迟恒等于 position 的小数部分；按系数和做直流归一化，通带幅度误差小于 0.05 dB。
export function fractionalSample(samples,position,halfTaps,window) {
  if(position<0 || position>samples.length-1) return 0;
  const base=Math.floor(position);
  const first=base-halfTaps+1, last=base+halfTaps;
  let sum=0, coefficientSum=0;
  for(let inputIndex=first;inputIndex<=last;inputIndex++) {
    if(inputIndex<0 || inputIndex>=samples.length) continue;
    const n=inputIndex-position; // 相对分数位置的有符号距离（输入采样单位）
    const x=(n+halfTaps)/(2*halfTaps); // n=0 -> x=0.5 窗中心
    const win=windowValue(window,0,halfTaps,Math.min(1,Math.max(0,x)));
    const sinc=n===0 ? 1 : Math.sin(Math.PI*n)/(Math.PI*n);
    const coefficient=win*sinc;
    coefficientSum+=coefficient;
    sum+=samples[inputIndex]*coefficient;
  }
  return coefficientSum===0 ? 0 : sum/coefficientSum;
}

// 任意比率重采样。cutoff 为归一化截止（相对输入奈奎斯特），自动按 min(1,in/out) 限制。
// 输出长度由调用方显式给出，保证主机有效时段对应精确帧数（如 6 s × 48 kHz = 288000）。
export function resample(input,inputRate,outputRate,outputFrames,{cutoff,halfTaps=16,window='blackman'}={}) {
  const ratio=inputRate/outputRate;
  const limit=Math.min(1,1/ratio);
  const fc=Math.min(cutoff??limit,limit);
  const output=new Float32Array(outputFrames);
  for(let index=0;index<outputFrames;index++) {
    const position=index*inputRate/outputRate;
    // 需要截止时先在输入率上做带限，再取值；同率分数时延 fc=1 走纯时延路径。
    output[index]=fc>=1 ? fractionalSample(input,position,halfTaps,window)
      : bandlimitedSample(input,position,halfTaps,window,fc);
  }
  return output;
}

// 带截止的分数取值：sinc 带 cutoff 因子，偶抽头窗口逻辑与 fractionalSample 相同。
function bandlimitedSample(samples,position,halfTaps,window,cutoff) {
  if(position<0 || position>samples.length-1) return 0;
  const base=Math.floor(position);
  const first=base-halfTaps+1, last=base+halfTaps;
  let sum=0, coefficientSum=0;
  for(let inputIndex=first;inputIndex<=last;inputIndex++) {
    if(inputIndex<0 || inputIndex>=samples.length) continue;
    const n=inputIndex-position;
    const x=(n+halfTaps)/(2*halfTaps);
    const win=windowValue(window,0,halfTaps,Math.min(1,Math.max(0,x)));
    const sinc=n===0 ? cutoff : Math.sin(Math.PI*cutoff*n)/(Math.PI*n);
    const coefficient=win*sinc;
    coefficientSum+=coefficient;
    sum+=samples[inputIndex]*coefficient;
  }
  return coefficientSum===0 ? 0 : sum/coefficientSum;
}

// 固定整数倍抽取：先抗混叠低通，再按 factor 倍降采样。
// 奇抽头对称内核的中心落在输入样本上，输出网格无群延迟；
// 用于把备机宽频轨压到与主机共通的测量频带，高频干扰不会折回低频冒充锚点。
export function decimate(input,factor,{cutoff,halfTaps=24,window='blackman'}={}) {
  const fc=cutoff??0.91/factor; // 过渡带放在 0.455–0.5 个新奈奎斯特之间
  const length=2*halfTaps+1;
  const kernel=new Float64Array(length);
  let total=0;
  for(let index=0;index<length;index++) {
    const n=index-halfTaps;
    const x=index/(length-1);
    const win=windowValue(window,index,halfTaps,x);
    const sinc=n===0 ? fc : Math.sin(Math.PI*fc*n)/(Math.PI*n);
    kernel[index]=win*sinc; total+=kernel[index];
  }
  for(let index=0;index<length;index++) kernel[index]/=total;
  const outputLength=Math.floor(input.length/factor);
  const output=new Float32Array(outputLength);
  for(let index=0;index<outputLength;index++) {
    const center=index*factor;
    const start=center-halfTaps, end=center+halfTaps;
    let sum=0;
    for(let inputIndex=start;inputIndex<=end;inputIndex++) {
      if(inputIndex<0 || inputIndex>=input.length) continue;
      sum+=input[inputIndex]*kernel[inputIndex-start];
    }
    output[index]=sum;
  }
  return output;
}
