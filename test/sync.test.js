import test from 'node:test';
import assert from 'node:assert/strict';
import { transient } from '../web/core/texture.js';
import { synchronize } from '../web/core/analysis.js';
import { createMatcher } from '../web/core/anchor.js';
import { alignSamples } from '../web/core/warp.js';
import { monoMix } from '../web/core/mono.js';
import { encodeWav } from '../web/core/encode.js';
import { decodeWav } from '../web/core/decode.js';

const rate=16000;
const clapA=1.35, clapB=5.75, offset=0.104, drift=0.0017;
function referenceSignal(t){
  if(t<0||t>8) return 0;
  return (transient(t,clapA,457)+transient(t,clapB,529))*.72+.013*Math.sin(2*Math.PI*63*t);
}
function makeReference(){
  const frames=rate*8;
  return {rate,channels:[Float32Array.from({length:frames},(_,i)=>referenceSignal(i/rate))]};
}
// 备机时刻 tau 对应主机时间 t=(tau-offset)/(1+drift)
function makeStereoBackup({ aRight=true, bLeft=true, bSignLeft=1, bSignRight=1, lav=true }={}){
  const frames=rate*8;
  const left=new Float32Array(frames), right=new Float32Array(frames);
  for(let i=0;i<frames;i++){
    const tau=i/rate, t=(tau-offset)/(1+drift);
    const a=transient(t,clapA,457), b=transient(t,clapB,529);
    left[i]=(a+(bLeft?bSignLeft*b:0))*.72+.007*Math.sin(tau*.337);
    right[i]=((aRight?a:0)+bSignRight*b)*.72+.007*Math.sin(tau*.401);
  }
  if(lav) {
    // 只出现在右路（领夹）的段落，左路保持安静
    for(let i=Math.floor(4.1*rate);i<Math.floor(4.6*rate);i++) right[i]+=.25*Math.sin(i/rate*2*Math.PI*220);
  }
  return {rate,channels:[left,right]};
}
const settings={ first:clapA, last:clapB, radius:.24 };
function peakNear(samples,centerSecond,tolerance=.005){
  const center=Math.round(centerSecond*rate), span=Math.round(tolerance*rate);
  let at=center;
  for(let i=Math.max(0,center-span);i<=Math.min(samples.length-1,center+span);i++)
    if(Math.abs(samples[i])>Math.abs(samples[at])) at=i;
  return at;
}

test('立体声：两路拍板反相/只一路有拍板，锚点逐路命中且对齐误差小于 1 毫秒',()=>{
  // 第一处拍板只在左路；第二处只在右路且反相
  const reference=makeReference(), recording=makeStereoBackup({aRight:false,bLeft:false,bSignRight:-1});
  const result=synchronize(reference,recording,settings);
  assert.equal(result.aligned.channels.length,2);
  assert.equal(result.aligned.rate,rate);
  assert.equal(result.aligned.channels[0].length,reference.channels[0].length);
  assert.equal(result.aligned.channels[1].length,reference.channels[0].length);
  assert.equal(result.anchors[0].channel,0);
  assert.equal(result.anchors[0].polarity,1);
  assert.equal(result.anchors[1].channel,1);
  assert.equal(result.anchors[1].polarity,-1);
  for(const anchor of result.anchors){
    const delayError=Math.abs(anchor.delay-(offset+drift*anchor.time));
    assert.ok(delayError<0.001,`锚点延迟误差 ${delayError*1000} ms 超过 1 ms`);
  }
  // 两处拍板对齐后，峰值位置都应离主机对应拍板不到 1 毫秒
  assert.ok(Math.abs(peakNear(result.aligned.channels[0],clapA)/rate-clapA)<.001);
  assert.ok(Math.abs(peakNear(result.aligned.channels[1],clapB)/rate-clapB)<.001);
});

test('立体声：折叠为单声道后等幅反相抵消的拍板，逐路测量仍可恢复',()=>{
  const reference=makeReference();
  const recording=makeStereoBackup({bSignLeft:1,bSignRight:-1});
  const folded=monoMix(recording);
  const foldedPeak=Math.max(...folded.slice(Math.round((clapB-.05)*rate),Math.round((clapB+.05)*rate)).map(Math.abs));
  assert.ok(foldedPeak<.02,'反相拍板折叠后应近似消失');
  const result=synchronize(reference,recording,settings);
  assert.ok(Math.abs(result.anchors[1].delay-(offset+drift*clapB))<.001);
});

test('立体声：极性、左右顺序和单路声音原样保留，无串音、无电平改动',()=>{
  const reference=makeReference(), recording=makeStereoBackup({aRight:false,bLeft:false,bSignRight:-1});
  const result=synchronize(reference,recording,settings);
  const out=result.aligned.channels;
  // 领夹专属段落：右路有声、左路近似静音（无串音）
  const segL=out[0].slice(Math.floor(4.1*rate),Math.floor(4.6*rate));
  const segR=out[1].slice(Math.floor(4.1*rate),Math.floor(4.6*rate));
  assert.ok(Math.max(...segL.map(Math.abs))<.02);
  assert.ok(Math.max(...segR.map(Math.abs))>.1);
  // 反相极性保留：第二处拍板窗口内，右路与主机整段反相关
  const w0=Math.round((clapB-.05)*rate), w1=Math.round((clapB+.05)*rate);
  let sx=0,sy=0,sxx=0,syy=0,sxy=0,n=w1-w0;
  for(let i=w0;i<w1;i++){ const x=reference.channels[0][i], y=out[1][i]; sx+=x; sy+=y; sxx+=x*x; syy+=y*y; sxy+=x*y; }
  const pearson=(sxy-sx*sy/n)/Math.sqrt((sxx-sx*sx/n)*(syy-sy*sy/n));
  assert.ok(pearson<-.8,`反相极性未保留，相关系数 ${pearson}`);
  // 零时钟下 warp 逐采样恒等：电平与声道顺序原样写入
  const frames=rate*2;
  const tone=Float32Array.from({length:frames},(_,i)=>.3*Math.sin(i/rate*2*Math.PI*300));
  const neg=tone.map(v=>-v);
  const identity=alignSamples({rate,channels:[tone,neg]},frames,{offset:0,drift:0});
  assert.equal(identity.padded,0);
  for(let i=0;i<frames;i++){
    assert.equal(identity.channels[0][i],tone[i]);
    assert.equal(identity.channels[1][i],neg[i]);
  }
});

test('不同采样率的备机按主机采样率、零点和帧数交付',()=>{
  const hi=48000, framesHi=hi*8;
  const left=new Float32Array(framesHi), right=new Float32Array(framesHi);
  for(let i=0;i<framesHi;i++){
    const tau=i/hi, t=(tau-offset)/(1+drift);
    left[i]=(transient(t,clapA,457)+transient(t,clapB,529))*.72;
    right[i]=(transient(t,clapA,457)-transient(t,clapB,529))*.72;
  }
  const reference=makeReference(), recording={rate:hi,channels:[left,right]};
  const result=synchronize(reference,recording,settings);
  assert.equal(result.aligned.rate,rate);
  assert.equal(result.aligned.channels[0].length,reference.channels[0].length);
  assert.equal(result.aligned.channels[1].length,reference.channels[0].length);
  assert.ok(Math.abs(result.anchors[0].delay-(offset+drift*clapA))<.001);
  assert.ok(Math.abs(result.anchors[1].delay-(offset+drift*clapB))<.001);
});

test('单声道：导出声音和帧数与旧实现保持一致',()=>{
  const frames=rate*8;
  const mono=Float32Array.from({length:frames},(_,i)=>.8*referenceSignal((i/rate-offset)/(1+drift))+.007*Math.sin(i*.337));
  const reference=makeReference();
  const recording={rate,channels:[mono]};
  const result=synchronize(reference,recording,settings);
  assert.equal(result.aligned.channels.length,1);
  assert.equal(result.aligned.channels[0].length,frames);
  // 旧实现：同采样率下 rate-convert 恒等，再做同一线性插值 warp
  const expected=new Float32Array(frames);
  for(let i=0;i<frames;i++){
    const position=i*(1+result.clock.drift)+result.clock.offset*rate;
    expected[i]= position<0||position>mono.length-1 ? 0
      : mono[Math.floor(position)]*(1-(position%1))+(mono[Math.floor(position)+1]??mono[Math.floor(position)])*(position%1);
  }
  for(let i=0;i<frames;i++) assert.equal(result.aligned.channels[0][i],expected[i]);
  // 单声道 WAV 头与旧编码器一致：单声道、块对齐 2
  const view=new DataView(encodeWav(result.aligned));
  assert.equal(view.getUint16(22,true),1);
  assert.equal(view.getUint16(32,true),2);
  assert.equal(view.getUint32(24,true),rate);
  assert.equal(view.byteLength,44+frames*2);
});

test('WAV 编解码往返：立体声分路保留，单路声音不串到另一路',()=>{
  const frames=1234, left=new Float32Array(frames), right=new Float32Array(frames);
  for(let i=0;i<frames;i++){ left[i]=.5*Math.sin(i/rate*2*Math.PI*200); right[i]=.25*Math.sin(i/rate*2*Math.PI*700); }
  const decoded=decodeWav(encodeWav({rate,channels:[left,right]}));
  assert.equal(decoded.rate,rate);
  assert.equal(decoded.channels.length,2);
  assert.equal(decoded.channels[0].length,frames);
  assert.equal(decoded.channels[1].length,frames);
  for(let i=0;i<frames;i+=37){
    assert.ok(Math.abs(decoded.channels[0][i]-left[i])<1/32768+.0001);
    assert.ok(Math.abs(decoded.channels[1][i]-right[i])<1/32768+.0001);
  }
});

test('匹配器在静音/无相关窗口报错而不是把静音当成反相',()=>{
  const silence=new Float32Array(rate*3);
  const match=createMatcher(new Float32Array(rate*3),[silence,silence],rate);
  assert.throws(()=>match(1.5,.1),/锚点匹配不足/);
});

test('已知偏移漂移校样：恢复的时钟参数与构造值相符',()=>{
  const result=synchronize(makeReference(),makeStereoBackup(),settings);
  assert.ok(Math.abs(result.clock.offset-offset)<.001,`偏移误差 ${Math.abs(result.clock.offset-offset)*1000} ms`);
  assert.ok(Math.abs(result.clock.drift-drift)<5e-5,`漂移误差 ${Math.abs(result.clock.drift-drift)}`);
  for(const anchor of result.anchors) assert.ok(Math.abs(anchor.score)>.6);
});
