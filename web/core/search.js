import { correlation } from './correlation.js';

export function bestDelay(a,b,start,width,minimum,maximum) {
  const first=Math.max(minimum,-start), last=Math.min(maximum,b.length-start-width);
  let delay=0, score=-1;
  for(let candidate=first;candidate<=last;candidate++) {
    const value=correlation(a,b,start,start+candidate,width);
    if(value>score) { score=value; delay=candidate; }
  }
  return { delay,score };
}

/**
 * Same search as `bestDelay` over windows cut from larger arrays. `start`, `width`,
 * `minimum` and `maximum` are in the coordinates of the whole arrays; `refBase`/`recBase`
 * are where the windows begin. The clamp lengths are taken from the full arrays, and every
 * correlation visits the same elements in the same order, so delays and scores are
 * bit-identical to `bestDelay` on the whole arrays.
 */
export function bestDelayWindow(ref,refBase,rec,recBase,start,width,minimum,maximum,refEnd,recEnd) {
  const first=Math.max(minimum,-start), last=Math.min(maximum,recEnd-start-width);
  if(start-refBase<0 || start+width-refBase>ref.length) throw new Error('读取窗口不足，无法匹配。');
  let delay=0, score=-1;
  for(let candidate=first;candidate<=last;candidate++) {
    const atRec=start+candidate-recBase;
    if(atRec<0 || atRec+width>rec.length) throw new Error('读取窗口不足，无法匹配。');
    const value=correlation(ref,rec,start-refBase,atRec,width);
    if(value>score) { score=value; delay=candidate; }
  }
  return { delay,score };
}
