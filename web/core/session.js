import { prepareMatch } from './analysis.js';
import { affineClock } from './drift.js';
import { alignSamples } from './warp.js';

function sameTracks(a,b) {
  return a.reference===b.reference && a.recording===b.recording;
}

const ABORTED=Symbol('aborted');

// 分代测量会话：
// - 每次测量独占一个代际（generation），旧代际迟到的结果一律丢弃；
// - 片头证据只在（片头锚点、共用搜索范围、两份素材）都未变时可复用；
// - 停止或新测量都会通过 runner 让出计算资源。
export class MeasurementSession {
  #runner;
  #generation=0;
  #running=false;
  #tracks=null;
  #settings=null;
  #head=null;
  #result=null;
  // 每个进行中代际的中止回调：停止或被新一代顶替时，让其 measure 承诺落定为 null。
  #abortors=new Map();

  constructor(runner) {
    this.#runner=runner;
  }

  get running() { return this.#running; }
  get result() { return this.#result; }
  // 片头已确认的匹配：片尾搜索进行中或被停止后仍可查看。
  get headEvidence() { return this.#head; }
  get generation() { return this.#generation; }

  #headStale(tracks,settings) {
    return !this.#head
      || !sameTracks(this.#tracks,tracks)
      || this.#head.first!==settings.first
      || this.#head.radius!==settings.radius;
    // 半径是两处锚点共用的搜索范围：扩大（或任何改动）都使旧片头证据失效。
  }

  // 编辑输入：片头相关输入或素材变化时失效片头证据；测量中编辑同时中止当前代际。
  edit(tracks,settings) {
    const tracksChanged=!this.#tracks || !sameTracks(this.#tracks,tracks);
    const headInputChanged=tracksChanged
      || !this.#settings
      || this.#settings.first!==settings.first
      || this.#settings.radius!==settings.radius;
    this.#tracks=tracks;
    this.#settings=settings;
    if(tracksChanged || headInputChanged) this.#head=null;
    this.#result=null;
    if(this.#running) this.#cancelCurrent();
  }

  // 停止当前代际但不推进代际号；下一次 measure 才开启新一代。
  stop() {
    if(!this.#running) return;
    this.#cancelCurrent();
  }

  #cancelCurrent() {
    const finished=this.#generation;
    this.#running=false;
    this.#runner.cancel();
    this.#abortors.get(finished)?.();
  }

  async measure() {
    // 被新测量顶替：中止旧代际（不额外占号），随后统一开启新一代。
    if(this.#running) this.#cancelCurrent();
    const tracks=this.#tracks, settings=this.#settings, generation=++this.#generation;
    this.#running=true;
    this.#result=null;
    // 一旦本代际被停止或被顶替，settle 让其承诺以 null 落定，绝不悬挂、绝不覆盖新结果。
    const abort=new Promise(resolve=>this.#abortors.set(generation,resolve));
    let aborted=false;
    abort.then(()=>{ aborted=true; });
    const abortValue=abort.then(()=>ABORTED);
    const race=task=>this.#race(task,()=>aborted,abortValue);
    try {
      let firstAnchor;
      if(this.#headStale(tracks,settings)) {
        firstAnchor=await race(this.#runner.run({phase:'first',tracks,settings,generation}));
        if(aborted||generation!==this.#generation) return null;
        // 片头一旦确认就缓存；后续只改片尾时不再重开片头搜索窗比较。
        this.#head={ first:settings.first, radius:settings.radius, anchor:firstAnchor };
      } else {
        firstAnchor=this.#head.anchor;
      }

      const lastAnchor=await race(this.#runner.run({phase:'last',tracks,settings,generation}));
      if(aborted||generation!==this.#generation) return null;

      const clock=affineClock(firstAnchor,lastAnchor);
      const aligned=await race(this.#runner.run({
        phase:'align', tracks, settings, generation, clock,
        normalized:this.#normalizedFor(tracks),
        frames:tracks.reference.samples.length,
      }));
      if(aborted||generation!==this.#generation) return null;

      const result={ anchors:[firstAnchor,lastAnchor], clock, aligned };
      this.#result=result;
      return result;
    } finally {
      this.#abortors.delete(generation);
      if(generation===this.#generation) this.#running=false;
    }
  }

  // 运行器结果与代际中止竞速：中止时返回符号而不是抛错，由调用方按代际守卫丢弃。
  // 任务自身的 reject 在已中止的代际里被吞掉，避免成为未处理拒绝（浏览器里即 worker 报错）。
  async #race(task,isAborted,abortValue) {
    const guarded=task.catch(error=>{
      if(isAborted()) return ABORTED;
      throw error;
    });
    return Promise.race([guarded, abortValue]);
  }

  #prepared=new WeakMap();
  #normalizedFor(tracks) {
    let prepared=this.#prepared.get(tracks);
    if(!prepared) {
      prepared=prepareMatch(tracks.reference,tracks.recording);
      this.#prepared.set(tracks,prepared);
    }
    return prepared.normalized;
  }
}
