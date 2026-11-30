// PCM16 WAV encoding for both export paths. This module is the single place
// that knows the header layout for the new exports.

export function encodePcm16Wav({ rate, samples }) {
  if (!(rate > 0)) throw new Error('采样率无效。');
  if (!samples || typeof samples.length !== 'number') throw new Error('缺少样本。');
  const count = samples.length;
  const buffer = new ArrayBuffer(44 + count * 2);
  const view = new DataView(buffer);
  const tag = (at, text) => { for (let index = 0; index < 4; index++) view.setUint8(at + index, text.charCodeAt(index)); };
  tag(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, count * 2, true);
  for (let index = 0; index < count; index++) {
    const value = Math.max(-1, Math.min(1, samples[index]));
    view.setInt16(44 + index * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  }
  return buffer;
}

/** Read back the mono PCM16 payload of a WAV written by encodePcm16Wav. */
export function decodePcm16Wav(buffer) {
  const view = new DataView(buffer);
  const tag = (at) => String.fromCharCode(...[0, 1, 2, 3].map((offset) => view.getUint8(at + offset)));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('不是 WAV。');
  let at = 12, rate = 0, channels = 0, bits = 0, dataStart = -1, dataBytes = 0;
  while (at + 8 <= view.byteLength) {
    const id = tag(at);
    const size = view.getUint32(at + 4, true);
    if (id === 'fmt ') {
      channels = view.getUint16(at + 10, true);
      rate = view.getUint32(at + 12, true);
      bits = view.getUint16(at + 22, true);
    } else if (id === 'data') {
      dataStart = at + 8; dataBytes = size;
    }
    at += 8 + size + (size % 2);
  }
  if (dataStart < 0 || bits !== 16) throw new Error('只支持 PCM16 WAV。');
  const frames = Math.floor(dataBytes / (2 * channels));
  const samples = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame++) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel++) sum += view.getInt16(dataStart + (frame * channels + channel) * 2, true);
    samples[frame] = sum / (32768 * channels);
  }
  return { rate, channels, samples };
}
