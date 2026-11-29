import { audioUrl } from './audio-url.js';
export function download(track) {
  const link=document.createElement('a'); const url=audioUrl(track);
  link.href=url; link.download='field-recorder-aligned.wav'; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
