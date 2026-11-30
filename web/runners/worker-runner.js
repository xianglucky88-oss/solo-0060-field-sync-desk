// 浏览器运行器：测量在 Module Worker 内进行。
// 停止或开始新一代测量时直接 terminate 旧 worker，计算立即让出主线程与 CPU，
// 之后按需重建 worker，保证不会“等旧搜索跑完才开始下一处”。
export function createWorkerRunner(workerUrl) {
  let worker=null;
  let seq=0;

  function spawn() {
    if(worker) return worker;
    worker=new Worker(workerUrl,{type:'module'});
    return worker;
  }

  return {
    run(job) {
      const current=spawn();
      const id=++seq;
      return new Promise((resolve,reject)=>{
        function onMessage(event) {
          if(event.data.id!==id) return;
          current.removeEventListener('message',onMessage);
          current.removeEventListener('error',onError);
          if(event.data.ok) resolve(event.data.value);
          else {
            const error=new Error(event.data.error);
            error.name=event.data.name||'Error';
            reject(error);
          }
        }
        function onError(event) {
          current.removeEventListener('message',onMessage);
          current.removeEventListener('error',onError);
          reject(new Error(event.message||'测量工作线程出错。'));
        }
        current.addEventListener('message',onMessage);
        current.addEventListener('error',onError);
        current.postMessage({id,...job});
      });
    },

    cancel() {
      if(worker) {
        worker.terminate();
        worker=null;
      }
      seq++;
    },
  };
}
