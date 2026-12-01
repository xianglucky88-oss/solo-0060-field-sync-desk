import { correlation } from './correlation.js';
export function bestDelay(a,b,start,width,minimum,maximum) {
  const first=Math.max(minimum,-start), last=Math.min(maximum,b.length-start-width);
  let delay=0, score=NaN;
  for(let candidate=first;candidate<=last;candidate++) {
    const value=correlation(a,b,start,start+candidate,width);
    if(Number.isNaN(score) || (!Number.isNaN(value) && Math.abs(value)>Math.abs(score))) { score=value; delay=candidate; }
  }
  return { delay,score };
}
