import { toRate } from './rate-convert.js';
import { alignSamples } from './warp.js';
import { inIntervals,backupDependencies,dependencyContext } from './permissions.js';
// 对外件：从主机零点开始、与主机等长。
// 保留获得完整许可的正常对齐声音；主机位置未获许可，或声音依赖
// 备机缺录、禁发的位置时，整个样点静音。
export function renderExternal(reference,recording,clock,permits,bans) {
  const normalized=toRate(recording,reference.rate);
  const aligned=alignSamples(normalized,reference.samples.length,clock);
  const context=dependencyContext(clock,reference.rate,recording.rate,recording.samples.length);
  const samples=new Float32Array(aligned.samples.length);
  for(let frame=0;frame<samples.length;frame++) {
    if(!inIntervals(permits,frame)) continue;
    const frames=backupDependencies(frame,context);
    if(!frames || frames.some(item=>inIntervals(bans,item))) continue;
    samples[frame]=aligned.samples[frame];
  }
  return { rate:reference.rate,samples };
}
