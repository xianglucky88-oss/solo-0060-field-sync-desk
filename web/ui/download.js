import { throwIfAborted } from '../core/render.js';
import { collectWav } from '../core/exporter.js';

export const FILENAME='field-recorder-aligned.wav';

/**
 * Streams the export document into a save-file destination, one chunk at a time. The page
 * never assembles the WAV in memory. Progress is reported per chunk, and any abort or
 * failure aborts the writable: the destination is discarded instead of closed, so no
 * truncated file that looks finished survives a cancel.
 */
export async function saveStream(handle,bytes,{onProgress,signal}={}) {
  throwIfAborted(signal);
  const writable=await handle.createWritable();
  let written=0, closed=false;
  try {
    for await (const part of bytes) {
      throwIfAborted(signal);
      await writable.write(part);
      written+=part.byteLength;
      onProgress && onProgress(written);
    }
    await writable.close();
    closed=true;
  } finally {
    if(!closed) {
      try { await writable.abort(); } catch(ignored) {}
    }
  }
  return written;
}

/**
 * In-memory fallback for browsers without a file picker, capped by the same 32 MiB envelope.
 * Longer takes are refused rather than assembled in the page.
 */
export async function blobDownload(options,budget=24*1024*1024) {
  const data=await collectWav({...options,limit:budget});
  if(data.byteLength>budget) throw new Error('当前浏览器不支持流式保存，成片过大，无法在内存预算内下载。');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([data],{type:'audio/wav'}));
  link.download=FILENAME; link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  return data.byteLength;
}
