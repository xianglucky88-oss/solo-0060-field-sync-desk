import { waveform } from '../core/envelope.js';
import { readSourceFrames } from '../core/source.js';
import { normalizedLength } from '../core/rate-convert.js';
import { drawLane } from './wave-lane.js';
import { drawAnchors } from './anchor-overlay.js';

const COLUMNS=820;

/**
 * Column peaks for a file-backed lane. Each column samples a bounded number of frames, read
 * in one slice; `spent` starts at the bytes already paged in and stops at `limit`, so preview
 * can never pull a long recording through memory just to draw it. Columns past the limit are
 * flat. Demo tracks keep the original whole-array envelope.
 */
export async function scanPreview(source,rate,budget,{limit,spent=0}={}) {
  const frames=normalizedLength(source,rate);
  if(source.samples instanceof Float32Array) return { points: waveform(source.samples,COLUMNS,frames), spent };
  const perColumn=Math.max(8,Math.min(96,Math.ceil(frames/COLUMNS/8)));
  const points=[];
  let used=spent;
  const cap=limit ?? 2*1024*1024;
  for(let index=0;index<COLUMNS;index++) {
    const start=Math.floor(index*frames/COLUMNS), end=Math.max(start+1,Math.floor((index+1)*frames/COLUMNS));
    const width=Math.min(end-start,perColumn);
    const bytes=width*source.channels*2;
    if(used+bytes>cap) { points.push([0,0]); continue; }
    const samples=await readSourceFrames(source,start,width,budget);
    used+=bytes;
    const stride=Math.max(1,Math.floor(samples.length/perColumn));
    let low=0, high=0;
    for(let at=0;at<samples.length;at+=stride) { low=Math.min(low,samples[at]); high=Math.max(high,samples[at]); }
    points.push([low,high]);
  }
  return { points, spent:used };
}

/** Draws the lanes; pure rendering, no reads. */
export function drawPlot(canvas,{master,backup,aligned,times,seconds}) {
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,canvas.width,canvas.height);
  drawLane(ctx,master,80,'#79dfc2','主机');
  drawLane(ctx,backup,183,'#8eabeb','备机原始');
  if(aligned) drawLane(ctx,aligned,285,'#e8c26a','备机对齐');
  drawAnchors(ctx,times,seconds);
}

/** Aligned envelope for short in-memory tracks only (the demo keeps its original look). */
export function alignedPoints(samples) {
  return waveform(samples,COLUMNS,samples.length);
}
