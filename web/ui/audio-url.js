import { encodeWav } from '../core/encode.js';

/**
 * Object URL for a small in-memory track (audition of an anchor window, demo). Long master
 * timelines are never turned into a Blob: export streams them to disk through the browser's
 * download sink instead.
 */
export function audioUrl(track) {
  return URL.createObjectURL(new Blob([encodeWav(track)],{type:'audio/wav'}));
}
