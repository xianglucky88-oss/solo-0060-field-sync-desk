export function pcm16(value) {
  const limited=Math.max(-1,Math.min(1,value));
  return Math.round(limited*(limited<0?32768:32767));
}
export function writePcm(view,start,samples) {
  samples.forEach((value,index)=>view.setInt16(start+index*2,pcm16(value),true));
}
