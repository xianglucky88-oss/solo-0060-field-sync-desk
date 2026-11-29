export function interpolate(samples,position) {
  if(position<0 || position>samples.length-1) return 0;
  const index=Math.floor(position), part=position-index;
  return samples[index]*(1-part)+(samples[index+1]??samples[index])*part;
}
