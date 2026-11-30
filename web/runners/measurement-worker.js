import { prepareMatch } from '../core/analysis.js';
import { alignSamples } from '../core/warp.js';

// 浏览器 Module Worker 用 self 收发消息；测试环境（Node worker_threads）走 parentPort。
// 两者事件 API 不同，这里统一成 addEventListener/postMessage 形态。
const selfScope=globalThis.self;
const nodePort=selfScope?null:(await import('node:worker_threads')).parentPort;
const port=selfScope ?? {
  addEventListener:(type,handler)=>nodePort.on(type,event=>handler({data:event})),
  postMessage:data=>nodePort.postMessage(data),
};

// 测量工作线程：与会话、直跑运行器共用同一套 core 原语，
// 保证线程内外数值完全一致。按 tracksId 缓存重采样与降采样结果，
// 同一轮测量的多个任务不必重复准备素材。
const preparedById=new Map();

function prepared(tracksId,tracks) {
  let value=preparedById.get(tracksId);
  if(!value) {
    value=prepareMatch(tracks.reference,tracks.recording);
    preparedById.set(tracksId,value);
  }
  return value;
}

port.addEventListener('message',async({data:job})=>{
  const { id }=job;
  try {
    let value;
    if(job.phase==='align') {
      const normalized=preparedById.get(job.tracksId).normalized;
      value=await alignSamples(normalized,job.frames,job.clock);
    } else {
      const { match }=prepared(job.tracksId,job.tracks);
      value=job.phase==='first'
        ? await match(job.settings.first,job.settings.radius)
        : await match(job.settings.last,job.settings.radius);
    }
    port.postMessage({id,ok:true,value});
  } catch(error) {
    port.postMessage({id,ok:false,name:error.name,error:error.message});
  }
});
