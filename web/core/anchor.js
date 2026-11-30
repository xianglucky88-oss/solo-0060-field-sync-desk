import { bestDelay } from './search.js';
import { estimateDelay } from './subsample.js';

// 在两机共通频带上匹配单处拍板。输入 a/b 已是同率的抗混叠带限信号。
// 全分辨率整数相关定主峰（避免块平均的网格量化被窄带次峰利用），再做亚采样细化。
export function createMatcher(a,b,rate) {
  return (time,radius)=>{
    const center=Math.round(time*rate), size=Math.round(rate*.13), start=center-Math.floor(size/2);
    if(start<0 || start+size>a.length) throw new Error('锚点距主机轨边缘至少需要 0.07 秒。');
    const span=Math.round(radius*rate);
    const coarse=bestDelay(a,b,start,size,-span,span);
    // 细搜只在整数主峰 ±2 样本内：既覆盖亚采样细化，又排除窄带自相关的周期性次峰。
    const refined=estimateDelay(a,b,start,size,
      Math.max(-span,coarse.delay-2),Math.min(span,coarse.delay+2));
    if(refined.score<.45) throw new Error('锚点匹配不足，请选择清楚的声音或扩大搜索范围。');
    // time 为主机时刻，delay 为备机相对主机的延迟（秒），均以共通频带时钟计量。
    return { time:center/rate, delay:refined.delay/rate, score:refined.score };
  };
}
