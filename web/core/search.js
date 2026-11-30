import { correlation } from './correlation.js';
import { breakable, throwIfAborted } from './abort.js';

// 在候选延迟区间内逐点做相关，按块让出事件循环并响应中止信号。
// 分块大小挂在函数上，测试可调小以确定性地复现途中中止。
export function bestDelay(a,b,start,width,minimum,maximum,signal) {
  const first=Math.max(minimum,-start), last=Math.min(maximum,b.length-start-width);
  let delay=0, score=-1;
  const total=Math.max(0,last-first+1);
  return (async()=>{
    await breakable(signal,bestDelay.chunkSize,total,candidateIndex=>{
      const candidate=first+candidateIndex;
      const value=correlation(a,b,start,start+candidate,width);
      if(value>score) { score=value; delay=candidate; }
    });
    throwIfAborted(signal);
    return { delay,score };
  })();
}

bestDelay.chunkSize=256;
