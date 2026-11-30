// 验收二：半备机采样周期偏移、无速率差校样。
// 重新打开导出的 WAV：12/15 kHz 稳态段幅度相对原录音变化 ≤ 1 dB，
// 相位与“半帧偏移应有的结果”相差 ≤ 10°。
import { halfSampleFixture } from '../web/core/fixture.js';
import { synchronize } from '../web/core/analysis.js';
import { roundTrip,fitSine,amplitudeDb,phaseDelta,check,report } from './helpers.js';

const fixture=halfSampleFixture();
const { reference,recording,truth }=fixture;
const result=synchronize(reference,recording,{ first:1.0,last:4.8,radius:0.24 });

check('起点偏移估计等于半个备机采样周期（10.4167 µs）',
  Math.abs(result.clock.offset-truth.offsetSec)<0.25/48000,
  `offset=${(result.clock.offset*1e6).toFixed(2)} µs，期望 ${(truth.offsetSec*1e6).toFixed(2)} µs`);
check('无速率差',Math.abs(result.clock.drift)<1e-6);
check('输出 48 kHz、288000 帧',result.aligned.rate===48000 && result.aligned.samples.length===288000);

// 原录音稳态段的幅度/相位（备机自身时钟）。
const reopened=roundTrip(result.aligned);
check('重开 WAV 后采样率与帧数不变',reopened.rate===48000 && reopened.samples.length===288000);

let allOk=true;
const halfSamples=Math.round(truth.offsetSec*48000); // =1（半个备机采样周期）
for(const spec of truth.tones) {
  // 避开段端 0.15 s 的滤波器建立区，输出与源用同一索引窗口。
  const nFrom=Math.round((spec.start+0.15)*48000);
  const nTo=Math.round((spec.end-0.15)*48000);
  const source=fitSine(recording.samples,48000,spec.frequency,nFrom,nTo);
  const out=fitSine(reopened.samples,48000,spec.frequency,nFrom,nTo);
  const db=Math.abs(amplitudeDb(out.amplitude,source.amplitude));
  // 半帧偏移应有的相移：输出把备机内容延迟半个采样周期还原到主机时刻，
  // 同编号样本上输出相对源的相移理论值 = 2*pi*f*(0.5/Fs)（12k→45°，15k→56.25°）。
  const measured=phaseDelta(out.phase,source.phase);
  const theoretical=2*Math.PI*spec.frequency*truth.offsetSec;
  const phaseErrDeg=Math.abs(phaseDelta(measured,theoretical))*180/Math.PI;
  console.log(`  ${spec.frequency/1000} kHz: 幅度差 ${db.toFixed(3)} dB，实测相移 ${(measured*180/Math.PI).toFixed(2)}°（理论 ${(theoretical*180/Math.PI).toFixed(2)}°），偏差 ${phaseErrDeg.toFixed(2)}°（限 10°）`);
  if(db>1 || phaseErrDeg>10) allOk=false;
}
check('两个稳态段幅度变化 ≤ 1 dB 且相位偏差 ≤ 10°',allOk);

report();
