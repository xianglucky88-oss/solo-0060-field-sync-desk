import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPeakFinder, SCORE_MIN } from '../web/core/peaks.js';
import { synchronize } from '../web/core/analysis.js';
import { demoTracks, claps, demoClock, DROPOUT_ANCHOR, ROGUE_ANCHOR } from '../web/core/demo.js';

// 宽带拍板：短包络叠加多个频率，相关峰尖锐、旁瓣紧贴主峰。
function blip(time, center) {
  const t = time - center;
  if (Math.abs(t) > 0.08) return 0;
  const envelope = Math.exp(-Math.abs(t) * 40);
  return envelope * (Math.sin(2 * Math.PI * 620 * t) + 0.6 * Math.sin(2 * Math.PI * 980 * t) + 0.4 * Math.sin(2 * Math.PI * 1450 * t));
}

// 备机采样 i 对应主机时间 i/rate；该处录到的事件来自备机本地时间 (i/rate-offset)/(1+drift)。
function recordedBlip(hostTime, center, offset, drift) {
  const localTime = (hostTime - offset) / (1 + drift);
  return blip(localTime, center);
}

function makeTracks({ rate = 16000, duration = 4, offset = 0.08, drift = 0.002, hits = [0.7, 1.6, 2.5, 3.3] }) {
  const reference = {
    rate,
    samples: Float32Array.from({ length: rate * duration }, (_, i) =>
      hits.reduce((sum, at) => sum + blip(i / rate, at), 0)),
  };
  const recording = {
    rate,
    samples: Float32Array.from({ length: rate * duration }, (_, i) =>
      hits.reduce((sum, at) => sum + recordedBlip(i / rate, at, offset, drift), 0)),
  };
  return { reference, recording };
}

test('峰检测恢复已知偏移且相关系数达到门限', () => {
  const { reference, recording } = makeTracks({});
  const findPeaks = createPeakFinder(reference.samples, recording.samples, reference.rate);
  const peaks = findPeaks(1.6, 0.24);
  assert.ok(peaks.length >= 1);
  const expected = demoClockDelay(1.6, 0.08, 0.002);
  const best = peaks[0];
  assert.ok(best.score >= SCORE_MIN);
  assert.ok(Math.abs(best.delay - expected) < 0.0005);
});

function demoClockDelay(time, offset, drift) {
  // recording 中对应事件出现的时刻 = offset + (1+drift)*time，时延即该值减 time。
  return offset + drift * time;
}

test('同一个拍板的相邻峰只产生一个候选', () => {
  const { reference, recording } = makeTracks({ hits: [1.1], duration: 2.4 });
  const findPeaks = createPeakFinder(reference.samples, recording.samples, reference.rate);
  const peaks = findPeaks(1.1, 0.24);
  assert.equal(peaks.length, 1);
});

test('静音/无对应声音的锚点没有可靠候选', () => {
  const { reference, recording } = makeTracks({});
  const findPeaks = createPeakFinder(reference.samples, recording.samples, reference.rate);
  // 0.2 秒附近主机与备机都只有背景静音。
  const peaks = findPeaks(0.2, 0.1);
  assert.deepEqual(peaks, []);
});

test('低于 0.45 的匹配不会作为候选返回', () => {
  const rate = 16000;
  const reference = { rate, samples: Float32Array.from({ length: rate * 2 }, (_, i) => blip(i / rate, 1.0)) };
  const recording = { rate, samples: new Float32Array(rate * 2) };
  const findPeaks = createPeakFinder(reference.samples, recording.samples, rate);
  assert.deepEqual(findPeaks(1.0, 0.2), []);
});

test('演示数据端到端：掉声锚点无匹配，其余锚点恢复时钟并输出等长静音补齐 WAV 数据', () => {
  const { reference, recording } = demoTracks();
  const verdict = synchronize(reference, recording, { anchors: claps, radius: 0.24 });
  assert.equal(verdict.status, 'decided');
  assert.ok(Math.abs(verdict.clock.offset - demoClock.offset) < 0.002);
  assert.ok(Math.abs(verdict.clock.drift - demoClock.drift) < 0.0008);
  assert.equal(verdict.anchors[DROPOUT_ANCHOR].status, 'unmatched');
  const supporting = verdict.anchors.filter(a => a.status === 'supporting');
  assert.ok(supporting.length >= 3);
  assert.equal(verdict.aligned.samples.length, reference.samples.length);
  assert.equal(verdict.aligned.rate, reference.rate);
  // 备机起点晚于主机，输出开头必须有静音补齐。
  assert.ok(verdict.aligned.padded > 0);
});

test('演示数据中干扰锚点仍可通过次强/正确峰支持结论', () => {
  const { reference, recording } = demoTracks();
  const verdict = synchronize(reference, recording, { anchors: claps, radius: 0.24 });
  assert.notEqual(verdict.anchors[ROGUE_ANCHOR].status, 'unmatched');
});
