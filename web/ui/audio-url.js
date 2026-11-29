import { encodeWav } from '../core/encode.js';
export function audioUrl(track) {
  return URL.createObjectURL(new Blob([encodeWav(track)],{type:'audio/wav'}));
}
