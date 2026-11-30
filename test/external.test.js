import test from 'node:test';
import assert from 'node:assert/strict';
import { renderExternal } from '../web/core/external.js';
import { inIntervals,backupDependencies,dependencyContext } from '../web/core/permissions.js';
import { toRate } from '../web/core/rate-convert.js';
import { alignSamples } from '../web/core/warp.js';
import { encodeWav } from '../web/core/encode.js';
const MAIN_RATE=16000, BACKUP_RATE=8000;
const pcm=value=>value/32768;
function verificationRig() {
  const reference={ rate:MAIN_RATE,samples:new Float32Array(MAIN_RATE) };
  const recording={ rate:BACKUP_RATE,samples:new Float32Array(BACKUP_RATE) };
  recording.samples[4000]=pcm(-8000);
  recording.samples[4001]=pcm(-12000);
  return { reference,recording,clock:{ offset:0,drift:0 } }; // 起点和速率已对齐
}
test('核对：16 kHz 主机与 8 kHz 备机，成片第 8000 帧写 −8000、第 8001 帧写零',()=>{
  const { reference,recording,clock }=verificationRig();
  const permits=[[8000,8002]];   // 主机第 8000、8001 帧均获准
  const bans=[[4001,4002]];      // 备机只有第 4000 帧获准
  const external=renderExternal(reference,recording,clock,permits,bans);
  assert.equal(external.rate,MAIN_RATE);
  assert.equal(external.samples.length,reference.samples.length); // 自主机零点，与主机等长
  assert.equal(external.samples[8000],pcm(-8000));
  assert.equal(external.samples[8001],0);
  const view=new DataView(encodeWav(external));
  assert.equal(view.getInt16(44+8000*2,true),-8000);
  assert.equal(view.getInt16(44+8001*2,true),0);
});
test('内部对齐母版保留未获外发许可的边界声和台词',()=>{
  const { reference,recording,clock }=verificationRig();
  const aligned=alignSamples(toRate(recording,MAIN_RATE),reference.samples.length,clock);
  assert.equal(aligned.samples[8000],pcm(-8000));
  assert.equal(aligned.samples[8001],pcm(-10000)); // 依赖禁发帧的声音仍在母版中
  const view=new DataView(encodeWav(aligned));
  assert.equal(view.getInt16(44+8001*2,true),-10000);
});
test('主机位置未获许可时整样点静音',()=>{
  const { reference,recording,clock }=verificationRig();
  const external=renderExternal(reference,recording,clock,[[8000,8001]],[]);
  assert.equal(external.samples[7999],0);
  assert.equal(external.samples[8000],pcm(-8000));
  assert.equal(external.samples[8001],0); // 未获许可，即使对应备机声音干净
});
test('对齐声音依赖备机缺录位置时整样点静音',()=>{
  const { reference,recording }=verificationRig();
  const clock={ offset:.5,drift:0 }; // 主机后段对应备机尚未录到的位置
  const external=renderExternal(reference,recording,clock,[[8000,8002]],[]);
  assert.equal(external.samples[8000],0);
  assert.equal(external.samples[8001],0);
});
test('获得完整许可的区段与正常对齐声音逐样点一致',()=>{
  const reference={ rate:MAIN_RATE,samples:new Float32Array(MAIN_RATE*4) };
  const recording={ rate:MAIN_RATE,samples:Float32Array.from({length:MAIN_RATE*4},(_,i)=>Math.sin(i*.11)*.5) };
  const clock={ offset:.01,drift:.0003 };
  const external=renderExternal(reference,recording,clock,[[16000,48000]],[]);
  const aligned=alignSamples(toRate(recording,MAIN_RATE),reference.samples.length,clock);
  assert.ok(aligned.samples.slice(16000,48000).some(value=>value!==0));
  for(let frame=16000;frame<48000;frame++) assert.equal(external.samples[frame],aligned.samples[frame]);
  for(let frame=48000;frame<50000;frame++) assert.equal(external.samples[frame],0);
});
test('许可区间为半开区间 [start, end)',()=>{
  const intervals=[[8000,8002]];
  assert.equal(inIntervals(intervals,7999),false);
  assert.equal(inIntervals(intervals,8000),true);
  assert.equal(inIntervals(intervals,8001),true);
  assert.equal(inIntervals(intervals,8002),false);
});
test('依赖追踪：整帧位置只依赖对应备机帧，半帧位置依赖相邻两帧',()=>{
  const context=dependencyContext({ offset:0,drift:0 },MAIN_RATE,BACKUP_RATE,BACKUP_RATE);
  assert.deepEqual(backupDependencies(8000,context),[4000]);
  assert.deepEqual(backupDependencies(8001,context),[4000,4001]);
  assert.equal(backupDependencies(16000,context),null); // 缺录
});
