import { MACHINE_LABELS } from '../core/analysis.js';

// 每台机器相对甲机的时钟、各声道静音补齐与对齐状态。
export function showMetrics(target, result) {
  if (!result) {
    target.replaceChildren();
    return;
  }
  const rows = [];
  for (const channel of result.channels) {
    const label = MACHINE_LABELS[channel.machine];
    const clock = result.clocks.get(channel.machine);
    rows.push(
      [`${label}起点偏移`, `${(clock.offset * 1000).toFixed(2)} ms`],
      [`${label}漂移`, `${(clock.drift * 1e6).toFixed(0)} ppm`],
      [`${label}静音补齐`, `${(channel.padded / channel.rate * 1000).toFixed(1)} ms`],
    );
  }
  for (const machine of result.lost) {
    rows.push([`${MACHINE_LABELS[machine]}状态`, '无法对齐（已排除）']);
  }
  rows.push(['输出规格', `${result.rate} Hz · ${result.frames} 帧 · ${result.channels.length} 声道`]);
  target.replaceChildren(...rows.flatMap(([label, value]) => {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    return [dt, dd];
  }));
}
