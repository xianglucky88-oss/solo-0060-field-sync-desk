// 验收一：13 kHz 干扰在朴素降采样下折到约 3 kHz 抢走锚点；
// 新测量靠抗混叠共通频带选中真实拍板，两处主机时刻误差均 < 1 ms，且交付为 48 kHz/288000 帧。
import { aliasFixture } from '../web/core/fixture.js';
import { synchronize,synchronizeLegacy } from '../web/core/analysis.js';
import { toRate } from '../web/core/rate-convert.js';
import { createMatcher } from '../web/core/anchor.js';
import { check,report } from './helpers.js';

const settings={ first:1.1,last:4.6,radius:0.24 };
const fixture=aliasFixture();
const { reference,recording,truth }=fixture;

console.log('— 朴素链路（块平均/线性降采样后直接相关）对照 —');
const naive=toRate(recording,reference.rate);
const naiveMatch=createMatcher(reference.samples,naive.samples,reference.rate);
const naiveAnchors=truth.anchors.map(t=>{
  try { return naiveMatch(t,settings.radius); } catch(error) { return { error:error.message }; }
});
for(const [index,anchor] of naiveAnchors.entries()) {
  const expected=truth.delayAt(truth.anchors[index]);
  const errMs=anchor.error ? NaN : Math.abs(anchor.delay-expected)*1000;
  console.log(`  锚点${index+1}: 朴素测得延迟 ${anchor.error??anchor.delay.toFixed(5)+' s'}，真值 ${expected.toFixed(5)} s，误差 ${errMs.toFixed(2)} ms`);
}
const naiveFails=naiveAnchors.some((a,i)=>a.error || Math.abs(a.delay-truth.delayAt(truth.anchors[i]))*1000>=1);
check('朴素链路确实被 13 kHz 干扰折回的假锚点误导（误差 ≥ 1 ms 或失配）',naiveFails);

console.log('— 新测量（抗混叠共通频带 + 亚采样细化）—');
const result=synchronize(reference,recording,settings);
let allWithin=true;
for(const [index,anchor] of result.anchors.entries()) {
  const t=truth.anchors[index];
  const expected=truth.delayAt(t);
  const errMs=Math.abs(anchor.delay-expected)*1000;
  if(errMs>=1) allWithin=false;
  console.log(`  锚点${index+1} @${t}s: 延迟 ${anchor.delay.toFixed(6)} s，真值 ${expected.toFixed(6)} s，误差 ${errMs.toFixed(3)} ms，系数 ${anchor.score.toFixed(3)}`);
}
check('两处拍板锚点换算到主机时刻的误差均小于 1 ms',allWithin);
check('交付保持备机 48 kHz 采样率',result.aligned.rate===48000);
check('6 秒主机有效时段恰好输出 288000 帧',result.aligned.samples.length===288000);
check('漂移估计为 0（校样无速率差）',Math.abs(result.clock.drift)<1e-6,`drift=${result.clock.drift.toExponential(2)}`);

console.log('— 原方式在同一场景仍可运行（不崩溃，帧长随主机）—');
const legacy=synchronizeLegacy(reference,recording,settings);
check('原方式输出 16 kHz、96000 帧',legacy.aligned.rate===16000 && legacy.aligned.samples.length===96000);

report();
