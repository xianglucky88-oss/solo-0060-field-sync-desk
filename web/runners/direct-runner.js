import { prepareMatch } from '../core/analysis.js';
import { alignSamples } from '../core/warp.js';

// 直跑运行器：在当前事件循环里分块执行，靠 AbortSignal 中止。
// 供自动化测试使用，浏览器里则改用 worker-runner.js。
export function createDirectRunner() {
  let controller=null;
  const preparedCache=new WeakMap();
  function prepared(tracks) {
    let value=preparedCache.get(tracks);
    if(!value) {
      value=prepareMatch(tracks.reference,tracks.recording);
      preparedCache.set(tracks,value);
    }
    return value;
  }
  return {
    async run(job) {
      controller=new AbortController();
      const signal=controller.signal;
      const { tracks, settings }=job;
      if(job.phase==='align') {
        return alignSamples(job.normalized, tracks.reference.samples.length, job.clock, signal);
      }
      const { match }=prepared(tracks);
      return job.phase==='first'
        ? match(settings.first,settings.radius,signal)
        : match(settings.last,settings.radius,signal);
    },
    cancel() {
      controller?.abort();
      controller=null;
    },
  };
}
