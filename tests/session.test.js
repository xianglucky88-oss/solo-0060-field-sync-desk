import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoTracks } from '../web/core/demo.js';
import { MeasurementSession } from '../web/core/session.js';

const baseSettings={first:1.35,last:5.75,radius:0.24};
// 假锚点延迟差对应约 1700 ppm 漂移，低于 2.5% 限值，保证时钟推导可过。
const headAnchor=()=>({time:1.35,delay:0.104,score:0.91});
const tailAnchor=()=>({time:5.75,delay:0.1115,score:0.87});
const aligned=()=>({rate:16000,samples:new Float32Array(8),padded:0});

// 可控假运行器：每个任务对象对应一个由测试手动决定成败的承诺，
// 用来复现“旧搜索晚到”“连续改锚点”“停止后再测”等时序。
function fakeRunner() {
  const calls=[];
  const resolvers=new Map();
  return {
    calls,
    cancelled:0,
    run(job) {
      calls.push(job);
      return new Promise((resolve,reject)=>resolvers.set(job,{resolve,reject}));
    },
    cancel() { this.cancelled++; },
    settle(job,value) { resolvers.get(job)?.resolve(value); resolvers.delete(job); },
    reject(job,error) { resolvers.get(job)?.reject(error); resolvers.delete(job); },
    find(generation,phase) { return calls.findLast(call=>call.generation===generation&&call.phase===phase); },
    // 等待指定任务入队，再按阶段结算，保证续跑微任务已经走到下一步。
    async settleWhenQueued(generation,phase,value) {
      let job=this.find(generation,phase);
      while(!job) { await new Promise(resolve=>setImmediate(resolve)); job=this.find(generation,phase); }
      this.settle(job,value);
      await new Promise(resolve=>setImmediate(resolve));
    },
    // 结算当前所有未落地承诺（保留 reserved 中的任务以模拟晚到），再让出一轮微任务。
    // 已停止代际的续跑结果会被会话自身的代际守卫丢弃，这里只做资源清理。
    async drain(reserved=new Set()) {
      const pending=[...resolvers.entries()].filter(([job])=>!reserved.has(job));
      for(const [job,{ resolve }] of pending) {
        resolvers.delete(job);
        resolve(job.phase==='align'?aligned():job.phase==='first'?headAnchor():tailAnchor());
      }
      await new Promise(resolve=>setImmediate(resolve));
    },
  };
}

function newSession() {
  const runner=fakeRunner();
  return { runner, session:new MeasurementSession(runner), tracks:demoTracks() };
}

// 让一代测量完整走完全部三个阶段（片头、片尾、对齐）。
async function completeMeasure(runner,generation) {
  await runner.settleWhenQueued(generation,'first',headAnchor());
  await runner.settleWhenQueued(generation,'last',tailAnchor());
  await runner.settleWhenQueued(generation,'align',aligned());
}

test('只改片尾时片头证据保留，片头搜索窗不再重跑',async()=>{
  const { runner,session,tracks }=newSession();
  session.edit(tracks,baseSettings);
  const measuring=session.measure();
  const gen1=runner.calls[0].generation;
  await completeMeasure(runner,gen1);
  const result1=await measuring;
  assert.ok(result1);
  assert.equal(session.running,false);

  // 只挪动片尾锚点，片头与共用搜索范围、素材都不变。
  session.edit(tracks,{...baseSettings,last:6.0});
  assert.ok(session.headEvidence,'片头已确认的匹配仍可查看');
  const second=session.measure();
  const gen2=runner.calls.at(-1).generation;
  await runner.settleWhenQueued(gen2,'last',tailAnchor());
  await runner.settleWhenQueued(gen2,'align',aligned());
  await second;
  assert.ok(!runner.calls.some(call=>call.generation===gen2&&call.phase==='first'),
    '第二次测量不应再逐样比较片头搜索窗');
  assert.deepEqual(session.result.anchors[0],headAnchor(),'复用的片头锚点原样进入结果');
});

test('停止后旧片尾搜索让出计算，不必等它跑完就能测下一处',async()=>{
  const { runner,session,tracks }=newSession();
  session.edit(tracks,baseSettings);
  const first=session.measure();
  const gen1=runner.calls[0].generation;
  await runner.settleWhenQueued(gen1,'first',headAnchor());
  // 片尾搜索进行中按停止。
  session.stop();
  assert.equal(runner.cancelled,1);
  assert.equal(session.running,false);
  assert.ok(session.headEvidence,'停止后片头证据仍可查看');
  assert.equal(session.result,null);

  // 旧片尾即使晚到也不能覆盖：手动让旧代际的承诺落地。
  runner.settle(runner.find(gen1,'last'),{time:5.75,delay:0.99,score:0.5});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(session.result,null,'旧代际迟到结果必须被丢弃');
  assert.equal(await first,null);

  // 立即开始下一处测量，新代际不受旧任务阻塞。
  const second=session.measure();
  const gen2=runner.calls.at(-1).generation;
  assert.notEqual(gen2,gen1);
  assert.equal(runner.calls.at(-1).phase,'last','片头复用，直接从片尾搜索开始');
  await runner.settleWhenQueued(gen2,'last',tailAnchor());
  await runner.settleWhenQueued(gen2,'align',aligned());
  const result=await second;
  assert.ok(result);
  assert.deepEqual(result.anchors[0],headAnchor());
});

test('连续改三次片尾再停止，第四次测量是唯一能产出完整结果的代际',async()=>{
  const { runner,session,tracks }=newSession();
  session.edit(tracks,baseSettings);
  const generations=[];
  // 同步发起测量并记录代际号；承诺统一在操作序列之后再 await，避免在续跑微任务前死锁。
  function startMeasure() {
    const promise=session.measure();
    generations.push(runner.calls.at(-1).generation);
    return promise;
  }

  // 第一次测量先把片头证据确认下来，随后连续改三次片尾（后两次测量顶替前一次）。
  const p1=startMeasure();
  await runner.settleWhenQueued(generations[0],'first',headAnchor());
  const p2=startMeasure();
  const p3=startMeasure();
  // 留出第一次测量的片尾承诺，用来模拟它在第四代完成之后才晚到。
  const staleFirstTail=runner.find(generations[0],'last');
  session.stop(); // 第三次测量被停止
  assert.equal(await p1,null);
  assert.equal(await p2,null,'中途顶替的测量无完整结果');
  assert.equal(session.result,null,'前三次都没有完整结果，试听/下载无内容可用');
  assert.ok(session.headEvidence);
  await runner.drain(new Set([staleFirstTail]));
  await p3;

  // 紧接着量第四处：这是停止后第一次、也是唯一能恢复对齐试听和下载的测量。
  const fourth=session.measure();
  const gen4=runner.calls.at(-1).generation;
  assert.deepEqual(generations,[1,2,3]);
  assert.equal(gen4,4);
  await runner.settleWhenQueued(gen4,'last',tailAnchor());
  await runner.settleWhenQueued(gen4,'align',aligned());
  const result=await fourth;
  assert.ok(result,'只有第四次恢复对齐结果');
  // 第一次的片尾结果晚到，不能覆盖第四次。
  runner.settle(staleFirstTail,{time:5.75,delay:0.99,score:0.1});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(session.result,result);
  assert.deepEqual(session.result.anchors[1],tailAnchor());
});

test('换任一份录音都会使旧片头证据失效',async()=>{
  const { runner,session,tracks }=newSession();
  session.edit(tracks,baseSettings);
  const first=session.measure();
  await completeMeasure(runner,1);
  await first;
  assert.ok(session.headEvidence);

  const swapped={...tracks,recording:{rate:16000,samples:new Float32Array(16000)}};
  session.edit(swapped,baseSettings);
  assert.equal(session.headEvidence,null);
  const promise=session.measure();
  assert.equal(runner.calls.at(-1).phase,'first','素材变化后片头必须重新搜索');
  session.stop();
  await runner.drain();
  await promise;
});

test('扩大共用搜索范围使旧片头证据失效，缩小同样不复用',async()=>{
  const { runner,session,tracks }=newSession();
  session.edit(tracks,baseSettings);
  const first=session.measure();
  await completeMeasure(runner,1);
  await first;

  session.edit(tracks,{...baseSettings,radius:0.5});
  assert.equal(session.headEvidence,null,'半径是两处锚点共用的搜索范围');
  const widened=session.measure();
  assert.equal(runner.calls.at(-1).phase,'first');
  session.stop();
  await runner.drain();
  await widened;

  // 再改回原半径，旧证据也不会自动恢复。
  session.edit(tracks,baseSettings);
  assert.equal(session.headEvidence,null);
});

test('改片头锚点使旧片头证据失效',async()=>{
  const { runner,session,tracks }=newSession();
  session.edit(tracks,baseSettings);
  const first=session.measure();
  await completeMeasure(runner,1);
  await first;

  session.edit(tracks,{...baseSettings,first:2.0});
  assert.equal(session.headEvidence,null);
  const promise=session.measure();
  assert.equal(runner.calls.at(-1).phase,'first');
  session.stop();
  await runner.drain();
  await promise;
});

test('测量中编辑会中止当前代际，迟到的失败也不会冒到界面',async()=>{
  const { runner,session,tracks }=newSession();
  session.edit(tracks,baseSettings);
  const promise=session.measure();
  const gen1=runner.calls[0].generation;
  await runner.settleWhenQueued(gen1,'first',headAnchor());
  session.edit(tracks,{...baseSettings,last:6.1});
  assert.equal(runner.cancelled,1);
  runner.reject(runner.find(gen1,'last'),Object.assign(new Error('旧任务报错'),{name:'Error'}));
  const value=await promise;
  assert.equal(value,null);
  assert.equal(session.result,null);
});

test('当前代际真正失败时错误向上抛出且不留下结果',async()=>{
  const { runner,session,tracks }=newSession();
  session.edit(tracks,baseSettings);
  const promise=session.measure();
  const gen1=runner.calls[0].generation;
  runner.reject(runner.find(gen1,'first'),new Error('锚点匹配不足，请选择清楚的声音或扩大搜索范围。'));
  await assert.rejects(promise,/匹配不足/);
  assert.equal(session.running,false);
  assert.equal(session.result,null);
  assert.equal(session.headEvidence,null);
});

test('测量进行中再次测量会取消旧代际并开启新代际',async()=>{
  const { runner,session,tracks }=newSession();
  session.edit(tracks,baseSettings);
  const old=session.measure();
  const gen1=runner.calls[0].generation;
  await runner.settleWhenQueued(gen1,'first',headAnchor());
  const next=session.measure();
  assert.equal(runner.cancelled,1);
  const gen2=runner.calls.at(-1).generation;
  assert.notEqual(gen2,gen1);
  assert.equal(await old,null);
  await runner.settleWhenQueued(gen2,'last',tailAnchor());
  await runner.settleWhenQueued(gen2,'align',aligned());
  assert.ok(await next);
});
