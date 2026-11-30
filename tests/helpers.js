import { writeFileSync, mkdirSync } from 'node:fs';
import { File } from 'node:buffer';
import { transient } from '../web/core/texture.js';

export function makeWav({rate,channels=1,seconds,from=0,fn}) {
  const frames=Math.round(seconds*rate);
  const bytes=frames*channels*2;
  const b=Buffer.alloc(44+bytes);
  b.write('RIFF',0,'ascii'); b.writeUInt32LE(36+bytes,4); b.write('WAVE',8,'ascii'); b.write('fmt ',12,'ascii');
  b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(channels,22); b.writeUInt32LE(rate,24);
  b.writeUInt32LE(rate*channels*2,28); b.writeUInt16LE(channels*2,32); b.writeUInt16LE(16,34);
  b.write('data',36,'ascii'); b.writeUInt32LE(bytes,40);
  for(let i=0;i<frames;i++) {
    const v=Math.max(-1,Math.min(1,fn(from+i/rate)));
    const q=Math.round(v*(v<0?32768:32767));
    for(let c=0;c<channels;c++) b.writeInt16LE(Math.max(-32768,Math.min(32767,c===0?q:Math.round(q*.9))),44+(i*channels+c)*2);
  }
  return b;
}

export function fixtures(dir) {
  mkdirSync(dir,{ recursive:true });
  const events=[[.8,336],[1.35,457],[2.18,633],[3.72,383],[5.75,529],[6.44,297]];
  const score=t=>events.reduce((s,[at,hz])=>s+transient(t,at,hz),0);
  const master=makeWav({rate:48000,seconds:7,fn:t=>score(t)*.72+.013*Math.sin(2*Math.PI*63*t)});
  const backup=makeWav({rate:44100,channels:2,seconds:6.4,fn:t=>.8*score((t-.104)/1.0017)+.007*Math.sin(t*211)});
  writeFileSync(`${dir}/master.wav`,master);
  writeFileSync(`${dir}/backup.wav`,backup);
  return {
    master:new File([master],'master.wav'),
    backup:new File([backup],'backup.wav'),
    masterBuffer:master,
    backupBuffer:backup,
  };
}
