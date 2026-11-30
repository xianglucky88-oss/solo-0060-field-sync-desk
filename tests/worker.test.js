import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { demoTracks } from '../web/core/demo.js';
import { measureTracks } from '../web/core/analysis.js';
import { fileURLToPath } from 'node:url';

const workerUrl=new URL('../web/runners/measurement-worker.js',import.meta.url);
const settings={first:1.35,last:5.75,radius:0.24};

// 用 Node worker_threads 驱动浏览器同款测量 worker，验证跨线程数值与主线程一致。
function workerClient(worker) {
  let seq=0;
  return function run(job) {
    return new Promise((resolve,reject)=>{
      const id=++seq;
      const onMessage=data=>{
        if(data.id!==id) return;
        worker.off('message',onMessage);
        data.ok?resolve(data.value):reject(new Error(data.error));
      };
      worker.on('message',onMessage);
      worker.postMessage({id,tracksId:'smoke',...job});
    });
  };
}

test('worker 内测量的锚点、时钟与对齐样值同主线程规范流水线一致',async()=>{
  const tracks=demoTracks();
  const baseline=await measureTracks(tracks.reference,tracks.recording,settings);

  const worker=new Worker(fileURLToPath(workerUrl));
  try {
    const run=workerClient(worker);
    const first=await run({phase:'first',tracks,settings});
    const last=await run({phase:'last',tracks,settings});
    const drift=(last.delay-first.delay)/(last.time-first.time);
    const clock={ drift, offset:first.delay-drift*first.time };
    const aligned=await run({phase:'align',tracksId:'smoke',frames:tracks.reference.samples.length,clock});

    assert.deepEqual(first,baseline.anchors[0]);
    assert.deepEqual(last,baseline.anchors[1]);
    assert.equal(clock.offset,baseline.clock.offset);
    assert.equal(clock.drift,baseline.clock.drift);
    assert.equal(aligned.samples.length,baseline.aligned.samples.length);
    for(let i=0;i<aligned.samples.length;i+=997) {
      assert.equal(aligned.samples[i],baseline.aligned.samples[i]);
    }
  } finally {
    await worker.terminate();
  }
});

test('worker 报告领域错误而不是崩溃',async()=>{
  const tracks=demoTracks();
  const worker=new Worker(fileURLToPath(workerUrl));
  try {
    const run=workerClient(worker);
    // 锚点贴边超出 0.07 秒保护距，应回传结构化错误。
    await assert.rejects(
      run({phase:'first',tracks,settings:{first:0.01,last:5.75,radius:0.24}}),
      /边缘/,
    );
  } finally {
    await worker.terminate();
  }
});
