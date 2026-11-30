// 统一的中止信号处理：浏览器和 Node 22 都内置 AbortController/AbortSignal。
export class AbortError extends Error {
  constructor(message='测量已中止。') {
    super(message);
    this.name='AbortError';
  }
}

export function throwIfAborted(signal) {
  if(signal?.aborted) throw new AbortError();
}

// 分块执行重计算：每处理一批就让出事件循环一次，使中止信号能被及时观察。
export async function breakable(signal,chunkSize,total,work) {
  throwIfAborted(signal);
  for(let base=0;base<total;base+=chunkSize) {
    const end=Math.min(total,base+chunkSize);
    for(let index=base;index<end;index++) work(index);
    throwIfAborted(signal);
    await Promise.resolve();
  }
}
