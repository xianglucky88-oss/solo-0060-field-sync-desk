// 许可模型：主机轴上圈定允许发布的帧区间，备机原始录音上标记禁发帧区间。
// 区间均为半开区间 [start, end)，帧号从零数。
export function inIntervals(intervals,frame) {
  return intervals.some(([start,end])=>frame>=start && frame<end);
}

// 对齐流水线（先 toRate 再 alignSamples）中，主机第 frame 帧的声音
// 依赖备机原始录音的哪些帧。依赖超出已录范围（缺录）时返回 null。
export function dependencyContext(clock,mainRate,backupRate,backupFrames) {
  return { clock,mainRate,backupRate,backupFrames,normalizedFrames:Math.floor(backupFrames*mainRate/backupRate) };
}
export function backupDependencies(frame,{ clock,mainRate,backupRate,backupFrames,normalizedFrames }) {
  const position=frame*(1+clock.drift)+clock.offset*mainRate;
  if(!(position>=0 && position<=normalizedFrames-1)) return null;
  const low=Math.floor(position), high=position===low?low:low+1, frames=[];
  for(let index=low;index<=high;index++) {
    const original=index*backupRate/mainRate;
    if(!(original>=0 && original<=backupFrames-1)) return null;
    const first=Math.floor(original);
    frames.push(first);
    if(original!==first) frames.push(first+1);
  }
  return frames;
}
