import { readTrack } from './read-file.js';

/**
 * Wires the two file inputs. Loading only inspects the WAV header; the audio payload stays
 * on disk until measurement or export asks for a specific window. A change to either input
 * invalidates the previous pair, so a later measurement can never reuse stale audio.
 */
export function attachSources(inputs,onTrack,onError) {
  for(const input of inputs) input.addEventListener('change',async()=>{
    const file=input.files[0];
    if(!file) return;
    const token=file;
    try {
      const track=await readTrack(file);
      if(input.files[0]===token) onTrack(input.id,track);
    }
    catch(error) { if(input.files[0]===token) onError(error); }
  });
}
