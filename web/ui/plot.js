import { waveform } from '../core/envelope.js';
import { drawLane } from './wave-lane.js';
import { MACHINE_LABELS } from '../core/analysis.js';

const COLORS = { A: '#79dfc2', B: '#8eabeb', C: '#e8c26a' };
const LANE_GAP = 118;
const TOP = 56;

// normalized: 归一到甲机采样率的各机原始轨；result 为对齐结果（可空）。
export function plot(canvas, normalized, result, master) {
  const ctx = canvas.getContext('2d');
  const machines = ['A', 'B', 'C'];
  const seconds = normalized[master].samples.length / normalized[master].rate;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  machines.forEach((machine, index) => {
    const track = normalized[machine];
    if (!track) return;
    const frames = track.rate * seconds;
    drawLane(
      ctx,
      waveform(track.samples, canvas.width, frames),
      TOP + index * LANE_GAP,
      COLORS[machine],
      `${MACHINE_LABELS[machine]} 原始`,
    );
    if (result) {
      const channel = result.channels.find((item) => item.machine === machine);
      if (channel) {
        drawLane(
          ctx,
          waveform(channel.samples, canvas.width),
          TOP + index * LANE_GAP + 62,
          COLORS[machine],
          `${MACHINE_LABELS[machine]} 对齐`,
        );
      }
    }
  });
}
