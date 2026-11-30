// 验收测试辅助：仅依赖 Node 内置能力与项目自身模块。
import { encodeWav } from '../web/core/encode.js';
import { decodeWav } from '../web/core/decode.js';

export function roundTrip(track) {
  return decodeWav(encodeWav(track));
}

// 对一段稳态正弦做最小二乘拟合，返回线性幅度与初相位（弧度）。
// 模型 A*cos(wn)+B*sin(wn)，幅度 hypot(A,B)，相位 atan2(A,B)；起止均为样本索引。
export function fitSine(samples,rate,frequency,startIndex,endIndex) {
  const start=Math.max(0,Math.round(startIndex));
  const end=Math.min(samples.length,Math.round(endIndex));
  let ss=0,cc=0,sc=0,ys=0,yc=0;
  const w=2*Math.PI*frequency/rate;
  for(let n=start;n<end;n++) {
    const s=Math.sin(w*n), c=Math.cos(w*n), y=samples[n];
    ss+=s*s; cc+=c*c; sc+=s*c; ys+=y*s; yc+=y*c;
  }
  const det=ss*cc-sc*sc;
  const B=(ys*cc-yc*sc)/det;
  const A=(yc*ss-ys*sc)/det;
  return { amplitude:Math.hypot(A,B), phase:Math.atan2(A,B), start,end };
}

export function amplitudeDb(a,b) {
  return 20*Math.log10(a/b);
}

// 相位差归一化到 [-pi, pi]。
export function phaseDelta(a,b) {
  let d=(a-b)%(2*Math.PI);
  if(d>Math.PI) d-=2*Math.PI;
  if(d<-Math.PI) d+=2*Math.PI;
  return d;
}

export function rms(samples,start,end) {
  let sum=0,count=0;
  for(let n=start;n<end;n++) { sum+=samples[n]*samples[n]; count++; }
  return Math.sqrt(sum/Math.max(1,count));
}

let failures=0;
export function check(name,condition,detail='') {
  if(condition) console.log(`  ✓ ${name}${detail?` — ${detail}`:''}`);
  else { failures++; console.error(`  ✗ ${name}${detail?` — ${detail}`:''}`); }
}
export function report() {
  if(failures>0) { console.error(`\n${failures} 项未通过`); process.exitCode=1; }
  else console.log('\n全部通过');
}
