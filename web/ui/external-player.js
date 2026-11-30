import { audioUrl } from './audio-url.js';
// 对外试听：许可或对齐变化时立即停下，换用按最新许可渲染的音频，
// 下次播放从停下的位置继续；被撤回的区间在新音频中已是静音。
export function externalPlayer(player) {
  let url=null, position=0;
  function load(track) {
    player.pause();
    if(url) URL.revokeObjectURL(url);
    url=track?audioUrl(track):null;
    if(!url) { player.removeAttribute('src'); player.load(); return; }
    player.src=url;
    player.addEventListener('loadedmetadata',()=>{
      if(position>0 && position<player.duration) player.currentTime=position;
    },{ once:true });
  }
  return {
    update(track) {
      if(player.src) position=player.currentTime;
      load(track);
    },
    clear() { position=0; load(null); }
  };
}
