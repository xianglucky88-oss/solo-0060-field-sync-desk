import { readTrack } from './read-file.js';
export function attachSources(inputs,onTrack,onError) {
  for(const input of inputs) input.addEventListener('change',async()=>{
    const file=input.files[0];
    if(!file) return;
    try { const track=await readTrack(file); if(input.files[0]===file) onTrack(input.id,track); }
    catch(error) { if(input.files[0]===file) onError(error); }
  });
}
