import { riffChunks } from './riff.js';
import { wavFormat } from './wav-format.js';
import { monoSamples } from './pcm-read.js';
import { parseBext } from './bwf.js';
export function decodeWav(buffer) {
  const chunks=riffChunks(buffer);
  const { channels,rate }=wavFormat(chunks.get('fmt '));
  return { channels,rate,bext:parseBext(chunks.get('bext')),samples:monoSamples(chunks.get('data'),channels,rate) };
}
