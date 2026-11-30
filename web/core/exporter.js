import { encodeWavHeader } from './encode.js';
import { renderAlignedChunks, throwIfAborted, abortError } from './render.js';
import { normalizedLength } from './rate-convert.js';

/**
 * Export-side memory ledger. The export's 32 MiB envelope covers input audio held by the page
 * or background task, decoded samples and pending output. Measurement only keeps descriptor
 * headers for long files, and the exporter holds at most one chunk's buffers at a time; this
 * ledger records that peak and refuses to exceed the allowance.
 */
export function exportMemory(bytes=32*1024*1024) {
  let live=0, peak=0;
  return {
    limit:bytes,
    reserve(amount) {
      live+=amount;
      peak=Math.max(peak,live);
      if(live>bytes) throw new Error(`导出占用超过 ${(bytes/2**20).toFixed(0)} MiB 上限。`);
    },
    release(amount) { live=Math.max(0,live-amount); },
    get live() { return live; },
    get peak() { return peak; },
  };
}

/**
 * Walks the master timeline from frame zero to its last frame and yields WAV bytes in order:
 * header, then PCM16 chunks. The consumer writes each chunk straight to a sink, so no
 * complete document exists until the last frame lands. A generator return (abort) simply
 * stops the walk; the caller aborts its sink.
 */
export async function* exportWavChunks({recording,rate,clock,masterFrames,chunkFrames,signal,memory}) {
  throwIfAborted(signal);
  if(!(masterFrames>0)) throw new Error('主机轨不能为空。');
  if(normalizedLength(recording,rate)<=0) throw new Error('备机轨没有可对齐的样本。');
  const header=encodeWavHeader(rate,masterFrames);
  const headerHeld=header.byteLength;
  memory && memory.reserve(headerHeld);
  yield header;
  let written=0, previous=0;
  for await (const chunk of renderAlignedChunks({recording,rate,clock,masterFrames,chunkFrames,signal})) {
    throwIfAborted(signal);
    memory && memory.reserve(chunk.held);
    memory && memory.release(previous+headerHeld);
    previous=chunk.held;
    written+=chunk.count;
    yield chunk.bytes;
  }
  memory && memory.release(previous+headerHeld);
  if(written!==masterFrames) throw abortError('导出帧数不完整。');
}

/**
 * Collects the streamed bytes; only for exports that fit in memory (tests, fallback). `limit`
 * aborts the walk as soon as accumulated output would cross it, so the page never grows a
 * document past its allowance just to discover it is too large.
 */
export async function collectWav(options) {
  const limit=options.limit ?? Infinity;
  const parts=[];
  let total=0;
  for await (const bytes of exportWavChunks(options)) {
    total+=bytes.byteLength;
    if(total>limit) throw new Error(`成片超过 ${(limit/2**20).toFixed(0)} MiB 内存上限，请使用支持流式保存的浏览器。`);
    parts.push(bytes);
  }
  const out=new Uint8Array(total);
  let at=0;
  for(const part of parts) { out.set(part,at); at+=part.byteLength; }
  return out;
}
