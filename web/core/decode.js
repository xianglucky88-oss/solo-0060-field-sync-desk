import { riffChunks } from './riff.js';
import { wavFormat } from './wav-format.js';
import { channelSamples } from './pcm-read.js';
export function decodeWav(buffer) {
  const chunks=riffChunks(buffer);
  const { channels,rate }=wavFormat(chunks.get('fmt '));
  return { rate,channels:channelSamples(chunks.get('data'),channels,rate) };
}
