import { averageBlocks } from './downsample.js';
import { bestDelay } from './search.js';

// Cross-correlate two mono tracks and return the delay (in seconds) of `b`
// relative to `a` around a window of `time` seconds. `center` is the expected
// delay in seconds; the search stays within ±radius of it.
export function createMatcher(a,b,rate) {
  const stride=Math.max(4,Math.round(rate/2400));
  const smallA=averageBlocks(a,stride), smallB=averageBlocks(b,stride);
  return (time,radius=.25,center=0)=>{
    const centerAt=Math.round(time*rate), size=Math.round(rate*.13), start=centerAt-Math.floor(size/2);
    if(start<0 || start+size>a.length) throw new Error('锚点距主机轨边缘至少需要 0.07 秒。');
    const span=Math.round(radius*rate);
    const centerSamples=Math.round(center*rate);
    const minimum=centerSamples-span, maximum=centerSamples+span;
    const coarse=bestDelay(smallA,smallB,Math.round(start/stride),Math.floor(size/stride),Math.floor(minimum/stride),Math.ceil(maximum/stride));
    const refined=bestDelay(a,b,start,size,Math.max(minimum,(coarse.delay-2)*stride),Math.min(maximum,(coarse.delay+2)*stride));
    if(refined.score<.45) throw new Error('锚点匹配不足，请选择清楚的声音或扩大搜索范围。');
    return { time:centerAt/rate, delay:refined.delay/rate, score:refined.score };
  };
}
