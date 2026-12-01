import { waveform } from '../core/envelope.js';
import { drawLane } from './wave-lane.js';
import { drawAnchors } from './anchor-overlay.js';
export function plot(canvas,tracks,times,aligned) {
  const ctx=canvas.getContext('2d'), {reference,recording}=tracks, seconds=reference.channels[0].length/reference.rate;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  drawLane(ctx,waveform(reference.channels[0],canvas.width),80,'#79dfc2','主机');
  if(recording.channels.length===1) {
    drawLane(ctx,waveform(recording.channels[0],canvas.width,recording.rate*seconds),183,'#8eabeb','备机原始');
    if(aligned) drawLane(ctx,waveform(aligned.channels[0],canvas.width),285,'#e8c26a','备机对齐');
  } else {
    const rawFrames=Math.round(recording.rate*seconds);
    drawLane(ctx,waveform(recording.channels[0],canvas.width,rawFrames),104,'#8eabeb','备机原始 · 左（吊杆）',30);
    drawLane(ctx,waveform(recording.channels[1],canvas.width,rawFrames),170,'#b48eeb','备机原始 · 右（领夹）',30);
    if(aligned) {
      drawLane(ctx,waveform(aligned.channels[0],canvas.width),236,'#e8c26a','备机对齐 · 左（吊杆）',30);
      drawLane(ctx,waveform(aligned.channels[1],canvas.width),302,'#d98f8f','备机对齐 · 右（领夹）',30);
    }
  }
  drawAnchors(ctx,times,seconds);
}
