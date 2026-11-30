import test from 'node:test';
import assert from 'node:assert/strict';
import { externalPlayer } from '../web/ui/external-player.js';
function fakeAudio() {
  return {
    listeners:[],
    src:'',currentTime:0,duration:7,paused:true,
    pause() { this.paused=true; },
    load() { this.currentTime=0; },
    removeAttribute(name) { if(name==='src') this.src=''; },
    addEventListener(type,fn,opts) { this.listeners.push({ type,fn,once:!!opts?.once }); },
    emit(type) {
      if(type==='loadedmetadata') this.currentTime=0; // 新媒体就绪时回到初始位置
      const firing=this.listeners.filter(item=>item.type===type);
      this.listeners=this.listeners.filter(item=>!(item.type===type && item.once));
      for(const item of firing) item.fn();
    }
  };
}
const track={ rate:16000,samples:new Float32Array(16000) };
test('许可变化时台词立即停止，接着播放从停下的位置继续',()=>{
  const audio=fakeAudio();
  const preview=externalPlayer(audio);
  preview.update(track);
  const first=audio.src;
  assert.ok(first.startsWith('blob:'));
  audio.paused=false; audio.currentTime=2.5; // 正在播放后段已许可的台词
  preview.update(track);                     // 许可被撤回，按最新许可重新渲染
  assert.equal(audio.paused,true);           // 台词立即停止
  assert.notEqual(audio.src,first);          // 撤回的区间在新音频中只剩静音
  audio.emit('loadedmetadata');
  assert.equal(audio.currentTime,2.5);       // 接着播放时从停下的位置继续
});
test('对齐失效时复位到主机零点',()=>{
  const audio=fakeAudio();
  const preview=externalPlayer(audio);
  preview.update(track);
  audio.paused=false; audio.currentTime=3.1;
  preview.clear();
  assert.equal(audio.src,'');
  preview.update(track);
  audio.emit('loadedmetadata');
  assert.equal(audio.currentTime,0);
});
