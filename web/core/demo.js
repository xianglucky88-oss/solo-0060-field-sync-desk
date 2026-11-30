import { transient } from './texture.js';

// 主机上的六次拍板：声务在这些时刻放置锚点。
export const claps = [0.8, 1.35, 2.18, 3.72, 5.75, 6.44];
const tones = [336, 457, 633, 383, 529, 297];
// 第 4 处（索引 3）备机掉声；第 3 处（索引 2）附近备机录到一次主机没有的干扰拍板。
export const DROPOUT_ANCHOR = 3;
export const ROGUE_ANCHOR = 2;
const ROGUE_TIME = 2.02;

function referenceSignal(time) {
  if (time < 0 || time > 7) return 0;
  const clap = claps.reduce((sum, at, index) => sum + transient(time, at, tones[index]), 0) * 0.72;
  return clap + 0.013 * Math.sin(2 * Math.PI * 63 * time);
}

function recordingSignal(time) {
  if (time < 0 || time > 7) return 0;
  const clap = claps.reduce((sum, at, index) =>
    index === DROPOUT_ANCHOR ? sum : sum + transient(time, at, tones[index]), 0) * 0.72;
  const rogue = transient(time, ROGUE_TIME, 510) * 0.9;
  return (clap + rogue) + 0.007 * Math.sin(time * 0.337 * 2 * Math.PI * 100);
}

export const demoClock = { offset: 0.104, drift: 0.0017 };

export function demoTracks() {
  const rate = 16000;
  const duration = 7;
  const reference = {
    rate,
    samples: Float32Array.from({ length: rate * duration }, (_, index) => referenceSignal(index / rate)),
  };
  const recording = {
    rate,
    samples: Float32Array.from({ length: rate * duration }, (_, index) => {
      // 备机时钟：recording 时间轴相对主机拉伸并平移。
      const sourceTime = (index / rate - demoClock.offset) / (1 + demoClock.drift);
      return 0.8 * recordingSignal(sourceTime);
    }),
  };
  return { reference, recording };
}
