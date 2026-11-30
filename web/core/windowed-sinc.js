// 窗函数：抗混叠重采样与分数时延共用。
// x 为归一化横坐标 0..1；不传时由 index/halfTaps 推导（兼容旧调用）。
export function windowValue(name,index,halfTaps,x=(index+halfTaps)/(2*halfTaps)) {
  if(name==='rect') return 1;
  if(name==='hann') return 0.5-0.5*Math.cos(2*Math.PI*x);
  // 默认 Blackman：阻带衰减约 75 dB，足以压制折入共通频带的高频干扰。
  return 0.42-0.5*Math.cos(2*Math.PI*x)+0.08*Math.cos(4*Math.PI*x);
}
