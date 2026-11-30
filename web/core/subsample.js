import { correlation } from './correlation.js';
import { fractionalSample } from './resample.js';

// 整数采样粗搜，再做亚采样细化，返回细化后的延迟（单位：样本，可为小数）与相关系数。
// fineSteps 为每个整数采样间隔内的细网格数；细网格之间再补一次抛物线插值。
export function estimateDelay(a,b,start,width,minimum,maximum,fineSteps=16) {
  const first=Math.max(minimum,Math.ceil(-start));
  const last=Math.min(maximum,Math.floor(b.length-start-width));
  if(last<first) throw new Error('搜索范围与锚点窗在录音边缘相撞，请调整锚点或搜索范围。');
  let integerDelay=first,best=-1;
  for(let candidate=first;candidate<=last;candidate++) {
    const value=correlation(a,b,start,start+candidate,width);
    if(value>best) { best=value; integerDelay=candidate; }
  }
  const refined=refineFractional(a,b,start,width,integerDelay,fineSteps);
  if(!Number.isFinite(refined.delay)) return { delay:integerDelay,score:best };
  return { delay:refined.delay,score:best };
}

// 在整数主峰附近的给定范围（锚点匹配传入 ±2 样本）内做细网格相关，
// 再对最佳网格点做抛物线亚网格插值；窄带次峰落在该范围之外不会被选中。
function refineFractional(a,b,start,width,integerDelay,fineSteps) {
  let bestDelay=integerDelay,bestScore=shiftedCorrelation(a,b,start,width,integerDelay);
  for(let step=-fineSteps;step<=fineSteps;step++) {
    if(step===0) continue;
    const delay=integerDelay+step/fineSteps;
    const score=shiftedCorrelation(a,b,start,width,delay);
    if(score>bestScore) { bestScore=score; bestDelay=delay; }
  }
  const grid=1/fineSteps;
  const left=shiftedCorrelation(a,b,start,width,bestDelay-grid);
  const center=bestScore;
  const right=shiftedCorrelation(a,b,start,width,bestDelay+grid);
  // 抛物线顶点偏移（单位：网格），分母退化时保持网格最佳点。
  const denom=left-2*center+right;
  const offset=Math.abs(denom)>1e-12 ? 0.5*(left-right)/denom : 0;
  if(!Number.isFinite(offset) || Math.abs(offset)>1) return { delay:bestDelay,score:center };
  return { delay:bestDelay+offset*grid,score:center };
}

// 对 b 按分数延迟移位后与 a 做相关。
// 分数移位用与交付路径同源的加窗 sinc（24 抽头 Hann），避免线性插值引入亚采样偏差。
function shiftedCorrelation(a,b,start,width,delay) {
  let x=0,y=0,xx=0,yy=0,xy=0;
  const base=start+delay;
  for(let index=0;index<width;index++) {
    const left=a[start+index];
    const position=base+index;
    const right=position<0 || position>b.length-1 ? 0 : fractionalSample(b,position,24,'hann');
    x+=left; y+=right; xx+=left*left; yy+=right*right; xy+=left*right;
  }
  const denominator=Math.sqrt(Math.max(0,xx-x*x/width)*Math.max(0,yy-y*y/width));
  return denominator>1e-10 ? (xy-x*y/width)/denominator : -1;
}
