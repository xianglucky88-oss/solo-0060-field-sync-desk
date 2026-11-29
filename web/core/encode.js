import { writeTag } from './ascii.js';
import { writePcm } from './pcm-write.js';
export function encodeWav({rate,samples}) {
  const size=samples.length*2, buffer=new ArrayBuffer(size+44), view=new DataView(buffer);
  writeTag(view,0,'RIFF'); view.setUint32(4,size+36,true); writeTag(view,8,'WAVE'); writeTag(view,12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,rate,true); view.setUint32(28,rate*2,true); view.setUint16(32,2,true); view.setUint16(34,16,true);
  writeTag(view,36,'data'); view.setUint32(40,size,true); writePcm(view,44,samples);
  return buffer;
}
