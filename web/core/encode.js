import { writeTag } from './ascii.js';
import { writePcm } from './pcm-write.js';
import { encodeBext, BEXT_CHUNK_SIZE } from './bwf.js';
export function encodeWav({rate,samples,bext}) {
  const size=samples.length*2, bextSize=bext?BEXT_CHUNK_SIZE+8:0;
  const buffer=new ArrayBuffer(size+44+bextSize), view=new DataView(buffer);
  writeTag(view,0,'RIFF'); view.setUint32(4,size+36+bextSize,true); writeTag(view,8,'WAVE'); writeTag(view,12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,rate,true); view.setUint32(28,rate*2,true); view.setUint16(32,2,true); view.setUint16(34,16,true);
  let at=36;
  if(bext) {
    writeTag(view,at,'bext'); view.setUint32(at+4,BEXT_CHUNK_SIZE,true);
    new Uint8Array(buffer,at+8,BEXT_CHUNK_SIZE).set(encodeBext(bext));
    at+=8+BEXT_CHUNK_SIZE;
  }
  writeTag(view,at,'data'); view.setUint32(at+4,size,true); writePcm(view,at+8,samples);
  return buffer;
}
