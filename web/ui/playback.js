import { audioUrl } from './audio-url.js';
export function playback(player) {
  let url=null, generation=0;
  function clear() {
    generation++;
    player.pause(); player.removeAttribute('src'); player.load();
    if(url) URL.revokeObjectURL(url);
    url=null;
  }
  async function play(track) {
    clear();
    const current=generation;
    url=audioUrl(track); player.src=url;
    try { await player.play(); }
    catch(error) { if(current===generation) throw error; }
  }
  return {clear,play};
}
