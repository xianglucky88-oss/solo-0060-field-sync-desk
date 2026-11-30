// 验收四：两机同为普通同率 PCM16 并选择原交付方式时，仍得出原来的声音（逐帧一致）。
import { encodeWav } from '../web/core/encode.js';
import { decodeWav } from '../web/core/decode.js';
import { synchronizeLegacy } from '../web/core/analysis.js';
import { check,report } from './helpers.js';

const rate=16000, frames=rate*5;
// 用确定性非周期宽带信号充当两台同率录音机内容，避免纯正弦相关的周期次峰；
// 备机整体晚 3 个采样（整数偏移，无漂移）。
const delaySamples=3;
const reference=new Float32Array(frames);
const recording=new Float32Array(frames);
let seed=7;
const pseudo=()=>{ seed=(seed*1103515245+12345)&0x7fffffff; return seed/0x7fffffff-0.5; };
for(let n=0;n<frames;n++) {
  reference[n]=0.35*Math.sin(2*Math.PI*440*n/rate)+0.18*Math.sin(2*Math.PI*1700*n/rate)+0.12*pseudo();
  recording[n]=n>=delaySamples ? reference[n-delaySamples] : 0;
}
// 走真实 WAV 编解码，模拟“普通同率 PCM16”导入。
const refTrack=decodeWav(encodeWav({rate,samples:reference}));
const recTrack=decodeWav(encodeWav({rate,samples:recording}));

const result=synchronizeLegacy(refTrack,recTrack,{ first:1.0,last:4.0,radius:0.2 });
check('同率下输出采样率与帧数不变',result.aligned.rate===rate && result.aligned.samples.length===frames);
check('测得整数偏移为 3 个采样',Math.abs(Math.round(result.clock.offset*rate)-delaySamples)<1e-9,
  `offset=${(result.clock.offset*1000).toFixed(3)} ms（${result.clock.offset*rate} 样本）`);

// 原方式导出再重开：对齐覆盖区应还原主机原录音的 PCM16 码值（允许浮点往返的 ±1 LSB 舍入）。
const exported=decodeWav(encodeWav(result.aligned));
let mismatches=0, compared=0, maxLsb=0;
for(let n=rate*0.5;n<rate*4.5;n++) {
  compared++;
  const original=Math.round(refTrack.samples[n]*32768);
  const delivered=Math.round(exported.samples[n]*32768);
  const lsb=Math.abs(delivered-original);
  maxLsb=Math.max(maxLsb,lsb);
  if(lsb>1) mismatches++;
}
check('原交付方式在同率 PCM16 下还原原来的声音（码值偏差 ≤1 LSB）',mismatches===0,
  `最大偏差 ${maxLsb} LSB，${mismatches}/${compared} 帧超限`);

report();
