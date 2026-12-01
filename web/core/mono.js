export function monoMix(track) {
  if(track.channels.length===1) return track.channels[0];
  const samples=new Float32Array(track.channels[0].length);
  for(const channel of track.channels) for(let index=0;index<samples.length;index++) samples[index]+=channel[index];
  for(let index=0;index<samples.length;index++) samples[index]/=track.channels.length;
  return samples;
}
