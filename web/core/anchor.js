import { averageBlocks } from './downsample.js';
import { bestDelay } from './search.js';
import { throwIfAborted } from './abort.js';

export function createMatcher(a,b,rate) {
  const stride=Math.max(4,Math.round(rate/2400));
  const smallA=averageBlocks(a,stride), smallB=averageBlocks(b,stride);
  return async (time,radius,signal)=>{
    throwIfAborted(signal);
    const center=Math.round(time*rate), size=Math.round(rate*.13), start=center-Math.floor(size/2);
    if(start<0 || start+size>a.length) throw new Error('锚点距主机轨边缘至少需要 0.07 秒。');
    const span=Math.round(radius*rate);
    const coarse=await bestDelay(smallA,smallB,Math.round(start/stride),Math.floor(size/stride),-Math.floor(span/stride),Math.floor(span/stride),signal);
    const refined=await bestDelay(a,b,start,size,Math.max(-span,(coarse.delay-2)*stride),Math.min(span,(coarse.delay+2)*stride),signal);
    if(refined.score<.45) throw new Error('锚点匹配不足，请选择清楚的声音或扩大搜索范围。');
    return { time:center/rate, delay:refined.delay/rate, score:refined.score };
  };
}
