import test from 'node:test';
import assert from 'node:assert/strict';
import { synchronize } from '../web/core/analysis.js';
import { calibrateGain,differenceTrack,rmsLevel } from '../web/core/difference.js';
import { createMonitor } from '../web/core/monitor.js';
import { recordingState,coveredRange } from '../web/core/coverage.js';
import { transient } from '../web/core/texture.js';
import { interpolate } from '../web/core/interpolate.js';
import { encodeWav } from '../web/core/encode.js';
import { pcm16 } from '../web/core/pcm-write.js';
import { demoTracks } from '../web/core/demo.js';

// 验收场景：主机录下共同声；备机以两倍电平录下共同声，并额外录到一段杂响，
// 随后两机继续实录静音，最后备机提前停录（尾端缺录）。
const rate=16000, duration=8, frames=rate*duration;
const OFFSET=0.1, DRIFT=0.001, LEVEL=2;
const commonClicks=[[0.8,336],[1.375,457],[1.7,520],[2.18,633],[3.0,383],[3.625,529]];
const reverbClicks=[[4.2,457],[4.6,529]];
const shape=(time,clicks)=>clicks.reduce((sum,[at,hz])=>sum+transient(time,at,hz),0);
const common=time=>time>=0 && time<5 ? shape(time,commonClicks)*.72+.013*Math.sin(2*Math.PI*63*time) : 0;
const reverb=time=>shape(time,reverbClicks)*.72;
const reference={ rate,samples:Float32Array.from({length:frames},(_,index)=>common(index/rate)) };
const recording={ rate,samples:Float32Array.from({length:Math.floor(6.5*rate)},(_,index)=>{
  const time=(index/rate-OFFSET)/(1+DRIFT);
  return LEVEL*(common(time)+reverb(time));
}) };
const result=synchronize(reference,recording,{ first:1.375,last:3.625,radius:.24 });
const calibration=calibrateGain(reference,result.aligned,{ start:1,end:2 });
const difference=calibration.available ? differenceTrack(reference,result.aligned,calibration.gain) : null;
const rmsBetween=(samples,from,to)=>rmsLevel(samples,Math.round(from*rate),Math.round(to*rate));

test('校准段测出固定电平差（备机为主机两倍）',()=>{
  assert.equal(calibration.available,true);
  assert.ok(Math.abs(calibration.gain-1/LEVEL)<.005,`增益 ${calibration.gain}`);
});

test('补偿后差异声比直接相减至少低 20 dB',()=>{
  const compensated=rmsBetween(difference.samples,2.9,3.9);
  const direct=rmsLevel(Float32Array.from({length:Math.round(1*rate)},(_,index)=>reference.samples[Math.round(2.9*rate)+index]-result.aligned.samples[Math.round(2.9*rate)+index]));
  const drop=20*Math.log10(compensated/direct);
  assert.ok(drop<=-20,`补偿后仅降低 ${drop.toFixed(1)} dB`);
});

test('差异声保留备机独有杂响折算到主机电平后的幅度（10% 误差）',()=>{
  const ideal=Float32Array.from({length:Math.round(1*rate)},(_,index)=>reverb(4+index/rate));
  const ratio=rmsBetween(difference.samples,4,5)/rmsLevel(ideal);
  assert.ok(Math.abs(ratio-1)<=.1,`杂响幅度比例 ${ratio.toFixed(3)}`);
});

test('试听位置区分实录静音与备机缺录',()=>{
  assert.equal(recordingState(result.aligned,Math.round(5.5*rate)),'recorded');
  assert.equal(recordingState(result.aligned,Math.round(7*rate)),'missing');
  const { first,last }=coveredRange(result.aligned);
  assert.equal(first,0);
  assert.ok(last<frames-1 && last/rate>6,'缺录尾端应出现在 6 秒之后');
});

test('三种听法共用检查区间和当前位置，切换不跳样',()=>{
  const monitor=createMonitor({ rate,frames });
  monitor.setRegion(5*rate,7.5*rate,0);
  monitor.seek(5.5*rate,0);
  monitor.play(0);
  const boundary=monitor.position(.5);
  assert.equal(boundary,6*rate);
  monitor.switchMode('aligned',.5);
  assert.equal(monitor.position(.5),boundary,'播放中跨边界换听法应接上同一样本');
  assert.equal(monitor.position(.75),6.25*rate);
  assert.deepEqual(monitor.region,{ start:5*rate,end:7.5*rate },'换听法后检查区间不变');
  monitor.pause(.75);
  monitor.switchMode('difference',.9);
  assert.equal(monitor.position(.9),6.25*rate,'暂停后换听法保持同一暂停位置');
  monitor.play(1);
  assert.equal(monitor.position(1.25),6.5*rate,'暂停后继续从同一位置播放');
  assert.equal(monitor.position(99),7.5*rate,'播放到检查区间末端停住');
  assert.throws(()=>monitor.switchMode('bogus',2));
});

test('校准段未选定、全静音或含缺录位置时差异不可用',()=>{
  assert.equal(calibrateGain(reference,result.aligned,null).reason,'unset');
  assert.equal(calibrateGain(reference,result.aligned,{ start:5,end:6 }).reason,'silent');
  assert.equal(calibrateGain(reference,result.aligned,{ start:5.5,end:7 }).reason,'missing');
  assert.equal(calibrateGain(reference,result.aligned,{ start:1,end:2 }).available,true);
});

test('对齐备机 WAV 的帧数与 PCM 样值保持原样',()=>{
  const { offset,drift }=result.clock;
  const legacy=Float32Array.from({length:frames},(_,index)=>interpolate(recording.samples,index*(1+drift)+offset*rate));
  assert.ok(result.aligned.samples.every((value,index)=>value===legacy[index]),'对齐样值不得改变');
  assert.equal(result.aligned.samples.length,frames);
  const wav=encodeWav(result.aligned);
  assert.equal(wav.byteLength,44+frames*2,'WAV 帧数不得改变');
  const view=new DataView(wav);
  for(const index of [0,12345,frames-1]) assert.equal(view.getInt16(44+index*2,true),pcm16(result.aligned.samples[index]));
});

test('校准与差异计算不改动两路原声电平',()=>{
  const before=Float32Array.from(reference.samples), alignedBefore=Float32Array.from(result.aligned.samples);
  calibrateGain(reference,result.aligned,{ start:1,end:2 });
  differenceTrack(reference,result.aligned,.5);
  assert.ok(reference.samples.every((value,index)=>value===before[index]));
  assert.ok(result.aligned.samples.every((value,index)=>value===alignedBefore[index]));
});

test('内置示例仍可测量并对齐',()=>{
  const demo=synchronize(demoTracks().reference,demoTracks().recording,{ first:1.35,last:5.75,radius:.24 });
  assert.equal(demo.aligned.samples.length,demoTracks().reference.samples.length);
  assert.ok(demo.aligned.covered.first>=0 && demo.aligned.covered.last>demo.aligned.covered.first);
});
