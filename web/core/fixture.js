// 验收校样的确定性合成：全部为离线生成的测试信号，不读取任何外部数据。

const TAU=2*Math.PI;
function clapper(time,center,frequency=3000) {
  const t=time-center;
  if(Math.abs(t)>.12) return 0;
  // 拍板：约 3 kHz 窄带瞬态，双指数包络。
  return Math.exp(-Math.abs(t)*26)*Math.sin(TAU*frequency*t);
}
function jammer(time,center,frequency=13000) {
  const t=time-center;
  if(Math.abs(t)>.12) return 0;
  // 与拍板包络相近的高频干扰；朴素降采样会折到约 3 kHz 抢走锚点。
  return 0.9*Math.exp(-Math.abs(t)*26)*Math.sin(TAU*frequency*t);
}
function tone(time,frequency,start=0,end=Infinity) {
  return (time>=start && time<=end) ? Math.sin(TAU*frequency*time) : 0;
}

// 场景一：16 kHz 主机 / 48 kHz 备机，两处 3 kHz 拍板，搜索窗内各一处 13 kHz 干扰。
// clock={offsetSec,drift} 描述备机时钟相对主机的仿射关系。
export function aliasFixture({ duration=6,offsetSec=0.0873,drift=0,jammerShift=0.031 }={}) {
  const hostRate=16000, backupRate=48000;
  const anchors=[1.1,4.6];
  const host=new Float32Array(hostRate*duration);
  for(let n=0;n<host.length;n++) {
    const t=n/hostRate;
    host[n]=0.6*anchors.reduce((s,c)=>s+clapper(t,c),0)+0.008*Math.sin(TAU*55*t);
  }
  const backup=new Float32Array(backupRate*duration);
  const map=t=>t-offsetSec; // 备机帧时刻 m 对应主机物理时刻 m/48k，内容取自 (m/48k-offset)
  for(let n=0;n<backup.length;n++) {
    const t=map(n/backupRate)/(1+drift);
    let v=0.6*anchors.reduce((s,c)=>s+clapper(t,c),0);
    v+=0.6*anchors.reduce((s,c)=>s+jammer(t,c+jammerShift),0);
    backup[n]=v;
  }
  return {
    reference:{rate:hostRate,samples:host},
    recording:{rate:backupRate,samples:backup},
    truth:{ anchors, offsetSec, drift,
      // 备机在自身时刻 τ 存放主机时刻 t=(τ-offset)/(1+drift) 的内容，
      // 相关峰比较 a[start] 与 b[start+d]，故测量延迟 d=τ-t=offset+drift·t（秒）。
      delayAt:t=>offsetSec+drift*t },
  };
}

// 场景二：无速率差、起点偏移恰为半个备机采样周期；拍板之外放 12 kHz 与 15 kHz 稳态纯音。
export function halfSampleFixture({ duration=6 }={}) {
  const hostRate=16000, backupRate=48000;
  const half=0.5/backupRate;
  const anchors=[1.0,4.8];
  const host=new Float32Array(hostRate*duration);
  const backup=new Float32Array(backupRate*duration);
  for(let n=0;n<host.length;n++) {
    const t=n/hostRate;
    host[n]=0.6*anchors.reduce((s,c)=>s+clapper(t,c),0);
  }
  for(let n=0;n<backup.length;n++) {
    const t=n/backupRate-half;
    backup[n]=0.6*anchors.reduce((s,c)=>s+clapper(t,c),0)
      +0.25*tone(t,12000,0.2,2.6)+0.25*tone(t,15000,3.2,5.6);
  }
  return {
    reference:{rate:hostRate,samples:host},
    recording:{rate:backupRate,samples:backup},
    truth:{ offsetSec:half, drift:0, anchors,
      tones:[{frequency:12000,start:0.2,end:2.6},{frequency:15000,start:3.2,end:5.6}] },
  };
}

// 场景三：备机覆盖比主机短，头尾均无实录；验证静音补齐且末尾声音不会回绕到片头。
export function coverageFixture() {
  const hostRate=16000, backupRate=48000, duration=6;
  const head=0.4, tail=5.4; // 备机只覆盖主机物理时刻 [0.4, 5.4)
  const anchors=[2.5,4.2];
  const host=new Float32Array(hostRate*duration);
  // 主机持有与备机同源的拍板，测量才有可匹配的共通信号。
  for(let n=0;n<host.length;n++) {
    const t=n/hostRate;
    host[n]=0.6*anchors.reduce((s,c)=>s+clapper(t,c),0);
  }
  const backupLength=Math.round((tail-head)*backupRate);
  const backup=new Float32Array(backupLength);
  for(let n=0;n<backup.length;n++) {
    const t=head+n/backupRate;
    // 末尾独有的强标记声，若发生回绕会泄漏到片头。
    const marker=t>tail-0.3 ? Math.sin(TAU*900*t) : 0;
    backup[n]=0.6*anchors.reduce((s,c)=>s+clapper(t,c),0)+marker;
  }
  return {
    reference:{rate:hostRate,samples:host},
    recording:{rate:backupRate,samples:backup},
    truth:{ head,tail, offsetSec:head, anchors, delayAt:()=>head },
  };
}
