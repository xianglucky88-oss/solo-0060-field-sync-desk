import { decodeWav } from '../core/decode.js';
export async function readTrack(file) {
  if(file.size > 96_000_000) throw new Error('WAV 文件较大，请先裁出连续的对齐片段。');
  return decodeWav(await file.arrayBuffer());
}
