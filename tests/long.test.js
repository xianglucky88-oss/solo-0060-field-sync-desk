import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { File } from 'node:buffer';
import { transient } from '../web/core/texture.js';
import { openWav } from '../web/core/source.js';
import { measureStreams } from '../web/core/measure.js';
import { readBudget } from '../web/core/budget.js';
import { exportWavChunks, exportMemory } from '../web/core/exporter.js';
import { renderAlignedWindow } from '../web/core/render.js';

function build(dir) {
  const masterRate=48000, backupRate=44100, duration=200;
  const clicks=[[2.1,331],[17.4,447],[58.9,612],[131.2,389],[176.8,511]];
  const score=t=>clicks.reduce((s,[at,hz])=>s+transient(t,at,hz),0);
  const drift=-40e-6, lead=.37;
  const write=(name,rate,channels,seconds,fn)=>{
    const frames=Math.round(seconds*rate), bytes=frames*channels*2;
    const b=Buffer.alloc(44+bytes);
    b.write('RIFF',0,'ascii'); b.writeUInt32LE(36+bytes,4); b.write('WAVE',8,'ascii'); b.write('fmt ',12,'ascii');
    b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(channels,22); b.writeUInt32LE(rate,24);
    b.writeUInt32LE(rate*channels*2,28); b.writeUInt16LE(channels*2,32); b.writeUInt16LE(16,34);
    b.write('data',36,'ascii'); b.writeUInt32LE(bytes,40);
    for(let i=0;i<frames;i++) {
      const v=Math.max(-1,Math.min(1,fn(i/rate)),0);
      const q=Math.round(v*(v<0?32768:32767));
      for(let c=0;c<channels;c++) b.writeInt16LE(q,44+(i*channels+c)*2);
    }
    writeFileSync(join(dir,name),b);
  };
  write('master.wav',masterRate,1,duration,t=>score(t)*.55+.006*Math.sin(2*Math.PI*37*t));
  const span=(duration-4.8-lead)/(1+drift);
  write('backup.wav',backupRate,2,span,v=>score(lead+v*(1+drift))*.8+.005*Math.sin(2*Math.PI*61*v));
}

test('long pair with odd rates and stereo: bounded reads, anchor audition, full-length streaming export', async () => {
  const dir=mkdtempSync(join(tmpdir(),'sync-long-'));
  build(dir);
  const master=await openWav(new File([readFileSync(join(dir,'master.wav'))],'master.wav'));
  const backup=await openWav(new File([readFileSync(join(dir,'backup.wav'))],'backup.wav'));
  assert.equal(master.rate,48000);
  assert.equal(backup.rate,44100);
  assert.ok(backup.frames*backup.channels*2>8*1024*1024,'fixture exceeds the measurement allowance');

  const budget=readBudget(8*1024*1024);
  const measured=await measureStreams(master,backup,{first:2.1,last:176.8,radius:.8},{budget});
  assert.ok(budget.used<8*1024*1024);
  assert.ok(measured.anchors.every(anchor=>anchor.score>.9));

  for(const anchor of measured.anchors) {
    const start=Math.round((anchor.time-4)*master.rate);
    const samples=await renderAlignedWindow({recording:backup,rate:master.rate,clock:measured.clock,masterFrames:master.frames,start,count:master.rate*8});
    let peak=0, at=0;
    for(let index=0;index<samples.length;index++) { const value=Math.abs(samples[index]); if(value>peak) { peak=value; at=index; } }
    const peakTime=(start+at)/master.rate;
    assert.ok(Math.abs(peakTime-anchor.time)<.02,`audition window lands on the anchor (${peakTime} vs ${anchor.time})`);
    assert.ok(peak>.3,'audition window actually contains the sound');
  }

  const target=join(dir,'aligned.wav');
  const sink=createWriteStream(target);
  const memory=exportMemory();
  let frames=0;
  for await (const part of exportWavChunks({recording:backup,rate:master.rate,clock:measured.clock,masterFrames:master.frames,memory})) {
    sink.write(Buffer.from(part));
    frames+=part.length;
  }
  await new Promise(resolve=>sink.end(resolve));
  assert.equal(frames,44+master.frames*2);
  assert.ok(memory.peak<32*1024*1024);
});
