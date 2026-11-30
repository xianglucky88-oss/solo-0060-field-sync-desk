import { riffChunks } from './riff.js';
import { wavFormat } from './wav-format.js';
import { decodeMono } from './pcm-read.js';

function fromWholeBuffer(buffer) {
  const view=new DataView(buffer);
  const chunks=riffChunks(buffer);
  const fmt=chunks.get('fmt '), data=chunks.get('data');
  if(!fmt || !data) throw new Error('WAV 缺少格式或音频块。');
  const { channels,rate }=wavFormat(view);
  if(data.length%(2*channels)!==0) throw new Error('PCM 数据长度无效。');
  const frames=data.length/(2*channels);
  if(frames===0) throw new Error('录音不能为空。');
  return { buffer, fmt, data, channels, rate, frames };
}

async function fromFile(file) {
  if(file.size<12) throw new Error('WAV 音频块不完整。');
  const head=await file.slice(0,64).arrayBuffer();
  const view=new DataView(head);
  const tag=at=>String.fromCharCode(view.getUint8(at),view.getUint8(at+1),view.getUint8(at+2),view.getUint8(at+3));
  if(head.byteLength>=12 && (tag(0)!=='RIFF' || tag(8)!=='WAVE')) throw new Error('需要有效的 RIFF WAV。');
  const declared=view.getUint32(4,true)+8;
  if(declared<12) throw new Error('WAV 音频块不完整。');
  const chunks=new Map();
  let at=12;
  for(let guard=0;at+8<=declared && at+8<=file.size && guard<1024;guard++) {
    if(at+8<=head.byteLength) {
      const name=tag(at), length=view.getUint32(at+4,true), start=at+8;
      if(start+length>declared) throw new Error('WAV 音频块长度无效。');
      if(!chunks.has(name)) chunks.set(name,{start,length});
      at=start+length+(length%2);
    } else {
      const header=await file.slice(at,at+8).arrayBuffer();
      const h=new DataView(header);
      const name=String.fromCharCode(h.getUint8(0),h.getUint8(1),h.getUint8(2),h.getUint8(3));
      const length=h.getUint32(4,true), start=at+8;
      if(start+length>declared) throw new Error('WAV 音频块长度无效。');
      if(!chunks.has(name)) chunks.set(name,{start,length});
      at=start+length+(length%2);
    }
    if(chunks.has('fmt ') && chunks.has('data')) break;
  }
  const fmt=chunks.get('fmt '), data=chunks.get('data');
  if(!fmt || !data) throw new Error('WAV 缺少格式或音频块。');
  if(data.start+data.length>file.size) throw new Error('WAV 音频块长度无效。');
  const fmtBytes=await file.slice(fmt.start,fmt.start+fmt.length).arrayBuffer();
  const { channels,rate }=wavFormat(new DataView(fmtBytes));
  if(data.length%(2*channels)!==0) throw new Error('PCM 数据长度无效。');
  const frames=data.length/(2*channels);
  if(frames===0) throw new Error('录音不能为空。');
  return { file, fmt, data, channels, rate, frames };
}

/**
 * Opens a PCM16 WAV without loading its payload. `File`/`Blob` sources stay on disk and are
 * read in small slices; plain buffers, whole-file descriptors and demo tracks are wrapped
 * in place. Demo tracks are kept as a Float32 view, which is what a short recording is.
 */
export async function openWav(file) {
  if(file && file.samples instanceof Float32Array) return sourceFromTrack(file);
  if(file instanceof ArrayBuffer) return fromWholeBuffer(file);
  if(file && file.buffer instanceof ArrayBuffer && file.channels) return file;
  if(typeof file.slice==='function') return fromFile(file);
  const buffer=await file.arrayBuffer();
  return fromWholeBuffer(buffer);
}

export function sourceFromTrack(track) {
  const samples=track.samples;
  if(!(samples instanceof Float32Array) || samples.length===0) throw new Error('录音不能为空。');
  return { samples, rate:track.rate, channels:1, frames:samples.length, fmt:null, data:null };
}

/** Reads `count` frames of interleaved PCM16 and folds them to mono float32. */
export async function readSourceFrames(source,first,count,budget) {
  if(count<=0) return new Float32Array(0);
  if(source.samples instanceof Float32Array) {
    const from=Math.max(0,first), to=Math.min(source.samples.length,from+count);
    return source.samples.subarray(from,to);
  }
  const bytes=count*source.channels*2;
  budget && budget.spend(bytes);
  if(count<1) return new Float32Array(0);
  const start=source.data.start+first*source.channels*2;
  const payload=source.buffer ? new DataView(source.buffer,start,bytes) : new DataView(await source.file.slice(start,start+bytes).arrayBuffer());
  return decodeMono(payload,source.channels);
}
