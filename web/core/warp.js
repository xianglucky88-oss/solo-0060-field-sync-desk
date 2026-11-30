import { interpolate } from './interpolate.js';

/**
 * Backup playback position on the master timeline, in the backup's own frames:
 * master time `t = frame / rate`, and the clock says position = t*(1+drift)+offset.
 */
export function positionAt(frame,drift,offset) {
  return frame*(1+drift)+offset;
}

export function positionFrom(frame,clock) {
  return positionAt(frame,clock.drift,clock.offset);
}

/**
 * Resamples a whole backup track onto `frames` master frames. Frames whose position lies
 * outside the backup are silence, matching the original padding rule. This helper is for
 * in-memory tracks only; the exporter uses the same position formula in a streaming pass.
 */
export function alignSamples(track,frames,{ offset,drift }) {
  let padded=0;
  const samples=Float32Array.from({length:frames},(_,index)=>{
    const position=index*(1+drift)+offset*track.rate;
    if(position<0 || position>track.samples.length-1) padded++;
    return interpolate(track.samples,position);
  });
  return { rate:track.rate,samples,padded };
}
