import { audioUrl } from './audio-url.js';
import { encodeWav } from '../core/encode.js';
export function downloadBuffer(buffer,name) {
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));
  link.href=url; link.download=name; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function download(track) {
  downloadBuffer(encodeWav(track),'field-recorder-aligned.wav');
}
