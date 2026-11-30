// WAV loading for the review page. Reuses the existing decoder so the desk
// accepts the same mono/stereo PCM16 material everywhere.

import { decodeWav } from '../core/decode.js';

export async function readWavFile(file) {
  if (file.size > 48_000_000) throw new Error('WAV 文件较大，请先裁出连续的对齐片段。');
  return decodeWav(await file.arrayBuffer());
}
