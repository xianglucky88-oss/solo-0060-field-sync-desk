// 验收三：备机无实录覆盖的头尾写静音；备机末尾独有声音不得经取样回绕到片头。
import { coverageFixture } from '../web/core/fixture.js';
import { synchronize } from '../web/core/analysis.js';
import { rms,check,report } from './helpers.js';

const fixture=coverageFixture();
const { reference,recording,truth }=fixture;
const result=synchronize(reference,recording,{ first:2.5,last:4.2,radius:0.5 });
const out=result.aligned.samples, rate=result.aligned.rate;

check('输出仍为 48 kHz、288000 帧（6 秒主机时段）',rate===48000 && out.length===288000);

const headSilence=rms(out,0,Math.floor((truth.head-0.05)*rate));
const tailSilence=rms(out,Math.floor((truth.tail+0.05)*rate),out.length);
console.log(`  头部静音区 RMS=${headSilence.toExponential(2)}，尾部静音区 RMS=${tailSilence.toExponential(2)}`);
check('头部无覆盖区为严格静音',headSilence===0);
check('尾部无覆盖区为严格静音',tailSilence===0);

// 片头 0.2 秒若混入备机末尾的 900 Hz 标记声，RMS 会显著抬升。
const leak=rms(out,0,Math.floor(0.2*rate));
check('备机末尾独有声音未回绕泄漏到片头',leak===0,`片头 RMS=${leak.toExponential(2)}`);

// 覆盖区内的拍板仍可在输出对应主机时刻附近被找到（能量检查）。
const aroundClap=rms(out,Math.floor(2.35*rate),Math.floor(2.65*rate));
check('覆盖区内拍板能量保留',aroundClap>0.05,`RMS=${aroundClap.toFixed(3)}`);

report();
