import test from 'node:test';
import assert from 'node:assert/strict';

// 最小 DOM 桩，驱动真实 main.js 接线做冒烟验证。
const ctx2d={
  canvas:null, fillStyle:'', strokeStyle:'', font:'',
  clearRect(){}, drawImage(){}, fillRect(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){}, fillText(){},
};
function element(id='') {
  const listeners={};
  return {
    id, children:[], style:{}, dataset:{}, attributes:{}, files:[],
    textContent:'', value:'', defaultValue:'', valueAsNumber:0, disabled:false,
    width:840, height:375, onclick:null, oninput:null,
    setAttribute(name,value) { this.attributes[name]=value; },
    getAttribute(name) { return this.attributes[name]; },
    addEventListener(type,fn) { (listeners[type]??=[]).push(fn); },
    dispatch(type,event={}) { for(const fn of listeners[type]??[]) fn(event); },
    replaceChildren(...kids) { this.children=kids; },
    getContext() { ctx2d.canvas=this; return ctx2d; },
    getBoundingClientRect() { return { left:0,width:840 }; },
    setPointerCapture() {}, releasePointerCapture() {},
    play() { return Promise.resolve(); }, pause() {}, load() {}, removeAttribute() {},
    click() { this.onclick?.({}); },
  };
}
const modeButtons=['reference','aligned','difference'].map(mode=>{
  const button=element(`mode-${mode}`); button.dataset.mode=mode; return button;
});
const elements=new Map();
const byId=id=>{ if(!elements.has(id)) elements.set(id,element(id)); return elements.get(id); };
class FakeAudioContext {
  constructor() { this.currentTime=0; this.state='running'; this.destination={}; }
  resume() {}
  createBuffer() { return { copyToChannel() {} }; }
  createBufferSource() { return { buffer:null,onended:null,connect() {},disconnect() {},start() {},stop() {} }; }
}
globalThis.window={ AudioContext:FakeAudioContext };
globalThis.document={
  getElementById:byId,
  createElement:()=>element(),
  querySelectorAll:selector=>selector.includes('data-mode') ? modeButtons : [],
};
globalThis.requestAnimationFrame=()=>0;

await import('../web/main.js');

test('对比试听面板接线：测量、校准、切换、播放',()=>{
  byId('first').valueAsNumber=1.35; byId('last').valueAsNumber=5.75; byId('radius').valueAsNumber=.24;
  assert.equal(byId('status').textContent,'内置两轨已就绪。');
  assert.equal(byId('monitor-panel').disabled,true,'测量前面板应禁用');

  byId('analyze').click();
  assert.equal(byId('status').textContent,'对齐完成。');
  assert.equal(byId('monitor-panel').disabled,false);
  assert.match(byId('region-label').textContent,/0\.00 – 7\.00 s/,'默认检查区间为整条主机轨');
  assert.match(byId('difference-hint').textContent,/不可用：尚未圈选校准段/);

  byId('mark-target').value='calibration';
  const wave=byId('wave');
  wave.dispatch('pointerdown',{ button:0,pointerId:1,clientX:120 });
  wave.dispatch('pointermove',{ pointerId:1,clientX:240 });
  wave.dispatch('pointerup',{ pointerId:1,clientX:240 });
  assert.match(byId('calibration-label').textContent,/1\.00 – 2\.00 s/);
  assert.match(byId('difference-hint').textContent,/差异监听可用/);
  assert.match(byId('gain-label').textContent,/dB/);
  assert.equal(modeButtons[2].disabled,false,'差异听法应解锁');

  modeButtons[2].click();
  assert.equal(modeButtons[2].getAttribute('aria-pressed'),'true');
  assert.equal(modeButtons[0].getAttribute('aria-pressed'),'false');

  byId('monitor-toggle').click();
  assert.equal(byId('monitor-toggle').textContent,'暂停');
  byId('monitor-toggle').click();
  assert.equal(byId('monitor-toggle').textContent,'播放');

  wave.dispatch('pointerdown',{ button:0,pointerId:2,clientX:480 });
  wave.dispatch('pointerup',{ pointerId:2,clientX:480 });
  assert.match(byId('position-label').textContent,/4\.000 s/,'单击应定位当前位置');
  assert.match(byId('position-state').textContent,/备机实录/);

  wave.dispatch('pointerdown',{ button:0,pointerId:3,clientX:834 });
  wave.dispatch('pointerup',{ pointerId:3,clientX:834 });
  assert.match(byId('position-state').textContent,/备机缺录/,'示例尾端应识别为缺录');
});

test('差异不可用原因跟随校准段变化',()=>{
  byId('mark-target').value='calibration';
  const wave=byId('wave');
  wave.dispatch('pointerdown',{ button:0,pointerId:4,clientX:828 });
  wave.dispatch('pointermove',{ pointerId:4,clientX:840 });
  wave.dispatch('pointerup',{ pointerId:4,clientX:840 });
  assert.match(byId('difference-hint').textContent,/不可用：校准段包含备机缺录位置/);
  assert.equal(modeButtons[2].disabled,true,'差异听法应禁用');
  assert.equal(modeButtons[0].disabled,false,'两路原声仍可听');
  assert.equal(modeButtons[1].disabled,false);
});
