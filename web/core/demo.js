import { transient } from './texture.js';
const clicks=[[.8,336],[1.35,457],[2.18,633],[3.72,383],[5.75,529],[6.44,297]];
function signal(time) {
  if(time<0 || time>7) return 0;
  return clicks.reduce((sum,[at,hz])=>sum+transient(time,at,hz),0)*.72+.013*Math.sin(2*Math.PI*63*time);
}
export function demoTracks() {
  const rate=16000, duration=7;
  const reference={rate,channels:[Float32Array.from({length:rate*duration},(_,index)=>signal(index/rate))]};
  const recording={rate,channels:[Float32Array.from({length:rate*duration},(_,index)=>.8*signal((index/rate-.104)/1.0017)+.007*Math.sin(index*.337))]};
  return { reference,recording };
}
