export function monoSamples(view,channels,rate) {
  if(!view || view.byteLength%(2*channels)!==0) throw new Error('PCM 数据长度无效。');
  const frames=view.byteLength/(2*channels);
  if(frames===0 || frames>120*rate) throw new Error('录音需要非空且最长 120 秒。');
  return Float32Array.from({length:frames},(_,frame)=>{
    let sum=0;
    for(let channel=0;channel<channels;channel++) sum+=view.getInt16((frame*channels+channel)*2,true);
    return sum/(32768*channels);
  });
}
