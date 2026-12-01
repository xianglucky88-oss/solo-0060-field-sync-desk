export function channelSamples(view,channels,rate) {
  if(!view || view.byteLength%(2*channels)!==0) throw new Error('PCM 数据长度无效。');
  const frames=view.byteLength/(2*channels);
  if(frames===0 || frames>120*rate) throw new Error('录音需要非空且最长 120 秒。');
  return Array.from({length:channels},(_,channel)=>Float32Array.from(
    {length:frames},(_,frame)=>view.getInt16((frame*channels+channel)*2,true)/32768));
}
