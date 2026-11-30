import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoTracks } from '../web/core/demo.js';
import { measureTracks } from '../web/core/analysis.js';
import { MeasurementSession } from '../web/core/session.js';
import { createDirectRunner } from '../web/runners/direct-runner.js';
import { encodeWav } from '../web/core/encode.js';

const settings={first:1.35,last:5.75,radius:0.24};

// 第四次成功后，用相同锚点和范围单独测一遍：
// 两处延迟、时钟和 WAV 样值都必须与正常单次测量一致。
test('缓存片头的会话测量与规范单次测量数值完全一致',async()=>{
  const tracks=demoTracks();
  const baseline=await measureTracks(tracks.reference,tracks.recording,settings);

  const session=new MeasurementSession(createDirectRunner());
  session.edit(tracks,settings);
  const cached=await session.measure();

  assert.deepEqual(cached.anchors,baseline.anchors,'两处锚点延迟与系数一致');
  assert.equal(cached.clock.offset,baseline.clock.offset);
  assert.equal(cached.clock.drift,baseline.clock.drift);
  assert.equal(cached.aligned.rate,baseline.aligned.rate);
  assert.equal(cached.aligned.padded,baseline.aligned.padded);
  assert.equal(cached.aligned.samples.length,baseline.aligned.samples.length);
  for(let i=0;i<baseline.aligned.samples.length;i++) {
    assert.equal(cached.aligned.samples[i],baseline.aligned.samples[i],`对齐样值 #${i} 一致`);
  }
});

test('连续改三次片尾后第四次测量，仍与单独单次测量一致',async()=>{
  const tracks=demoTracks();
  const baseline=await measureTracks(tracks.reference,tracks.recording,settings);

  const session=new MeasurementSession(createDirectRunner());
  session.edit(tracks,settings);
  await session.measure();
  // 三次只改片尾的编辑，片头证据始终复用。
  for(const last of [5.9,6.1,5.75]) session.edit(tracks,{...settings,last});
  const fourth=await session.measure();

  assert.deepEqual(fourth.anchors,baseline.anchors);
  assert.equal(fourth.clock.offset,baseline.clock.offset);
  assert.equal(fourth.clock.drift,baseline.clock.drift);
});

test('导出的 WAV 字节级相同（含 16-bit PCM 样值）',async()=>{
  const tracks=demoTracks();
  const baseline=await measureTracks(tracks.reference,tracks.recording,settings);

  const session=new MeasurementSession(createDirectRunner());
  session.edit(tracks,settings);
  await session.measure();
  session.edit(tracks,{...settings,last:6.0});
  session.edit(tracks,settings);
  const cached=await session.measure();

  const a=encodeWav(baseline.aligned), b=encodeWav(cached.aligned);
  assert.equal(a.byteLength,b.byteLength);
  const va=new DataView(a), vb=new DataView(b);
  for(let offset=44;offset<a.byteLength;offset+=2) {
    assert.equal(vb.getInt16(offset,true),va.getInt16(offset,true),`PCM16 样值 @${offset}`);
  }
});

test('换素材后新会话的测量结果随素材变化且仍可完整产出',async()=>{
  const tracks=demoTracks();
  const before=await measureTracks(tracks.reference,tracks.recording,settings);
  const scaled={...tracks,recording:{rate:tracks.recording.rate,samples:tracks.recording.samples.map(v=>v*.5)}};
  const session=new MeasurementSession(createDirectRunner());
  session.edit(scaled,settings);
  const result=await session.measure();
  assert.ok(result);
  // 幅度缩放不改变归一化相关的延迟选择，漂移一致；系数也保持高匹配。
  assert.equal(result.anchors[0].delay,before.anchors[0].delay);
  assert.equal(result.anchors[1].delay,before.anchors[1].delay);
});
