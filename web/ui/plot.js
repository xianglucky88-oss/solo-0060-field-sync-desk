import { waveform } from '../core/envelope.js';
import { drawLane } from './wave-lane.js';
import { drawAnchors } from './anchor-overlay.js';

export function plot(canvas, tracks, anchors, aligned) {
  const ctx = canvas.getContext('2d'), { reference, recording } = tracks;
  const seconds = reference.samples.length / reference.rate;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawLane(ctx, waveform(reference.samples, canvas.width), 80, '#79dfc2', '主机');
  drawLane(ctx, waveform(recording.samples, canvas.width, recording.rate * seconds), 183, '#8eabeb', '备机原始');
  if (aligned) drawLane(ctx, waveform(aligned.samples, canvas.width), 285, '#e8c26a', '备机对齐');
  drawAnchors(ctx, anchors, seconds);
}
