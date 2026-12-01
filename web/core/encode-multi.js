import { writeTag } from './ascii.js';
import { pcm16 } from './pcm-write.js';

// 多声道 PCM16 WAV：各声道等长、同一采样率，按 channels 顺序交织。
// 声道位置由传入数组的顺序决定，与文件加入顺序无关（调用方按机器身份排好）。
export function encodeMultiWav({ rate, channels }) {
  if (!channels.length) throw new Error('至少需要一个声道才能导出 WAV。');
  const frames = channels[0].samples.length;
  const channelCount = channels.length;
  for (const channel of channels) {
    if (channel.rate !== rate || channel.samples.length !== frames) {
      throw new Error('各声道采样率和帧数必须一致。');
    }
  }
  const dataSize = frames * channelCount * 2;
  const buffer = new ArrayBuffer(dataSize + 44);
  const view = new DataView(buffer);
  writeTag(view, 0, 'RIFF');
  view.setUint32(4, dataSize + 36, true);
  writeTag(view, 8, 'WAVE');
  writeTag(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channelCount * 2, true);
  view.setUint16(32, channelCount * 2, true);
  view.setUint16(34, 16, true);
  writeTag(view, 36, 'data');
  view.setUint32(40, dataSize, true);
  let cursor = 44;
  for (let frame = 0; frame < frames; frame++) {
    for (const channel of channels) {
      view.setInt16(cursor, pcm16(channel.samples[frame]), true);
      cursor += 2;
    }
  }
  return buffer;
}
