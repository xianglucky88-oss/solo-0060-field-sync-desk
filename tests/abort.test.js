import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestDelay } from '../web/core/search.js';
import { createMatcher } from '../web/core/anchor.js';
import { breakable, AbortError } from '../web/core/abort.js';
import { measureTracks } from '../web/core/analysis.js';

// 构造两分钟的轨：足够多的候选延迟，保证中止发生在搜索真正进行时。
function longTracks() {
  const rate=16000, frames=rate*120;
  const reference=new Float32Array(frames), recording=new Float32Array(frames);
  let state=7;
  for(let i=0;i<frames;i++) {
    state=(state*1103515245+12345)&0x7fffffff;
    reference[i]=((state>>>16)/32768-1)*.2;
    recording[i]=reference[i]*.9+((state%97)/970);
  }
  return { reference:{rate,samples:reference}, recording:{rate,samples:recording} };
}

test('已经中止的信号在搜索开始前就抛出 AbortError',async()=>{
  const a=new Float32Array(4096), b=new Float32Array(4096);
  const controller=new AbortController(); controller.abort();
  await assert.rejects(bestDelay(a,b,100,200,-500,500,controller.signal),error=>error.name==='AbortError');
});

test('分块循环在信号中止后于当前块结束处退出，不会跑到末尾',async()=>{
  const controller=new AbortController();
  let processed=0;
  // 确定性触发：工作进行到第 1000 项时中止，不依赖定时器精度。
  const promise=breakable(controller.signal,256,100_000,()=>{
    processed++;
    if(processed===1000) controller.abort();
  });
  await assert.rejects(promise,error=>error.name==='AbortError');
  assert.ok(processed<100_000,'大部分工作在中止后被让出');
  assert.ok(processed>=1024,'当前所在分块执行完毕才退出');
});

test('长录音上直接对宽候选区间搜索，途中中止快速生效',async()=>{
  const { reference,recording }=longTracks();
  const controller=new AbortController();
  // 绕过匹配器内部的粗搜窄窗：直接给 bestDelay 三万多个候选延迟。
  const width=2000, start=reference.rate*60;
  // 确定性触发：把分块缩到最小，第一个让出点后立刻中止，
  // 既保证搜索确实已开始，又不依赖定时器在并发测试下的调度精度。
  bestDelay.chunkSize=1;
  try {
    const started=Date.now();
    const promise=bestDelay(reference.samples,recording.samples,start,width,-16000,16000,controller.signal);
    await Promise.resolve();
    controller.abort();
    await assert.rejects(promise,error=>error.name==='AbortError');
    assert.ok(Date.now()-started<1000,'中止后在一个分块周期内退出，而不是跑完整个搜索');
  } finally {
    bestDelay.chunkSize=256;
  }
});

test('完整测量流水线响应中止信号',async()=>{
  const { reference,recording }=longTracks();
  const controller=new AbortController();
  const promise=measureTracks(reference,recording,{first:30,last:90,radius:1},controller.signal);
  controller.abort();
  await assert.rejects(promise,error=>error.name==='AbortError');
});

test('匹配器尊重已中止信号，不会偷偷完成搜索',async()=>{
  const { reference,recording }=longTracks();
  const match=createMatcher(reference.samples,recording.samples,reference.rate);
  const controller=new AbortController(); controller.abort();
  await assert.rejects(match(60,1,controller.signal),error=>error.name==='AbortError');
});

test('AbortError 携带可读的中文信息',()=>{
  assert.equal(new AbortError().message,'测量已中止。');
});
