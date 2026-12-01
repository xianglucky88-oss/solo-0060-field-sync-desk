import { encodeMultiWav } from './encode-multi.js';

// 单声道 WAV（试听单台机器时使用）。
export function encodeWav({ rate, samples }) {
  return encodeMultiWav({ rate, channels: [{ rate, samples }] });
}
