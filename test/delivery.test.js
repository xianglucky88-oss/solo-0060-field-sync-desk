import test from 'node:test';
import assert from 'node:assert/strict';
import { createDelivery } from '../web/core/delivery.js';
import { renderExternal } from '../web/core/external.js';
import { encodeWav } from '../web/core/encode.js';
function rig() {
  const reference={ rate:16000,samples:new Float32Array(16000) };
  const recording={ rate:8000,samples:new Float32Array(8000) };
  recording.samples[4000]=-8000/32768;
  recording.samples[4001]=-12000/32768;
  const state={ permits:[[8000,8002]],bans:[] };
  const render=()=>renderExternal(reference,recording,{ offset:0,drift:0 },state.permits,state.bans);
  return { state,render };
}
const pcmAt=(buffer,frame)=>new DataView(buffer).getInt16(44+frame*2,true);
test('撤回后才准备好的下载不得交出包含这段台词的旧件',async()=>{
  const { state,render }=rig();
  let release;
  const delivery=createDelivery(render,encodeWav,()=>new Promise(resolve=>{ release=resolve; }));
  const pending=delivery.prepare(); // 播放后段已许可台词时请求下载
  state.permits=[];                 // 交件前撤回该段主机许可
  release();
  const buffer=await pending;
  assert.equal(pcmAt(buffer,8000),0);
  assert.equal(pcmAt(buffer,8001),0);
});
test('许可未撤回时下载保留获准的台词',async()=>{
  const { render }=rig();
  const delivery=createDelivery(render,encodeWav,()=>Promise.resolve());
  const buffer=await delivery.prepare();
  assert.equal(pcmAt(buffer,8000),-8000);
});
