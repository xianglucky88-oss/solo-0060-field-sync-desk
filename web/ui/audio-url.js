import { encodeWav } from '../core/encode.js';

// 试听单台机器：track 为对齐后的单声道 { rate, samples }。
export function audioUrl(track) {
  return URL.createObjectURL(new Blob([encodeWav(track)], { type: 'audio/wav' }));
}
