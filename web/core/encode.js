import { writeTag } from './ascii.js';
import { pcm16 } from './pcm-write.js';
export function encodeWav({rate,channels}) {
  const frames=channels[0].length, channelCount=channels.length;
  const size=frames*channelCount*2, buffer=new ArrayBuffer(size+44), view=new DataView(buffer);
  writeTag(view,0,'RIFF'); view.setUint32(4,size+36,true); writeTag(view,8,'WAVE'); writeTag(view,12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,channelCount,true);
  view.setUint32(24,rate,true); view.setUint32(28,rate*channelCount*2,true); view.setUint16(32,channelCount*2,true); view.setUint16(34,16,true);
  writeTag(view,36,'data'); view.setUint32(40,size,true);
  for(let frame=0;frame<frames;frame++) for(let channel=0;channel<channelCount;channel++) view.setInt16(44+(frame*channelCount+channel)*2,pcm16(channels[channel][frame]),true);
  return buffer;
}
