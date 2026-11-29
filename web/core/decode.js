import { riffChunks } from './riff.js';
import { wavFormat } from './wav-format.js';
import { monoSamples } from './pcm-read.js';
export function decodeWav(buffer) {
  const chunks=riffChunks(buffer);
  const { channels,rate }=wavFormat(chunks.get('fmt '));
  return { rate,samples:monoSamples(chunks.get('data'),channels,rate) };
}
