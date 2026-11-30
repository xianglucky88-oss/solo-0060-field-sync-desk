import { openWav } from '../core/source.js';

/**
 * Opens a WAV by descriptor. The payload stays on the user's disk and is paged in slice by
 * slice during measurement and export; the page never holds the file itself.
 */
export async function readTrack(file) {
  return openWav(file);
}
