import { readTag } from './ascii.js';

export function riffChunks(buffer) {
  const view=new DataView(buffer);
  if(view.byteLength<12 || readTag(view,0)!=='RIFF' || readTag(view,8)!=='WAVE') throw new Error('需要有效的 RIFF WAV。');
  const end=view.getUint32(4,true)+8;
  if(end>view.byteLength || end<12) throw new Error('WAV 音频块不完整。');
  const chunks=new Map();
  for(let at=12;at+8<=end;) {
    const length=view.getUint32(at+4,true), start=at+8;
    if(start+length+(length%2)>end) throw new Error('WAV 音频块长度无效。');
    if(!chunks.has(readTag(view,at))) chunks.set(readTag(view,at),new DataView(buffer,start,length));
    at=start+length+(length%2);
  }
  return chunks;
}
