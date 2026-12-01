import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeMultiWav } from '../web/core/encode-multi.js';
import { riffChunks } from '../web/core/riff.js';
import { wavFormat } from '../web/core/wav-format.js';
import { encodeWav } from '../web/core/encode.js';

test('多声道 WAV 头与交织数据正确，静音帧为 0', () => {
  const rate = 8000;
  const frames = 4;
  const ch = (vals) => ({ rate, samples: Float32Array.from(vals) });
  const channels = [
    ch([0, .5, -.5, 0]),
    ch([.25, 0, 0, -.25]),
    ch([0, 0, 0, 0]), // 整条静音（模拟无实录的声道段）
  ];
  const buffer = encodeMultiWav({ rate, channels });
  const view = new DataView(buffer);
  const chunks = riffChunks(buffer);
  const fmt = wavFormat(chunks.get('fmt '));
  assert.equal(fmt.channels, 3);
  assert.equal(fmt.rate, rate);
  assert.equal(chunks.get('data').byteLength, frames * 3 * 2);

  const data = new DataView(buffer, 44);
  const sample = (frame, channel) => data.getInt16((frame * 3 + channel) * 2, true) / 32768;
  // 第 0 帧：声道0 静音、声道1 有值、声道2 静音，证明各声道独立补静音且按序交织
  assert.equal(sample(0, 0), 0);
  assert.ok(Math.abs(sample(0, 1) - .25) < .001);
  assert.equal(sample(0, 2), 0);
  assert.ok(Math.abs(sample(1, 0) - .5) < .001);
  assert.equal(sample(1, 1), 0);
});

test('单声道编码仍可被 WAV 解析器读回', () => {
  const buffer = encodeWav({ rate: 8000, samples: Float32Array.from([.1, -.1, .2]) });
  const fmt = wavFormat(riffChunks(buffer).get('fmt '));
  assert.equal(fmt.channels, 1);
  assert.equal(fmt.rate, 8000);
});

test('声道采样率或帧数不一致时拒绝编码', () => {
  assert.throws(() => encodeMultiWav({
    rate: 1000,
    channels: [
      { rate: 1000, samples: new Float32Array(3) },
      { rate: 2000, samples: new Float32Array(3) },
    ],
  }), /采样率和帧数/);
});
