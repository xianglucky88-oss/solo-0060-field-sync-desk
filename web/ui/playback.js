import { audioUrl } from './audio-url.js';

/**
 * Audio element control for anchor-window audition. Each play bumps a generation counter and
 * revokes the previous object URL, so a later measurement or file swap cannot keep the
 * previous take's sound playing or reachable.
 */
export function playback(player,onTime) {
  let url=null, generation=0, origin=0;
  function clear() {
    generation++;
    player.pause(); player.removeAttribute('src'); player.load();
    if(url) URL.revokeObjectURL(url);
    url=null; origin=0;
    onTime && onTime(null);
  }
  async function play(track,startSeconds=0) {
    clear();
    const current=generation;
    origin=startSeconds;
    url=audioUrl(track); player.src=url;
    try { await player.play(); }
    catch(error) { if(current===generation) throw error; }
  }
  player.addEventListener('timeupdate',()=>{
    if(!url) return;
    onTime && onTime(origin+player.currentTime);
  });
  return {clear,play,stop:clear};
}
