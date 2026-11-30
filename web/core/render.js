import { interpolate } from './interpolate.js';
import { readSourceFrames } from './source.js';
import { normalizedLength } from './rate-convert.js';

export function abortError(message='导出已取消。') {
  const error=new Error(message); error.name='AbortError'; return error;
}

export function throwIfAborted(signal) {
  if(signal && signal.aborted) throw abortError();
}

/**
 * Backup position on the whole master timeline for an absolute master frame, written exactly
 * as `alignSamples` writes it: `frame*(1+drift)+offset*rate`. Absolute frames (never
 * chunk-local ones) keep drift and numbering continuous across chunk boundaries.
 */
export function masterPosition(frame,rate,clock) {
  return frame*(1+clock.drift)+clock.offset*rate;
}

/**
 * Absolute master frames that land inside the backup's observable range. The bounds come from
 * the whole timeline, so they do not move when rendering starts at a later chunk.
 */
export function mappedFrames(masterFrames,rate,clock,source) {
  const length=normalizedLength(source,rate);
  if(masterFrames<=0) return { first:0,end:0,length,padded:0 };
  let first=0, end=masterFrames;
  while(first<end && masterPosition(first,rate,clock)<0) first++;
  while(end>first && masterPosition(end-1,rate,clock)>length-1) end--;
  return { first,end,length,padded:masterFrames-(end-first) };
}

/**
 * Chunk size that keeps raw, resampled and PCM copies of one chunk near half a MiB, so two
 * chunks in flight stay far below the 32 MiB export allowance.
 */
export function defaultChunkFrames(source) {
  const perFrame=(source.channels || 1)*2 + 4 + 8 + 2 + 4;
  return Math.max(1024,Math.min(65536,Math.floor(512*1024/perFrame)));
}

/**
 * Resampled backup samples for the normalized index range [kA,kB], read on demand. Sample `j`
 * is `interpolate(raw, j*backupRate/rate)`, the same expression `toRate` uses.
 */
async function readLevelWindow(recording,rate,kA,kB) {
  const count=kB-kA+1;
  if(count<=0) return { level:null, rawBytes:0, levelBytes:0 };
  const level=new Float32Array(count);
  let rawBytes=0;
  if(recording.rate===rate) {
    const raw=await readSourceFrames(recording,kA,count);
    rawBytes=raw.byteLength;
    level.set(raw.subarray(0,Math.min(count,raw.length)));
  } else {
    const firstRaw=Math.floor(kA*recording.rate/rate);
    const lastRaw=Math.min(recording.frames-1,Math.floor(kB*recording.rate/rate)+1);
    const raw=await readSourceFrames(recording,firstRaw,lastRaw-firstRaw+1);
    rawBytes=raw.byteLength;
    for(let index=0;index<count;index++) level[index]=interpolate(raw,(kA+index)*recording.rate/rate-firstRaw);
  }
  return { level, rawBytes, levelBytes:level.byteLength };
}

/**
 * Streams the aligned backup on the master timeline as raw little-endian PCM16 chunks.
 *
 * Resampling matches `toRate` (linear interpolation of the raw backup, length
 * floor(n*masterRate/backupRate)); each master frame's position is
 * `frame*(1+drift)+offset*rate`, the clock `alignSamples` uses. Positions outside the
 * backup are silence, and a backup that ends early leaves the rest of the master silent.
 *
 * `startFrame`/`frameCount` render a window; export always uses 0 and the full master length.
 */
export async function* renderAlignedChunks({recording,rate,clock,masterFrames,chunkFrames,signal,startFrame=0,frameCount=masterFrames-startFrame}) {
  const length=normalizedLength(recording,rate);
  const step=chunkFrames || defaultChunkFrames(recording);
  const stop=Math.min(masterFrames,startFrame+frameCount);
  for(let first=startFrame;first<stop;first+=step) {
    throwIfAborted(signal);
    const count=Math.min(step,stop-first);
    const positionFirst=masterPosition(first,rate,clock);
    const positionLast=masterPosition(first+count-1,rate,clock);
    const out=new Float32Array(count);
    let padded=count, held=count*4;
    if(length>0 && positionLast>=0 && positionFirst<=length-1) {
      const levelFrom=Math.max(0,Math.min(length-1,Math.floor(positionFirst)));
      const levelTo=Math.max(levelFrom,Math.min(length-1,Math.floor(positionLast)+1));
      const window=await readLevelWindow(recording,rate,levelFrom,levelTo);
      const level=window.level;
      held+=window.rawBytes+window.levelBytes;
      padded=0;
      for(let index=0;index<count;index++) {
        const position=index===0 ? positionFirst : masterPosition(first+index,rate,clock);
        if(position<0 || position>length-1) { padded++; continue; }
        const k=Math.floor(position), part=position-k;
        const a=level[k-levelFrom];
        out[index]=a*(1-part)+(level[k+1-levelFrom] ?? a)*part;
      }
    }
    const pcm=new Uint8Array(count*2);
    for(let index=0;index<count;index++) {
      const limited=Math.max(-1,Math.min(1,out[index]));
      const sample=Math.round(limited*(limited<0?32768:32767));
      pcm[index*2]=sample&255;
      pcm[index*2+1]=sample>>8&255;
    }
    yield { first,count,padded,bytes:pcm,held:held+count*2 };
  }
}

/** In-memory float view of a master-timeline window, for audition and preview drawing. */
export async function renderAlignedWindow({recording,rate,clock,masterFrames,start,count,signal}) {
  throwIfAborted(signal);
  const samples=new Float32Array(count);
  for await (const chunk of renderAlignedChunks({recording,rate,clock,masterFrames,chunkFrames:count,signal,startFrame:start,frameCount:count})) {
    const offset=chunk.first-start;
    const pcm=new DataView(chunk.bytes.buffer,chunk.bytes.byteOffset,chunk.bytes.byteLength);
    for(let index=0;index<chunk.count && offset+index<count;index++) samples[offset+index]=pcm.getInt16(index*2,true)/32768;
  }
  return samples;
}
