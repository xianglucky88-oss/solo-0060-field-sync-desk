import { averageBlocks } from './downsample.js';
import { bestDelay } from './search.js';
function channelMatcher(reference,channel,rate) {
  const stride=Math.max(4,Math.round(rate/2400));
  const smallA=averageBlocks(reference,stride), smallB=averageBlocks(channel,stride);
  return (center,size,span)=>{
    const start=center-Math.floor(size/2);
    if(start<0 || start+size>reference.length) throw new Error('锚点距主机轨边缘至少需要 0.07 秒。');
    const coarse=bestDelay(smallA,smallB,Math.round(start/stride),Math.floor(size/stride),-Math.floor(span/stride),Math.floor(span/stride));
    const refined=bestDelay(reference,channel,start,size,Math.max(-span,(coarse.delay-2)*stride),Math.min(span,(coarse.delay+2)*stride));
    return refined;
  };
}
export function createMatcher(reference,channels,rate) {
  const matchers=channels.map(channel=>channelMatcher(reference,channel,rate));
  return (time,radius)=>{
    const center=Math.round(time*rate), size=Math.round(rate*.13), span=Math.round(radius*rate);
    let chosen=null;
    matchers.forEach((match,channel)=>{
      const refined=match(center,size,span);
      if(!Number.isNaN(refined.score) && (chosen===null || Math.abs(refined.score)>Math.abs(chosen.score))) chosen={...refined,channel};
    });
    if(chosen===null || Math.abs(chosen.score)<.45) throw new Error('锚点匹配不足，请选择清楚的声音或扩大搜索范围。');
    return { time:center/rate, delay:chosen.delay/rate, score:chosen.score, channel:chosen.channel, polarity:chosen.score<0 ? -1 : 1 };
  };
}
