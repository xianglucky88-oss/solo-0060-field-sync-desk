import { audioUrl } from './audio-url.js';
export function download(track, filename='field-recorder-aligned.wav') {
  const link=document.createElement('a'); const url=audioUrl(track);
  link.href=url; link.download=filename; link.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}
