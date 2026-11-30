import { coveredRange } from './coverage.js';
const SILENCE=1e-7;
export function rmsLevel(samples,start=0,end=samples.length) {
  if(end<=start) return 0;
  let sum=0;
  for(let index=start;index<end;index++) sum+=samples[index]*samples[index];
  return Math.sqrt(sum/(end-start));
}
export function calibrateGain(reference,aligned,segment) {
  if(!segment) return { available:false,reason:'unset' };
  const rate=reference.rate, start=Math.round(segment.start*rate), end=Math.round(segment.end*rate);
  if(!(end>start) || start<0 || end>reference.samples.length) return { available:false,reason:'range' };
  const { first,last }=coveredRange(aligned);
  if(start<first || end-1>last) return { available:false,reason:'missing' };
  const host=rmsLevel(reference.samples,start,end), backup=rmsLevel(aligned.samples,start,end);
  if(host<SILENCE || backup<SILENCE) return { available:false,reason:'silent' };
  return { available:true,gain:host/backup };
}
export function differenceTrack(reference,aligned,gain) {
  const samples=new Float32Array(reference.samples.length);
  for(let index=0;index<samples.length;index++) samples[index]=reference.samples[index]-gain*(aligned.samples[index]??0);
  return { rate:reference.rate,samples };
}
